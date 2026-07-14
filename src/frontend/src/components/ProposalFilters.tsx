"use client";

import { motion } from "framer-motion";
import type { ProposalStatus } from "@/lib/soroban";

export type SortOrder = "newest" | "oldest" | "most_votes";

interface Props {
  statusFilter: ProposalStatus | "all";
  onStatusChange: (s: ProposalStatus | "all") => void;
  search: string;
  onSearchChange: (s: string) => void;
  sort: SortOrder;
  onSortChange: (s: SortOrder) => void;
  counts: Partial<Record<ProposalStatus | "all", number>>;
}

const STATUS_OPTIONS: { value: ProposalStatus | "all"; label: string }[] = [
  { value: "all",      label: "All" },
  { value: "active",   label: "Active" },
  { value: "passed",   label: "Passed" },
  { value: "defeated", label: "Defeated" },
  { value: "executed", label: "Executed" },
  { value: "canceled", label: "Canceled" },
];

const SORT_OPTIONS: { value: SortOrder; label: string }[] = [
  { value: "newest",     label: "Newest first" },
  { value: "oldest",     label: "Oldest first" },
  { value: "most_votes", label: "Most votes" },
];

export default function ProposalFilters({
  statusFilter,
  onStatusChange,
  search,
  onSearchChange,
  sort,
  onSortChange,
  counts,
}: Props) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12, marginBottom: 8 }}>
      {/* Status filter chips */}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        {STATUS_OPTIONS.map((opt) => {
          const active = statusFilter === opt.value;
          const count = counts[opt.value];
          return (
            <motion.button
              key={opt.value}
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.97 }}
              onClick={() => onStatusChange(opt.value)}
              style={{
                padding: "6px 14px",
                borderRadius: 999,
                border: active
                  ? "1px solid var(--accent-blue)"
                  : "1px solid var(--border)",
                background: active ? "var(--accent-blue-glow)" : "transparent",
                color: active ? "var(--accent-blue)" : "var(--text-secondary)",
                fontSize: "0.8125rem",
                fontWeight: active ? 600 : 400,
                cursor: "pointer",
                fontFamily: "var(--font)",
                display: "flex",
                alignItems: "center",
                gap: 6,
                transition: "all 0.15s",
              }}
            >
              {opt.label}
              {count !== undefined && (
                <span
                  style={{
                    background: active
                      ? "rgba(123,134,255,0.3)"
                      : "rgba(255,255,255,0.08)",
                    borderRadius: 999,
                    padding: "1px 7px",
                    fontSize: "0.7rem",
                    fontWeight: 700,
                  }}
                >
                  {count}
                </span>
              )}
            </motion.button>
          );
        })}

        {/* Sort — pushed to right */}
        <div style={{ marginLeft: "auto" }}>
          <select
            value={sort}
            onChange={(e) => onSortChange(e.target.value as SortOrder)}
            style={{
              background: "var(--bg-card)",
              border: "1px solid var(--border)",
              borderRadius: "var(--radius-md)",
              color: "var(--text-secondary)",
              padding: "6px 12px",
              fontSize: "0.8125rem",
              fontFamily: "var(--font)",
              cursor: "pointer",
              outline: "none",
            }}
          >
            {SORT_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Search */}
      <input
        className="input"
        type="search"
        placeholder="Search proposals…"
        value={search}
        onChange={(e) => onSearchChange(e.target.value)}
        style={{ maxWidth: 420 }}
        aria-label="Search proposals"
      />
    </div>
  );
}
