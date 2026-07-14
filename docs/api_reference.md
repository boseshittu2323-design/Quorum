# API Reference

Complete reference for the `QuorumDAO` Soroban smart contract.

All functions are invoked via `stellar contract invoke --id <CONTRACT_ID> -- <function> [args]`
or through the `soroban.ts` TypeScript wrapper in the frontend.

---

## Initialization

### `initialize`

Deploy and configure the DAO. Can only be called once.

**Signature**
```rust
fn initialize(
    env: Env,
    admin: Address,
    initial_supply: u128,
    quorum: u128,
    voting_period: u64,
    timelock_delay: u64,
)
```

**Parameters**

| Name | Type | Description |
|------|------|-------------|
| `admin` | `Address` | Account with privileged control over governance parameters and upgrades. Must sign the call. |
| `initial_supply` | `u128` | Tokens to mint to `admin` at deploy time. Pass `0` to skip. |
| `quorum` | `u128` | Minimum `for_votes` required to pass a proposal. |
| `voting_period` | `u64` | Default voting duration in seconds used when `create_proposal` passes `0`. |
| `timelock_delay` | `u64` | Seconds between voting end and earliest execution time. |

**Errors**
- Panics with `"already initialized"` if called more than once.

---

## Governance Token

### `balance_of`

```rust
fn balance_of(env: Env, addr: Address) -> u128
```

Returns the QRM token balance of `addr`. Returns `0` for unknown addresses.

---

### `total_supply`

```rust
fn total_supply(env: Env) -> u128
```

Returns the total token supply across all holders.

---

### `transfer`

```rust
fn transfer(env: Env, from: Address, to: Address, amount: u128)
```

Transfer `amount` tokens from `from` to `to`. `from` must sign.

**Errors**
- `"insufficient balance"` – `from` holds fewer than `amount` tokens.

**Events**
- `(symbol!("transfer"), from)` → `(to, amount)`

---

### `mint`

```rust
fn mint(env: Env, caller: Address, to: Address, amount: u128)
```

Mint `amount` new tokens to `to`. Admin only.

**Errors**
- `"not admin"` – caller is not the current admin.

**Events**
- `(symbol!("mint"), to)` → `amount`

---

## Proposals

### `create_proposal`

```rust
fn create_proposal(
    env: Env,
    proposer: Address,
    title: String,
    description: String,
    voting_period: u64,
) -> u64
```

Create a new proposal. Returns the new proposal ID (1-indexed, incrementing).

**Parameters**

| Name | Type | Description |
|------|------|-------------|
| `proposer` | `Address` | Must sign. Must hold ≥ 1 QRM token. |
| `title` | `String` | Short human-readable title (≤ 120 chars recommended). |
| `description` | `String` | Markdown text or IPFS URI (`ipfs://Qm...`). |
| `voting_period` | `u64` | Voting duration in seconds. Pass `0` to use the contract default. |

**Errors**
- `"no voting power"` – proposer holds 0 tokens.

**Events**
- `(symbol!("prop_new"), proposer)` → `(id, title)`

---

### `vote`

```rust
fn vote(env: Env, voter: Address, proposal_id: u64, support: bool)
```

Cast a vote. Weight equals the voter's token balance at the moment of the call.

**Parameters**

| Name | Type | Description |
|------|------|-------------|
| `voter` | `Address` | Must sign. Must hold ≥ 1 token. |
| `proposal_id` | `u64` | Target proposal. |
| `support` | `bool` | `true` = vote for, `false` = vote against. |

**Errors**
- `"already voted"` – this address already cast a vote on this proposal.
- `"voting closed"` – `now < start_ts` or `now > end_ts`.
- `"proposal canceled"` – proposal was canceled before this call.
- `"no voting power"` – voter holds 0 tokens.

**Events**
- `(symbol!("vote"), voter)` → `(proposal_id, support, weight)`

---

### `execute_proposal`

```rust
fn execute_proposal(env: Env, executor: Address, proposal_id: u64)
```

Execute a passed proposal. Any signed address may call this once all conditions are met.

**Conditions checked in order**

1. Proposal is not already executed.
2. Proposal is not canceled.
3. `now > end_ts` (voting period has ended).
4. `now >= exec_after` (timelock has elapsed).
5. `for_votes > against_votes` (majority).
6. `for_votes >= quorum_threshold` (quorum met).

**Errors**
- `"already executed"`
- `"proposal canceled"`
- `"voting still active"`
- `"timelock not elapsed"`
- `"proposal defeated"`
- `"quorum not reached"`

**Events**
- `(symbol!("executed"), executor)` → `proposal_id`

---

### `cancel_proposal`

```rust
fn cancel_proposal(env: Env, caller: Address, proposal_id: u64)
```

