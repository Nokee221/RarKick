"use client";

import Link from "next/link";
import { useState } from "react";
import { Days } from "./Days";
import { Questions } from "./Questions";
import { Unrecognized } from "./Unrecognized";

const TABS = [
  ["questions", "Pitanja i odgovori"],
  ["days", "Dnevni setovi"],
  ["unrecognized", "Neprepoznati odgovori"],
] as const;
type Tab = (typeof TABS)[number][0];

export function Admin({ demo = false }: { demo?: boolean }) {
  const [tab, setTab] = useState<Tab>("questions");
  // Local only: sign in as the demo admin without going through the game first.
  const demoLogin = () => void fetch("/api/dev/login", { method: "POST" }).then(() => window.location.reload());
  return (
    <div className="min-h-dvh bg-bg">
      <header className="flex h-16 items-center justify-between border-b border-line px-6">
        <span className="font-display text-2xl font-bold tracking-[1.5px]">DNEVNA UTAKMICA · ADMIN</span>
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
      <nav className="flex gap-1 border-b border-line px-6" aria-label="Admin">
        {TABS.map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            aria-current={tab === id ? "page" : undefined}
            className={`-mb-px border-b-2 px-4 py-3 text-sm font-semibold ${tab === id ? "border-accent text-white" : "border-transparent text-text-3 hover:text-white"}`}
          >
            {label}
          </button>
        ))}
      </nav>
      <main className="mx-auto max-w-6xl p-6">
        {tab === "questions" && <Questions />}
        {tab === "days" && <Days />}
        {tab === "unrecognized" && <Unrecognized />}
      </main>
    </div>
  );
}

export const input = "h-10 rounded-lg border border-line bg-surface px-3 text-sm text-white outline-none focus:border-accent";
export const button = "h-10 rounded-lg px-4 text-sm font-semibold disabled:opacity-50";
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

export const TIER_OPTIONS = [
  [4, "4 · Vrlo rijedak"],
  [3, "3 · Rijedak"],
  [2, "2 · Srednji"],
  [1, "1 · Čest"],
] as const;
