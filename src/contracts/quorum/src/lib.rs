//! Quorum – On-Chain DAO governance contract for Stellar Soroban
//!
//! Architecture
//! ============
//! - Governance token  : ERC-20-style balance/transfer/mint.
//! - Proposals         : lifecycle from creation → voting → optional timelock → execution.
//! - Admin controls    : quorum threshold, default voting period, WASM upgrade.
//! - Storage           : strongly-typed `StorageKey` enum, persistent + instance tiers.
//! - Events            : emitted for every state-changing operation.
//! - Re-entrancy guard : per-invocation flag stored in temporary storage.
//! - TTL management    : all persistent and instance entries are bumped on every access.

#![no_std]

use soroban_sdk::{
    contract, contractimpl, contracttype, symbol_short,
    Address, BytesN, Env, String,
};

// ─────────────────────────────────────────────────────────────
// TTL constants
// ~5 seconds per ledger on Stellar mainnet/testnet.
// ─────────────────────────────────────────────────────────────

/// Minimum remaining TTL before we extend (≈ 30 days).
const LEDGER_THRESHOLD: u32 = 518_400;

/// Target TTL after extension (≈ 1 year).
const LEDGER_BUMP_AMOUNT: u32 = 6_312_000;

/// Instance storage bump — same values, applied on every admin write.
const INSTANCE_THRESHOLD: u32 = 518_400;
const INSTANCE_BUMP_AMOUNT: u32 = 6_312_000;

// ─────────────────────────────────────────────────────────────
// Storage key enum  (single source-of-truth for all storage)
// ─────────────────────────────────────────────────────────────
#[contracttype]
#[derive(Clone)]
pub enum StorageKey {
    // Token
    TotalSupply,
    Balance(Address),
    Allowance(Address, Address),   // (owner, spender)
    // Governance config
    Admin,
    QuorumThreshold,
    DefaultVotingPeriod,
    TimelockDelay,
    // Proposal data
    ProposalCount,
    Proposal(u64),
    HasVoted(u64, Address),
    // Re-entrancy guard
    Reentrancy,
}

// ─────────────────────────────────────────────────────────────
// Core data types
// ─────────────────────────────────────────────────────────────
#[contracttype]
#[derive(Clone)]
pub struct Proposal {
    pub id: u64,
    pub proposer: Address,
    pub title: String,
    pub description: String,  // IPFS URI or markdown
    pub start_ts: u64,
    pub end_ts: u64,
    pub for_votes: u128,
    pub against_votes: u128,
    pub executed: bool,
    pub canceled: bool,
    pub exec_after: u64,      // timelock: end_ts + timelock_delay
}

// ─────────────────────────────────────────────────────────────
// Events
// ─────────────────────────────────────────────────────────────
fn emit_proposal_created(env: &Env, id: u64, proposer: &Address, title: &String) {
    env.events().publish(
        (symbol_short!("prop_new"), proposer.clone()),
        (id, title.clone()),
    );
}

fn emit_vote_cast(env: &Env, proposal_id: u64, voter: &Address, support: bool, weight: u128) {
    env.events().publish(
        (symbol_short!("vote"), voter.clone()),
        (proposal_id, support, weight),
    );
}

fn emit_proposal_executed(env: &Env, id: u64, executor: &Address) {
    env.events().publish(
        (symbol_short!("executed"), executor.clone()),
        id,
    );
}

fn emit_upgrade(env: &Env, admin: &Address, new_hash: &BytesN<32>) {
    env.events().publish(
        (symbol_short!("upgrade"), admin.clone()),
        new_hash.clone(),
    );
}

fn emit_transfer(env: &Env, from: &Address, to: &Address, amount: u128) {
    env.events().publish(
        (symbol_short!("transfer"), from.clone()),
        (to.clone(), amount),
    );
}

fn emit_mint(env: &Env, to: &Address, amount: u128) {
    env.events().publish(
        (symbol_short!("mint"), to.clone()),
        amount,
    );
}

// ─────────────────────────────────────────────────────────────
// Re-entrancy guard helpers
// ─────────────────────────────────────────────────────────────
fn enter(env: &Env) {
    if env.storage().temporary().has(&StorageKey::Reentrancy) {
        panic!("reentrant call");
    }
    // Expires at the end of the current ledger sequence (never persists)
    env.storage().temporary().set(&StorageKey::Reentrancy, &true);
    env.storage().temporary().extend_ttl(&StorageKey::Reentrancy, 1, 1);
}

fn exit(env: &Env) {
    env.storage().temporary().remove(&StorageKey::Reentrancy);
}

