"use client";

import { useEffect, useState } from "react";
import type { MatchView } from "@/server/game";
import type { Club } from "@/server/repo";
import type { Opponent } from "@/domain/opponent";
import { Answers } from "../Answers";
import { Crest, ErrorText, MadeBy, VarNote } from "../parts";
import { OUTCOME, TIER_STYLES } from "../theme";
import type { Tier } from "@/domain/config";
import { dateLabel, matchesWord, monthName, untilMidnight, winsWord } from "../time";
import { serverNow, type TodayView } from "../api";
import { InstallApp } from "../InstallApp";
import { StageThumb } from "../Stage";
import { Reminder, ReminderOffer } from "../Reminder";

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
  form: TodayView["form"];
  /** The "Put do vrha" card, null while the mode is closed. */
  rush: TodayView["rush"];
  /** "El Clasico", if it is open to this player. */
  onShowDuel?: () => void;
  busy: boolean;
  error: string;
  demo: boolean;
  onPlay: () => void;
  onShowResult: () => void;
  onShowTable: () => void;
  onShowRush: () => void;
  onDemoReset: () => void;
  onLogout: () => void;
}

export function Today({ date, club, opponent, match, rules, season, form, rush, busy, error, demo, onPlay, onShowResult, onShowTable, onShowRush, onShowDuel, onDemoReset, onLogout }: Props) {
  const finished = match?.status === "finished";
  const inProgress = match?.status === "in_progress";
  const outcome = finished && match.result ? OUTCOME[match.result.outcome] : null;
  const formCard = form.length > 0 && (
    <div className="card p-4">
      <Form form={form} />
    </div>
  );
  const best = match && match.history.length ? (Math.max(...match.history.map((h) => h.tier)) as Tier) : null;

  return (
    <div className="flex flex-1 flex-col gap-3.5 overflow-y-auto px-4 pt-0.5 pb-5 [&>*]:shrink-0">
      <span className="flex items-center gap-2 px-1 text-[13px] font-semibold tracking-[1.5px] text-gold">
        <Icon d="M7 3v3M17 3v3M4 9h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z" />
        {dateLabel(date)}
      </span>

      {/* Match: night stadium */}
      <div className="stadium relative flex-none overflow-hidden rounded-[22px] border border-[rgba(92,196,122,0.3)] px-4 pt-4 pb-5 shadow-[0_18px_40px_rgba(0,0,0,0.4)]">
        <div className="relative mb-3 flex justify-center">
          <span className="flex items-center gap-1.5 rounded-full border border-accent/40 bg-black/45 px-3 py-1 text-[11px] font-bold tracking-[1.5px] text-white">
            {finished && <span className="flex h-4 w-4 items-center justify-center rounded-full bg-accent text-[10px] text-bg">✓</span>}
            {finished ? "ZAVRŠENO" : inProgress ? "UTAKMICA U TOKU" : "DERBI DANA"}
          </span>
        </div>
        <div className="relative flex items-center justify-between">
          <Team name={club.name} crestId={club.crestId} color={club.crestColor} mine />
          <span className={`font-display font-bold tracking-[2px] drop-shadow-[0_4px_12px_rgba(0,0,0,0.6)] ${finished || inProgress ? "text-[52px]" : "text-[30px]"}`}>
            {finished || inProgress ? `${match!.goalsFor} : ${match!.goalsAgainst}` : "VS"}
          </span>
          <Team name={opponent.name} crestId={opponent.crestId} color={opponent.color} />
        </div>
      </div>

      {/* Before the match: rules and the big button */}
      {!finished && (
        <div className="card flex flex-col gap-3.5 p-4">
          {!inProgress && (
            <div className="grid grid-cols-3 divide-x divide-white/10">
              <Stat value={String(rules.questions)} label="pitanja" />
              <Stat value={`${rules.answerSeconds}s`} label="po pitanju" />
              <Stat value={`~${Math.round((rules.questions * (rules.answerSeconds + 8)) / 60)}`} label="minute" />
            </div>
          )}
          <ErrorText>{error}</ErrorText>
          <button
            type="button"
            onClick={onPlay}
            disabled={busy}
            className="h-[58px] rounded-2xl bg-accent text-lg font-bold tracking-[0.5px] text-bg shadow-[0_8px_24px_rgba(63,191,110,0.35)] disabled:opacity-60"
          >
            {busy ? "Učitavam…" : inProgress ? "Nastavi utakmicu" : "Igraj utakmicu"}
          </button>
        </div>
      )}

      {/* After the match: form, result, answers */}
      {finished && match && outcome && (
        <>
          {formCard}
          <div className="card grid grid-cols-3 divide-x divide-white/10 py-3.5">
            <Fact icon="🎯" label="Rezultat" value={outcome.label} color={outcome.fg} />
            <Fact icon="🏆" label="Osvojeni bodovi" value={String(match.result!.points)} />
            <Fact icon="⚡" label="Najbolji potez" value={best !== null ? TIER_STYLES[best].move : "–"} color={best !== null ? TIER_STYLES[best].fg : undefined} small />
          </div>
          {match.history.some((h) => h.var === "pending") && <VarNote count={match.history.filter((h) => h.var === "pending").length} />}
          {match.corrected && <p className="m-0 px-1 text-[13px] text-text-2">Rezultat je naknadno ispravljen nakon provjere tvojih odgovora.</p>}
          <section className="flex flex-col gap-2.5" aria-labelledby="odgovori">
            <span className="flex items-center justify-between px-1">
              <h2 id="odgovori" className="m-0 text-[13px] font-bold tracking-[1.5px]">
                TVOJI ODGOVORI DANAS
              </h2>
              <button type="button" onClick={onShowResult} className="-my-2 py-2 text-[13px] font-semibold text-accent">
                Podijeli →
              </button>
            </span>
            <Answers review={match.review ?? []} />
          </section>
          <ReminderOffer />
        </>
      )}

      {!finished && formCard}

      {rush && (
        <button type="button" onClick={onShowRush} className="card flex items-center gap-3 !border-gold/45 px-3.5 py-3 text-left">
          <StageThumb stage={10} className="h-[52px] w-[72px] flex-none rounded-xl" />
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="font-display text-[20px] leading-none font-bold tracking-[0.5px]">PUT DO VRHA</span>
            <span className="truncate text-[13px] text-text-2">
              {rush.record ? `Rekord drži ${rush.record.clubName}: ${rush.record.wins} ${winsWord(rush.record.wins)}` : "Od sela do krova svijeta. Rekord još niko ne drži."}
            </span>
          </span>
          <span aria-hidden="true" className="text-[18px] font-bold text-gold">→</span>
        </button>
      )}

      {onShowDuel && (
        <button type="button" onClick={onShowDuel} className="card flex items-center gap-3 !border-gold/45 px-3.5 py-3 text-left">
          <span aria-hidden="true" className="stadium flex h-[52px] w-[72px] flex-none items-center justify-center rounded-xl font-display text-[22px] font-bold">
            1:1
          </span>
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="font-display text-[20px] leading-none font-bold tracking-[0.5px]">EL CLASICO</span>
            <span className="truncate text-[13px] text-text-2">Uživo protiv prijatelja</span>
          </span>
          <span aria-hidden="true" className="text-[18px] font-bold text-gold">→</span>
        </button>
      )}

      {/* Season */}
      {season && (
        <button type="button" onClick={onShowTable} className="card flex flex-col gap-2.5 p-4 text-left">
          <span className="flex items-center gap-2 text-[15px] font-semibold">
            <Icon d="M3 17l6-6 4 4 8-8M15 7h6v6" color="#3FBF6E" />
            {season.competition ? "Tvoja pozicija u takmičenju" : "Tvoja pozicija u sezoni"}
            <span className="ml-auto text-[12px] font-semibold tracking-[1px] text-text-3">{season.competition ? "🏆" : monthName(date).toUpperCase()}</span>
          </span>
          <span className="flex items-center">
            <span className="flex flex-1 items-end gap-3">
              <span className="font-display text-[56px] leading-[0.85] font-bold">{season.rank ? `${season.rank}.` : "–"}</span>
              <span className="pb-1 text-[15px] text-text-2">{season.rank ? `od ${season.totalClubs} klubova` : "Odigraj prvu utakmicu"}</span>
            </span>
            <span className="flex flex-col items-center gap-0.5 border-l border-white/10 pl-5">
              <span className="text-[12px] text-text-3">⭐ Bodova</span>
              <span className="font-display text-[28px] leading-none font-bold">{season.points}</span>
              <span className="text-[11px] text-text-4">
                {season.played} {matchesWord(season.played)}
              </span>
            </span>
          </span>
        </button>
      )}

      {/* Next match */}
      {finished && (
        <div className="card flex items-center gap-3 py-3 pr-3 pl-4">
          <Icon d="M12 7v5l3 2M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z" color="#3FBF6E" size={26} />
          <span className="flex flex-1 flex-col text-[13px] leading-tight text-text-2">
            Sljedeća utakmica za
            <span className="text-[17px] font-bold">
              <Countdown />
            </span>
          </span>
          <button type="button" onClick={onShowTable} className="h-11 rounded-xl bg-accent px-4 text-[14px] font-bold text-bg">
            Pogledaj tabelu →
          </button>
        </div>
      )}

      <div className="flex flex-wrap gap-2.5">
        <InstallApp />
        <Reminder withOffer={finished} />
      </div>

      {/* On a computer it is in the top bar. */}
      <button type="button" onClick={onLogout} disabled={busy} className="mt-auto self-center px-4 py-2 text-[13px] font-semibold text-text-3 lg:hidden">
        Odjava
      </button>
      <MadeBy className="opacity-80 lg:mt-auto lg:pt-2" />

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

/** Small line icon (24×24 path). */
function Icon({ d, color = "currentColor", size = 18 }: { d: string; color?: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="flex-none">
      <path d={d} />
    </svg>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <div className="flex flex-col items-center gap-0.5">
      <span className="font-display text-[26px] leading-none font-bold text-white">{value}</span>
      <span className="text-[11px] tracking-[0.5px] text-text-3">{label}</span>
    </div>
  );
}

function Fact({ icon, label, value, color, small }: { icon: string; label: string; value: string; color?: string; small?: boolean }) {
  return (
    <div className="flex flex-col items-center gap-1 px-1.5 text-center">
      <span className="text-[11px] leading-tight text-text-3">
        <span aria-hidden="true">{icon}</span> {label}
      </span>
      <span className={`font-bold ${small ? "text-[14px]" : "font-display text-[22px] leading-none"}`} style={{ color: color ?? "#FFFFFF" }}>
        {value}
      </span>
    </div>
  );
}

const FORM_STYLE = {
  win: { letter: "P", label: "Pobjeda", bg: "#2FA45C" },
  draw: { letter: "N", label: "Neriješeno", bg: "#3A82C9" },
  loss: { letter: "I", label: "Izgubljeno", bg: "#D9534B" },
} as const;

/** "Forma": result of each of the last days, oldest first; "–" for a day without a match. */
function Form({ form }: { form: TodayView["form"] }) {
  return (
    <div className="flex flex-col gap-2.5">
      <span className="flex items-center gap-2 text-[13px] font-bold tracking-[1.5px]">
        <Icon d="M6 20V14M12 20V8M18 20V4" color="#3FBF6E" />
        FORMA
        <span className="ml-auto text-[11px] font-semibold tracking-normal text-text-3">zadnjih {form.length} dana</span>
      </span>
      <span className="grid grid-cols-8 gap-1.5">
        {form.map((o, i) => (
          <span
            key={i}
            title={o ? FORM_STYLE[o].label : "Nije igrano"}
            aria-label={o ? FORM_STYLE[o].label : "Nije igrano"}
            className="flex h-8 items-center justify-center rounded-[8px] text-[14px] font-bold text-white"
            style={{ background: o ? FORM_STYLE[o].bg : "rgba(255,255,255,0.1)", color: o ? "#FFFFFF" : "#9DB3A4" }}
          >
            {o ? FORM_STYLE[o].letter : "–"}
          </span>
        ))}
      </span>
    </div>
  );
}

function Team({ name, crestId, color, mine = false }: { name: string; crestId: number | null; color: number; mine?: boolean }) {
  return (
    <div className="flex w-28 flex-col items-center gap-2 text-center">
      <span className="drop-shadow-[0_6px_14px_rgba(0,0,0,0.55)]">
        <Crest crestId={crestId} color={color} size={72} />
      </span>
      <span className="font-display text-lg leading-[1.05] font-bold tracking-[0.5px] break-words">{name.toUpperCase()}</span>
      <span
        className={`rounded-full px-2 py-0.5 text-[10px] font-bold tracking-[2px] ${mine ? "bg-gold text-bg" : "bg-black/35 text-[#E8F3E9]"}`}
      >
        {mine ? "TI" : "GOST"}
      </span>
    </div>
  );
}
