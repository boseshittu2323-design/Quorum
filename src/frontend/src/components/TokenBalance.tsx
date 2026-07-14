"use client";

import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { fetchBalance, fetchTotalSupply, getWalletPublicKey, walletConnected } from "@/lib/soroban";

function fmt(n: bigint): string {
  return Number(n).toLocaleString("en-US");
}

export default function TokenBalance() {
  const [balance, setBalance] = useState<bigint | null>(null);
  const [supply, setSupply] = useState<bigint | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const [total] = await Promise.all([fetchTotalSupply()]);
        if (!cancelled) setSupply(total);

        const connected = await walletConnected();
        if (connected) {
          const pk = await getWalletPublicKey();
          const bal = await fetchBalance(pk);
          if (!cancelled) setBalance(bal);
        }
      } catch {
        // silently fail if contract not yet deployed
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => { cancelled = true; };
  }, []);

  return (
    <motion.div
      className="glass-card"
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, delay: 0.1 }}
      style={{ padding: 24, display: "flex", gap: 32, flexWrap: "wrap" }}
    >
      <Stat
        label="Your Balance"
        value={loading ? null : balance !== null ? `${fmt(balance)} QRM` : "–"}
      />
      <div style={{ width: 1, background: "var(--border)" }} />
      <Stat
        label="Total Supply"
        value={loading ? null : supply !== null ? `${fmt(supply)} QRM` : "–"}
      />
    </motion.div>
  );
}

function Stat({ label, value }: { label: string; value: string | null }) {
  return (
    <div>
      <div style={{ fontSize: "0.75rem", color: "var(--text-secondary)", marginBottom: 4, textTransform: "uppercase", letterSpacing: "0.06em", fontWeight: 600 }}>
        {label}
      </div>
      {value === null ? (
        <div className="skeleton" style={{ width: 100, height: 26 }} />
      ) : (
        <div style={{ fontSize: "1.25rem", fontWeight: 700, color: "var(--text-primary)" }}>
          {value}
        </div>
      )}
    </div>
  );
}
