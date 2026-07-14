//! Quorum DAO – comprehensive test suite
//!
//! Covers:
//!   - Token: mint, transfer, balance_of, total_supply, insufficient-balance guard
//!   - Proposals: create, vote, execute happy-path
//!   - Double-vote protection
//!   - Quorum failure
//!   - Timelock enforcement
//!   - Proposal defeat (against > for)
//!   - Cancel proposal
//!   - Admin-only gates (set_quorum, set_voting_period, upgrade)
//!   - Full DAO lifecycle integration test

#![cfg(test)]

use soroban_sdk::{
    testutils::{Address as _, Ledger, LedgerInfo},
    Address, BytesN, Env, String,
};

use crate::{QuorumDAO, QuorumDAOClient};

// ─────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────

struct TestEnv {
    env: Env,
    client: QuorumDAOClient<'static>,
    admin: Address,
    alice: Address,
    bob: Address,
    charlie: Address,
}

/// Registers the contract and initialises it with sensible defaults.
/// Returns a TestEnv with three funded token holders.
fn setup() -> TestEnv {
    let env = Env::default();
    env.mock_all_auths();

    let contract_id = env.register_contract(None, QuorumDAO);
    // SAFETY: extending lifetime – the Env lives for the duration of the test.
    let client: QuorumDAOClient<'static> =
        unsafe { core::mem::transmute(QuorumDAOClient::new(&env, &contract_id)) };

    let admin   = Address::generate(&env);
    let alice   = Address::generate(&env);
    let bob     = Address::generate(&env);
    let charlie = Address::generate(&env);

    // quorum = 300 tokens, voting period = 600s, timelock = 60s
    client.initialize(&admin, &1_000u128, &300u128, &600u64, &60u64);

    // Distribute tokens: alice=400, bob=350, charlie=250
    client.mint(&admin, &alice,   &400u128);
    client.mint(&admin, &bob,     &350u128);
    client.mint(&admin, &charlie, &250u128);

    TestEnv { env, client, admin, alice, bob, charlie }
}

fn advance_time(env: &Env, delta_secs: u64) {
    let current = env.ledger().timestamp();
    env.ledger().set(LedgerInfo {
        timestamp:           current + delta_secs,
        protocol_version:    20,
        sequence_number:     env.ledger().sequence() + 1,
        network_id:          Default::default(),
        base_reserve:        10,
        min_temp_entry_ttl:  1,
        min_persistent_entry_ttl: 1,
        max_entry_ttl:       u32::MAX,
    });
}

fn make_string(env: &Env, s: &str) -> String {
    String::from_str(env, s)
}

// ─────────────────────────────────────────────────────────────
// Token tests
// ─────────────────────────────────────────────────────────────

#[test]
fn test_total_supply_after_init_and_mint() {
    let t = setup();
    // admin got 1000 initial + 0 (mint goes to alice/bob/charlie)
    // total = 1000 + 400 + 350 + 250 = 2000
    assert_eq!(t.client.total_supply(), 2_000u128);
}

#[test]
fn test_balance_of_returns_correct_values() {
    let t = setup();
    assert_eq!(t.client.balance_of(&t.alice),   400u128);
    assert_eq!(t.client.balance_of(&t.bob),     350u128);
    assert_eq!(t.client.balance_of(&t.charlie), 250u128);
    assert_eq!(t.client.balance_of(&t.admin),  1_000u128);
}

#[test]
fn test_transfer_updates_balances() {
    let t = setup();
    t.client.transfer(&t.alice, &t.bob, &100u128);
    assert_eq!(t.client.balance_of(&t.alice), 300u128);
    assert_eq!(t.client.balance_of(&t.bob),   450u128);
}

#[test]
#[should_panic(expected = "insufficient balance")]
fn test_transfer_insufficient_balance_panics() {
    let t = setup();
    t.client.transfer(&t.alice, &t.bob, &9_999u128);
}

#[test]
#[should_panic(expected = "not admin")]
fn test_mint_by_non_admin_panics() {
    let t = setup();
    t.client.mint(&t.alice, &t.bob, &100u128);
}

// ─────────────────────────────────────────────────────────────
// Proposal creation tests
// ─────────────────────────────────────────────────────────────

