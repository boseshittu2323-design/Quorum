/**
 * soroban.ts – Quorum DAO contract interaction layer
 *
 * Wraps @stellar/stellar-sdk contract calls and Freighter signing.
 * All public functions are typed and return serialisable plain objects.
 */

import {
  Contract,
  Networks,
  SorobanRpc,
  TransactionBuilder,
  xdr,
  nativeToScVal,
  scValToNative,
  Address,
  BASE_FEE,
} from "@stellar/stellar-sdk";
import {
  isConnected,
  getPublicKey,
  signTransaction,
} from "@stellar/freighter-api";

// ─── Environment config ────────────────────────────────────────────────────
const CONTRACT_ID =
  process.env.NEXT_PUBLIC_CONTRACT_ID ??
  "CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD2KM";

const RPC_URL =
  process.env.NEXT_PUBLIC_RPC_URL ?? "https://soroban-testnet.stellar.org";

const NETWORK = process.env.NEXT_PUBLIC_NETWORK ?? "testnet";

const NETWORK_PASSPHRASE =
  process.env.NEXT_PUBLIC_NETWORK_PASSPHRASE ??
  Networks.TESTNET;

// ─── Public types ──────────────────────────────────────────────────────────
export interface Proposal {
  id: bigint;
  proposer: string;
  title: string;
  description: string;
  startTs: bigint;
  endTs: bigint;
  forVotes: bigint;
  againstVotes: bigint;
  executed: boolean;
  canceled: boolean;
  execAfter: bigint;
}

export type ProposalStatus =
  | "active"
  | "passed"
  | "defeated"
  | "executed"
  | "canceled"
  | "pending";

export function proposalStatus(p: Proposal): ProposalStatus {
  const now = BigInt(Math.floor(Date.now() / 1000));
  if (p.canceled) return "canceled";
  if (p.executed) return "executed";
  if (now < p.startTs) return "pending";
  if (now <= p.endTs) return "active";
  if (p.forVotes <= p.againstVotes) return "defeated";
  return "passed";
}

// ─── RPC helpers ──────────────────────────────────────────────────────────
function getServer(): SorobanRpc.Server {
  return new SorobanRpc.Server(RPC_URL, { allowHttp: false });
}

function getContract(): Contract {
  return new Contract(CONTRACT_ID);
}

/**
 * Build, simulate, sign with Freighter, and submit a transaction.
 * Returns the transaction hash on success.
 */
