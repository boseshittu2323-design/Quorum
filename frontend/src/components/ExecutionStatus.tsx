"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { executeProposal, getWalletPublicKey, walletConnected } from "@/lib/soroban";
import type { Proposal } from "@/lib/soroban";
import { proposalStatus } from "@/lib/soroban";

interface Props {
  proposal: Proposal;
  quorum: bigint;
  onExecuted?: () => void;
}

function formatCountdown(execAfterSecs: bigint): string {
  const nowSecs = BigInt(Math.floor(Date.now() / 1000));
  const diff = execAfterSecs - nowSecs;
  if (diff <= 0n) return "Timelock elapsed";
  const h = Number(diff / 3600n);
  const m = Number((diff % 3600n) / 60n);
  const s = Number(diff % 60n);
  return `${h}h ${m}m ${s}s remaining`;
}

export default function ExecutionStatus({ proposal, quorum, onExecuted }: Props) {
  const [executing, setExecuting] = useState(false);
  const [txHash, setTxHash] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const status = proposalStatus(proposal);
  const nowSecs = BigInt(Math.floor(Date.now() / 1000));
  const timelockElapsed = nowSecs >= proposal.execAfter;
  const quorumMet = proposal.forVotes >= quorum;
  const canExecute =
    status === "passed" && timelockElapsed && !proposal.executed;

  async function handleExecute() {
    setExecuting(true);
    setError(null);
    try {
      const connected = await walletConnected();
      if (!connected) throw new Error("Connect Freighter first");
      await getWalletPublicKey();
      const hash = await executeProposal(proposal.id);
      setTxHash(hash);
      onExecuted?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Execution failed");
    } finally {
      setExecuting(false);
    }
  }

  // Already executed
  if (proposal.executed) {
    return (
      <div className="glass-card" style={{ padding: 16, textAlign: "center" }}>
        <span style={{ color: "var(--text-secondary)", fontSize: "0.875rem" }}>
          ✓ Proposal executed
          {txHash && ` · TX: ${txHash.slice(0, 10)}…`}
        </span>
      </div>
    );
  }

  if (status === "canceled") {
    return (
      <div className="glass-card" style={{ padding: 16, textAlign: "center" }}>
        <span style={{ color: "var(--text-muted)", fontSize: "0.875rem" }}>
          Proposal was canceled
        </span>
      </div>
    );
  }

  if (status === "defeated") {
    return (
      <div className="glass-card" style={{ padding: 16, textAlign: "center" }}>
        <span style={{ color: "var(--accent-red)", fontSize: "0.875rem" }}>
          ✗ Proposal defeated
        </span>
      </div>
    );
  }

  if (status !== "passed") return null;

  return (
    <div className="glass-card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 10 }}>
      <div style={{ fontSize: "0.8125rem", color: "var(--text-secondary)", display: "flex", flexDirection: "column", gap: 4 }}>
        <div>
          Quorum:{" "}
          <strong style={{ color: quorumMet ? "var(--accent-green)" : "var(--accent-red)" }}>
            {quorumMet ? "Met" : "Not met"}
          </strong>{" "}
          ({Number(proposal.forVotes).toLocaleString()} / {Number(quorum).toLocaleString()})
        </div>
        <div>
          Timelock:{" "}
          <strong style={{ color: timelockElapsed ? "var(--accent-green)" : "var(--accent-yellow)" }}>
            {formatCountdown(proposal.execAfter)}
          </strong>
        </div>
      </div>

      {canExecute && (
        <motion.button
          whileHover={{ scale: 1.02 }}
          whileTap={{ scale: 0.98 }}
          className="btn btn-primary"
          onClick={handleExecute}
          disabled={executing}
        >
          {executing ? "Executing…" : "Execute Proposal"}
        </motion.button>
      )}

      <AnimatePresence>
        {error && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            style={{ fontSize: "0.8125rem", color: "var(--accent-red)" }}
          >
            {error}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