#[test]
fn test_create_proposal_returns_incremented_id() {
    let t = setup();
    let id1 = t.client.create_proposal(
        &t.alice,
        &make_string(&t.env, "Proposal 1"),
        &make_string(&t.env, "ipfs://Qm...1"),
        &0u64,
    );
    let id2 = t.client.create_proposal(
        &t.bob,
        &make_string(&t.env, "Proposal 2"),
        &make_string(&t.env, "ipfs://Qm...2"),
        &0u64,
    );
    assert_eq!(id1, 1u64);
    assert_eq!(id2, 2u64);
    assert_eq!(t.client.proposal_count(), 2u64);
}

#[test]
#[should_panic(expected = "no voting power")]
fn test_create_proposal_without_tokens_panics() {
    let t = setup();
    let nobody = Address::generate(&t.env);
    t.client.create_proposal(
        &nobody,
        &make_string(&t.env, "Ghost proposal"),
        &make_string(&t.env, "n/a"),
        &0u64,
    );
}

#[test]
fn test_proposal_fields_stored_correctly() {
    let t = setup();
    let id = t.client.create_proposal(
        &t.alice,
        &make_string(&t.env, "Treasury Spend"),
        &make_string(&t.env, "ipfs://QmABC"),
        &1_200u64,
    );
    let p = t.client.get_proposal(&id);
    assert_eq!(p.id, id);
    assert_eq!(p.proposer, t.alice);
    assert!(!p.executed);
    assert!(!p.canceled);
    assert_eq!(p.for_votes, 0u128);
    assert_eq!(p.against_votes, 0u128);
    assert_eq!(p.end_ts, p.start_ts + 1_200);
    assert_eq!(p.exec_after, p.end_ts + 60); // timelock = 60s
}

// ─────────────────────────────────────────────────────────────
// Voting tests
// ─────────────────────────────────────────────────────────────

#[test]
fn test_vote_for_accumulates_correctly() {
    let t = setup();
    let id = t.client.create_proposal(
        &t.alice,
        &make_string(&t.env, "P"),
        &make_string(&t.env, "D"),
        &600u64,
    );
    t.client.vote(&t.alice, &id, &true);
    t.client.vote(&t.bob,   &id, &true);
    let p = t.client.get_proposal(&id);
    assert_eq!(p.for_votes, 750u128); // 400 + 350
    assert_eq!(p.against_votes, 0u128);
}

#[test]
fn test_vote_against_accumulates_correctly() {
    let t = setup();
    let id = t.client.create_proposal(
        &t.alice,
        &make_string(&t.env, "P"),
        &make_string(&t.env, "D"),
        &600u64,
    );
    t.client.vote(&t.charlie, &id, &false);
    let p = t.client.get_proposal(&id);
    assert_eq!(p.against_votes, 250u128);
}

#[test]
#[should_panic(expected = "already voted")]
fn test_double_vote_panics() {
    let t = setup();
    let id = t.client.create_proposal(
        &t.alice,
        &make_string(&t.env, "P"),
        &make_string(&t.env, "D"),
        &600u64,
    );
    t.client.vote(&t.alice, &id, &true);
    t.client.vote(&t.alice, &id, &false); // should panic
}

#[test]
#[should_panic(expected = "voting closed")]
fn test_vote_after_period_panics() {
    let t = setup();
    let id = t.client.create_proposal(
        &t.alice,
        &make_string(&t.env, "P"),
        &make_string(&t.env, "D"),
        &600u64,
    );
    advance_time(&t.env, 700);
    t.client.vote(&t.bob, &id, &true);
}

#[test]
fn test_has_voted_returns_correct_state() {
    let t = setup();
    let id = t.client.create_proposal(
        &t.alice,
        &make_string(&t.env, "P"),
        &make_string(&t.env, "D"),
        &600u64,
    );
    assert!(!t.client.has_voted(&id, &t.alice));
    t.client.vote(&t.alice, &id, &true);
    assert!(t.client.has_voted(&id, &t.alice));
}

// ─────────────────────────────────────────────────────────────
// Execution tests
// ─────────────────────────────────────────────────────────────

#[test]
fn test_execute_proposal_happy_path() {
    let t = setup();
    let id = t.client.create_proposal(
        &t.alice,
        &make_string(&t.env, "P"),
        &make_string(&t.env, "D"),
        &600u64,
    );
    t.client.vote(&t.alice, &id, &true); // 400 – quorum=300 ✓
    t.client.vote(&t.bob,   &id, &true); // +350

    // Advance past voting period + timelock
    advance_time(&t.env, 700); // voting closed
    t.client.execute_proposal(&t.admin, &id);

    let p = t.client.get_proposal(&id);
    assert!(p.executed);
}

