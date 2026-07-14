#!/usr/bin/env bash
# =============================================================================
# deploy_testnet.sh – Build & deploy the Quorum DAO contract to Stellar testnet
#
# Usage:
#   ./scripts/deploy_testnet.sh [OPTIONS]
#
# Options:
#   --network        Network to deploy to (testnet | futurenet | mainnet). Default: testnet
#   --admin          Admin address (Stellar G... address). Required.
#   --supply         Initial token supply to mint to admin.  Default: 1000000
#   --quorum         Quorum threshold (token units).         Default: 100000
#   --voting-period  Default voting period (seconds).        Default: 259200 (3 days)
#   --timelock       Timelock delay (seconds).               Default: 86400  (1 day)
#   --rpc-url        Override Soroban RPC URL.
#   --help           Print this help and exit.
#
# Prerequisites:
#   - Rust toolchain with wasm32-unknown-unknown target
#   - stellar CLI >= 0.9.0  (https://github.com/stellar/stellar-cli)
#   - ADMIN_SECRET_KEY env var set (or pass --secret-key)
# =============================================================================
set -euo pipefail

# ── Defaults ─────────────────────────────────────────────────
NETWORK="${NETWORK:-testnet}"
ADMIN_ADDRESS=""
INITIAL_SUPPLY="1000000"
QUORUM="100000"
VOTING_PERIOD="259200"
TIMELOCK_DELAY="86400"
RPC_URL=""
SECRET_KEY="${ADMIN_SECRET_KEY:-}"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(dirname "$SCRIPT_DIR")"
CONTRACT_DIR="$PROJECT_ROOT/contracts/quorum"
WASM_OUT="$PROJECT_ROOT/target/wasm32-unknown-unknown/release/quorum.wasm"
OPTIMISED_WASM="$PROJECT_ROOT/target/wasm32-unknown-unknown/release/quorum.optimized.wasm"

# ── Colour helpers ────────────────────────────────────────────
RED='\033[0;31m'; GREEN='\033[0;32m'; YELLOW='\033[1;33m'; NC='\033[0m'
info()  { echo -e "${GREEN}[INFO]${NC}  $*"; }
warn()  { echo -e "${YELLOW}[WARN]${NC}  $*"; }
error() { echo -e "${RED}[ERROR]${NC} $*" >&2; exit 1; }

# ── Argument parsing ──────────────────────────────────────────
while [[ $# -gt 0 ]]; do
  case "$1" in
    --network)        NETWORK="$2";        shift 2 ;;
    --admin)          ADMIN_ADDRESS="$2";  shift 2 ;;
    --supply)         INITIAL_SUPPLY="$2"; shift 2 ;;
    --quorum)         QUORUM="$2";         shift 2 ;;
    --voting-period)  VOTING_PERIOD="$2";  shift 2 ;;
    --timelock)       TIMELOCK_DELAY="$2"; shift 2 ;;
    --rpc-url)        RPC_URL="$2";        shift 2 ;;
    --secret-key)     SECRET_KEY="$2";     shift 2 ;;
    --help)
      sed -n '3,30p' "$0"
      exit 0 ;;
    *) error "Unknown option: $1" ;;
  esac
done

# ── Validation ────────────────────────────────────────────────
[[ -z "$ADMIN_ADDRESS" ]] && error "--admin is required"
[[ -z "$SECRET_KEY"    ]] && error "ADMIN_SECRET_KEY env var (or --secret-key) is required"

# ── Network config ────────────────────────────────────────────
case "$NETWORK" in
  testnet)
    DEFAULT_RPC="https://soroban-testnet.stellar.org"
    NETWORK_PASSPHRASE="Test SDF Network ; September 2015"
    ;;
  futurenet)
    DEFAULT_RPC="https://rpc-futurenet.stellar.org"
    NETWORK_PASSPHRASE="Test SDF Future Network ; October 2022"
    ;;
  mainnet)
    DEFAULT_RPC="https://soroban-rpc.stellar.org"
    NETWORK_PASSPHRASE="Public Global Stellar Network ; September 2015"
    warn "Deploying to MAINNET. This will incur real fees."
    ;;
  *) error "Unknown network: $NETWORK" ;;
esac

RPC_URL="${RPC_URL:-$DEFAULT_RPC}"

# ── Check prerequisites ───────────────────────────────────────
command -v stellar  >/dev/null 2>&1 || error "stellar CLI not found. Install from https://github.com/stellar/stellar-cli"
command -v cargo    >/dev/null 2>&1 || error "cargo not found"
command -v wasm-opt >/dev/null 2>&1 || warn  "wasm-opt not found – skipping WASM optimisation (install binaryen)"

info "=== Quorum DAO Deployment ==="
info "Network          : $NETWORK"
info "Admin address    : $ADMIN_ADDRESS"
info "Initial supply   : $INITIAL_SUPPLY"
info "Quorum threshold : $QUORUM"
info "Voting period    : ${VOTING_PERIOD}s"
info "Timelock delay   : ${TIMELOCK_DELAY}s"
echo

