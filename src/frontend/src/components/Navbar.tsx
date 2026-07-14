"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { walletConnected, getWalletPublicKey } from "@/lib/soroban";
import { useTheme } from "@/hooks/useTheme";

function shortAddr(addr: string): string {
  return `${addr.slice(0, 6)}…${addr.slice(-4)}`;
}

function SunIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/>
      <line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/>
      <line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/>
      <line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/>
    </svg>
  );
}

function MoonIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>
    </svg>
  );
}

function shortAddr(addr: string): string {
  return `${addr.slice(0, 6)}…${addr.slice(-4)}`;
}

export default function Navbar() {
  const [publicKey, setPublicKey] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { theme, toggle } = useTheme();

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
        background: "color-mix(in srgb, var(--bg-primary) 80%, transparent)",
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

        {/* Wallet + theme toggle */}
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          {/* Theme toggle */}
          <motion.button
            whileHover={{ scale: 1.1 }}
            whileTap={{ scale: 0.9 }}
            onClick={toggle}
            aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
            style={{
              background: "transparent",
              border: "1px solid var(--border)",
              borderRadius: "var(--radius-md)",
              color: "var(--text-secondary)",
              cursor: "pointer",
              padding: "7px 9px",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              lineHeight: 1,
            }}
          >
            <motion.span
              key={theme}
              initial={{ rotate: -30, opacity: 0 }}
              animate={{ rotate: 0, opacity: 1 }}
              transition={{ duration: 0.25 }}
              style={{ display: "flex" }}
            >
              {theme === "dark" ? <SunIcon /> : <MoonIcon />}
            </motion.span>
          </motion.button>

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