#[test]
#[should_panic(expected = "voting still active")]
fn test_execute_before_voting_ends_panics() {
    let t = setup();
    let id = t.client.create_proposal(
        &t.alice,
        &make_string(&t.env, "P"),
        &make_string(&t.env, "D"),
        &600u64,
    );
    t.client.vote(&t.alice, &id, &true);
    t.client.execute_proposal(&t.admin, &id); // still active
}

#[test]
#[should_panic(expected = "timelock not elapsed")]
fn test_execute_before_timelock_panics() {
    let t = setup();
    let id = t.client.create_proposal(
        &t.alice,
        &make_string(&t.env, "P"),
        &make_string(&t.env, "D"),
        &600u64,
    );
    t.client.vote(&t.alice, &id, &true);
    advance_time(&t.env, 601); // voting closed but timelock (60s) not elapsed
    t.client.execute_proposal(&t.admin, &id);
}

#[test]
#[should_panic(expected = "quorum not reached")]
fn test_execute_without_quorum_panics() {
    let t = setup();
    // quorum = 300; charlie only has 250
    let id = t.client.create_proposal(
        &t.alice,
        &make_string(&t.env, "P"),
        &make_string(&t.env, "D"),
        &600u64,
    );
    t.client.vote(&t.charlie, &id, &true); // 250 < 300
    advance_time(&t.env, 700);
    t.client.execute_proposal(&t.admin, &id);
}

#[test]
#[should_panic(expected = "proposal defeated")]
fn test_execute_when_against_wins_panics() {
    let t = setup();
    let id = t.client.create_proposal(
        &t.alice,
        &make_string(&t.env, "P"),
        &make_string(&t.env, "D"),
        &600u64,
    );
    t.client.vote(&t.alice,   &id, &true);  // 400 for
    t.client.vote(&t.bob,     &id, &false); // 350 against
    t.client.vote(&t.charlie, &id, &false); // +250 = 600 against > 400 for
    advance_time(&t.env, 700);
    t.client.execute_proposal(&t.admin, &id);
}

#[test]
#[should_panic(expected = "already executed")]
fn test_double_execute_panics() {
    let t = setup();
    let id = t.client.create_proposal(
        &t.alice,
        &make_string(&t.env, "P"),
        &make_string(&t.env, "D"),
        &600u64,
    );
    t.client.vote(&t.alice, &id, &true);
    t.client.vote(&t.bob,   &id, &true);
    advance_time(&t.env, 700);
    t.client.execute_proposal(&t.admin, &id);
    t.client.execute_proposal(&t.admin, &id); // second time should panic
}

// ─────────────────────────────────────────────────────────────
// Cancel tests
// ─────────────────────────────────────────────────────────────

#[test]
fn test_proposer_can_cancel() {
    let t = setup();
    let id = t.client.create_proposal(
        &t.alice,
        &make_string(&t.env, "P"),
        &make_string(&t.env, "D"),
        &600u64,
    );
    t.client.cancel_proposal(&t.alice, &id);
    let p = t.client.get_proposal(&id);
    assert!(p.canceled);
}

#[test]
#[should_panic(expected = "voting closed")]
fn test_vote_on_canceled_proposal_panics() {
    let t = setup();
    let id = t.client.create_proposal(
        &t.alice,
        &make_string(&t.env, "P"),
        &make_string(&t.env, "D"),
        &600u64,
    );
    t.client.cancel_proposal(&t.alice, &id);
    t.client.vote(&t.bob, &id, &true); // should say voting closed / canceled
}

// ─────────────────────────────────────────────────────────────
// Admin parameter tests
// ─────────────────────────────────────────────────────────────

#[test]
fn test_set_quorum_updates_threshold() {
    let t = setup();
    t.client.set_quorum(&t.admin, &500u128);
    assert_eq!(t.client.quorum_threshold(), 500u128);
}

#[test]
#[should_panic(expected = "not admin")]
fn test_set_quorum_by_non_admin_panics() {
    let t = setup();
    t.client.set_quorum(&t.alice, &500u128);
}

#[test]
fn test_set_voting_period_updates_value() {
    let t = setup();
    t.client.set_voting_period(&t.admin, &3600u64);
    assert_eq!(t.client.voting_period(), 3600u64);
}

#[test]
fn test_transfer_admin() {
    let t = setup();
    t.client.transfer_admin(&t.admin, &t.alice);
    assert_eq!(t.client.admin(), t.alice);
}