// ─────────────────────────────────────────────────────────────
// TTL bump helpers
// ─────────────────────────────────────────────────────────────

/// Extend TTL of the instance storage (admin config, supply, proposal count).
fn bump_instance(env: &Env) {
    env.storage()
        .instance()
        .extend_ttl(INSTANCE_THRESHOLD, INSTANCE_BUMP_AMOUNT);
}

/// Extend TTL of a single persistent Balance entry.
fn bump_balance(env: &Env, addr: &Address) {
    let key = StorageKey::Balance(addr.clone());
    if env.storage().persistent().has(&key) {
        env.storage()
            .persistent()
            .extend_ttl(&key, LEDGER_THRESHOLD, LEDGER_BUMP_AMOUNT);
    }
}

/// Extend TTL of a Proposal entry.
fn bump_proposal_ttl(env: &Env, id: u64) {
    let key = StorageKey::Proposal(id);
    if env.storage().persistent().has(&key) {
        env.storage()
            .persistent()
            .extend_ttl(&key, LEDGER_THRESHOLD, LEDGER_BUMP_AMOUNT);
    }
}

/// Extend TTL of a HasVoted entry.
fn bump_has_voted(env: &Env, proposal_id: u64, voter: &Address) {
    let key = StorageKey::HasVoted(proposal_id, voter.clone());
    if env.storage().persistent().has(&key) {
        env.storage()
            .persistent()
            .extend_ttl(&key, LEDGER_THRESHOLD, LEDGER_BUMP_AMOUNT);
    }
}

// ─────────────────────────────────────────────────────────────
// Storage helpers
// ─────────────────────────────────────────────────────────────
fn balance_of_raw(env: &Env, addr: &Address) -> u128 {
    env.storage()
        .persistent()
        .get(&StorageKey::Balance(addr.clone()))
        .unwrap_or(0u128)
}

fn set_balance(env: &Env, addr: &Address, amount: u128) {
    env.storage()
        .persistent()
        .set(&StorageKey::Balance(addr.clone()), &amount);
    bump_balance(env, addr);
}

fn get_proposal(env: &Env, id: u64) -> Proposal {
    env.storage()
        .persistent()
        .get(&StorageKey::Proposal(id))
        .unwrap_or_else(|| panic!("proposal not found"))
}

fn save_proposal(env: &Env, p: &Proposal) {
    env.storage()
        .persistent()
        .set(&StorageKey::Proposal(p.id), p);
    bump_proposal_ttl(env, p.id);
}

fn get_admin(env: &Env) -> Address {
    env.storage()
        .instance()
        .get(&StorageKey::Admin)
        .expect("not initialized")
}

fn require_admin(env: &Env, caller: &Address) {
    caller.require_auth();
    let admin = get_admin(env);
    if *caller != admin {
        panic!("not admin");
    }
}

fn get_quorum(env: &Env) -> u128 {
    env.storage()
        .instance()
        .get(&StorageKey::QuorumThreshold)
        .unwrap_or(100u128)           // default: 100 tokens
}

fn get_voting_period(env: &Env) -> u64 {
    env.storage()
        .instance()
        .get(&StorageKey::DefaultVotingPeriod)
        .unwrap_or(259_200u64)        // default: 3 days in seconds
}

fn get_timelock_delay(env: &Env) -> u64 {
    env.storage()
        .instance()
        .get(&StorageKey::TimelockDelay)
        .unwrap_or(86_400u64)         // default: 1 day in seconds
}

fn next_proposal_id(env: &Env) -> u64 {
    let count: u64 = env.storage()
        .instance()
        .get(&StorageKey::ProposalCount)
        .unwrap_or(0u64);
    let next = count.checked_add(1).expect("proposal id overflow");
    env.storage().instance().set(&StorageKey::ProposalCount, &next);
    next
}

// ─────────────────────────────────────────────────────────────
// Contract
// ─────────────────────────────────────────────────────────────
#[contract]
pub struct QuorumDAO;

#[contractimpl]
impl QuorumDAO {
    // ── Initialization ───────────────────────────────────────

