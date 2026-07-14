# Quorum DAO

**Token-based DAO governance on Stellar Soroban.** Create proposals, vote with governance tokens, and execute on-chain decisions — all secured by a Rust smart contract on the Soroban VM.

[![CI](https://github.com/your-org/quorum/actions/workflows/ci.yml/badge.svg)](https://github.com/your-org/quorum/actions)

---

## Architecture

```
┌──────────────────────────────────────────────────────────────┐
│                        User's Browser                        │
│                                                              │
│   ┌─────────────────┐     ┌──────────────────────────────┐  │
│   │  Next.js 15 App  │────▶│  Freighter Wallet Extension  │  │
│   │  (TypeScript)    │◀────│  (signs XDR transactions)    │  │
│   └────────┬─────────┘     └──────────────────────────────┘  │
│            │  @stellar/stellar-sdk                           │
└────────────┼─────────────────────────────────────────────────┘
             │ HTTPS / JSON-RPC
             ▼
┌──────────────────────────┐
│  Soroban RPC Server       │  soroban-testnet.stellar.org
└────────────┬─────────────┘
             │
             ▼
┌──────────────────────────────────────────────────────────────┐
│               Stellar Ledger (Testnet / Mainnet)              │
│                                                              │
│  ┌──────────────────────────────────────────────────────┐   │
│  │           QuorumDAO Contract  (Rust / Soroban)        │   │
│  │                                                      │   │
│  │  Governance Token    Proposal Lifecycle               │   │
│  │  ─────────────────   ──────────────────               │   │
│  │  balance_of          create_proposal                  │   │
│  │  transfer            vote                             │   │
│  │  total_supply        execute_proposal                 │   │
│  │  mint (admin)        cancel_proposal                  │   │
│  │                                                      │   │
│  │  Admin Controls      Events                           │   │
│  │  ───────────────     ──────                           │   │
│  │  set_quorum          prop_new / vote                  │   │
│  │  set_voting_period   executed / upgrade               │   │
│  │  upgrade WASM        mint / transfer                  │   │
│  └──────────────────────────────────────────────────────┘   │
└──────────────────────────────────────────────────────────────┘
```

---

## Quick Start

### Prerequisites

| Tool | Version | Install |
|------|---------|---------|
| Rust | stable | `curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs \| sh` |
| wasm32 target | – | `rustup target add wasm32-unknown-unknown` |
| stellar CLI | ≥ 0.9.4 | [stellar-cli releases](https://github.com/stellar/stellar-cli/releases) |
| Node.js | ≥ 20 | [nodejs.org](https://nodejs.org) |
| Freighter | browser ext | [freighter.app](https://freighter.app) |

### 1. Build and test the contract

```bash
git clone https://github.com/your-org/quorum.git
cd quorum

# Run full test suite
cargo test --manifest-path src/contracts/quorum/Cargo.toml --all-features

# Build WASM
cargo build \
  --manifest-path src/contracts/quorum/Cargo.toml \
  --target wasm32-unknown-unknown \
  --release
```

### 2. Deploy to testnet

```bash
export ADMIN_SECRET_KEY="S..."
export ADMIN_ADDRESS="G..."

chmod +x src/scripts/deploy_testnet.sh
./src/scripts/deploy_testnet.sh \
  --admin "$ADMIN_ADDRESS" \
  --supply 1000000 \
  --quorum 100000 \
  --voting-period 259200 \
  --timelock 86400
```

The script prints the deployed `CONTRACT_ID`. Copy it for the next step.

### 3. Run the frontend

```bash
cd src/frontend
cp .env.example .env.local
# Set NEXT_PUBLIC_CONTRACT_ID in .env.local

npm install
npm run dev
# Open http://localhost:3000
```

---

## Repository Layout

```
quorum/
├── src/
│   ├── contracts/quorum/src/
│   │   ├── lib.rs          ← Smart contract (token + proposals + voting + upgrade)
│   │   └── tests.rs        ← Unit & integration tests (27 test cases)
│   ├── frontend/src/
│   │   ├── app/
│   │   │   ├── dao/           ← Proposal list
│   │   │   │   ├── [id]/      ← Detail + vote + execute
│   │   │   │   └── create/    ← New proposal form
│   │   ├── components/        ← Navbar, TokenBalance, ProposalList, ProposalCard,
│   │   │                         ProposalForm, VoteButtons, ExecutionStatus
│   │   ├── lib/soroban.ts     ← Contract interaction layer
│   │   └── styles/globals.css ← Glass-morphic design system
│   ├── scripts/deploy_testnet.sh
│   └── docs/
│       ├── architecture.md
│       └── api_reference.md
├── Cargo.toml              ← Workspace root
├── README.md
└── .github/workflows/ci.yml
```

---

## Governance Flow

```
Mint tokens to participants  (admin)
           │
           ▼
Create Proposal  (any token holder)
  title + description + voting_period
           │
           ▼
Voting Period  (all token holders)
  vote(id, true|false)
  weight = token balance at vote time
           │
      ┌────┴────┐
      │         │
  for > against  otherwise
  quorum met
      │         │
      ▼         ▼
   Passed    Defeated
      │
      ▼
Timelock elapses  (default 1 day)
      │
      ▼
Execute  (any address may call)
```

---

## CI / CD

| Job | Runs on | Steps |
|-----|---------|-------|
| `contract` | push / PR | fmt check → clippy -D warnings → tests → build WASM |
| `frontend` | push / PR | type-check → lint → build |
| `deploy-testnet` | `workflow_dispatch` | install stellar CLI → build → deploy → init |

Secrets required for deployment: `ADMIN_SECRET_KEY`, `ADMIN_ADDRESS`.

---

## Security Notes

- Re-entrancy guard via temporary storage flag
- All arithmetic uses `checked_add` / `checked_sub`
- Admin gate on all privileged functions (`require_auth` + address check)
- Canonical Soroban WASM upgrade pattern
- No re-initialisation possible after first `initialize` call

---

## Docs

- [Architecture](docs/architecture.md)
- [API Reference](docs/api_reference.md)

---

## License

MIT
