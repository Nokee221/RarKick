"use client";

import { useEffect, useState } from "react";
import type { MatchView } from "@/server/game";
import type { Club } from "@/server/repo";
import type { Opponent } from "@/domain/opponent";
import { Crest, ErrorText, MadeBy, PitchLines, VarNote } from "../parts";
import { OUTCOME } from "../theme";
import { dateLabel, matchesWord, monthName, untilMidnight } from "../time";
import { serverNow, type TodayView } from "../api";
import { InstallApp } from "../InstallApp";
import { Reminder } from "../Reminder";

export function Countdown() {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(serverNow());
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, []);
  return <span className="font-semibold text-white tabular-nums">{now === null ? "--:--:--" : untilMidnight(now)}</span>;
}

interface Props {
  date: string;
  club: Club;
  opponent: Opponent;
  match: MatchView | null;
  rules: { questions: number; answerSeconds: number };
  season: TodayView["season"];
  busy: boolean;
  error: string;
  demo: boolean;
  onPlay: () => void;
  onShowResult: () => void;
  onShowTable: () => void;
  onDemoReset: () => void;
}

export function Today({ date, club, opponent, match, rules, season, busy, error, demo, onPlay, onShowResult, onShowTable, onDemoReset }: Props) {
  const finished = match?.status === "finished";
  const inProgress = match?.status === "in_progress";
  const outcome = finished && match.result ? OUTCOME[match.result.outcome] : null;

  return (
    <div className="flex flex-1 flex-col gap-4 overflow-y-auto px-5 pt-1 pb-5">
      <span className="text-xs font-semibold tracking-[2px] text-gold">{dateLabel(date)}</span>

      <div className="flex-none overflow-hidden rounded-[22px] border border-line bg-surface shadow-[0_18px_40px_rgba(0,0,0,0.35)]">
        <div className="pitch relative px-[18px] pt-[26px] pb-[22px]">
          <PitchLines />
          <div className="relative flex items-center justify-between">
            <Team name={club.name} crestId={club.crestId} color={club.crestColor} />
            <span className={`font-display font-bold tracking-[1px] ${finished ? "text-[44px]" : "text-[26px]"}`}>
              {finished ? `${match.goalsFor}:${match.goalsAgainst}` : "VS"}
            </span>
            <Team name={opponent.name} crestId={opponent.crestId} color={opponent.color} />
          </div>
        </div>

        <div className="flex flex-col gap-3.5 p-[18px]">
          {!finished && (
            <>
              <div className="flex justify-between text-xs font-semibold tracking-[1px] text-text-2">
                <span>{rules.questions} PITANJA</span>
                <span>{rules.answerSeconds} S PO PITANJU</span>
                <span>~{Math.round((rules.questions * (rules.answerSeconds + 8)) / 60)} MINUTE</span>
              </div>
              <ErrorText>{error}</ErrorText>
              <button
                type="button"
                onClick={onPlay}
                disabled={busy}
                className="h-[58px] rounded-2xl bg-accent text-lg font-bold tracking-[0.5px] text-bg disabled:opacity-60"
              >
                {busy ? "Učitavam…" : inProgress ? "Nastavi utakmicu" : "Igraj utakmicu"}
              </button>
            </>
          )}
          {finished && outcome && (
            <>
              <div className="flex items-center justify-between">
                <span className="rounded-full px-3 py-1.5 text-[13px] font-semibold" style={{ background: outcome.bg, color: outcome.fg }}>
                  {outcome.label} · {match.result!.points} {match.result!.points === 1 ? "bod" : "boda"}
                </span>
                <span className="text-[13px] text-text-2">
                  Sljedeća za <Countdown />
                </span>
              </div>
              {match.history.some((h) => h.var === "pending") && <VarNote count={match.history.filter((h) => h.var === "pending").length} />}
              {match.corrected && (
                <p className="text-[13px] text-text-2">
                  Rezultat je naknadno ispravljen nakon provjere tvojih odgovora.
                </p>
              )}
              <button type="button" onClick={onShowResult} className="h-[52px] rounded-2xl border border-accent bg-transparent text-base font-semibold text-accent">
                Pogledaj svoje odgovore
              </button>
            </>
          )}
        </div>
      </div>

      {season && (
        <button
          type="button"
          onClick={onShowTable}
          className="flex items-center gap-3.5 rounded-[18px] border border-line bg-surface px-[18px] py-3.5 text-left"
        >
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="label text-text-3">Sezona · {monthName(date)}</span>
            <span className="text-[15px] font-semibold">
              {season.rank ? `${season.rank}. mjesto od ${season.totalClubs}` : "Još nisi na tabeli"}
            </span>
            <span className="text-xs text-text-3">
              {season.played} {matchesWord(season.played)} · {season.points} {season.points === 1 ? "bod" : season.points % 10 >= 2 && season.points % 10 <= 4 && (season.points % 100 < 12 || season.points % 100 > 14) ? "boda" : "bodova"}
            </span>
          </div>
          <span className="text-sm font-semibold text-accent">Tabela →</span>
        </button>
      )}

      <InstallApp />
      <Reminder />

      <MadeBy className="mt-auto pt-2 opacity-80" />

      {demo && finished && (
        <div className="flex flex-col gap-2 rounded-[18px] border border-dashed border-line p-4">
          <span className="label text-text-3">Samo za testiranje</span>
          <button type="button" onClick={onDemoReset} disabled={busy} className="h-11 rounded-xl border border-line bg-surface text-sm font-semibold text-text-2 disabled:opacity-60">
            Resetuj demo dan i igraj ponovo
          </button>
        </div>
      )}
    </div>
  );
}

function Team({ name, crestId, color }: { name: string; crestId: number | null; color: number }) {
  return (
    <div className="flex w-28 flex-col items-center gap-2 text-center">
      <Crest crestId={crestId} color={color} size={60} />
      <span className="font-display text-lg leading-[1.05] font-bold tracking-[0.5px] break-words">{name.toUpperCase()}</span>
    </div>
  );
}
