"use client";

import { useEffect, useState } from "react";
import type { LeaderboardView, Period } from "@/server/leaderboard";
import type { LeaderboardRow } from "@/server/repo";
import { api, errorMessage } from "../api";
import { Crest, ErrorText } from "../parts";
import { matchesWord, monthName } from "../time";

export function Table({ today }: { today: string }) {
  const [period, setPeriod] = useState<Period>("month");
  const [data, setData] = useState<Record<Period, LeaderboardView | undefined>>({ month: undefined, all: undefined });
  const [error, setError] = useState("");

  useEffect(() => {
    let live = true;
    api.leaderboard(period).then(
      (v) => live && setData((d) => ({ ...d, [period]: v })),
      (e) => live && setError(errorMessage(e)),
    );
    return () => {
      live = false;
    };
  }, [period]);

  const view = data[period];
  const me = view?.me ?? null;
  const tabs: Array<[Period, string]> = [
    ["month", monthName(today).toUpperCase()],
    ["all", "UKUPNO"],
  ];

  return (
    <div className="flex flex-1 flex-col gap-3 overflow-y-auto px-4 pt-1 pb-4">
      <div className="grid grid-cols-2 gap-1 rounded-[14px] border border-line bg-surface p-1" role="tablist">
        {tabs.map(([p, label]) => (
          <button
            key={p}
            type="button"
            role="tab"
            aria-selected={period === p}
            onClick={() => setPeriod(p)}
            className="h-10 rounded-[10px] text-[13px] font-bold tracking-[1px]"
            style={{ background: period === p ? "#3FBF6E" : "transparent", color: period === p ? "#0D1A12" : "#A9C2B1" }}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="pitch relative flex flex-none items-center gap-3.5 overflow-hidden rounded-[18px] px-[18px] py-4">
        <div className="relative flex flex-col items-center">
          <span className="text-[10px] font-semibold tracking-[1.5px] text-[#E8F3E9]">POZICIJA</span>
          <span className="font-display text-4xl leading-none font-bold text-gold">{me ? `${me.rank}.` : "–"}</span>
        </div>
        <div className="relative flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="truncate font-display text-[19px] font-bold tracking-[0.5px]">{me ? me.clubName.toUpperCase() : "TVOJ KLUB"}</span>
          <span className="text-xs text-[#E8F3E9]">
            {me
              ? `${me.played} ${matchesWord(me.played)} · ${me.won}P ${me.drawn}N ${me.lost}I · GR ${me.goalDiff > 0 ? "+" : ""}${me.goalDiff}`
              : period === "month"
                ? "Odigraj današnju utakmicu i uđi na tabelu."
                : "Još nemaš odigranu utakmicu."}
          </span>
        </div>
        <div className="relative flex flex-col items-center">
          <span className="text-[10px] font-semibold tracking-[1.5px] text-[#E8F3E9]">BOD.</span>
          <span className="font-display text-[32px] leading-none font-bold">{me?.points ?? 0}</span>
        </div>
      </div>

      <ErrorText>{error}</ErrorText>

      <div className="flex flex-col rounded-[18px] border border-line bg-surface text-[13px]" role="table" aria-label="Tabela">
        <div className="flex items-center gap-1.5 px-3 py-2.5 text-[11px] font-semibold tracking-[1px] text-text-3" role="row">
          <span className="w-8" role="columnheader">#</span>
          <span className="flex-1" role="columnheader">KLUB</span>
          <Num head label="Odigrano">O</Num>
          <Num head label="Pobjede">P</Num>
          <Num head label="Neriješeno">N</Num>
          <Num head label="Porazi">I</Num>
          <Num head label="Gol-razlika" wide>GR</Num>
          <span className="w-[30px] text-right" role="columnheader" aria-label="Bodovi">B</span>
        </div>
        {!view && <div className="border-t border-divider px-3 py-6 text-center text-text-3">Učitavam…</div>}
        {view && view.top.length === 0 && (
          <div className="border-t border-divider px-3 py-6 text-center text-text-3">Još niko nije odigrao utakmicu u ovom periodu.</div>
        )}
        {view?.top.map((r) => <Row key={r.userId} row={r} mine={r.userId === view.me?.userId} />)}
        {view && view.around.length > 0 && (
          <>
            <div className="border-t border-divider px-3 py-1 text-center text-text-4" aria-hidden="true">
              · · ·
            </div>
            {view.around.map((r) => (
              <Row key={r.userId} row={r} mine={r.userId === view.me?.userId} />
            ))}
          </>
        )}
      </div>
      <span className="text-xs leading-normal text-text-3">
        Redoslijed: bodovi, gol-razlika, dati golovi, pobjede, pa brzina odgovora. Potpuno izjednačeni dijele poziciju.
      </span>
    </div>
  );
}

function Num({ children, head, label, wide }: { children: React.ReactNode; head?: boolean; label?: string; wide?: boolean }) {
  return (
    <span
      className={`${wide ? "w-8" : "w-[22px]"} text-center ${head ? "" : "text-[#C7D3CB]"}`}
      role={head ? "columnheader" : "cell"}
      aria-label={label}
    >
      {children}
    </span>
  );
}

function Row({ row, mine }: { row: LeaderboardRow; mine: boolean }) {
  const rankColor = row.rank === 1 ? "#E7C873" : mine ? "#E7C873" : "#FFFFFF";
  return (
    <div
      className="flex items-center gap-1.5 border-t border-divider px-3 py-[9px] tabular-nums"
      style={{ background: mine ? "rgba(231,200,115,0.10)" : "transparent" }}
      role="row"
      aria-current={mine ? "true" : undefined}
    >
      <span className="w-8 font-display text-[17px] font-bold" style={{ color: rankColor }} role="cell">
        {row.rank}
      </span>
      <div className="flex min-w-0 flex-1 items-center gap-2" role="cell">
        <Crest crestId={row.crestId} color={row.crestColor} size={20} />
        <div className="flex min-w-0 flex-col">
          <span className={`truncate ${mine ? "font-bold" : "font-medium"}`}>{row.clubName}</span>
          <span className="truncate text-[11px] text-text-3">{row.displayName}</span>
        </div>
      </div>
      <Num>{row.played}</Num>
      <Num>{row.won}</Num>
      <Num>{row.drawn}</Num>
      <Num>{row.lost}</Num>
      <Num wide>{row.goalDiff > 0 ? `+${row.goalDiff}` : row.goalDiff}</Num>
      <span className="w-[30px] text-right font-display text-[17px] font-bold" role="cell">
        {row.points}
      </span>
    </div>
  );
}