async function invokeContract(
  method: string,
  args: xdr.ScVal[],
  publicKey: string
): Promise<string> {
  const server = getServer();
  const contract = getContract();

  // Fetch source account
  const account = await server.getAccount(publicKey);

  // Build transaction
  const tx = new TransactionBuilder(account, {
    fee: BASE_FEE,
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addOperation(contract.call(method, ...args))
    .setTimeout(30)
    .build();

  // Simulate to get the footprint
  const simResult = await server.simulateTransaction(tx);
  if (SorobanRpc.Api.isSimulationError(simResult)) {
    throw new Error(`Simulation failed: ${simResult.error}`);
  }

  const preparedTx = SorobanRpc.assembleTransaction(tx, simResult).build();

  // Sign with Freighter
  const signed = await signTransaction(preparedTx.toXDR(), {
    network: NETWORK,
    networkPassphrase: NETWORK_PASSPHRASE,
    accountToSign: publicKey,
  });

  // Submit
  const submitResult = await server.sendTransaction(
    TransactionBuilder.fromXDR(signed, NETWORK_PASSPHRASE)
  );

  if (submitResult.status === "ERROR") {
    throw new Error(`Submit error: ${submitResult.errorResult?.toXDR()}`);
  }

  // Poll for finality
  let getResult = await server.getTransaction(submitResult.hash);
  let retries = 0;
  while (
    getResult.status === SorobanRpc.Api.GetTransactionStatus.NOT_FOUND &&
    retries < 20
  ) {
    await new Promise((r) => setTimeout(r, 1000));
    getResult = await server.getTransaction(submitResult.hash);
    retries++;
  }

  if (getResult.status !== SorobanRpc.Api.GetTransactionStatus.SUCCESS) {
    throw new Error(`Transaction failed with status: ${getResult.status}`);
  }

  return submitResult.hash;
}

/**
 * Call a read-only contract method (simulation only, no signing).
 */
async function queryContract(
  method: string,
  args: xdr.ScVal[]
): Promise<xdr.ScVal> {
  const server = getServer();
  const contract = getContract();

  const account = await server.getAccount(
    "GAAZI4TCR3TY5OJHCTJC2A4QSY6CJWJH5IAJTGKIN2ER7LBNVKOCCWN" // read-only burner
  );

  const tx = new TransactionBuilder(account, {
    fee: BASE_FEE,
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addOperation(contract.call(method, ...args))
    .setTimeout(30)
    .build();

  const simResult = await server.simulateTransaction(tx);
  if (SorobanRpc.Api.isSimulationError(simResult)) {
    throw new Error(`Query simulation failed: ${simResult.error}`);
  }

  if (!simResult.result) {
    throw new Error("No result from simulation");
  }

  return simResult.result.retval;
}

// ─── Freighter helpers ─────────────────────────────────────────────────────
export async function walletConnected(): Promise<boolean> {
  return isConnected();
}

export async function getWalletPublicKey(): Promise<string> {
  const connected = await isConnected();
  if (!connected) throw new Error("Freighter not connected");
  return getPublicKey();
}

// ─── Token ─────────────────────────────────────────────────────────────────
export async function fetchBalance(address: string): Promise<bigint> {
  const result = await queryContract("balance_of", [
    new Address(address).toScVal(),
  ]);
  return scValToNative(result) as bigint;
}

export async function fetchTotalSupply(): Promise<bigint> {
  const result = await queryContract("total_supply", []);
  return scValToNative(result) as bigint;
}

// ─── Proposals ─────────────────────────────────────────────────────────────

function scValToProposal(raw: xdr.ScVal): Proposal {
  const native = scValToNative(raw) as Record<string, unknown>;
  return {
    id: BigInt(native.id as string | number),
    proposer: native.proposer as string,
    title: native.title as string,
    description: native.description as string,
    startTs: BigInt(native.start_ts as string | number),
    endTs: BigInt(native.end_ts as string | number),
    forVotes: BigInt(native.for_votes as string | number),
    againstVotes: BigInt(native.against_votes as string | number),
    executed: native.executed as boolean,
    canceled: native.canceled as boolean,
    execAfter: BigInt(native.exec_after as string | number),
  };
}

export async function fetchProposalCount(): Promise<bigint> {
  const result = await queryContract("proposal_count", []);
  return scValToNative(result) as bigint;
}

export async function fetchProposal(id: bigint): Promise<Proposal> {
  const result = await queryContract("get_proposal", [
    nativeToScVal(id, { type: "u64" }),
  ]);
  return scValToProposal(result);
}

/**
 * Fetch all proposals by iterating from 1..count.
 * Falls back to empty array if count call fails (contract not yet initialised).
 */
export async function fetchProposals(): Promise<Proposal[]> {
  let count: bigint;
  try {
    count = await fetchProposalCount();
  } catch {
    return [];
  }

  const ids = Array.from({ length: Number(count) }, (_, i) => BigInt(i + 1));
  const proposals = await Promise.all(ids.map(fetchProposal));
  return proposals;
}

// ─── Governance actions ─────────────────────────────────────────────────────
export async function createProposal(
  title: string,
  description: string,
  votingPeriodSeconds: number
): Promise<string> {
  const publicKey = await getWalletPublicKey();
  return invokeContract("create_proposal", [
    new Address(publicKey).toScVal(),
    nativeToScVal(title, { type: "string" }),
    nativeToScVal(description, { type: "string" }),
    nativeToScVal(votingPeriodSeconds, { type: "u64" }),
  ], publicKey);
}

export async function castVote(
  proposalId: bigint,
  support: boolean
): Promise<string> {
  const publicKey = await getWalletPublicKey();
  return invokeContract("vote", [
    new Address(publicKey).toScVal(),
    nativeToScVal(proposalId, { type: "u64" }),
    nativeToScVal(support, { type: "bool" }),
  ], publicKey);
}

export async function executeProposal(proposalId: bigint): Promise<string> {
  const publicKey = await getWalletPublicKey();
  return invokeContract("execute_proposal", [
    new Address(publicKey).toScVal(),
    nativeToScVal(proposalId, { type: "u64" }),
  ], publicKey);
}

export async function hasVoted(
  proposalId: bigint,
  voter: string
): Promise<boolean> {
  const result = await queryContract("has_voted", [
    nativeToScVal(proposalId, { type: "u64" }),
    new Address(voter).toScVal(),
  ]);
  return scValToNative(result) as boolean;
}

export async function fetchQuorumThreshold(): Promise<bigint> {
  const result = await queryContract("quorum_threshold", []);
  return scValToNative(result) as bigint;
}
