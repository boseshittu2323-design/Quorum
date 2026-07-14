"use client";

import { useEffect, useState, useMemo, useCallback } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import { fetchProposals, proposalStatus } from "@/lib/soroban";
import type { Proposal, ProposalStatus } from "@/lib/soroban";
import ProposalCard from "./ProposalCard";
import ProposalFilters from "./ProposalFilters";
import type { SortOrder } from "./ProposalFilters";

export default function ProposalList() {
  const router       = useRouter();
  const searchParams = useSearchParams();

  const [proposals, setProposals] = useState<Proposal[]>([]);
  const [loading, setLoading]     = useState(true);
  const [error, setError]         = useState<string | null>(null);

  // ── Filter / sort state (synced with URL params) ──────────
  const [statusFilter, setStatusFilter] = useState<ProposalStatus | "all">(
    (searchParams.get("status") as ProposalStatus | "all") ?? "all"
  );
  const [search, setSearch] = useState(searchParams.get("q") ?? "");
  const [sort, setSort]     = useState<SortOrder>(
    (searchParams.get("sort") as SortOrder) ?? "newest"
  );

  // Debounce search input (300 ms)
  const [debouncedSearch, setDebouncedSearch] = useState(search);
  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(t);
  }, [search]);

  // Sync filter changes into URL
  const syncUrl = useCallback(
    (status: ProposalStatus | "all", q: string, s: SortOrder) => {
      const params = new URLSearchParams();
      if (status !== "all") params.set("status", status);
      if (q.trim())         params.set("q", q.trim());
      if (s !== "newest")   params.set("sort", s);
      const qs = params.toString();
      router.replace(qs ? `/dao?${qs}` : "/dao", { scroll: false });
    },
    [router]
  );

  const handleStatusChange = (s: ProposalStatus | "all") => {
    setStatusFilter(s);
    syncUrl(s, debouncedSearch, sort);
  };
  const handleSearchChange = (q: string) => {
    setSearch(q);
    syncUrl(statusFilter, q, sort);
  };
  const handleSortChange = (s: SortOrder) => {
    setSort(s);
    syncUrl(statusFilter, debouncedSearch, s);
  };

  // ── Fetch proposals ───────────────────────────────────────
  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const data = await fetchProposals();
        if (!cancelled) setProposals(data);
      } catch (e) {
        if (!cancelled)
          setError(e instanceof Error ? e.message : "Failed to load proposals");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => { cancelled = true; };
  }, []);

  // ── Derived: filtered + sorted list ──────────────────────
  const filtered = useMemo(() => {
    let list = [...proposals];

    // Status filter
    if (statusFilter !== "all") {
      list = list.filter((p) => proposalStatus(p) === statusFilter);
    }

    // Search
    if (debouncedSearch.trim()) {
      const q = debouncedSearch.toLowerCase();
      list = list.filter(
        (p) =>
          p.title.toLowerCase().includes(q) ||
          p.description.toLowerCase().includes(q)
      );
    }

    // Sort
    list.sort((a, b) => {
      if (sort === "newest")     return Number(b.id - a.id);
      if (sort === "oldest")     return Number(a.id - b.id);
      if (sort === "most_votes") {
        const ta = Number(a.forVotes + a.againstVotes);
        const tb = Number(b.forVotes + b.againstVotes);
        return tb - ta;
      }
      return 0;
    });

    return list;
  }, [proposals, statusFilter, debouncedSearch, sort]);

  // ── Status counts for filter chips ───────────────────────
  const counts = useMemo(() => {
    const c: Partial<Record<ProposalStatus | "all", number>> = {
      all: proposals.length,
    };
    for (const p of proposals) {
      const s = proposalStatus(p);
      c[s] = (c[s] ?? 0) + 1;
    }
    return c;
  }, [proposals]);

  // ── Render ────────────────────────────────────────────────
  if (loading) {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 16, marginTop: 24 }}>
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
        <p style={{ color: "var(--text-muted)", fontSize: "0.875rem" }}>{error}</p>
      </motion.div>
    );
  }

  return (
    <div style={{ marginTop: 24 }}>
      <ProposalFilters
        statusFilter={statusFilter}
        onStatusChange={handleStatusChange}
        search={search}
        onSearchChange={handleSearchChange}
        sort={sort}
        onSortChange={handleSortChange}
        counts={counts}
      />

      <AnimatePresence mode="popLayout">
        {filtered.length === 0 ? (
          <motion.div
            key="empty"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="glass-card"
            style={{ padding: 48, textAlign: "center", marginTop: 16 }}
          >
            <div style={{ fontSize: "2rem", marginBottom: 12 }}>🔍</div>
            <p style={{ color: "var(--text-secondary)", fontWeight: 500 }}>
              No proposals match your filters
            </p>
            <p style={{ color: "var(--text-muted)", fontSize: "0.875rem", marginTop: 4 }}>
              Try clearing the search or changing the status filter.
            </p>
          </motion.div>
        ) : (
          <div
            style={{ display: "flex", flexDirection: "column", gap: 16, marginTop: 16 }}
          >
            {filtered.map((p, i) => (
              <ProposalCard key={String(p.id)} proposal={p} index={i} />
            ))}
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
