"use client";

import { useEffect, useState } from "react";
import type { MatchView } from "@/server/game";
import type { Club } from "@/server/repo";
import type { Opponent } from "@/domain/opponent";
import { competitionPhase } from "@/domain/competition";
import { serverNow, type TodayView } from "../api";
import { Icon } from "../Icon";
import { InstallApp } from "../InstallApp";
import { ErrorText, MadeBy, MatchScore, MoveSquares, PrimaryButton, VarNote } from "../parts";
import { ReminderCard } from "../Reminder";
import { StageThumb } from "../Stage";
import { daysLeft, leftText, monthName, pointsWord, shortDate, untilMidnight, winsWord } from "../time";

export function Countdown() {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(serverNow());
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, []);
  return <span className="tabular-nums">{now === null ? "--:--:--" : untilMidnight(now)}</span>;
}

interface Props {
  date: string;
  club: Club;
  opponent: Opponent;
  match: MatchView | null;
  pause: TodayView["pause"];
  rules: { questions: number; answerSeconds: number };
  season: TodayView["season"];
  competition: TodayView["competition"];
  form: TodayView["form"];
  /** The "Put do vrha" card, null while the mode is closed. */
  rush: TodayView["rush"];
  /** "El Clasico", if it is open to this player. */
  onShowDuel?: () => void;
  busy: boolean;
  error: string;
  demo: boolean;
  onPlay: () => void;
  onShowTable: () => void;
  onShowRush: () => void;
  onDemoReset: () => void;
}

export function Today({ date, club, opponent, match, pause, rules, season, competition, form, rush, busy, error, demo, onPlay, onShowTable, onShowRush, onShowDuel, onDemoReset }: Props) {
  const finished = match?.status === "finished";
  const inProgress = match?.status === "in_progress";
  const pending = finished ? match.history.filter((h) => h.var === "pending").length : 0;
  const left = competition && competitionPhase(competition, date) === "running" ? daysLeft(date, competition.to) : null;

  return (
    <div className="flex flex-1 flex-col gap-3 px-4 pb-5 lg:overflow-y-auto [&>*]:shrink-0">
      {/* Today's match, seen through the goal */}
      {pause?.now && !inProgress ? (
        <section className="card card-gold goal-view flex flex-col items-center gap-2 overflow-hidden px-4 pt-[84px] pb-6 text-center">
          <span className="text-[16px] text-text-2">Sljedeća utakmica</span>
          <strong className="font-display text-[68px] leading-none font-bold text-gold">{shortDate(pause.resumes)}</strong>
          <span className="text-[17px] font-semibold">Tada počinje liga za nagrade.</span>
        </section>
      ) : (
        <section className="card card-gold goal-view flex flex-col gap-3.5 overflow-hidden px-3.5 pt-[76px] pb-3.5">
          <MatchScore club={club} opponent={opponent} middle={match ? `${match.goalsFor}:${match.goalsAgainst}` : "danas"} big={Boolean(match)} />
          {finished && match ? (
            <MoveSquares history={match.history} />
          ) : (
            <>
              <ErrorText>{error}</ErrorText>
              <PrimaryButton onClick={onPlay} disabled={busy}>
                {busy ? "Učitavam…" : inProgress ? "Nastavi utakmicu" : "Igraj utakmicu"}
              </PrimaryButton>
              <div className="grid grid-cols-3 divide-x divide-white/15 pt-1 text-center">
                <Fact value={String(rules.questions)} label="pitanja" />
                <Fact value={String(Math.round((rules.questions * (rules.answerSeconds + 8)) / 60))} label="minute" />
                <Fact value="+3" label="za pobjedu" />
              </div>
            </>
          )}
        </section>
      )}

      {pending > 0 && <VarNote count={pending} />}
      {finished && match.corrected && <p className="m-0 px-1 text-[14px] text-text-2">Rezultat je naknadno ispravljen nakon provjere tvojih odgovora.</p>}

      {season && (
        <button type="button" onClick={onShowTable} className="card flex flex-col gap-1.5 px-4 py-3.5 text-left">
          <span className="flex items-baseline justify-between">
            <strong className="text-[16px]">{season.competition ?? monthName(date)}</strong>
            {left !== null && <span className="text-[14px] text-text-3">{leftText(left)}</span>}
          </span>
          <span className="flex items-baseline justify-between gap-3">
            <span className="flex items-baseline gap-2">
              <span className="font-display text-[44px] leading-none font-bold text-gold">{season.rank ? `${season.rank}.` : "–"}</span>
              <span className="text-[14px] text-text-2">{season.rank ? `mjesto od ${season.totalClubs}` : pause?.now ? `utakmice od ${shortDate(pause.resumes)}` : "odigraj prvu utakmicu"}</span>
            </span>
            <span className="flex items-baseline gap-2">
              <span className="font-display text-[38px] leading-none font-bold">{season.points}</span>
              <span className="text-[14px] text-text-2">{pointsWord(season.points)}</span>
            </span>
          </span>
        </button>
      )}

      {finished && !pause?.now && (
        <div className="card flex items-center gap-3.5 px-4 py-3">
          <Icon name="clock" className="text-gold" />
          <span className="flex-1 text-[15px] font-semibold">{pause ? "Nova utakmica" : "Nova utakmica za"}</span>
          <span className="font-display text-[26px] leading-none font-bold">
            {pause ? shortDate(pause.resumes) : <Countdown />}
          </span>
        </div>
      )}

      {form.length > 0 && <Form form={form} />}

      {rush && (
        <button type="button" onClick={onShowRush} className="card flex items-center gap-3 px-3.5 py-3 text-left">
          <StageThumb stage={10} className="h-[52px] w-[72px] flex-none rounded-xl" />
          <span className="flex min-w-0 flex-1 flex-col gap-1">
            <span className="font-display text-[22px] leading-none font-bold">Put do vrha</span>
            <span className="truncate text-[13px] text-text-2">
              {rush.record ? `Rekord drži ${rush.record.clubName}: ${rush.record.wins} ${winsWord(rush.record.wins)}` : "Od sela do krova svijeta. Rekord još niko ne drži."}
            </span>
          </span>
          <Icon name="next" size={18} className="text-text-3" />
        </button>
      )}

      {onShowDuel && (
        <button type="button" onClick={onShowDuel} className="card flex items-center gap-3 px-3.5 py-3 text-left">
          <span aria-hidden="true" className="stadium flex h-[52px] w-[72px] flex-none items-center justify-center rounded-xl font-display text-[22px] font-bold">
            1:1
          </span>
          <span className="flex min-w-0 flex-1 flex-col gap-1">
            <span className="font-display text-[22px] leading-none font-bold">El Clasico</span>
            <span className="truncate text-[13px] text-text-2">Uživo protiv prijatelja</span>
          </span>
          <Icon name="next" size={18} className="text-text-3" />
        </button>
      )}

      <ReminderCard />
      <InstallApp card />

      <MadeBy className="mt-auto pt-3 opacity-80" />

      {demo && finished && (
        <button type="button" onClick={onDemoReset} disabled={busy} className="h-11 rounded-xl border border-dashed border-line text-sm font-semibold text-text-2 disabled:opacity-60">
          Proba: igraj današnju utakmicu ponovo
        </button>
      )}
    </div>
  );
}

