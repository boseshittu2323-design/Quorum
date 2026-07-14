"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { walletConnected, getWalletPublicKey } from "@/lib/soroban";

function shortAddr(addr: string): string {
  return `${addr.slice(0, 6)}…${addr.slice(-4)}`;
}

export default function Navbar() {
  const [publicKey, setPublicKey] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const checkWallet = useCallback(async () => {
    try {
      const connected = await walletConnected();
      if (connected) {
        const pk = await getWalletPublicKey();
        setPublicKey(pk);
      }
    } catch {
      // wallet not available yet
    }
  }, []);

  useEffect(() => {
    checkWallet();
  }, [checkWallet]);

  const handleConnect = async () => {
    setConnecting(true);
    setError(null);
    try {
      const pk = await getWalletPublicKey();
      setPublicKey(pk);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Connection failed");
    } finally {
      setConnecting(false);
    }
  };

  return (
    <motion.nav
      initial={{ y: -20, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ duration: 0.4 }}
      style={{
        borderBottom: "1px solid var(--border)",
        backdropFilter: "blur(12px)",
        position: "sticky",
        top: 0,
        zIndex: 100,
        background: "rgba(10,10,15,0.8)",
      }}
    >
      <div
        className="container"
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          height: 60,
        }}
      >
        {/* Logo */}
        <Link
          href="/dao"
          style={{
            fontWeight: 700,
            fontSize: "1.1rem",
            letterSpacing: "-0.02em",
            background:
              "linear-gradient(135deg, #f1f1f5 30%, var(--accent-blue))",
            WebkitBackgroundClip: "text",
            WebkitTextFillColor: "transparent",
            backgroundClip: "text",
          }}
        >
          Quorum
        </Link>

        {/* Nav links */}
        <div style={{ display: "flex", gap: 24, alignItems: "center" }}>
          <Link
            href="/dao"
            style={{
              fontSize: "0.875rem",
              color: "var(--text-secondary)",
              fontWeight: 500,
            }}
          >
            Proposals
          </Link>
          <Link
            href="/dao/create"
            style={{
              fontSize: "0.875rem",
              color: "var(--text-secondary)",
              fontWeight: 500,
            }}
          >
            Create
          </Link>
        </div>

        {/* Wallet */}
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          {error && (
            <span style={{ fontSize: "0.75rem", color: "var(--accent-red)" }}>
              {error}
            </span>
          )}
          {publicKey ? (
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              className="glass-card"
              style={{ padding: "6px 14px", fontSize: "0.8125rem" }}
            >
              <span style={{ color: "var(--accent-green)", marginRight: 6 }}>
                ●
              </span>
              {shortAddr(publicKey)}
            </motion.div>
          ) : (
            <button
              className="btn btn-primary"
              onClick={handleConnect}
              disabled={connecting}
              style={{ padding: "8px 16px", fontSize: "0.8125rem" }}
            >
              {connecting ? "Connecting…" : "Connect Freighter"}
            </button>
          )}
        </div>
      </div>
    </motion.nav>
  );
}
