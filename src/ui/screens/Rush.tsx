"use client";

import { useCallback, useEffect, useState } from "react";
import type { MatchView } from "@/server/game";
import type { Club } from "@/server/repo";
import type { RushHome, RushMatchRules, RushRunView, RushView } from "@/server/rush";
import type { RushRow } from "@/server/rushStore";
import { ApiError, api, errorMessage } from "../api";
import { Crest, ErrorText, OutlineButton, PitchLines, PrimaryButton, TierBadge } from "../parts";
import { OUTCOME, answerSquare, signed } from "../theme";
import { winsWord } from "../time";
import { Match, type MatchActions } from "./Match";

/** The three things that change from wave to wave. */
function RuleChips({ rules }: { rules: RushMatchRules }) {
  const chips: Array<[string, string]> = [
    [`${rules.answerSeconds} s`, "po pitanju"],
    [signed(rules.tierDeltas[1]), "čest odgovor"],
    [signed(rules.tierDeltas[2]), "srednji odgovor"],
    [signed(rules.tierDeltas[0]), "netačno"],
  ];
  return (
    <div className="grid grid-cols-4 divide-x divide-white/10">
      {chips.map(([value, label]) => (
        <div key={label} className="flex flex-col items-center gap-0.5 px-1 text-center">
          <span className="font-display text-[24px] leading-none font-bold">{value}</span>
          <span className="text-[11px] leading-tight text-text-3">{label}</span>
        </div>
      ))}
    </div>
  );
}

export function rushShareText(run: RushRunView): string {
  return `Zidare · Dnevni derbi\n🧱 ${run.wins} ${winsWord(run.wins)} · stigao do: ${run.current.waveName}\nMožeš li bolje?\nhttps://dnevniderbi.com`;
}

type Stage = "home" | "match" | "between";

export function Rush({ club, onPlaying }: { club: Club; onPlaying: (playing: boolean) => void }) {
  const [home, setHome] = useState<RushHome | null>(null);
  const [view, setView] = useState<RushView | null>(null);
  const [stage, setStage] = useState<Stage>("home");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const go = useCallback(
    (s: Stage) => {
      setStage(s);
      onPlaying(s !== "home");
    },
    [onPlaying],
  );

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

  const start = useCallback(async () => {
    setBusy(true);
    setError("");
    try {
      const v = await api.rushStart();
      setView(v);
      go(v.match.status === "finished" ? "between" : "match");
    } catch (e) {
      setError(errorMessage(e));
      // Another tab may have moved the run on: show where it stands.
      if (e instanceof ApiError) await api.rush().then(setHome, () => undefined);
    } finally {
      setBusy(false);
    }
  }, [go]);

  const [actions] = useState<MatchActions>(() => {
    const keep = (v: RushView) => {
      setView(v);
      return v.match;
    };
    return {
      answer: async (position, answer) => {
        const r = await api.rushAnswer(position, answer);
        setView({ match: r.match, run: r.run });
        return r;
      },
      next: () => api.rushNext().then(keep),
      current: () => api.rushCurrent().then(keep),
    };
  });

  const onMatch = useCallback((match: MatchView) => setView((v) => v && { ...v, match }), []);
  const onFinished = useCallback(
    (match: MatchView) => {
      setView((v) => v && { ...v, match });
      go("between");
      // The table with this match in it, for the record line.
      api.rush().then(setHome, () => undefined);
    },
    [go],
  );

  if (stage === "match" && view)
    return (
      <Match
        key={view.run.current.no}
        club={club}
        match={view.match}
        onMatch={onMatch}
        onFinished={onFinished}
        actions={actions}
        label={`${view.run.current.no}. UTAKMICA · ${view.run.current.waveName.toUpperCase()}`}
        hint="Ako odgovora nema na listi, probaj drugi dok traje vrijeme."
      />
    );

  if (stage === "between" && view)
    return (
      <Between
        club={club}
        view={view}
        home={home}
        busy={busy}
        error={error}
        onNext={start}
        onHome={() => {
          go("home");
          setError("");
        }}
      />
    );

  return <Home home={home} busy={busy} error={error} onStart={start} />;
}

