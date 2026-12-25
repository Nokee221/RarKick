"use client";

import { useEffect, useRef, useState } from "react";
import type { LeaderboardView, Period } from "@/server/leaderboard";
import type { LeaderboardRow } from "@/server/repo";
import { competitionPhase, tablePeriods } from "@/domain/competition";
import { api, errorMessage, type TodayView } from "../api";
import { Crest, Retry } from "../parts";
import { daysLeft, leftText, monthName, shortDate } from "../time";

export function Table({ today, competition = null }: { today: string; competition?: TodayView["competition"] }) {
  const phase = competition ? competitionPhase(competition, today) : null;
  const periods = tablePeriods(phase);
  const [chosen, setPeriod] = useState<Period>(periods[0]);
  // The page may stay open over midnight, when the list of tables changes.
  const period = periods.includes(chosen) ? chosen : periods[0];
  const [data, setData] = useState<Record<Period, LeaderboardView | undefined>>({ month: undefined, all: undefined, competition: undefined });
  const [error, setError] = useState("");
  const [turn, setTurn] = useState(0);
  const [mineShown, setMineShown] = useState(true);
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
  // The player's row sticks to the bottom while its place in the table is out of sight.
  useEffect(() => {
    const row = list.current?.querySelector('[aria-current="true"]');
    if (!row) return;
    const seen = new IntersectionObserver(([e]) => setMineShown(e.isIntersecting), { rootMargin: "0px 0px -70px 0px" });
    seen.observe(row);
    return () => seen.disconnect();
  }, [view]);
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
          <div ref={list} className="card @container flex flex-col overflow-hidden" role="table" aria-label="Tabela">
            <div className="flex items-center gap-1.5 px-3 py-2 text-[13px] text-text-3" role="row">
              <span className="w-7" role="columnheader" aria-label="Mjesto" />
              <span className="flex-1 pl-[42px]" role="columnheader">Klub</span>
              <Num head label="Odigrano utakmica">Utak.</Num>
              <Num head label="Gol-razlika">Gol</Num>
              <span className="w-8 text-right" role="columnheader">Bod</span>
            </div>
            {!view && <div className="border-t border-divider px-3 py-10 text-center text-text-3">Učitavam…</div>}
            {view && view.top.length === 0 && <div className="border-t border-divider px-3 py-10 text-center text-[15px] text-text-2">Još niko nije odigrao utakmicu. Budi prvi.</div>}
            {view?.top.map((r) => <Row key={r.userId} row={r} mine={r.userId === me?.userId} />)}
            {view && view.around.length > 0 && (
              <>
                <div className="border-t border-divider py-1 text-center text-text-3" aria-hidden="true">
                  …
                </div>
                {view.around.map((r) => <Row key={r.userId} row={r} mine={r.userId === me?.userId} />)}
              </>
            )}
          </div>
        )}
        <p className="m-0 text-[13px] leading-normal text-text-3">Kad je isto bodova, odlučuju gol-razlika, dati golovi, broj pobjeda, pa brzina odgovora.</p>
      </div>

      {me && !mineShown && (
        <button
          type="button"
          onClick={showMyRow}
          aria-label={`${me.rank}. mjesto, ${me.clubName}. Prikaži moj red u tabeli`}
          className="sticky bottom-[calc(66px+env(safe-area-inset-bottom))] z-[5] block w-full border-t border-gold/70 bg-[#1b4029] px-4 text-left lg:bottom-0"
        >
          <Row row={me} mine bar />
        </button>
      )}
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

const PLACE_COLOR = ["#EBC668", "#D5DEE0", "#E39A66"];

/** `bar`: the copy that sticks to the bottom. */
function Row({ row, mine, bar = false }: { row: LeaderboardRow; mine: boolean; bar?: boolean }) {
  return (
    <div className={`flex min-h-[58px] items-center gap-1.5 px-3 py-1.5 tabular-nums ${bar ? "" : `border-t border-divider ${mine ? "bg-[#1b4029]" : ""}`}`} role={bar ? undefined : "row"} aria-current={mine && !bar ? "true" : undefined}>
      <span className="w-7 font-display text-[23px] leading-none font-bold" style={{ color: mine ? "#EBC668" : (PLACE_COLOR[row.rank - 1] ?? "#C6D9CC") }} role="cell">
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
