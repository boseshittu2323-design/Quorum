"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { useParams } from "next/navigation";
import Navbar from "@/components/Navbar";
import VoteButtons from "@/components/VoteButtons";
import ExecutionStatus from "@/components/ExecutionStatus";
import {
  fetchProposal,
  fetchQuorumThreshold,
  proposalStatus,
} from "@/lib/soroban";
import type { Proposal } from "@/lib/soroban";

function formatFullDate(ts: bigint): string {
  return new Date(Number(ts) * 1000).toLocaleString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZoneName: "short",
  });
}

function shortAddr(addr: string) {
  return `${addr.slice(0, 10)}…${addr.slice(-6)}`;
}

export default function ProposalDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [quorum, setQuorum] = useState<bigint>(0n);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function reload() {
    if (!id) return;
    try {
      const [p, q] = await Promise.all([
        fetchProposal(BigInt(id)),
        fetchQuorumThreshold(),
      ]);
      setProposal(p);
      setQuorum(q);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load proposal");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const status = proposal ? proposalStatus(proposal) : null;

  return (
    <>
      <Navbar />
      <main className="container">
        <div style={{ paddingTop: 40, maxWidth: 760, margin: "0 auto" }}>
          <Link
            href="/dao"
            style={{
              fontSize: "0.8125rem",
              color: "var(--text-muted)",
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              marginBottom: 24,
            }}
          >
            ← All Proposals
          </Link>

          {loading && (
            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              <div className="skeleton" style={{ height: 36, width: "60%" }} />
              <div className="skeleton" style={{ height: 200 }} />
            </div>
          )}

          {error && (
            <div
              className="glass-card"
              style={{ padding: 32, textAlign: "center" }}
            >
              <p style={{ color: "var(--accent-red)" }}>{error}</p>
            </div>
          )}

          {proposal && (
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4 }}
              style={{ display: "flex", flexDirection: "column", gap: 24 }}
            >
              {/* Header card */}
              <div className="glass-card" style={{ padding: 32 }}>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "flex-start",
                    gap: 12,
                    marginBottom: 16,
                  }}
                >
                  <span
                    style={{ fontSize: "0.8125rem", color: "var(--text-muted)" }}
                  >
                    Proposal #{String(proposal.id)}
                  </span>
                  {status && (
                    <span className={`badge badge-${status}`}>
                      {status.charAt(0).toUpperCase() + status.slice(1)}
                    </span>
                  )}
                </div>

                <h1
                  style={{
                    fontSize: "1.5rem",
                    fontWeight: 700,
                    letterSpacing: "-0.02em",
                    marginBottom: 16,
                    lineHeight: 1.3,
                  }}
                >
                  {proposal.title}
                </h1>

                <div
                  style={{
                    display: "flex",
                    gap: 24,
                    flexWrap: "wrap",
                    fontSize: "0.8125rem",
                    color: "var(--text-muted)",
                  }}
                >
                  <span>Proposer: {shortAddr(proposal.proposer)}</span>
                  <span>Start: {formatFullDate(proposal.startTs)}</span>
                  <span>End: {formatFullDate(proposal.endTs)}</span>
                </div>
              </div>

              {/* Description */}
              <div className="glass-card" style={{ padding: 32 }}>
                <h2
                  style={{
                    fontSize: "0.875rem",
                    fontWeight: 600,
                    color: "var(--text-secondary)",
                    textTransform: "uppercase",
                    letterSpacing: "0.06em",
                    marginBottom: 16,
                  }}
                >
                  Description
                </h2>
                {proposal.description.startsWith("ipfs://") ? (
                  <a
                    href={`https://ipfs.io/ipfs/${proposal.description.replace("ipfs://", "")}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ color: "var(--accent-blue)" }}
                  >
                    {proposal.description}
                  </a>
                ) : (
                  <p
                    style={{
                      color: "var(--text-secondary)",
                      lineHeight: 1.7,
                      whiteSpace: "pre-wrap",
                    }}
                  >
                    {proposal.description}
                  </p>
                )}
              </div>

              {/* Voting */}
              <div className="glass-card" style={{ padding: 32 }}>
                <h2
                  style={{
                    fontSize: "0.875rem",
                    fontWeight: 600,
                    color: "var(--text-secondary)",
                    textTransform: "uppercase",
                    letterSpacing: "0.06em",
                    marginBottom: 20,
                  }}
                >
                  Votes
                </h2>
                <VoteButtons proposal={proposal} onVoted={reload} />
              </div>

              {/* Execution */}
              <ExecutionStatus
                proposal={proposal}
                quorum={quorum}
                onExecuted={reload}
              />

              <div style={{ paddingBottom: 80 }} />
            </motion.div>
          )}
        </div>
      </main>
    </>
  );
}
