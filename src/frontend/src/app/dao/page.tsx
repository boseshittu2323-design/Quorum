import { Metadata } from "next";
import Link from "next/link";
import Navbar from "@/components/Navbar";
import TokenBalance from "@/components/TokenBalance";
import ProposalList from "@/components/ProposalList";

export const metadata: Metadata = {
  title: "Proposals – Quorum DAO",
};

export default function DaoPage() {
  return (
    <>
      <Navbar />
      <main className="container">
        <header className="page-header">
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "flex-start",
              flexWrap: "wrap",
              gap: 16,
            }}
          >
            <div>
              <h1 className="page-title">Proposals</h1>
              <p className="page-subtitle">
                Vote on active proposals or create a new one.
              </p>
            </div>
            <Link href="/dao/create" className="btn btn-primary">
              + New Proposal
            </Link>
          </div>
        </header>

        <TokenBalance />
        <ProposalList />

        {/* Spacer */}
        <div style={{ paddingBottom: 80 }} />
      </main>
    </>
  );
}
