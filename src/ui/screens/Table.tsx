"use client";

import { useEffect, useRef, useState } from "react";
import type { LeaderboardView, Period } from "@/server/leaderboard";
import type { LeaderboardRow } from "@/server/repo";
import { competitionPhase, tablePeriods } from "@/domain/competition";
import { api, errorMessage, type TodayView } from "../api";
import { Crest, Retry } from "../parts";
import { daysLeft, leftText, matchesWord, monthName, pointsWord, shortDate } from "../time";

export function Table({ today, competition = null }: { today: string; competition?: TodayView["competition"] }) {
  const phase = competition ? competitionPhase(competition, today) : null;
  const periods = tablePeriods(phase);
  const [chosen, setPeriod] = useState<Period>(periods[0]);
  // The page may stay open over midnight, when the list of tables changes.
  const period = periods.includes(chosen) ? chosen : periods[0];
  const [data, setData] = useState<Record<Period, LeaderboardView | undefined>>({ month: undefined, all: undefined, competition: undefined });
  const [error, setError] = useState("");
  const [turn, setTurn] = useState(0);
  const list = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let live = true;
    api.leaderboard(period).then(
      (v) => live && (setData((d) => ({ ...d, [period]: v })), setError("")),
      (e) => live && setError(errorMessage(e)),
    );
    return () => {
      live = false;
    };
  }, [period, turn]);

  const view = data[period];
  const me = view?.me ?? null;
  const showMyRow = () => {
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    list.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: "center", behavior: calm ? "auto" : "smooth" });
  };
  const tabs: Record<Period, string> = { competition: competition?.name ?? "", month: monthName(today), all: "Ukupno" };
  const note =
    period === "competition" && competition
      ? phase === "over"
        ? `Završeno ${shortDate(competition.to)} Ovo je konačna tabela.`
        : `Računaju se utakmice od ${shortDate(competition.from)} do ${shortDate(competition.to)}, ${leftText(daysLeft(today, competition.to))}.`
      : "";

  return (
    <div className="flex flex-1 flex-col lg:overflow-y-auto [&>*]:shrink-0">
      <div className="flex flex-1 flex-col gap-3 px-4 pb-4">
        {periods.length > 1 && (
          <div className="card flex gap-1 rounded-full p-1" role="tablist">
            {periods.map((p) => (
              <button
                key={p}
                type="button"
                role="tab"
                aria-selected={period === p}
                onClick={() => {
                  setError("");
                  setPeriod(p);
                }}
                className={`h-11 min-w-0 flex-1 truncate rounded-full px-2 text-[15px] font-semibold ${period === p ? "bg-accent text-bg" : "text-text-2"}`}
              >
                {tabs[p]}
              </button>
            ))}
          </div>
        )}
        {note && <p className="m-0 text-[14px] leading-normal text-text-2">{note}</p>}
        {period === "competition" && competition?.excluded && <p className="m-0 text-[14px] text-text-2">Tvoj klub je van takmičenja.</p>}

        {error && !view ? (
          <div className="card">
            <Retry
              text={error}
              onRetry={() => {
                setError("");
                setTurn((n) => n + 1);
              }}
            />
          </div>
        ) : (
          <div ref={list} className="flex flex-col gap-3">
            {me && (
              <button
                type="button"
                onClick={showMyRow}
                aria-label={`${me.rank}. mjesto, ${me.clubName}. Prikaži moj red u tabeli`}
                className="flex items-center gap-3.5 rounded-2xl border border-accent/60 bg-[linear-gradient(120deg,#1c5a35,#0f2b1b)] px-4 py-3 text-left"
              >
                <span className="font-display text-[46px] leading-none font-bold text-gold tabular-nums">{me.rank}.</span>
                <Crest crestId={me.crestId} color={me.crestColor} size={34} />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate font-display text-[22px] leading-tight font-bold">{me.clubName}</span>
                  <span className="text-[14px] text-text-2">
                    tvoj klub, {me.played} {matchesWord(me.played)}
                  </span>
                </span>
                <span className="flex flex-col items-center">
                  <span className="font-display text-[36px] leading-none font-bold tabular-nums">{me.points}</span>
                  <span className="text-[13px] text-text-2">{pointsWord(me.points)}</span>
                </span>
              </button>
            )}
            {!view && <div className="card px-3 py-10 text-center text-text-3">Učitavam…</div>}
            {view && view.top.length === 0 && <div className="card px-3 py-10 text-center text-[15px] text-text-2">Još niko nije odigrao utakmicu. Budi prvi.</div>}
            {view && view.top.length > 0 && <Podium rows={view.top.slice(0, 3)} me={me?.userId} />}
            {view && view.top.length > 3 && (
              <div className="card flex flex-col overflow-hidden" role="table" aria-label="Ostala mjesta">
                <div className="flex items-center gap-1.5 px-3 py-2 text-[13px] text-text-3" role="row">
                  <span className="w-7" role="columnheader" aria-label="Mjesto" />
                  <span className="flex-1 pl-[42px]" role="columnheader">Klub</span>
                  <Num head label="Odigrano utakmica">Utak.</Num>
                  <Num head label="Gol-razlika">Gol</Num>
                  <span className="w-8 text-right" role="columnheader">Bod</span>
                </div>
                {view.top.slice(3).map((r) => <Row key={r.userId} row={r} mine={r.userId === me?.userId} />)}
                {view.around.length > 0 && (
                  <>
                    <div className="border-t border-divider py-1 text-center text-text-3" aria-hidden="true">
                      …
                    </div>
                    {view.around.map((r) => <Row key={r.userId} row={r} mine={r.userId === me?.userId} />)}
                  </>
                )}
              </div>
            )}
          </div>
        )}
        <p className="m-0 text-[13px] leading-normal text-text-3">Kad je isto bodova, odlučuju gol-razlika, dati golovi, broj pobjeda, pa brzina odgovora.</p>
      </div>
    </div>
  );
}

