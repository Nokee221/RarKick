"use client";

import { useCallback, useEffect, useState } from "react";
import type { MatchView } from "@/server/game";
import type { Club } from "@/server/repo";
import type { RushHome, RushMatchRules, RushRunView, RushView } from "@/server/rush";
import type { RushRow } from "@/server/rushStore";
import { LEAGUES } from "@/domain/rush";
import { ApiError, api, errorMessage } from "../api";
import { Crest, ErrorText, OutlineButton, PrimaryButton, TierBadge } from "../parts";
import { playSound } from "../sound";
import { Pitch } from "../Pitch";
import { StageThumb } from "../Stage";
import { OUTCOME, answerSquare, signed } from "../theme";
import { winsWord } from "../time";
import { useScrollTop } from "../useScrollTop";
import { Match, type MatchActions } from "./Match";

const triesWord = (n: number) => (n === 1 ? "1 pokušaj" : `${n} pokušaja`);

/** What gets harder from one league to the next: only what changes. */
export function whatChanges(from: RushMatchRules, to: RushMatchRules): Array<[label: string, before: string, after: string]> {
  const rows: Array<[string, string, string]> = [
    ["Vrijeme po pitanju", `${from.answerSeconds} s`, `${to.answerSeconds} s`],
    ["Pokušaji po pitanju", String(from.tries), String(to.tries)],
    ["Netačan odgovor", signed(from.tierDeltas[0]), signed(to.tierDeltas[0])],
    ["Čest odgovor", signed(from.tierDeltas[1]), signed(to.tierDeltas[1])],
    ["Srednji odgovor", signed(from.tierDeltas[2]), signed(to.tierDeltas[2])],
    ["Rijedak odgovor", signed(from.tierDeltas[3]), signed(to.tierDeltas[3])],
    ["Početni rezultat", `0:${from.lead}`, `0:${to.lead}`],
  ];
  return rows.filter(([, before, after]) => before !== after);
}

export function rushShareText(run: RushRunView): string {
  return `Put do vrha · Dnevni derbi\n⛰️ ${run.wins} ${winsWord(run.wins)} zaredom · stigao do: ${run.current.name}\nMožeš li dalje?\nhttps://dnevniderbi.com`;
}

type Screen = "home" | "match" | "between";