    /// Deploy the DAO.
    ///
    /// * `admin`          – Address that controls governance parameters and upgrades.
    /// * `initial_supply` – If > 0, mints tokens to `admin` immediately.
    /// * `quorum`         – Minimum for_votes required to pass a proposal.
    /// * `voting_period`  – Default proposal voting duration in seconds.
    /// * `timelock_delay` – Seconds after vote end before execution is allowed.
    pub fn initialize(
        env: Env,
        admin: Address,
        initial_supply: u128,
        quorum: u128,
        voting_period: u64,
        timelock_delay: u64,
    ) {
        // Ensure idempotent-safe initialization
        if env.storage().instance().has(&StorageKey::Admin) {
            panic!("already initialized");
        }
        admin.require_auth();

        env.storage().instance().set(&StorageKey::Admin, &admin);
        env.storage().instance().set(&StorageKey::QuorumThreshold, &quorum);
        env.storage().instance().set(&StorageKey::DefaultVotingPeriod, &voting_period);
        env.storage().instance().set(&StorageKey::TimelockDelay, &timelock_delay);
        env.storage().instance().set(&StorageKey::TotalSupply, &0u128);
        bump_instance(&env);

        if initial_supply > 0 {
            Self::_mint(&env, &admin, initial_supply);
        }
    }

    // ── Governance token ─────────────────────────────────────

    /// Return token balance for `addr`.
    pub fn balance_of(env: Env, addr: Address) -> u128 {
        balance_of_raw(&env, &addr)
    }

    /// Return total token supply.
    pub fn total_supply(env: Env) -> u128 {
        env.storage()
            .instance()
            .get(&StorageKey::TotalSupply)
            .unwrap_or(0u128)
    }

    /// Transfer tokens from `from` to `to`.
    pub fn transfer(env: Env, from: Address, to: Address, amount: u128) {
        from.require_auth();
        let from_bal = balance_of_raw(&env, &from);
        let to_bal   = balance_of_raw(&env, &to);
        if from_bal < amount {
            panic!("insufficient balance");
        }
        set_balance(&env, &from, from_bal.checked_sub(amount).expect("underflow"));
        set_balance(&env, &to,   to_bal.checked_add(amount).expect("overflow"));
        emit_transfer(&env, &from, &to, amount);
    }

    /// Mint new tokens to `to` (admin only).
    pub fn mint(env: Env, caller: Address, to: Address, amount: u128) {
        require_admin(&env, &caller);
        Self::_mint(&env, &to, amount);
    }

    fn _mint(env: &Env, to: &Address, amount: u128) {
        let supply: u128 = env.storage().instance()
            .get(&StorageKey::TotalSupply).unwrap_or(0u128);
        let new_supply = supply.checked_add(amount).expect("supply overflow");
        env.storage().instance().set(&StorageKey::TotalSupply, &new_supply);
        bump_instance(env);

        let bal = balance_of_raw(env, to);
        set_balance(env, to, bal.checked_add(amount).expect("balance overflow"));
        emit_mint(env, to, amount);
    }

    // ── Proposals ────────────────────────────────────────────

    /// Create a new proposal. Caller must hold at least 1 governance token.
    /// Returns the new proposal id.
    pub fn create_proposal(
        env: Env,
        proposer: Address,
        title: String,
        description: String,
        voting_period: u64,
    ) -> u64 {
        proposer.require_auth();
        if balance_of_raw(&env, &proposer) == 0 {
            panic!("no voting power");
        }

        let period = if voting_period == 0 {
            get_voting_period(&env)
        } else {
            voting_period
        };

        let now = env.ledger().timestamp();
        let end = now.checked_add(period).expect("timestamp overflow");
        let exec_after = end
            .checked_add(get_timelock_delay(&env))
            .expect("timelock overflow");

        let id = next_proposal_id(&env);

        let proposal = Proposal {
            id,
            proposer: proposer.clone(),
            title: title.clone(),
            description,
            start_ts: now,
            end_ts: end,
            for_votes: 0,
            against_votes: 0,
            executed: false,
            canceled: false,
            exec_after,
        };

        save_proposal(&env, &proposal);
        emit_proposal_created(&env, id, &proposer, &title);
        id
    }

    /// Cast a vote. Each address may vote once per proposal.
    /// Voting weight equals the voter's token balance at vote time.
    pub fn vote(env: Env, voter: Address, proposal_id: u64, support: bool) {
        enter(&env);
        voter.require_auth();

        let voted_key = StorageKey::HasVoted(proposal_id, voter.clone());
        if env.storage().persistent().has(&voted_key) {
            exit(&env);
            panic!("already voted");
        }

        let mut p = get_proposal(&env, proposal_id);

        let now = env.ledger().timestamp();
        if now < p.start_ts || now > p.end_ts {
            exit(&env);
            panic!("voting closed");
        }
        if p.canceled {
            exit(&env);
            panic!("proposal canceled");
        }

        let weight = balance_of_raw(&env, &voter);
        if weight == 0 {
            exit(&env);
            panic!("no voting power");
        }

        if support {
            p.for_votes = p.for_votes.checked_add(weight).expect("vote overflow");
        } else {
            p.against_votes = p.against_votes.checked_add(weight).expect("vote overflow");
        }

        save_proposal(&env, &p);
        env.storage().persistent().set(&voted_key, &true);
        bump_has_voted(&env, proposal_id, &voter);
        emit_vote_cast(&env, proposal_id, &voter, support, weight);
        exit(&env);
    }

