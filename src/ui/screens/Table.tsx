"use client";

import { useEffect, useRef, useState } from "react";
import type { LeaderboardView, Period } from "@/server/leaderboard";
import type { LeaderboardRow } from "@/server/repo";
import { competitionPhase } from "@/domain/competition";
import { api, errorMessage, type TodayView } from "../api";
import { Crest, ErrorText } from "../parts";
import { matchesWord, monthName, shortDate } from "../time";

export function Table({ today, competition = null }: { today: string; competition?: TodayView["competition"] }) {
  const phase = competition ? competitionPhase(competition, today) : null;
  // Before the start its table is empty, so the month opens first.
  const [period, setPeriod] = useState<Period>(phase === "running" || phase === "over" ? "competition" : "month");
  const [data, setData] = useState<Record<Period, LeaderboardView | undefined>>({ month: undefined, all: undefined, competition: undefined });
  const [error, setError] = useState("");
  const list = useRef<HTMLDivElement>(null);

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
  const showMyRow = () => {
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    list.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: "center", behavior: calm ? "auto" : "smooth" });
  };
  const tabs: Array<[Period, string, string]> = [
    ...(competition
      ? [["competition", competition.name.toUpperCase(), "M7 4h10v5a5 5 0 0 1-10 0zM7 6H4v1a3 3 0 0 0 3 3M17 6h3v1a3 3 0 0 1-3 3M12 14v4M8 20h8"] as [Period, string, string]]
      : []),
    ["month", monthName(today).toUpperCase(), "M7 3v3M17 3v3M4 9h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z"],
    ["all", "UKUPNO", "M6 20V14M12 20V8M18 20V4"],
  ];

  return (
    <div className="flex flex-1 flex-col gap-3 lg:overflow-y-auto px-4 pt-1 pb-4 [&>*]:shrink-0">
      <div className={`card grid gap-1 rounded-[16px] p-1 ${competition ? "grid-cols-[1.35fr_1fr_1fr]" : "grid-cols-2"}`} role="tablist">
        {tabs.map(([p, label, icon]) => (
          <button
            key={p}
            type="button"
            role="tab"
            aria-selected={period === p}
            onClick={() => setPeriod(p)}
            className={`flex h-11 min-w-0 items-center justify-center rounded-[12px] font-bold ${competition ? "gap-1.5 text-[12px] tracking-[0.3px]" : "gap-2 text-[13px] tracking-[1px]"}`}
            style={{
              background: period === p ? "#3FBF6E" : "transparent",
              color: period === p ? "#0D1A12" : "#A9C2B1",
              boxShadow: period === p ? "0 6px 20px rgba(63,191,110,0.35)" : "none",
            }}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="flex-none">
              <path d={icon} />
            </svg>
            <span className="truncate">{label}</span>
          </button>
        ))}
      </div>

      {period === "competition" && competition && (
        <p className="m-0 px-1 text-[13px] leading-normal text-text-2">
          {phase === "before" && <>Počinje <b className="text-gold">{shortDate(competition.from)}</b> i traje do {shortDate(competition.to)}</>}
          {phase === "running" && <>Računaju se utakmice od {shortDate(competition.from)} do <b className="text-gold">{shortDate(competition.to)}</b></>}
          {phase === "over" && <>Takmičenje je završeno <b className="text-gold">{shortDate(competition.to)}</b> Ovo je završna tabela.</>}
        </p>
      )}

      <button
        type="button"
        onClick={showMyRow}
        disabled={!me}
        aria-label={me ? `${me.rank}. mjesto, ${me.clubName}. Prikaži moj red u tabeli` : undefined}
        className="flex flex-none items-center gap-3 rounded-[20px] border border-accent/45 bg-[linear-gradient(135deg,#1f5a33,#123322)] px-4 py-3.5 text-left shadow-[0_10px_30px_rgba(63,191,110,0.18)]"
      >
        <span className="flex flex-col">
          <span className="text-[10px] font-bold tracking-[1.5px] text-[#CFE9D6]">POZICIJA</span>
          <span className="font-display text-[44px] leading-none font-bold text-gold">{me ? `${me.rank}.` : "–"}</span>
        </span>
        <span className="flex min-w-0 flex-1 items-center gap-2.5 border-x border-white/15 px-3">
          <span className="flex h-10 w-10 flex-none items-center justify-center rounded-full bg-accent text-[14px] font-bold text-bg">TI</span>
          <span className="flex min-w-0 flex-col gap-0.5">
            <span className="truncate font-display text-[19px] font-bold tracking-[0.5px]">{me ? me.clubName.toUpperCase() : "TVOJ KLUB"}</span>
            <span className="truncate text-[12px] text-[#CFE9D6]">
              {me
                ? `${me.points} ${me.points === 1 ? "bod" : me.points % 10 >= 2 && me.points % 10 <= 4 && (me.points % 100 < 12 || me.points % 100 > 14) ? "boda" : "bodova"} · ${me.played} ${matchesWord(me.played)}`
                : period === "competition" && competition?.excluded
                  ? "Van takmičenja"
                : period === "competition" && phase !== "running"
                  ? phase === "before" ? "Još nije počelo" : "Bez utakmica"
                : period === "month" || period === "competition"
                  ? "Odigraj današnju utakmicu."
                  : "Još nemaš utakmicu."}
            </span>
          </span>
        </span>
        <span className="flex flex-col items-center">
          <span className="text-[10px] font-bold tracking-[1.5px] text-[#CFE9D6]">BOD.</span>
          <span className="font-display text-[38px] leading-none font-bold">{me?.points ?? 0}</span>
        </span>
      </button>

      <ErrorText>{error}</ErrorText>

      <div ref={list} className="card @container flex flex-col overflow-hidden text-[13px]" role="table" aria-label="Tabela">
        <div className="flex items-center gap-1.5 px-3 py-2.5 text-[11px] font-semibold tracking-[1px] text-text-3" role="row">
          <span className="w-8" role="columnheader">#</span>
          <span className="flex-1" role="columnheader">KLUB</span>
          <Num head label="Odigrano">O</Num>
          <Num head extra label="Pobjede">P</Num>
          <Num head extra label="Neriješeno">N</Num>
          <Num head extra label="Porazi">I</Num>
          <Num head label="Gol-razlika" wide>GR</Num>
          <span className="w-[30px] text-right" role="columnheader" aria-label="Bodovi">B</span>
        </div>
        {!view && <div className="border-t border-white/8 px-3 py-6 text-center text-text-3">Učitavam…</div>}
        {view && view.top.length === 0 && (
          <div className="border-t border-white/8 px-3 py-6 text-center text-text-3">{period === "competition" && phase === "before" ? "Takmičenje još nije počelo." : "Još niko nije odigrao utakmicu u ovom periodu."}</div>
        )}
        {view?.top.map((r) => <Row key={r.userId} row={r} mine={r.userId === view.me?.userId} />)}
        {view && view.around.length > 0 && (
          <>
            <div className="border-t border-white/8 px-3 py-1 text-center text-text-4" aria-hidden="true">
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

/** `extra` columns give way to the club name when the table is narrow (phones). */
function Num({ children, head, label, wide, extra }: { children: React.ReactNode; head?: boolean; label?: string; wide?: boolean; extra?: boolean }) {
  return (
    <span
      className={`${wide ? "w-8" : "w-[22px]"} ${extra ? "hidden @min-[400px]:block" : ""} flex-none text-center ${head ? "" : "text-[#C7D3CB]"}`}
      role={head ? "columnheader" : "cell"}
      aria-label={label}
    >
      {children}
    </span>
  );
}

const MEDALS = ["🥇", "🥈", "🥉"];

function Row({ row, mine }: { row: LeaderboardRow; mine: boolean }) {
  return (
    <div
      className={`flex items-center gap-1.5 border-t px-3 py-2.5 tabular-nums ${mine ? "border-accent/60 bg-accent/15 shadow-[inset_3px_0_0_#3FBF6E]" : "border-white/8"}`}
      role="row"
      aria-current={mine ? "true" : undefined}
    >
      <span className="w-8 font-display text-[18px] font-bold" style={{ color: mine ? "#3FBF6E" : "#FFFFFF" }} role="cell">
        {row.rank <= 3 ? <span aria-label={`${row.rank}.`}>{MEDALS[row.rank - 1]}</span> : row.rank}
      </span>
      <div className="flex min-w-0 flex-1 items-center gap-2.5" role="cell">
        {mine ? (
          <span className="flex h-7 w-7 flex-none items-center justify-center rounded-full bg-accent text-[11px] font-bold text-bg">TI</span>
        ) : (
          <Crest crestId={row.crestId} color={row.crestColor} size={26} />
        )}
        <div className="flex min-w-0 flex-col">
          <span className={`truncate text-[14px] ${mine ? "font-bold" : "font-semibold"}`}>{row.clubName}</span>
          <span className="truncate text-[11px] text-text-3">{row.displayName}</span>
        </div>
      </div>
      <Num>{row.played}</Num>
      <Num extra>{row.won}</Num>
      <Num extra>{row.drawn}</Num>
      <Num extra>{row.lost}</Num>
      <Num wide>{row.goalDiff > 0 ? `+${row.goalDiff}` : row.goalDiff}</Num>
      <span className="w-[30px] text-right font-display text-[18px] font-bold" role="cell">
        {row.points}
      </span>
    </div>
  );
}
