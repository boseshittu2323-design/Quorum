import { Metadata } from "next";
import Link from "next/link";
import Navbar from "@/components/Navbar";
import ProposalForm from "@/components/ProposalForm";

export const metadata: Metadata = {
  title: "Create Proposal – Quorum DAO",
};

export default function CreateProposalPage() {
  return (
    <>
      <Navbar />
      <main className="container">
        <header className="page-header">
          <Link
            href="/dao"
            style={{
              fontSize: "0.8125rem",
              color: "var(--text-muted)",
              marginBottom: 16,
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
            }}
          >
            ← Back to Proposals
          </Link>
          <h1 className="page-title">Create Proposal</h1>
          <p className="page-subtitle">
            You need at least 1 QRM governance token to submit a proposal.
          </p>
        </header>

        <div
          className="glass-card"
          style={{ padding: 32, maxWidth: 680, marginBottom: 80 }}
        >
          <ProposalForm />
        </div>
      </main>
    </>
  );
}