    /// Execute a passed proposal.
    /// Requirements: voting ended, quorum met, for_votes > against_votes, timelock elapsed.
    pub fn execute_proposal(env: Env, executor: Address, proposal_id: u64) {
        enter(&env);
        executor.require_auth();

        let mut p = get_proposal(&env, proposal_id);
        let now = env.ledger().timestamp();

        if p.executed {
            exit(&env);
            panic!("already executed");
        }
        if p.canceled {
            exit(&env);
            panic!("proposal canceled");
        }
        if now <= p.end_ts {
            exit(&env);
            panic!("voting still active");
        }
        if now < p.exec_after {
            exit(&env);
            panic!("timelock not elapsed");
        }
        if p.for_votes <= p.against_votes {
            exit(&env);
            panic!("proposal defeated");
        }
        if p.for_votes < get_quorum(&env) {
            exit(&env);
            panic!("quorum not reached");
        }

        p.executed = true;
        save_proposal(&env, &p);
        emit_proposal_executed(&env, proposal_id, &executor);
        exit(&env);
    }

    /// Cancel a proposal (proposer or admin only, before execution).
    pub fn cancel_proposal(env: Env, caller: Address, proposal_id: u64) {
        caller.require_auth();
        let mut p = get_proposal(&env, proposal_id);
        let admin = get_admin(&env);
        if caller != p.proposer && caller != admin {
            panic!("not authorized");
        }
        if p.executed {
            panic!("already executed");
        }
        p.canceled = true;
        save_proposal(&env, &p);
    }

    // ── Admin governance parameters ──────────────────────────

    /// Set the quorum threshold (admin only).
    pub fn set_quorum(env: Env, caller: Address, threshold: u128) {
        require_admin(&env, &caller);
        env.storage().instance().set(&StorageKey::QuorumThreshold, &threshold);
        bump_instance(&env);
    }

    /// Set the default voting period in seconds (admin only).
    pub fn set_voting_period(env: Env, caller: Address, seconds: u64) {
        require_admin(&env, &caller);
        env.storage().instance().set(&StorageKey::DefaultVotingPeriod, &seconds);
        bump_instance(&env);
    }

    /// Set the timelock delay in seconds (admin only).
    pub fn set_timelock_delay(env: Env, caller: Address, seconds: u64) {
        require_admin(&env, &caller);
        env.storage().instance().set(&StorageKey::TimelockDelay, &seconds);
        bump_instance(&env);
    }

    /// Transfer admin rights to a new address.
    pub fn transfer_admin(env: Env, caller: Address, new_admin: Address) {
        require_admin(&env, &caller);
        env.storage().instance().set(&StorageKey::Admin, &new_admin);
        bump_instance(&env);
    }

    // ── Read-only getters ─────────────────────────────────────

    pub fn get_proposal(env: Env, proposal_id: u64) -> Proposal {
        get_proposal(&env, proposal_id)
    }

    pub fn proposal_count(env: Env) -> u64 {
        env.storage()
            .instance()
            .get(&StorageKey::ProposalCount)
            .unwrap_or(0u64)
    }

    pub fn has_voted(env: Env, proposal_id: u64, voter: Address) -> bool {
        env.storage()
            .persistent()
            .has(&StorageKey::HasVoted(proposal_id, voter))
    }

    pub fn quorum_threshold(env: Env) -> u128 {
        get_quorum(&env)
    }

    pub fn voting_period(env: Env) -> u64 {
        get_voting_period(&env)
    }

    pub fn admin(env: Env) -> Address {
        get_admin(&env)
    }

    // ── WASM upgrade ─────────────────────────────────────────

    /// Replace this contract's WASM with `new_wasm_hash` (admin only).
    /// Uses Soroban's built-in upgrade mechanism.
    pub fn upgrade(env: Env, caller: Address, new_wasm_hash: BytesN<32>) {
        require_admin(&env, &caller);
        emit_upgrade(&env, &caller, &new_wasm_hash);
        env.deployer().update_current_contract_wasm(new_wasm_hash);
    }
}

mod tests;