function Num({ children, head = false, label }: { children: React.ReactNode; head?: boolean; label?: string }) {
  return (
    <span className={`w-10 flex-none text-center ${head ? "" : "text-[15px] text-text-2"}`} role={head ? "columnheader" : "cell"} aria-label={label}>
      {children}
    </span>
  );
}

/** Gold, silver, bronze: colour of the number and the edge, and the light on the step. */
const MEDAL = [
  { color: "#EBC668", step: "linear-gradient(180deg, #8a6a1f, #2a210c)", height: 128 },
  { color: "#D5DEE0", step: "linear-gradient(180deg, #66747a, #1b2326)", height: 98 },
  { color: "#E39A66", step: "linear-gradient(180deg, #7d4522, #24150c)", height: 80 },
];

/** The first three on their steps: second, first, third. Clubs level on everything share a place. */
function Podium({ rows, me }: { rows: LeaderboardRow[]; me?: string }) {
  return (
    <ol className="m-0 grid list-none grid-cols-[1fr_1.12fr_1fr] items-end gap-2 p-0 pt-2" aria-label="Prva tri mjesta">
      {rows.map((r, i) => {
        const medal = MEDAL[r.rank - 1] ?? MEDAL[2];
        return (
          <li key={r.userId} className="flex min-w-0 flex-col items-center" style={{ order: [2, 1, 3][i], gridColumn: rows.length === 1 ? 2 : undefined }} aria-current={r.userId === me ? "true" : undefined}>
            <Crest crestId={r.crestId} color={r.crestColor} size={i === 0 ? 64 : 48} />
            <span className={`mt-2 line-clamp-2 max-w-full text-center leading-[1.15] font-semibold [overflow-wrap:anywhere] ${i === 0 ? "text-[17px]" : "text-[15px]"}`}>{r.clubName}</span>
            <span className={`mt-0.5 mb-2 max-w-full truncate text-[13px] ${r.userId === me ? "font-semibold text-accent" : "text-text-2"}`}>{r.userId === me ? "Ti" : r.displayName}</span>
            <span
              className="flex w-full flex-col items-center justify-between rounded-t-xl border-x border-t-[3px] border-white/10 pt-2 pb-2.5 tabular-nums"
              style={{ background: medal.step, borderTopColor: medal.color, height: MEDAL[i].height }}
            >
              <span className="font-display leading-none font-bold" style={{ color: medal.color, fontSize: i === 0 ? 56 : 40 }}>
                {r.rank}
              </span>
              <span className="text-[14px] text-white/85">
                <b className="font-display text-[22px] leading-none text-white">{r.points}</b> {pointsWord(r.points)}
              </span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function Row({ row, mine }: { row: LeaderboardRow; mine: boolean }) {
  return (
    <div className={`flex min-h-[56px] items-center gap-1.5 border-t border-divider px-3 py-1.5 tabular-nums ${mine ? "bg-[#1b4029]" : ""}`} role="row" aria-current={mine ? "true" : undefined}>
      <span className="w-7 font-display text-[22px] leading-none font-bold" style={{ color: mine ? "#EBC668" : (MEDAL[row.rank - 1]?.color ?? "#A5C2AF") }} role="cell">
        {row.rank}
      </span>
      <span className="flex min-w-0 flex-1 items-center gap-3" role="cell">
        <Crest crestId={row.crestId} color={row.crestColor} size={28} />
        <span className="flex min-w-0 flex-col leading-snug">
          <span className="truncate text-[16px] font-semibold">{row.clubName}</span>
          <span className="truncate text-[13px] text-text-3">{mine ? "Ti" : row.displayName}</span>
        </span>
      </span>
      <Num>{row.played}</Num>
      <Num>{row.goalDiff > 0 ? `+${row.goalDiff}` : row.goalDiff}</Num>
      <span className="w-8 text-right font-display text-[24px] leading-none font-bold" role="cell">
        {row.points}
      </span>
    </div>
  );
}
