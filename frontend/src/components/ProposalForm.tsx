"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useRouter } from "next/navigation";
import { createProposal, walletConnected } from "@/lib/soroban";

const PERIOD_OPTIONS = [
  { label: "1 day",    value: 86400 },
  { label: "3 days",   value: 259200 },
  { label: "7 days",   value: 604800 },
  { label: "14 days",  value: 1209600 },
  { label: "Custom",   value: 0 },
];

export default function ProposalForm() {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [periodPreset, setPeriodPreset] = useState(259200);
  const [customPeriod, setCustomPeriod] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const votingPeriod = periodPreset !== 0 ? periodPreset : parseInt(customPeriod || "0");
  const valid = title.trim().length >= 3 && description.trim().length >= 10 && votingPeriod > 0;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!valid) return;

    setSubmitting(true);
    setError(null);
    try {
      const connected = await walletConnected();
      if (!connected) throw new Error("Connect Freighter first");

      const hash = await createProposal(
        title.trim(),
        description.trim(),
        votingPeriod
      );
      setSuccess(hash);
      setTimeout(() => router.push("/dao"), 2000);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Submission failed");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <motion.form
      onSubmit={handleSubmit}
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4 }}
      style={{ display: "flex", flexDirection: "column", gap: 24 }}
    >
      {/* Title */}
      <div>
        <label htmlFor="title">Proposal Title</label>
        <input
          id="title"
          className="input"
          type="text"
          placeholder="e.g. Fund Protocol Security Audit"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={120}
          required
        />
        <div style={{ fontSize: "0.75rem", color: "var(--text-muted)", marginTop: 4, textAlign: "right" }}>
          {title.length}/120
        </div>
      </div>

      {/* Description */}
      <div>
        <label htmlFor="description">Description (markdown or IPFS URI)</label>
        <textarea
          id="description"
          className="textarea"
          placeholder="Describe what this proposal does and why it matters…"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          required
        />
      </div>

      {/* Voting period */}
      <div>
        <label>Voting Period</label>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {PERIOD_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              className={`btn ${periodPreset === opt.value ? "btn-primary" : "btn-ghost"}`}
              style={{ padding: "8px 14px", fontSize: "0.8125rem" }}
              onClick={() => setPeriodPreset(opt.value)}
            >
              {opt.label}
            </button>
          ))}
        </div>
        <AnimatePresence>
          {periodPreset === 0 && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              style={{ marginTop: 12, overflow: "hidden" }}
            >
              <input
                className="input"
                type="number"
                placeholder="Voting period in seconds"
                value={customPeriod}
                onChange={(e) => setCustomPeriod(e.target.value)}
                min={3600}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Submit */}
      <motion.button
        whileHover={valid && !submitting ? { scale: 1.01 } : {}}
        whileTap={valid && !submitting ? { scale: 0.99 } : {}}
        type="submit"
        className="btn btn-primary"
        disabled={!valid || submitting}
        style={{ padding: "14px 24px", fontSize: "1rem" }}
      >
        {submitting ? "Submitting to Soroban…" : "Create Proposal"}
      </motion.button>

      {/* Feedback */}
      <AnimatePresence>
        {error && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="toast toast-error"
            style={{ position: "static" }}
          >
            {error}
          </motion.div>
        )}
        {success && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="toast toast-success"
            style={{ position: "static" }}
          >
            ✓ Proposal created · TX: {success.slice(0, 16)}… — Redirecting…
          </motion.div>
        )}
      </AnimatePresence>
    </motion.form>
  );
}
