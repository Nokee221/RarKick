"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { adminApi, adminError, type Overview as OverviewData } from "./adminApi";
import { Days } from "./Days";
import { Overview } from "./Overview";
import { Questions } from "./Questions";
import { RushTab } from "./RushTab";
import { Stats } from "./Stats";
import { Unrecognized } from "./Unrecognized";

const TABS = [
  ["overview", "Pregled"],
  ["stats", "Statistika"],
  ["questions", "Pitanja"],
  ["days", "Raspored"],
  ["var", "VAR"],
  ["rush", "Put do vrha"],
] as const;
export type Tab = (typeof TABS)[number][0];

export function Admin({ demo = false }: { demo?: boolean }) {
  const [tab, setTab] = useState<Tab>("overview");
  const [summary, setSummary] = useState<OverviewData | null>(null);
  const [error, setError] = useState("");
  // Local only: sign in as the demo admin without going through the game first.
  const demoLogin = () => void fetch("/api/dev/login", { method: "POST" }).then(() => window.location.reload());
  const refresh = useCallback(() => {
    adminApi.overview().then(
      (s) => (setSummary(s), setError("")),
      (e) => (setSummary(null), setError(adminError(e))),
    );
  }, []);
  useEffect(refresh, [refresh, tab]);

  return (
    <div className="min-h-dvh bg-bg">
      <header className="flex h-16 items-center justify-between gap-3 border-b border-line px-4 sm:px-6">
        <span className="font-display text-xl font-bold tracking-[1.5px] sm:text-2xl">ADMIN</span>
        <div className="flex items-center gap-4">
          {demo && (
            <button type="button" onClick={demoLogin} className={secondary}>
              Demo prijava
            </button>
          )}
          <Link href="/" className="text-sm font-semibold text-text-3 hover:text-white">
            ← Igra
          </Link>
        </div>
      </header>
      <nav className="flex gap-1 overflow-x-auto border-b border-line px-2 sm:px-6" aria-label="Admin">
        {TABS.map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            aria-current={tab === id ? "page" : undefined}
            className={`-mb-px flex flex-none items-center gap-2 border-b-2 px-4 py-3 text-sm font-semibold ${tab === id ? "border-accent text-white" : "border-transparent text-text-3 hover:text-white"}`}
          >
            {label}
            {id === "var" && summary && summary.varPending > 0 && (
              <span className="rounded-full bg-gold px-2 text-[11px] font-bold text-bg">{summary.varPending}</span>
            )}
          </button>
        ))}
      </nav>
      <main className="mx-auto max-w-5xl p-4 sm:p-6">
        {tab === "overview" && (error ? <Notice>{error}</Notice> : <Overview data={summary} go={setTab} />)}
        {tab === "stats" && <Stats />}
        {tab === "questions" && <Questions onChanged={refresh} />}
        {tab === "days" && <Days covered={summary?.daysCovered ?? null} todayReady={summary?.todayReady ?? false} />}
        {tab === "rush" && <RushTab />}
        {tab === "var" && <Unrecognized onChanged={refresh} />}
      </main>
    </div>
  );
}

export const input = "h-10 min-w-0 rounded-lg border border-line bg-surface px-3 text-sm text-white outline-none focus:border-accent";
export const button = "h-10 flex-none rounded-lg px-4 text-sm font-semibold disabled:opacity-50";
export const primary = `${button} bg-accent text-bg`;
export const secondary = `${button} border border-line bg-surface text-text-2 hover:text-white`;

export function Notice({ kind = "error", children }: { kind?: "error" | "ok" | "warn"; children: React.ReactNode }) {
  if (!children) return null;
  const color = kind === "error" ? "#F07A6A" : kind === "ok" ? "#3FBF6E" : "#E7C873";
  return (
    <p role={kind === "error" ? "alert" : "status"} className="m-0 text-sm" style={{ color }}>
      {children}
    </p>
  );
}

/** A short explanation shown on each screen, so nothing needs to be remembered. */
export function Help({ children }: { children: React.ReactNode }) {
  return <p className="m-0 rounded-lg border border-divider bg-surface/50 px-4 py-3 text-sm leading-relaxed text-text-2">{children}</p>;
}

export const TIER_OPTIONS = [
  [4, "Joga bonito +3"],
  [3, "Kroz noge +2"],
  [2, "Pas u noge +1"],
  [1, "Pročitao te −1"],
] as const;