function Home({ home, busy, error, onStart }: { home: RushHome | null; busy: boolean; error: string; onStart: () => void }) {
  if (!home) return <div className="flex flex-1 items-center justify-center px-8 text-center text-text-3">{error || "Učitavam…"}</div>;
  const { table, open, runsLeft, runsPerDay } = home;
  const record = table.top[0] ?? null;
  const mine = record !== null && record.userId === table.me?.userId;
  const canPlay = open !== null || runsLeft > 0;

  return (
    <div className="flex flex-1 flex-col gap-3.5 overflow-y-auto px-4 pt-0.5 pb-5 [&>*]:shrink-0">
      <div className="wall relative flex flex-col items-center gap-2 overflow-hidden rounded-[22px] border border-gold/35 px-4 py-5 text-center shadow-[0_18px_40px_rgba(0,0,0,0.4)]">
        <span className="rounded-full bg-black/45 px-3 py-1 text-[11px] font-bold tracking-[1.5px] text-gold">{record ? "DRŽI REKORD" : "REKORD JOŠ NEMA GAZDU"}</span>
        {record ? (
          <>
            <span className="flex items-center gap-3">
              <Crest crestId={record.crestId} color={record.crestColor} size={48} />
              <span className="font-display text-[76px] leading-[0.85] font-bold drop-shadow-[0_4px_12px_rgba(0,0,0,0.6)]">{record.wins}</span>
            </span>
            <span className="max-w-full truncate font-display text-[22px] leading-none font-bold tracking-[0.5px]">{mine ? "TI SI GAZDA ZIDA" : record.clubName.toUpperCase()}</span>
            <span className="text-[13px] text-[#EAD9CF]">{winsWord(record.wins)} bez poraza{mine ? "" : ` · ${record.displayName}`}</span>
          </>
        ) : (
          <span className="text-[15px] text-[#EAD9CF]">Prva pobjeda te upisuje na zid.</span>
        )}
      </div>

      <div className="card flex flex-col gap-3.5 p-4">
        <p className="m-0 text-[15px] leading-normal text-text-2">
          Igraš utakmicu za utakmicom dok ne izgubiš. Svake dvije utakmice protivnik je teži. Neriješeno te vodi dalje, ali broje se samo pobjede.
        </p>
        {open ? (
          <div className="flex items-center justify-between rounded-[14px] bg-accent/12 px-3.5 py-3">
            <span className="text-[14px] font-semibold">
              Niz u toku: {open.run.wins} {winsWord(open.run.wins)}
            </span>
            <span className="text-[13px] text-text-2">{open.match.status === "finished" ? open.run.next.waveName : open.run.current.waveName}</span>
          </div>
        ) : (
          <RuleChips rules={home.first} />
        )}
        <ErrorText>{error}</ErrorText>
        <button
          type="button"
          onClick={onStart}
          disabled={busy || !canPlay}
          className="h-[58px] rounded-2xl bg-accent text-lg font-bold tracking-[0.5px] text-bg shadow-[0_8px_24px_rgba(63,191,110,0.35)] disabled:opacity-60 disabled:shadow-none"
        >
          {busy ? "Učitavam…" : open ? "Nastavi niz" : canPlay ? "Zidaj" : "Za danas je dosta"}
        </button>
        <span className="text-center text-[13px] text-text-3">
          {canPlay || open ? `Danas ti je ostalo pokušaja: ${runsLeft} od ${runsPerDay}` : "Novi pokušaji stižu u ponoć."}
        </span>
      </div>

      <RecordTable table={table} />
      <span className="text-xs leading-normal text-text-3">
        Računa se tvoj najbolji niz: pobjede, pa gol-razlika, dati golovi i brzina. Ne utiče na dnevnu utakmicu ni na njenu tabelu.
      </span>
    </div>
  );
}

const MEDALS = ["🥇", "🥈", "🥉"];

function RecordTable({ table }: { table: RushHome["table"] }) {
  return (
    <div className="card flex flex-col overflow-hidden text-[13px]" role="table" aria-label="Rekordi">
      <div className="flex items-center gap-1.5 px-3 py-2.5 text-[11px] font-semibold tracking-[1px] text-text-3" role="row">
        <span className="w-8" role="columnheader">#</span>
        <span className="flex-1" role="columnheader">KLUB</span>
        <span className="w-9 text-center" role="columnheader" aria-label="Gol-razlika">GR</span>
        <span className="w-[70px] text-right" role="columnheader">POBJEDE</span>
      </div>
      {table.top.length === 0 && <div className="border-t border-white/8 px-3 py-6 text-center text-text-3">Zid je prazan. Budi prvi.</div>}
      {table.top.map((r) => (
        <Row key={r.userId} row={r} mine={r.userId === table.me?.userId} />
      ))}
      {table.around.length > 0 && (
        <>
          <div className="border-t border-white/8 px-3 py-1 text-center text-text-4" aria-hidden="true">
            · · ·
          </div>
          {table.around.map((r) => (
            <Row key={r.userId} row={r} mine={r.userId === table.me?.userId} />
          ))}
        </>
      )}
    </div>
  );
}