export function Rush({ club, onPlaying }: { club: Club; onPlaying: (playing: boolean) => void }) {
  const [home, setHome] = useState<RushHome | null>(null);
  const [view, setView] = useState<RushView | null>(null);
  const [screen, setScreen] = useState<Screen>("home");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useScrollTop(screen);

  const go = useCallback(
    (s: Screen) => {
      setScreen(s);
      onPlaying(s !== "home");
    },
    [onPlaying],
  );
  const refresh = useCallback(() => api.rush().then(setHome, (e) => setError(errorMessage(e))), []);

  useEffect(() => {
    let live = true;
    api.rush().then(
      (h) => live && setHome(h),
      (e) => live && setError(errorMessage(e)),
    );
    return () => {
      live = false;
      onPlaying(false);
    };
  }, [onPlaying]);

  // Leaving ends the run, so the browser asks first where it can.
  const running = screen !== "home" && view?.run.status === "in_progress";
  useEffect(() => {
    if (!running) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [running]);

  /** The run was ended elsewhere (another tab started a new one). */
  const lost = useCallback(
    (e: unknown) => {
      if (e instanceof ApiError && e.code === "no_open_match") {
        go("home");
        void refresh();
        setError("Ovaj niz je završen.");
      }
      throw e;
    },
    [go, refresh],
  );

  async function open(load: () => Promise<RushView>) {
    setBusy(true);
    setError("");
    try {
      const v = await load();
      setView(v);
      go(v.match.status === "finished" ? "between" : "match");
    } catch (e) {
      setError(errorMessage(e));
      if (e instanceof ApiError && e.code !== "no_open_match") void api.rush().then(setHome, () => undefined);
    } finally {
      setBusy(false);
    }
  }

  const runId = view?.run.id ?? "";
  const [actions, setActions] = useState<{ run: string; actions: MatchActions } | null>(null);
  if (runId && actions?.run !== runId) {
    const keep = (v: RushView) => {
      setView(v);
      return v.match;
    };
    setActions({
      run: runId,
      actions: {
        answer: async (position, answer) => {
          const r = await api.rushAnswer(runId, position, answer);
          setView({ match: r.match, run: r.run });
          return r;
        },
        next: () => api.rushNext(runId).then(keep, lost),
        current: () => api.rushCurrent(runId).then(keep, lost),
      },
    });
  }

  const onMatch = useCallback((match: MatchView) => setView((v) => v && { ...v, match }), []);
  const onFinished = useCallback(
    (match: MatchView) => {
      setView((v) => v && { ...v, match });
      go("between");
      // The records with this match in them.
      void refresh();
    },
    [go, refresh],
  );

  if (screen === "match" && view && actions?.run === runId) {
    const { no, name, stage, tries, lead } = view.run.current;
    return (
      <Match
        key={`${runId}:${no}`}
        club={club}
        match={view.match}
        onMatch={onMatch}
        onFinished={onFinished}
        actions={actions.actions}
        stage={stage}
        label={`${no}. UTAKMICA · ${name.toUpperCase()}`}
        hint={`${tries > 1 ? `Imaš ${triesWord(tries)} dok traje vrijeme.` : "Samo jedan pokušaj."}${lead ? " Protivnik je krenuo s prednošću." : " Samo pobjeda vodi dalje."}`}
      />
    );
  }

  if (screen === "between" && view)
    return (
      <Between
        key={`${runId}:${view.run.current.no}`}
        club={club}
        view={view}
        home={home}
        busy={busy}
        error={error}
        onNext={() => open(() => api.rushNext(runId).catch(lost) as Promise<RushView>)}
        onHome={() => {
          go("home");
          setError("");
          void refresh();
        }}
      />
    );

  return <Home club={club} home={home} busy={busy} error={error} onStart={() => open(api.rushStart)} />;
}

function Home({ club, home, busy, error, onStart }: { club: Club; home: RushHome | null; busy: boolean; error: string; onStart: () => void }) {
  if (!home) return <div className="flex flex-1 items-center justify-center px-8 text-center text-text-3">{error || "Učitavam…"}</div>;
  const { records, bestLeague, runsLeft, runsPerDay } = home;
  const canPlay = runsLeft > 0;

  return (
    <div className="flex flex-1 flex-col gap-3.5 lg:overflow-y-auto px-4 pt-0.5 pb-5 [&>*]:shrink-0">
      <Ground stage={Math.min(LEAGUES.length, Math.max(0, bestLeague) + 1)} club={club}>
        <span className="font-display text-[30px] leading-none font-bold tracking-[0.5px]">OD SELA DO KROVA SVIJETA</span>
        <span className="mt-1.5 text-[14px] leading-snug text-white/85">Dvije pobjede vode u višu ligu. Neriješeno ili poraz, i put je gotov.</span>
      </Ground>

      <ErrorText>{error}</ErrorText>
      <button
        type="button"
        onClick={onStart}
        disabled={busy || !canPlay}
        className="h-[58px] rounded-2xl bg-accent text-lg font-bold tracking-[0.5px] text-bg shadow-[0_8px_24px_rgba(63,191,110,0.35)] disabled:opacity-60 disabled:shadow-none"
      >
        {busy ? "Učitavam…" : canPlay ? "Kreni na put" : "Za danas je dosta"}
      </button>
      <span className="-mt-1 text-center text-[13px] leading-normal text-text-3">
        {canPlay ? `Danas imaš još ${triesWord(runsLeft)} od ${runsPerDay}. Ako izađeš iz igre, pokušaj je potrošen.` : "Novi pokušaji stižu u ponoć."}
      </span>

      <div className="grid grid-cols-2 gap-3">
        <Best title="REKORD" row={records.record} empty="Još ga niko ne drži." gold />
        <Best title="TVOJ REKORD" row={records.me} empty="Čeka prvu pobjedu." />
      </div>

      <Ladder best={bestLeague} />
      <span className="text-xs leading-normal text-text-3">Ovaj mod ne utiče na dnevnu utakmicu ni na njenu tabelu.</span>
    </div>
  );
}

/** The ground of a league with the teams on it, and a caption under it. */
function Ground({ stage, club, children }: { stage: number; club: Club; children: React.ReactNode }) {
  return (
    <div className="card overflow-hidden !rounded-[22px]">
      <div aria-hidden="true">
        <Pitch ball={0} possession={null} myColor={club.crestColor} oppColor={(club.crestColor + 1) % 6} stage={stage} />
      </div>
      <div className="flex flex-col px-4 py-3.5">{children}</div>
    </div>
  );
}

function Best({ title, row, empty, gold = false }: { title: string; row: RushRow | null; empty: string; gold?: boolean }) {
  return (
    <div className={`card flex min-w-0 flex-col gap-2 p-3.5 ${gold ? "!border-gold/50" : ""}`}>
      <span className={`text-[11px] font-bold tracking-[1.5px] ${gold ? "text-gold" : "text-text-3"}`}>{title}</span>
      {row ? (
        <>
          <span className="flex items-end gap-2">
            <span className="font-display text-[46px] leading-[0.85] font-bold">{row.wins}</span>
            <span className="text-[13px] text-text-2">{winsWord(row.wins)}</span>
          </span>
          <span className="flex min-w-0 items-center gap-2">
            <Crest crestId={row.crestId} color={row.crestColor} size={22} />
            <span className="truncate text-[13px] font-semibold">{row.clubName}</span>
          </span>
        </>
      ) : (
        <span className="text-[13px] text-text-3">{empty}</span>
      )}
    </div>
  );
}

/** The way up, top league first. Grounds not reached yet stay a secret. */
function Ladder({ best }: { best: number }) {
  return (
    <ol className="card m-0 flex list-none flex-col gap-0 overflow-hidden p-0" aria-label="Lige">
      <li className="px-3.5 py-3 text-[13px] text-text-3">
        {best >= LEAGUES.length ? <b className="text-gold">Legende igre {best - LEAGUES.length + 1}: iznad krova svijeta</b> : "Iznad krova svijeta čekaju Legende igre, i nema kraja."}
      </li>
      {LEAGUES.map((l, i) => ({ l, i }))
        .reverse()
        .map(({ l, i }) => {
          const reached = i <= Math.max(0, best);
          const here = i === Math.min(best, LEAGUES.length - 1);
          return (
            <li key={l.name} className={`flex items-center gap-3 border-t px-3 py-2 ${here ? "border-accent/60 bg-accent/15" : "border-white/8"}`}>
              {reached ? (
                <StageThumb stage={l.stage} className="h-[38px] w-[76px] flex-none rounded-lg" />
              ) : (
                <span aria-hidden="true" className="flex h-[38px] w-[76px] flex-none items-center justify-center rounded-lg bg-black/35 text-[15px]">
                  🔒
                </span>
              )}
              <span className={`flex-1 text-[15px] font-semibold ${reached ? "" : "text-text-3"}`}>{l.name}</span>
              {here && <span className="text-[12px] font-semibold text-accent">Najdalje si stigao</span>}
            </li>
          );
        })}
    </ol>
  );
}

/** After each match: on to the next one, up a league, or the end of the road. */
function Between({ club, view, home, busy, error, onNext, onHome }: { club: Club; view: RushView; home: RushHome | null; busy: boolean; error: string; onNext: () => void; onHome: () => void }) {
  const [copied, setCopied] = useState(false);
  /** A double tap on "Pogledaj rezultat" would land on the button of this screen and skip it. */
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setReady(true), 900);
    return () => clearTimeout(t);
  }, []);
  const { match, run } = view;
  const outcome = OUTCOME[match.result!.outcome];
  const over = run.status === "finished";
  const promoted = !over && run.next.leagueIndex > run.current.leagueIndex;
  const { record, me } = home?.records ?? { record: null, me: null };
  const holder = over && run.wins > 0 && record !== null && record.userId === me?.userId && me.wins === run.wins;

  useEffect(() => {
    if (promoted) playSound("goal");
  }, [promoted]);

  async function share() {
    const text = rushShareText(run);
    try {
      if (navigator.share) await navigator.share({ text });
      else {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }
    } catch {
      // Share sheet closed: nothing to do.
    }
  }

  const score = (
    <div className="flex items-center justify-center gap-[18px]">
      <Crest crestId={club.crestId} color={club.crestColor} size={34} />
      <span className="font-display text-[44px] leading-none font-bold tracking-[3px]">
        {match.goalsFor}:{match.goalsAgainst}
      </span>
      <Crest crestId={match.opponent.crestId} color={match.opponent.color} size={34} />
    </div>
  );

  if (promoted)
    return (
      <div className={`arena arena-${run.next.stage} flex flex-1 flex-col gap-4 lg:overflow-y-auto px-5 pt-6 pb-6 [&>*]:shrink-0`}>
        {score}
        <div className="promo-card text-center">
          <Ground stage={run.next.stage} club={club}>
            <span className="promo-title text-[12px] font-bold tracking-[3px] text-gold">{run.next.lead ? "IDEŠ DALJE" : "ULAZIŠ U VIŠU LIGU"}</span>
            <span className="promo-title mt-1 font-display text-[42px] leading-none font-bold tracking-[1px]">{run.next.name.toUpperCase()}</span>
          </Ground>
        </div>
        <div className="card flex flex-col p-4">
          <span className="pb-1 text-[13px] font-semibold text-text-2">Ovdje je teže:</span>
          {whatChanges(run.current, run.next).map(([label, before, after], i) => (
            <span key={label} className="promo-rule flex items-center justify-between border-t border-white/8 py-2.5 text-[15px] first-of-type:border-t-0" style={{ animationDelay: `${0.7 + i * 0.25}s` }}>
              {label}
              <span className="flex items-center gap-2.5 font-display text-[22px] leading-none font-bold tabular-nums">
                <span className="text-text-3">{before}</span>
                <span aria-label="sada" className="text-[14px] text-text-3">→</span>
                <span className="text-[#FF8A80]">{after}</span>
              </span>
            </span>
          ))}
        </div>
        <ErrorText>{error}</ErrorText>
        <PrimaryButton onClick={onNext} disabled={busy || !ready}>
          {busy ? "Učitavam…" : "Izađi na teren"}
        </PrimaryButton>
      </div>
    );

  const again = home && home.runsLeft > 0 ? "Kreni ispočetka" : "Nazad";
  const toRecord = (record?.wins ?? 0) - run.wins;
  return (
    <div className={`arena arena-${run.current.stage} flex flex-1 flex-col gap-4 lg:overflow-y-auto px-5 pt-6 pb-6 [&>*]:shrink-0`}>
      <span className="text-center text-[11px] font-semibold tracking-[2px] text-gold">
        {run.current.no}. UTAKMICA · {run.current.name.toUpperCase()}
      </span>
      {score}
      <span className="self-center rounded-full bg-[rgba(13,26,18,0.75)] px-3.5 py-[7px] text-[13px] font-bold tracking-[1px]" style={{ color: outcome.fg }}>
        {outcome.label.toUpperCase()}
      </span>

      <div className={`card flex items-center justify-between gap-3 px-[18px] py-4 ${holder ? "!border-gold" : ""}`}>
        <span className="flex min-w-0 flex-col gap-1">
          <span className="text-[11px] font-bold tracking-[1.5px] text-gold">{over ? (holder ? "NOVI REKORD JE TVOJ!" : "KRAJ PUTA") : "TVOJ NIZ"}</span>
          <span className="text-[14px] text-text-2">
            {over ? (me ? `Tvoj rekord: ${me.wins} ${winsWord(me.wins)}` : "Za upis treba bar jedna pobjeda.") : toRecord > 0 ? `Do rekorda fali: ${toRecord}` : "Na rekordu si!"}
          </span>
        </span>
        <span className="flex flex-col items-center">
          <span className="font-display text-[48px] leading-[0.85] font-bold">{run.wins}</span>
          <span className="text-[12px] text-text-2">{winsWord(run.wins)}</span>
        </span>
      </div>

      {!over && <p className="m-0 text-center text-[15px] text-text-2">Još jedna pobjeda i ideš u višu ligu.</p>}
      <ErrorText>{error}</ErrorText>
      {over ? (
        <>
          {/* Nothing to brag about after a first-match exit: then trying again comes first. */}
          {run.wins > 0 && <PrimaryButton onClick={share}>{copied ? "Kopirano!" : "Izazovi raju"}</PrimaryButton>}
          {run.wins > 0 ? <OutlineButton onClick={() => ready && onHome()}>{again}</OutlineButton> : <PrimaryButton onClick={onHome} disabled={!ready}>{again}</PrimaryButton>}
        </>
      ) : (
        <PrimaryButton onClick={onNext} disabled={busy || !ready}>
          {busy ? "Učitavam…" : "Sljedeća utakmica"}
        </PrimaryButton>
      )}

      <ol className="m-0 flex list-none flex-col rounded-[20px] border border-line bg-surface p-0">
        {(match.review ?? []).map((r, i) => (
          <li key={r.position} className="flex items-center gap-2.5 px-3.5 py-[11px]" style={{ borderTop: i ? "1px solid #22372A" : "none" }}>
            <span className="h-3 w-3 flex-none rounded-[3px]" style={{ background: answerSquare(match.history[i]).square }} aria-hidden="true" />
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="text-[11px] text-text-3">{r.shortLabel}</span>
              <span className="text-[15px] font-semibold [overflow-wrap:anywhere]">{r.answer ?? (r.timedOut ? "Isteklo vrijeme" : r.input.trim() || "Bez odgovora")}</span>
            </span>
            <TierBadge tier={r.tier} small />
            <span className="w-[26px] flex-none text-right font-display text-xl font-bold" style={{ color: r.delta > 0 ? "#3FBF6E" : r.delta < 0 ? "#FF8A80" : "#C7D3CB" }}>
              {signed(r.delta)}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}
