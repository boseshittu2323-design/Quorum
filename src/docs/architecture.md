# Architecture

## Overview

Quorum is a monorepo with three layers:

1. **Smart contract** – Rust/Soroban WASM deployed on the Stellar ledger.
2. **Frontend** – Next.js 15 app that reads contract state and submits signed transactions via Freighter.
3. **Scripts** – Shell-based deployment pipeline for testnet and mainnet.

---

## Smart Contract

### Storage design

All storage keys are a single `StorageKey` enum tagged `#[contracttype]`:

```
StorageKey
├── Instance  (contract-wide config, cheap TTL extension)
│   ├── Admin
│   ├── QuorumThreshold
│   ├── DefaultVotingPeriod
│   ├── TimelockDelay
│   ├── TotalSupply
│   └── ProposalCount
│
├── Persistent  (long-lived, one entry per address/proposal)
│   ├── Balance(Address)
│   ├── Proposal(u64)
│   └── HasVoted(u64, Address)
│
└── Temporary  (ephemeral, expires end of transaction)
    └── Reentrancy
```

This gives compile-time safety (no raw string keys), explicit auditability, and correct TTL management per data tier.

### Token design

The governance token is ERC-20-style and embedded in the same contract:

- `total_supply`, `balance_of`, `transfer` – fully on-chain.
- `mint(caller, to, amount)` – admin-only.
- Voting weight is the **live balance at vote time** (not snapshotted). A future upgrade can add checkpointing.

### Proposal lifecycle

```
  ┌──────────┐
  │ Created  │  start_ts set, end_ts = start + voting_period
  └────┬─────┘
       │  now in [start_ts, end_ts]
       ▼
  ┌──────────┐  ← votes accumulate
  │  Active  │
  └────┬─────┘
       │  now > end_ts
       ├── for > against AND for >= quorum ──▶ Passed
       │                                          │  now >= exec_after
       │                                          ▼
       │                                      Executed  (terminal)
       │
       └── otherwise ──▶ Defeated  (terminal)

  Canceled (terminal) – proposer or admin may cancel at any pre-execution point
```

### Re-entrancy guard

A `StorageKey::Reentrancy` key is written to **temporary** storage at entry and removed at exit of every mutable call. Temporary storage auto-expires at end of the transaction, so no cleanup is needed on success or panic.

### Upgrade mechanism

```rust
env.deployer().update_current_contract_wasm(new_wasm_hash);
```

1. New WASM is uploaded to the ledger first (`stellar contract install`).
2. Admin calls `upgrade(new_wasm_hash)`.
3. Contract WASM pointer is updated atomically; address and storage are unchanged.
4. An `upgrade` event is emitted before the call so indexers capture it.

---

## Frontend

### Technology choices

| Choice | Rationale |
|--------|-----------|
| Next.js 15 App Router | Server components for metadata/SEO; client components for wallet |
| `@stellar/stellar-sdk` 12.x | Official Soroban RPC + transaction building |
| `@stellar/freighter-api` 2.x | Official browser wallet signing |
| Framer Motion | Declarative animation without layout thrash |
| CSS variables only | Zero runtime overhead, no Tailwind dependency |

### Transaction flow

```
User clicks "Vote For"
        │
        ▼
VoteButtons.tsx  →  soroban.ts::castVote(id, true)
        │
        ├─ 1. getWalletPublicKey()     ← Freighter
        ├─ 2. server.getAccount(pk)    ← Soroban RPC
        ├─ 3. TransactionBuilder + contract.call("vote", ...)
        ├─ 4. server.simulateTransaction()   ← get footprint
        ├─ 5. assembleTransaction()          ← inject auth
        ├─ 6. signTransaction(xdr)           ← Freighter signs
        ├─ 7. server.sendTransaction()       ← broadcast
        └─ 8. poll getTransaction()          ← wait finality
                │
                ▼
          Returns txHash → component shows confirmation
```

### Page structure

```
/                 → redirect /dao
/dao              → ProposalList + TokenBalance
/dao/create       → ProposalForm
/dao/[id]         → detail + VoteButtons + ExecutionStatus
```

---

## Security considerations

| Risk | Mitigation |
|------|------------|
| Re-entrancy | Temporary storage flag |
| Integer overflow | `checked_add` / `checked_sub` everywhere |
| Unauthorised admin actions | `require_auth()` + address equality |
| Double voting | `HasVoted(proposal_id, addr)` persistent flag |
| Premature execution | `now > end_ts` + `now >= exec_after` guards |
| Re-initialisation | `has(&Admin)` check at start of `initialize` |
| Unprivileged WASM upgrade | Admin-only gate |

### Known limitations

- **Live balance voting weight** – tokens are not snapshotted. Borrow-and-vote attacks are possible on high-liquidity tokens. Mitigation: add checkpoint storage in a future upgrade.
- **Single admin** – use a Stellar multisig account at the admin address for M-of-N governance.
- **No execution payload** – `execute_proposal` marks a flag but does not dispatch a cross-contract call. Add a `(contract, method, args)` field to `Proposal` in a future upgrade.