Cancel a proposal before it is executed. Caller must be the proposer or admin.

**Errors**
- `"not authorized"` – caller is neither proposer nor admin.
- `"already executed"` – cannot cancel an executed proposal.

---

### `get_proposal`

```rust
fn get_proposal(env: Env, proposal_id: u64) -> Proposal
```

Fetch the full `Proposal` struct for `proposal_id`.

**Proposal struct**

```rust
pub struct Proposal {
    pub id: u64,
    pub proposer: Address,
    pub title: String,
    pub description: String,
    pub start_ts: u64,       // Unix timestamp
    pub end_ts: u64,         // Unix timestamp
    pub for_votes: u128,
    pub against_votes: u128,
    pub executed: bool,
    pub canceled: bool,
    pub exec_after: u64,     // end_ts + timelock_delay
}
```

**Errors**
- `"proposal not found"` – no proposal with that ID exists.

---

### `proposal_count`

```rust
fn proposal_count(env: Env) -> u64
```

Returns the total number of proposals created (IDs run from `1` to `proposal_count`).

---

### `has_voted`

```rust
fn has_voted(env: Env, proposal_id: u64, voter: Address) -> bool
```

Returns `true` if `voter` has already cast a vote on `proposal_id`.

---

## Admin Functions

All admin functions require the caller to sign **and** be the current admin address.

### `set_quorum`

```rust
fn set_quorum(env: Env, caller: Address, threshold: u128)
```

Update the minimum `for_votes` required to pass future proposals.  
Does **not** retroactively affect in-progress proposals.

---

### `set_voting_period`

```rust
fn set_voting_period(env: Env, caller: Address, seconds: u64)
```

Update the default voting period used when `create_proposal` passes `voting_period = 0`.

---

### `set_timelock_delay`

```rust
fn set_timelock_delay(env: Env, caller: Address, seconds: u64)
```

Update the timelock delay applied to newly created proposals.

---

### `transfer_admin`

```rust
fn transfer_admin(env: Env, caller: Address, new_admin: Address)
```

Transfer admin rights to `new_admin`. Effective immediately.

---

### `upgrade`

```rust
fn upgrade(env: Env, caller: Address, new_wasm_hash: BytesN<32>)
```

Replace the contract WASM with the one identified by `new_wasm_hash`.  
The new WASM must already be uploaded to the ledger via `stellar contract install`.

**Events**
- `(symbol!("upgrade"), caller)` → `new_wasm_hash`

---

## Read-only Getters

### `admin`

```rust
fn admin(env: Env) -> Address
```

Returns the current admin address.

---

### `quorum_threshold`

```rust
fn quorum_threshold(env: Env) -> u128
```

Returns the current quorum threshold.

---

### `voting_period`

```rust
fn voting_period(env: Env) -> u64
```

Returns the current default voting period in seconds.

---

## Events Reference

| Topic | Data | Emitted by |
|-------|------|------------|
| `(prop_new, proposer)` | `(id: u64, title: String)` | `create_proposal` |
| `(vote, voter)` | `(proposal_id: u64, support: bool, weight: u128)` | `vote` |
| `(executed, executor)` | `proposal_id: u64` | `execute_proposal` |
| `(upgrade, admin)` | `new_wasm_hash: BytesN<32>` | `upgrade` |
| `(transfer, from)` | `(to: Address, amount: u128)` | `transfer` |
| `(mint, to)` | `amount: u128` | `mint` |

---

## Error Reference

| Message | Function | Cause |
|---------|----------|-------|
| `"already initialized"` | `initialize` | Called more than once |
| `"not admin"` | mint, set_*, upgrade, transfer_admin | Caller ≠ admin |
| `"insufficient balance"` | `transfer` | From balance < amount |
| `"no voting power"` | `create_proposal`, `vote` | Caller holds 0 tokens |
| `"proposal not found"` | `get_proposal`, `vote`, `execute_proposal` | Invalid ID |
| `"already voted"` | `vote` | Duplicate vote from same address |
| `"voting closed"` | `vote` | Outside `[start_ts, end_ts]` window |
| `"proposal canceled"` | `vote`, `execute_proposal` | Proposal was canceled |
| `"voting still active"` | `execute_proposal` | `now <= end_ts` |
| `"timelock not elapsed"` | `execute_proposal` | `now < exec_after` |
| `"proposal defeated"` | `execute_proposal` | `for_votes <= against_votes` |
| `"quorum not reached"` | `execute_proposal` | `for_votes < quorum_threshold` |
| `"already executed"` | `execute_proposal`, `cancel_proposal` | Proposal already executed |
| `"not authorized"` | `cancel_proposal` | Caller ≠ proposer and ≠ admin |
| `"reentrant call"` | `vote`, `execute_proposal` | Re-entrancy guard triggered |