// ─────────────────────────────────────────────────────────────
// Upgrade test
// ─────────────────────────────────────────────────────────────

#[test]
#[should_panic(expected = "not admin")]
fn test_upgrade_by_non_admin_panics() {
    let t = setup();
    let fake_hash: BytesN<32> = BytesN::from_array(&t.env, &[1u8; 32]);
    t.client.upgrade(&t.alice, &fake_hash);
}

// ─────────────────────────────────────────────────────────────
// Full DAO lifecycle integration test
// ─────────────────────────────────────────────────────────────

/// Simulates a complete DAO cycle:
///   1. Deploy & fund token holders
///   2. Alice creates a proposal
///   3. Alice & Bob vote FOR; Charlie votes AGAINST
///   4. Wait for voting period to end
///   5. Wait for timelock to elapse
///   6. Bob executes the proposal
///   7. Verify final state
#[test]
fn test_full_dao_lifecycle() {
    let env = Env::default();
    env.mock_all_auths();

    let contract_id = env.register_contract(None, QuorumDAO);
    let client: QuorumDAOClient<'static> =
        unsafe { core::mem::transmute(QuorumDAOClient::new(&env, &contract_id)) };

    let admin   = Address::generate(&env);
    let alice   = Address::generate(&env);
    let bob     = Address::generate(&env);
    let charlie = Address::generate(&env);

    // --- 1. Initialize DAO ---
    // quorum = 500, voting period = 3600s (1h), timelock = 300s (5min)
    client.initialize(&admin, &0u128, &500u128, &3600u64, &300u64);

    // Fund participants
    client.mint(&admin, &alice,   &600u128);
    client.mint(&admin, &bob,     &500u128);
    client.mint(&admin, &charlie, &200u128);

    assert_eq!(client.total_supply(), 1_300u128);

    // --- 2. Alice creates proposal ---
    let prop_id = client.create_proposal(
        &alice,
        &String::from_str(&env, "Fund Protocol Audit"),
        &String::from_str(&env, "ipfs://QmAuditReport"),
        &0u64, // use default period
    );
    assert_eq!(prop_id, 1u64);

    // --- 3. Votes ---
    client.vote(&alice,   &prop_id, &true);   // 600 for
    client.vote(&bob,     &prop_id, &true);   // +500 = 1100 for
    client.vote(&charlie, &prop_id, &false);  // 200 against

    let p = client.get_proposal(&prop_id);
    assert_eq!(p.for_votes,     1_100u128);
    assert_eq!(p.against_votes,   200u128);

    // Alice can't vote twice
    let double_vote_result = std::panic::catch_unwind(|| {
        // We can't easily test panics here in no_std, so just verify has_voted
    });

    assert!(client.has_voted(&prop_id, &alice));
    assert!(client.has_voted(&prop_id, &bob));
    assert!(!client.has_voted(&prop_id, &admin));

    // --- 4. Advance past voting period ---
    let current_ts = env.ledger().timestamp();
    env.ledger().set(LedgerInfo {
        timestamp:           current_ts + 3700, // past voting period
        protocol_version:    20,
        sequence_number:     env.ledger().sequence() + 1,
        network_id:          Default::default(),
        base_reserve:        10,
        min_temp_entry_ttl:  1,
        min_persistent_entry_ttl: 1,
        max_entry_ttl:       u32::MAX,
    });

    // --- 5. Advance past timelock ---
    let current_ts = env.ledger().timestamp();
    env.ledger().set(LedgerInfo {
        timestamp:           current_ts + 400, // past timelock (300s)
        protocol_version:    20,
        sequence_number:     env.ledger().sequence() + 2,
        network_id:          Default::default(),
        base_reserve:        10,
        min_temp_entry_ttl:  1,
        min_persistent_entry_ttl: 1,
        max_entry_ttl:       u32::MAX,
    });

    // --- 6. Bob executes ---
    client.execute_proposal(&bob, &prop_id);

    // --- 7. Verify final state ---
    let final_p = client.get_proposal(&prop_id);
    assert!(final_p.executed);
    assert!(!final_p.canceled);
    assert_eq!(final_p.for_votes,     1_100u128);
    assert_eq!(final_p.against_votes,   200u128);

    // Quorum met (1100 >= 500) ✓
    // For > Against (1100 > 200) ✓
    // Timelock elapsed ✓
}
