"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { castVote, hasVoted, getWalletPublicKey, walletConnected } from "@/lib/soroban";
import type { Proposal } from "@/lib/soroban";
import { proposalStatus } from "@/lib/soroban";

interface Props {
  proposal: Proposal;
  onVoted?: () => void;
}

export default function VoteButtons({ proposal, onVoted }: Props) {
  const [loading, setLoading] = useState<"for" | "against" | null>(null);
  const [txHash, setTxHash] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [voted, setVoted] = useState(false);

  const status = proposalStatus(proposal);
  const isActive = status === "active";

  async function checkAlreadyVoted(): Promise<boolean> {
    try {
      const connected = await walletConnected();
      if (!connected) return false;
      const pk = await getWalletPublicKey();
      return hasVoted(proposal.id, pk);
    } catch {
      return false;
    }
  }

  async function handleVote(support: boolean) {
    setError(null);
    const side = support ? "for" : "against";
    setLoading(side);
    try {
      const alreadyVoted = await checkAlreadyVoted();
      if (alreadyVoted) {
        setError("You have already voted on this proposal.");
        setVoted(true);
        return;
      }
      const hash = await castVote(proposal.id, support);
      setTxHash(hash);
      setVoted(true);
      onVoted?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Vote failed");
    } finally {
      setLoading(null);
    }
  }

  const totalVotes = Number(proposal.forVotes + proposal.againstVotes);
  const forPct = totalVotes > 0
    ? Math.round((Number(proposal.forVotes) / totalVotes) * 100)
    : 0;
  const againstPct = 100 - forPct;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {/* Vote progress */}
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.8125rem", color: "var(--text-secondary)" }}>
          <span>For  <strong style={{ color: "var(--accent-green)" }}>{forPct}%</strong></span>
          <span>Against  <strong style={{ color: "var(--accent-red)" }}>{againstPct}%</strong></span>
        </div>
        <div className="vote-bar-track">
          <motion.div
            className="vote-bar-fill vote-bar-for"
            initial={{ width: 0 }}
            animate={{ width: `${forPct}%` }}
            transition={{ duration: 0.6, ease: "easeOut" }}
          />
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.75rem", color: "var(--text-muted)" }}>
          <span>{Number(proposal.forVotes).toLocaleString()} QRM</span>
          <span>{Number(proposal.againstVotes).toLocaleString()} QRM</span>
        </div>
      </div>

      {/* Buttons */}
      {isActive && !voted && (
        <div style={{ display: "flex", gap: 10 }}>
          <motion.button
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.98 }}
            className="btn btn-success"
            style={{ flex: 1 }}
            onClick={() => handleVote(true)}
            disabled={loading !== null}
          >
            {loading === "for" ? "Voting…" : "Vote For"}
          </motion.button>
          <motion.button
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.98 }}
            className="btn btn-danger"
            style={{ flex: 1 }}
            onClick={() => handleVote(false)}
            disabled={loading !== null}
          >
            {loading === "against" ? "Voting…" : "Vote Against"}
          </motion.button>
        </div>
      )}

      <AnimatePresence>
        {voted && !error && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            style={{ fontSize: "0.8125rem", color: "var(--accent-green)" }}
          >
            ✓ Vote recorded
            {txHash && (
              <span style={{ color: "var(--text-muted)", marginLeft: 8 }}>
                TX: {txHash.slice(0, 12)}…
              </span>
            )}
          </motion.div>
        )}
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
