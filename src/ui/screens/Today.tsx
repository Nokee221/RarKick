"use client";

import { useEffect, useState } from "react";
import type { MatchView } from "@/server/game";
import type { Club } from "@/server/repo";
import type { Opponent } from "@/domain/opponent";
import { Crest, ErrorText, MadeBy, PitchLines, VarNote } from "../parts";
import { OUTCOME, answerSquare } from "../theme";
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

  const pointsWord = (n: number) =>
    n === 1 ? "bod" : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? "boda" : "bodova";

  return (
    <div className="flex flex-1 flex-col overflow-y-auto">
      <div className="flex flex-col gap-3.5 px-5 pt-1 pb-6">
        <span className="text-xs font-semibold tracking-[2px] text-gold">{dateLabel(date)}</span>

        <div className="flex-none overflow-hidden rounded-[22px] border border-line bg-surface shadow-[0_18px_40px_rgba(0,0,0,0.35)]">
          <div className="pitch relative px-[18px] pt-[22px] pb-[22px]">
            <PitchLines />
            <div className="relative mb-3 flex justify-center">
              <span className="rounded-full bg-black/30 px-3 py-1 text-[10px] font-bold tracking-[2px] text-[#E8F3E9]">
                {finished ? "KRAJ UTAKMICE" : inProgress ? "UTAKMICA U TOKU" : "DERBI DANA"}
              </span>
            </div>
            <div className="relative flex items-center justify-between">
              <Team name={club.name} crestId={club.crestId} color={club.crestColor} mine />
              <span className={`font-display font-bold tracking-[1px] ${finished || inProgress ? "text-[44px]" : "text-[26px]"}`}>
                {finished || inProgress ? `${match!.goalsFor}:${match!.goalsAgainst}` : "VS"}
              </span>
              <Team name={opponent.name} crestId={opponent.crestId} color={opponent.color} />
            </div>
          </div>

          <div className="flex flex-col gap-3.5 p-[18px]">
            {!finished && !inProgress && (
              <div className="grid grid-cols-3 divide-x divide-divider rounded-2xl bg-bg/60 py-2.5">
                <Stat value={String(rules.questions)} label="pitanja" />
                <Stat value={`${rules.answerSeconds}s`} label="po pitanju" />
                <Stat value={`~${Math.round((rules.questions * (rules.answerSeconds + 8)) / 60)}`} label="minute" />
              </div>
            )}
            {(finished || inProgress) && match && <Form history={match.history} total={match.total} />}
            {finished && outcome && (
              <div className="flex items-center justify-between">
                <span className="rounded-full px-3 py-1.5 text-[13px] font-semibold" style={{ background: outcome.bg, color: outcome.fg }}>
                  {outcome.label} · {match.result!.points} {match.result!.points === 1 ? "bod" : "boda"}
                </span>
                <span className="text-[13px] text-text-2">
                  Sljedeća za <Countdown />
                </span>
              </div>
            )}
            {finished && match.history.some((h) => h.var === "pending") && <VarNote count={match.history.filter((h) => h.var === "pending").length} />}
            {finished && match.corrected && <p className="m-0 text-[13px] text-text-2">Rezultat je naknadno ispravljen nakon provjere tvojih odgovora.</p>}
            <ErrorText>{error}</ErrorText>
            {finished ? (
              <button type="button" onClick={onShowResult} className="h-[54px] rounded-2xl bg-accent text-base font-bold text-bg">
                Pogledaj svoje odgovore
              </button>
            ) : (
              <button
                type="button"
                onClick={onPlay}
                disabled={busy}
                className="h-[58px] rounded-2xl bg-accent text-lg font-bold tracking-[0.5px] text-bg disabled:opacity-60"
              >
                {busy ? "Učitavam…" : inProgress ? "Nastavi utakmicu" : "Igraj utakmicu"}
              </button>
            )}
          </div>
        </div>
      </div>

      <section
        aria-label="Sezona i postavke"
        className="mt-auto flex flex-col gap-4 rounded-t-[28px] border-t border-stand-line bg-stand px-5 pt-5 pb-5"
      >
        {season && (
          <button type="button" onClick={onShowTable} className="flex flex-col gap-2 text-left">
            <span className="flex items-center justify-between">
              <span className="text-[11px] font-semibold tracking-[2px] text-stand-text">SEZONA · {monthName(date).toUpperCase()}</span>
              <span className="text-sm font-semibold text-accent">Tabela →</span>
            </span>
            <span className="flex items-end gap-3">
              <span className="font-display text-[56px] leading-[0.85] font-bold text-gold">{season.rank ? `${season.rank}.` : "–"}</span>
              <span className="flex flex-col pb-0.5">
                <span className="text-[15px] font-semibold text-white">{season.rank ? "mjesto" : "Još nisi na tabeli"}</span>
                <span className="text-[13px] text-stand-text">{season.rank ? `od ${season.totalClubs} klubova` : "Odigraj prvu utakmicu"}</span>
              </span>
              <span className="ml-auto flex gap-2">
                <Chip value={String(season.played)} label={matchesWord(season.played)} />
                <Chip value={String(season.points)} label={pointsWord(season.points)} />
              </span>
            </span>
          </button>
        )}

        <div className="flex flex-wrap gap-2.5">
          <InstallApp />
          <Reminder />
        </div>

        <MadeBy className="pt-1 opacity-80" />

        {demo && finished && (
          <div className="flex flex-col gap-2 rounded-[18px] border border-dashed border-stand-line p-4">
            <span className="label text-stand-text">Samo za testiranje</span>
            <button type="button" onClick={onDemoReset} disabled={busy} className="h-11 rounded-xl border border-stand-line bg-stand-2 text-sm font-semibold text-text-2 disabled:opacity-60">
              Resetuj demo dan i igraj ponovo
            </button>
          </div>
        )}
      </section>
    </div>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <div className="flex flex-col items-center gap-0.5">
      <span className="font-display text-[24px] leading-none font-bold text-white">{value}</span>
      <span className="text-[11px] tracking-[0.5px] text-text-3">{label}</span>
    </div>
  );
}

