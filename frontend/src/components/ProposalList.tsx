"use client";

import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { fetchProposals } from "@/lib/soroban";
import type { Proposal } from "@/lib/soroban";
import ProposalCard from "./ProposalCard";

export default function ProposalList() {
  const [proposals, setProposals] = useState<Proposal[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const data = await fetchProposals();
        if (!cancelled) setProposals(data.reverse()); // newest first
      } catch (e) {
        if (!cancelled)
          setError(e instanceof Error ? e.message : "Failed to load proposals");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, []);

  if (loading) {
    return (
      <div
        style={{ display: "flex", flexDirection: "column", gap: 16, marginTop: 24 }}
      >
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            className="skeleton glass-card"
            style={{ height: 130, animationDelay: `${i * 0.15}s` }}
          />
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        className="glass-card"
        style={{ padding: 32, textAlign: "center", marginTop: 24 }}
      >
        <p style={{ color: "var(--accent-red)", marginBottom: 8 }}>
          Could not load proposals
        </p>
        <p style={{ color: "var(--text-muted)", fontSize: "0.875rem" }}>
          {error}
        </p>
      </motion.div>
    );
  }

  if (proposals.length === 0) {
    return (
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        className="glass-card"
        style={{ padding: 48, textAlign: "center", marginTop: 24 }}
      >
        <div style={{ fontSize: "2rem", marginBottom: 12 }}>🗳️</div>
        <p
          style={{
            color: "var(--text-secondary)",
            fontSize: "1rem",
            fontWeight: 500,
          }}
        >
          No proposals yet
        </p>
        <p
          style={{
            color: "var(--text-muted)",
            fontSize: "0.875rem",
            marginTop: 4,
          }}
        >
          Be the first to create one.
        </p>
      </motion.div>
    );
  }

  return (
    <div
      style={{ display: "flex", flexDirection: "column", gap: 16, marginTop: 24 }}
    >
      {proposals.map((p, i) => (
        <ProposalCard key={String(p.id)} proposal={p} index={i} />
      ))}
    </div>
  );
}