/** What waits in today's match: a number and a word. */
function Fact({ value, label }: { value: string; label: string }) {
  return (
    <span className="flex flex-col items-center gap-1">
      <span className="font-display text-[30px] leading-none font-bold text-gold tabular-nums">{value}</span>
      <span className="text-[14px] leading-none text-text-2">{label}</span>
    </span>
  );
}

const FORM_STYLE = {
  win: { letter: "P", label: "Pobjeda", bg: "#46C878" },
  draw: { letter: "N", label: "Neriješeno", bg: "#BCD0C3" },
  loss: { letter: "I", label: "Izgubljeno", bg: "#FF8A80" },
} as const;

/** Result of each of the last days, oldest first; "–" for a day without a match. */
function Form({ form }: { form: TodayView["form"] }) {
  const days = form.slice(-6);
  return (
    <div className="card flex items-center justify-between gap-3 px-4 py-3">
      <span className="text-[15px] font-semibold whitespace-nowrap">Zadnjih {days.length} dana</span>
      <span className="flex gap-1">
        {days.map((o, i) => (
          <span
            key={i}
            role="img"
            aria-label={o ? FORM_STYLE[o].label : "Nije igrano"}
            className="flex h-7 w-7 items-center justify-center rounded-md font-display text-[16px] font-bold text-bg"
            style={{ background: o ? FORM_STYLE[o].bg : "var(--color-track)", color: o ? undefined : "var(--color-text-3)" }}
          >
            {o ? FORM_STYLE[o].letter : "–"}
          </span>
        ))}
      </span>
    </div>
  );
}
