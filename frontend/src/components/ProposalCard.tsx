"use client";

import { motion } from "framer-motion";
import Link from "next/link";
import type { Proposal } from "@/lib/soroban";
import { proposalStatus } from "@/lib/soroban";

function shortAddr(addr: string) {
  return `${addr.slice(0, 6)}…${addr.slice(-4)}`;
}

function formatDate(ts: bigint): string {
  return new Date(Number(ts) * 1000).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function StatusBadge({ status }: { status: ReturnType<typeof proposalStatus> }) {
  return (
    <span className={`badge badge-${status}`}>
      {status.charAt(0).toUpperCase() + status.slice(1)}
    </span>
  );
}

interface Props {
  proposal: Proposal;
  index: number;
}

export default function ProposalCard({ proposal, index }: Props) {
  const status = proposalStatus(proposal);
  const totalVotes = Number(proposal.forVotes + proposal.againstVotes);
  const forPct =
    totalVotes > 0
      ? Math.round((Number(proposal.forVotes) / totalVotes) * 100)
      : 0;

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, delay: index * 0.05 }}
      whileHover={{ y: -2 }}
    >
      <Link href={`/dao/${proposal.id}`} style={{ display: "block" }}>
        <div
          className="glass-card"
          style={{ padding: 24, display: "flex", flexDirection: "column", gap: 14 }}
        >
          {/* Header */}
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "flex-start",
              gap: 12,
            }}
          >
            <div>
              <div
                style={{
                  fontSize: "0.7rem",
                  color: "var(--text-muted)",
                  marginBottom: 4,
                  letterSpacing: "0.06em",
                  textTransform: "uppercase",
                }}
              >
                #{Number(proposal.id)}
              </div>
              <h3
                style={{
                  fontSize: "1rem",
                  fontWeight: 600,
                  color: "var(--text-primary)",
                  lineHeight: 1.3,
                }}
              >
                {proposal.title}
              </h3>
            </div>
            <StatusBadge status={status} />
          </div>

          {/* Meta */}
          <div
            style={{
              display: "flex",
              gap: 16,
              fontSize: "0.75rem",
              color: "var(--text-muted)",
            }}
          >
            <span>By {shortAddr(proposal.proposer)}</span>
            <span>·</span>
            <span>
              {status === "active"
                ? `Ends ${formatDate(proposal.endTs)}`
                : `Ended ${formatDate(proposal.endTs)}`}
            </span>
          </div>

          {/* Vote bar */}
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                fontSize: "0.75rem",
                color: "var(--text-secondary)",
              }}
            >
              <span>
                For{" "}
                <span style={{ color: "var(--accent-green)", fontWeight: 600 }}>
                  {forPct}%
                </span>
              </span>
              <span>
                {Number(proposal.forVotes + proposal.againstVotes).toLocaleString()} total votes
              </span>
            </div>
            <div className="vote-bar-track">
              <motion.div
                className="vote-bar-fill vote-bar-for"
                initial={{ width: 0 }}
                animate={{ width: `${forPct}%` }}
                transition={{ duration: 0.6, delay: index * 0.05 + 0.2 }}
              />
            </div>
          </div>
        </div>
      </Link>
    </motion.div>
  );
}