# ── Step 1: Build WASM ────────────────────────────────────────
info "Step 1/5 – Building contract WASM..."
cd "$PROJECT_ROOT"
cargo build --manifest-path contracts/quorum/Cargo.toml \
  --target wasm32-unknown-unknown \
  --release \
  -p quorum \
  2>&1 | tail -5

# Optimise with wasm-opt if available
if command -v wasm-opt >/dev/null 2>&1; then
  info "Optimising WASM with wasm-opt -Oz..."
  wasm-opt -Oz "$WASM_OUT" -o "$OPTIMISED_WASM"
  DEPLOY_WASM="$OPTIMISED_WASM"
else
  DEPLOY_WASM="$WASM_OUT"
fi

WASM_SIZE=$(wc -c < "$DEPLOY_WASM")
info "WASM size: ${WASM_SIZE} bytes"

# ── Step 2: Configure stellar identity ───────────────────────
info "Step 2/5 – Configuring deployer identity..."
IDENTITY_NAME="quorum-deployer-$$"
stellar keys add "$IDENTITY_NAME" --secret-key <<< "$SECRET_KEY" 2>/dev/null || true

# ── Step 3: Fund account on testnet/futurenet (Friendbot) ────
if [[ "$NETWORK" == "testnet" || "$NETWORK" == "futurenet" ]]; then
  info "Step 3/5 – Funding admin account via Friendbot..."
  FRIENDBOT_URL="https://friendbot.stellar.org?addr=${ADMIN_ADDRESS}"
  HTTP_STATUS=$(curl -s -o /dev/null -w "%{http_code}" "$FRIENDBOT_URL")
  if [[ "$HTTP_STATUS" == "200" ]]; then
    info "Account funded successfully."
  else
    warn "Friendbot returned HTTP $HTTP_STATUS – account may already be funded."
  fi
else
  info "Step 3/5 – Skipping Friendbot (mainnet)."
fi

# ── Step 4: Upload & deploy contract ─────────────────────────
info "Step 4/5 – Deploying contract..."
DEPLOY_OUTPUT=$(stellar contract deploy \
  --wasm "$DEPLOY_WASM" \
  --source "$IDENTITY_NAME" \
  --rpc-url "$RPC_URL" \
  --network-passphrase "$NETWORK_PASSPHRASE" \
  2>&1)

CONTRACT_ID=$(echo "$DEPLOY_OUTPUT" | grep -E '^C[A-Z0-9]{55}$' | head -1)

if [[ -z "$CONTRACT_ID" ]]; then
  # Try alternate output format
  CONTRACT_ID=$(echo "$DEPLOY_OUTPUT" | grep -oE 'C[A-Z0-9]{55}' | head -1)
fi

[[ -z "$CONTRACT_ID" ]] && {
  error "Failed to extract contract ID from deploy output:\n$DEPLOY_OUTPUT"
}

info "Contract deployed: $CONTRACT_ID"

# ── Step 5: Initialize contract ───────────────────────────────
info "Step 5/5 – Initialising DAO..."
stellar contract invoke \
  --id "$CONTRACT_ID" \
  --source "$IDENTITY_NAME" \
  --rpc-url "$RPC_URL" \
  --network-passphrase "$NETWORK_PASSPHRASE" \
  -- initialize \
    --admin "$ADMIN_ADDRESS" \
    --initial_supply "$INITIAL_SUPPLY" \
    --quorum "$QUORUM" \
    --voting_period "$VOTING_PERIOD" \
    --timelock_delay "$TIMELOCK_DELAY"

# ── Summary ───────────────────────────────────────────────────
DEPLOY_LOG="$SCRIPT_DIR/deploy_$(date +%Y%m%d_%H%M%S).log"
cat > "$DEPLOY_LOG" <<EOF
Quorum DAO Deployment Summary
==============================
Timestamp       : $(date -u +"%Y-%m-%dT%H:%M:%SZ")
Network         : $NETWORK
RPC URL         : $RPC_URL
Contract ID     : $CONTRACT_ID
Admin           : $ADMIN_ADDRESS
Initial supply  : $INITIAL_SUPPLY
Quorum          : $QUORUM
Voting period   : ${VOTING_PERIOD}s
Timelock delay  : ${TIMELOCK_DELAY}s
WASM size       : ${WASM_SIZE} bytes
EOF

echo
info "════════════════════════════════════════"
info "  Deployment successful! 🎉"
info "  Contract ID : $CONTRACT_ID"
info "  Log saved   : $DEPLOY_LOG"
info "════════════════════════════════════════"
echo
info "Next steps:"
info "  Export CONTRACT_ID=$CONTRACT_ID"
info "  Update NEXT_PUBLIC_CONTRACT_ID in frontend/.env.local"