function Row({ row, mine }: { row: RushRow; mine: boolean }) {
  return (
    <div
      className={`flex items-center gap-1.5 border-t px-3 py-2.5 tabular-nums ${mine ? "border-accent/60 bg-accent/15 shadow-[inset_3px_0_0_#3FBF6E]" : "border-white/8"}`}
      role="row"
      aria-current={mine ? "true" : undefined}
    >
      <span className="w-8 font-display text-[18px] font-bold" role="cell">
        {row.rank <= 3 ? <span aria-label={`${row.rank}.`}>{MEDALS[row.rank - 1]}</span> : row.rank}
      </span>
      <span className="flex min-w-0 flex-1 items-center gap-2.5" role="cell">
        <Crest crestId={row.crestId} color={row.crestColor} size={26} />
        <span className="flex min-w-0 flex-col">
          <span className="truncate text-[14px] font-semibold">{row.clubName}</span>
          <span className="truncate text-[11px] text-text-3">{row.displayName}</span>
        </span>
      </span>
      <span className="w-9 text-center text-[#C7D3CB]" role="cell">{signed(row.goalDiff)}</span>
      <span className="w-[70px] text-right font-display text-[20px] font-bold" role="cell">{row.wins}</span>
    </div>
  );
}

/** After each match: go on to the next opponent, or the end of the run. */
function Between({ club, view, home, busy, error, onNext, onHome }: { club: Club; view: RushView; home: RushHome | null; busy: boolean; error: string; onNext: () => void; onHome: () => void }) {
  const [copied, setCopied] = useState(false);
  const { match, run } = view;
  const outcome = OUTCOME[match.result!.outcome];
  const over = run.status === "finished";
  const newWave = !over && run.next.wave > run.current.wave;
  const me = home?.table.me ?? null;
  const holder = over && run.wins > 0 && me?.rank === 1 && me.wins === run.wins;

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

  return (
    <div className="flex flex-1 flex-col gap-4 overflow-y-auto px-5 pt-5 pb-6 [&>*]:shrink-0">
      <div className="pitch relative flex flex-col items-center gap-3 overflow-hidden rounded-[22px] px-5 py-5 shadow-[0_18px_40px_rgba(0,0,0,0.35)]">
        <PitchLines />
        <span className="relative text-[11px] font-semibold tracking-[2px] text-gold">
          {run.current.no}. UTAKMICA · {run.current.waveName.toUpperCase()}
        </span>
        <div className="relative flex items-center gap-[18px]">
          <Crest crestId={club.crestId} color={club.crestColor} size={40} />
          <span className="font-display text-[56px] leading-none font-bold tracking-[3px]">
            {match.goalsFor}:{match.goalsAgainst}
          </span>
          <Crest crestId={match.opponent.crestId} color={match.opponent.color} size={40} />
        </div>
        <span className="relative rounded-full bg-[rgba(13,26,18,0.75)] px-3.5 py-[7px] text-[13px] font-bold tracking-[1px]" style={{ color: outcome.fg }}>
          {outcome.label.toUpperCase()}
        </span>
      </div>

      <div className="wall flex items-center justify-between gap-3 rounded-[20px] border border-gold/35 px-[18px] py-4">
        <span className="flex min-w-0 flex-col gap-1">
          <span className="text-[11px] font-bold tracking-[1.5px] text-gold">{over ? (holder ? "NOVI REKORD, DRŽIŠ ZID!" : "KRAJ NIZA") : "TVOJ NIZ"}</span>
          <span className="text-[14px] text-[#EAD9CF]">
            {over
              ? me
                ? `Najbolji niz ti je ${me.wins}, ${me.rank}. mjesto od ${home!.table.total}`
                : "Za upis na zid treba bar jedna pobjeda."
              : `Do rekorda: ${Math.max(0, (home?.table.top[0]?.wins ?? 0) - run.wins) || "tu si!"}`}
          </span>
        </span>
        <span className="flex flex-col items-center">
          <span className="font-display text-[48px] leading-[0.85] font-bold">{run.wins}</span>
          <span className="text-[12px] text-[#EAD9CF]">{winsWord(run.wins)}</span>
        </span>
      </div>

      {!over && (
        <div className="card flex flex-col gap-3.5 p-4">
          <span className="flex items-center justify-between text-[13px] font-bold tracking-[1px]">
            {run.next.no}. UTAKMICA · {run.next.waveName.toUpperCase()}
            {newWave && <span className="rounded-full bg-gold px-2.5 py-1 text-[11px] text-bg">TEŽI PROTIVNIK</span>}
          </span>
          <RuleChips rules={run.next} />
        </div>
      )}

      <ErrorText>{error}</ErrorText>
      {over ? (
        <>
          <PrimaryButton onClick={share}>{copied ? "Kopirano!" : "Izazovi raju"}</PrimaryButton>
          <OutlineButton onClick={onHome}>{home && home.runsLeft > 0 ? "Zidaj ponovo" : "Nazad na Zidare"}</OutlineButton>
        </>
      ) : (
        <PrimaryButton onClick={onNext} disabled={busy}>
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

      {!over && (
        <button type="button" onClick={onHome} className="h-11 text-[14px] font-semibold text-text-3">
          Pauza, niz se čuva
        </button>
      )}
    </div>
  );
}