function Chip({ value, label }: { value: string; label: string }) {
  return (
    <span className="flex min-w-[58px] flex-col items-center rounded-xl bg-stand-2 px-2.5 py-1.5">
      <span className="font-display text-[20px] leading-none font-bold text-white">{value}</span>
      <span className="text-[10px] text-stand-text">{label}</span>
    </span>
  );
}

/** "Forma": one square per question, coloured by how rare the answer was. */
function Form({ history, total }: { history: MatchView["history"]; total: number }) {
  return (
    <div className="flex items-center gap-3">
      <span className="text-[11px] font-semibold tracking-[1.5px] text-text-3">FORMA</span>
      <span className="flex flex-1 gap-1.5" aria-label={`Odgovoreno ${history.length} od ${total}`}>
        {Array.from({ length: total }, (_, i) => {
          const h = history[i];
          return (
            <span
              key={i}
              className="h-[18px] flex-1 rounded-[5px]"
              style={{ background: h ? answerSquare(h).square : "transparent", border: h ? "none" : "1.5px dashed #2C4634" }}
            />
          );
        })}
      </span>
    </div>
  );
}

function Team({ name, crestId, color, mine = false }: { name: string; crestId: number | null; color: number; mine?: boolean }) {
  return (
    <div className="flex w-28 flex-col items-center gap-2 text-center">
      <Crest crestId={crestId} color={color} size={60} />
      <span className="font-display text-lg leading-[1.05] font-bold tracking-[0.5px] break-words">{name.toUpperCase()}</span>
      <span
        className={`rounded-full px-2 py-0.5 text-[10px] font-bold tracking-[2px] ${mine ? "bg-gold text-bg" : "bg-black/35 text-[#E8F3E9]"}`}
      >
        {mine ? "TI" : "GOST"}
      </span>
    </div>
  );
}
