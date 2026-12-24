"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { DuelView } from "@/server/duel";
import type { DuelAnswer } from "@/domain/duel";
import { ApiError, call, errorMessage } from "../api";
import { CELEBRATION_MS, Celebration } from "../Celebration";
import { Crest, ErrorText, OutlineButton, PrimaryButton } from "../parts";
import { Pitch } from "../Pitch";
import { playSound, stopSound, unlockSounds } from "../sound";
import { TIER_STYLES, shortClub } from "../theme";
import { SoundToggle } from "./Match";

interface Props {
  /** Local trial only: which of the two made-up players this screen is. */
  player?: 1 | 2;
  sound?: boolean;
  /** In a duel (waiting for the friend included), or back at the entrance. */
  onPlaying?: (playing: boolean) => void;
  /** Code from a friend's link: straight into that duel. */
  invite?: string | null;
}

/** Live: a reply that takes longer than this is asked for again. */
const TIMEOUT_MS = 6_000;
/** The state is asked for all the time, so a stuck question about it is given up sooner. */
const STATE_TIMEOUT_MS = 3_000;
/** The ball needs this long to reach the net before the goal scene. */
const TO_NET = 750;

/** "El Clasico": two friends, live. The page only shows what the server says, asked every one to four seconds. */
export function Clasico({ player, sound = true, onPlaying, invite = null }: Props) {
  const key = `el-clasico-${player ?? "ja"}`;
  const [view, setView] = useState<DuelView | null>(null);
  const [code, setCode] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [joining, setJoining] = useState(invite !== null);
  /** Server clock minus this one (ms). */
  const [offset, setOffset] = useState(0);
  const offsetRef = useRef(0);

  const send = useCallback(
    async <T extends DuelView>(action: string, body: object = {}): Promise<T> => {
      const v = await call<T>("POST", `/api/duel/${action}`, { player, ...body }, action === "state" ? STATE_TIMEOUT_MS : TIMEOUT_MS);
      offsetRef.current = v.now - Date.now();
      setOffset(offsetRef.current);
      // Replies may overtake each other: an older one never replaces a newer one.
      setView((old) => (old && old.code === v.code && (old.rev > v.rev || (old.rev === v.rev && old.now > v.now)) ? old : v));
      setError("");
      return v;
    },
    [player],
  );

  const enter = useCallback(
    (c: string | null) => {
      if (c) localStorage.setItem(key, c);
      else {
        localStorage.removeItem(key);
        setView(null);
      }
      setCode(c);
    },
    [key],
  );

  // From a friend's link into that duel; after a refresh back into the same one.
  useEffect(() => {
    let live = true;
    const t = setTimeout(() => {
      if (!invite) return setCode((c) => c ?? localStorage.getItem(key));
      send("join", { code: invite })
        .then(
          (v) => live && enter(v.code),
          (e) => live && setError(joinError(e)),
        )
        .finally(() => live && setJoining(false));
    }, 0);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [key, invite, send, enter]);

  useEffect(() => {
    if (!code) return;
    let stop = false;
    let first = true;
    let idle = 0;
    let failures = 0;
    let asking = false;
    let timer: ReturnType<typeof setTimeout>;
    const ask = async () => {
      if (asking) return;
      asking = true;
      clearTimeout(timer);
      let wait = 1000;
      try {
        const v = await send("state", { code });
        // Reopened after the end: start fresh.
        if (first && v.phase === "over") return enter(null);
        first = false;
        failures = 0;
        // Often only while waiting for the other's answer; otherwise nothing changes by itself.
        if (v.phase === "lobby") wait = 2000;
        else if (v.phase === "question") wait = v.mine ? 1000 : 2500;
        else wait = 4000;
        if (v.phase === "over") {
          wait = 2500;
          if (++idle > 120) return; // five minutes without a rematch
        } else idle = 0;
        if (v.ends !== null) wait = Math.min(wait, Math.max(80, v.ends - v.now + 40));
      } catch (e) {
        if (stop) return;
        if (e instanceof ApiError && e.code === "not_found") return enter(null);
        setError(errorMessage(e));
        // At once after a hiccup, slower and slower when the server is down.
        wait = Math.min(5_000, 400 * 2 ** failures++);
      } finally {
        asking = false;
      }
      if (!stop) timer = setTimeout(ask, wait);
    };
    void ask();
    // Back from another app (often from sending the code): do not wait for the next turn.
    const back = () => {
      if (document.visibilityState === "visible" && !stop) void ask();
    };
    document.addEventListener("visibilitychange", back);
    window.addEventListener("online", back);
    return () => {
      stop = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", back);
      window.removeEventListener("online", back);
    };
  }, [code, send, enter]);

  useEffect(() => {
    window.addEventListener("pointerdown", unlockSounds, { once: true });
    return () => {
      window.removeEventListener("pointerdown", unlockSounds);
      stopSound();
    };
  }, []);

  const playing = code !== null && view !== null;
  useEffect(() => {
    onPlaying?.(playing);
    return () => onPlaying?.(false);
  }, [playing, onPlaying]);

  if (!code || !view) return <Entrance waiting={code !== null || joining} problem={error} send={send} onEnter={enter} />;
  if (view.phase === "lobby") return <Lobby view={view} error={error} onLeave={() => (void send("leave", { code }).catch(() => undefined), enter(null))} />;
  if (view.phase === "kickoff") return <Kickoff view={view} offset={offset} error={error} />;
  if (view.phase === "over") return <Over view={view} error={error} onRematch={() => void send("rematch", { code }).catch((e) => setError(errorMessage(e)))} onHome={() => enter(null)} />;
  return <Play view={view} offset={offset} error={error} sound={sound} onAnswer={(step, answer) => send("answer", { code, step, answer })} onLeave={() => void send("leave", { code }).catch((e) => setError(errorMessage(e)))} />;
}

type Send = (action: string, body?: object) => Promise<DuelView>;

const joinError = (e: unknown) => (e instanceof ApiError && e.code === "not_found" ? "Nema utakmice s tim kodom. Provjeri kod." : errorMessage(e));

function Entrance({ waiting, problem, send, onEnter }: { waiting: boolean; problem: string; send: Send; onEnter: (code: string) => void }) {
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function go(action: "new" | "join") {
    setBusy(true);
    setError("");
    try {
      onEnter((await send(action, { code: typed })).code);
    } catch (e) {
      setError(joinError(e));
    } finally {
      setBusy(false);
    }
  }

  if (waiting)
    return (
      <div className="m-auto flex flex-col gap-2 px-6 text-center">
        <p className="m-0 text-text-3">Povezivanje…</p>
        <ErrorText>{problem}</ErrorText>
      </div>
    );
  return (
    <div className="flex flex-1 flex-col gap-4 overflow-y-auto px-5 pt-7 pb-6">
      <div className="stadium relative flex flex-col items-center gap-2 rounded-[20px] px-5 py-10 text-center">
        <span className="text-[11px] font-semibold tracking-[3px] text-gold">1 NA 1 · UŽIVO</span>
        <h1 className="m-0 font-display text-[52px] leading-none font-bold tracking-[2px]">EL CLASICO</h1>
        <span className="text-sm text-text-2">Ti i prijatelj na istom terenu</span>
      </div>
      <ul className="card m-0 flex list-none flex-col gap-2.5 p-5 text-[15px] leading-snug text-text-2">
        <li>⚽ Oboje dobijate isto pitanje u isto vrijeme.</li>
        <li>➡️ Rjeđi odgovor gura loptu jedno polje. Ako su jednako rijetki, odlučuje brzina.</li>
        <li>🥅 Dva polja od centra je gol.</li>
        <li>🏆 Ko prvi dobije dvije utakmice, pobjednik je. Neriješeno ide na zlatni gol.</li>
      </ul>
      <PrimaryButton onClick={() => go("new")} disabled={busy}>
        Napravi utakmicu
      </PrimaryButton>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void go("join");
        }}
      >
        <input
          aria-label="Kod utakmice"
          value={typed}
          onChange={(e) => setTyped(e.target.value.toUpperCase())}
          placeholder="Imam kod"
          maxLength={8}
          autoComplete="off"
          spellCheck={false}
          className="h-[54px] min-w-0 flex-1 rounded-2xl border border-line bg-surface px-4 text-[19px] font-semibold tracking-[3px] text-white placeholder:text-base placeholder:tracking-normal"
        />
        <button type="submit" disabled={busy || typed.trim().length < 5} className="h-[54px] rounded-2xl border border-accent px-6 text-base font-bold text-accent disabled:opacity-50">
          Uđi
        </button>
      </form>
      <ErrorText>{error || problem}</ErrorText>
    </div>
  );
}

function Lobby({ view, error, onLeave }: { view: DuelView; error: string; onLeave: () => void }) {
  const [copied, setCopied] = useState(false);
  async function share() {
    // Always the main address: a sign-in on the old one does not count there.
    const text = `${view.me.name} te izaziva na El Clasico!\nUđi ovdje: https://dnevniderbi.com/?kod=${view.code}\nAko imaš aplikaciju, otvori nju i ukucaj kod ${view.code}.`;
    try {
      if (navigator.share) await navigator.share({ text });
      else {
        await navigator.clipboard.writeText(text);
        setCopied(true);
      }
    } catch {
      // closed the share sheet
    }
  }
  return (
    <div className="flex flex-1 flex-col items-center justify-center-safe gap-5 overflow-y-auto px-6 py-6 text-center">
      <span className="text-[11px] font-semibold tracking-[3px] text-gold">KOD UTAKMICE</span>
      <span className="font-display text-[64px] leading-none font-bold tracking-[10px] [text-indent:10px]">{view.code}</span>
      <p className="m-0 text-[15px] leading-normal text-text-2">Pošalji link prijatelju. Utakmica počinje čim uđe.</p>
      <PrimaryButton onClick={share} className="w-full">
        {copied ? "Kopirano!" : "Pozovi prijatelja"}
      </PrimaryButton>
      <span role="status" className="text-sm text-text-3">
        Čekamo protivnika…
      </span>
      <ErrorText>{error}</ErrorText>
      <button type="button" onClick={onLeave} className="p-2 text-sm font-semibold text-text-3 underline">
        Odustani
      </button>
    </div>
  );
}

/** Server time, ticking. */
function useClock(offset: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(t);
  }, []);
  return now + offset;
}

function Wins({ view }: { view: DuelView }) {
  const dots = (n: number) => [0, 1].map((i) => <span key={i} className="h-2.5 w-2.5 rounded-full" style={{ background: i < n ? "#E7C873" : "#24392B" }} />);
  return (
    <div className="flex items-center gap-1.5" role="img" aria-label={`Dobijene utakmice ${view.wins[0]} : ${view.wins[1]}`}>
      {dots(view.wins[0]).reverse()}
      <span className="w-2" />
      {dots(view.wins[1])}
    </div>
  );
}

function Versus({ view, size = 76 }: { view: DuelView; size?: number }) {
  return (
    <div className="flex w-full items-start justify-around">
      {[view.me, view.opponent!].map((c, i) => (
        <div key={i} className="flex w-[130px] flex-col items-center gap-2">
          <Crest crestId={c.crestId} color={c.crestColor} size={size} />
          <span className="max-w-full truncate font-display text-lg font-semibold tracking-[1px]">{shortClub(c.name)}</span>
          <span className="max-w-full truncate text-xs text-text-3">{i === 0 ? "ti" : c.displayName}</span>
        </div>
      ))}
    </div>
  );
}

function Away({ view }: { view: DuelView }) {
  if (view.opponentAway === null) return null;
  return (
    <p role="status" className="m-0 rounded-xl bg-[rgba(231,200,115,0.16)] px-3.5 py-2.5 text-center text-[13px] font-semibold text-gold">
      Protivnik je izgubio vezu. Ako se ne vrati za {view.opponentAway} s, pobjeda je tvoja.
    </p>
  );
}

function Kickoff({ view, offset, error }: { view: DuelView; offset: number; error: string }) {
  const now = useClock(offset);
  const last = view.results.at(-1);
  return (
    <div className="flex flex-1 flex-col items-center justify-center-safe gap-7 overflow-y-auto px-6 py-6 text-center">
      {last && (
        <div className="flex flex-col items-center gap-1">
          <span className="text-[11px] font-semibold tracking-[2px] text-text-3">{view.no - 1}. UTAKMICA</span>
          <span className="font-display text-[44px] leading-none font-bold">
            {last[0]} : {last[1]}
          </span>
          <span className="font-semibold" style={{ color: last[0] > last[1] ? "#8FE0AB" : "#FF9C94" }}>
            {last[0] > last[1] ? "Dobijena!" : "Izgubljena"}
          </span>
        </div>
      )}
      <Versus view={view} />
      <Wins view={view} />
      <div className="flex flex-col items-center gap-1">
        <span className="font-display text-2xl font-bold tracking-[2px]">{view.no}. UTAKMICA</span>
        <span className="text-sm text-text-2">počinje za</span>
        <span className="font-display text-[64px] leading-none font-bold text-gold tabular-nums">{Math.max(1, Math.ceil((view.ends! - now) / 1000))}</span>
      </div>
      <Away view={view} />
      <ErrorText>{error}</ErrorText>
    </div>
  );
}

interface PlayProps {
  view: DuelView;
  offset: number;
  error: string;
  sound: boolean;
  onAnswer: (step: string, answer: string) => Promise<DuelView & { unknown?: boolean }>;
  onLeave: () => void;
}

function Play({ view, offset, error, sound, onAnswer, onLeave }: PlayProps) {
  /** Step whose goal scene has started, and whether it is still on. */
  const [scene, setScene] = useState<{ step: string; on: boolean } | null>(null);
  const [leaving, setLeaving] = useState(false);
  const { step, reveal } = view;
  const goal = reveal?.goal ?? null;
  const winner = reveal?.winner ?? null;
  const rare = reveal?.mine.tier === 4;
  const revealing = reveal !== null;

  useEffect(() => {
    if (!revealing) return;
    const play = (kind: Parameters<typeof playSound>[0]) => sound && playSound(kind);
    if (winner === "me") play(rare ? "joga" : "cheer");
    else if (winner === "opponent" && !goal) play("minus");
    if (!goal) return;
    const a = setTimeout(() => {
      play(goal === "me" ? "goal" : "minus");
      setScene({ step, on: true });
    }, TO_NET);
    const b = setTimeout(() => setScene({ step, on: false }), TO_NET + CELEBRATION_MS[goal === "me" ? "goal-for" : "goal-against"]);
    return () => {
      clearTimeout(a);
      clearTimeout(b);
    };
  }, [step, revealing, goal, winner, rare, sound]);

  // The scoreboard does not give the goal away before the ball is in the net.
  const held = goal !== null && scene?.step !== step;
  const score = [view.score[0] - (held && goal === "me" ? 1 : 0), view.score[1] - (held && goal === "opponent" ? 1 : 0)];
  const opponent = view.opponent!;

  return (
    // The whole screen scrolls, wherever the finger is.
    <div className="flex flex-1 flex-col overflow-y-auto">
      {goal && scene?.step === step && scene.on && (
        <Celebration kind={goal === "me" ? "goal-for" : "goal-against"} score={`${view.score[0]} : ${view.score[1]}`} club={view.me} opponent={{ crestId: opponent.crestId, color: opponent.crestColor }} />
      )}
      <div className="relative flex flex-none flex-col gap-3 px-[18px] pt-5 pb-3.5">
        <SoundToggle />
        <div className="flex items-center justify-between">
          <Team club={view.me} />
          <div className="flex flex-col items-center gap-1.5">
            <span className="font-display text-[52px] leading-none font-bold tracking-[2px] tabular-nums" aria-label={`Rezultat ${score[0]} : ${score[1]}`}>
              {score[0]} : {score[1]}
            </span>
            <span className="text-[11px] font-semibold tracking-[1.5px] text-gold">{view.golden ? "ZLATNI GOL" : `${view.no}. UTAKMICA · ${view.round}/${view.questions}`}</span>
            <Wins view={view} />
          </div>
          <Team club={opponent} />
        </div>
        <div className="grid gap-[5px]" style={{ gridTemplateColumns: `repeat(${view.questions}, 1fr)` }} aria-hidden="true">
          {Array.from({ length: view.questions }, (_, i) => {
            const m = view.moves[i];
            const bg = m === "me" ? "#3FBF6E" : m === "opponent" ? "#E5534B" : m === null ? "#4A5E51" : i === view.moves.length && !reveal ? "#E7C873" : "#24392B";
            return <div key={i} className="h-[5px] rounded-[3px]" style={{ background: bg }} />;
          })}
        </div>
      </div>

      <div className="flex-none px-4">
        {/* The pitch counts three fields to the goal, this mode two. */}
        <Pitch ball={(view.ball * 3) / view.goalAt} possession={winner === "me" ? "me" : winner === "opponent" ? "opp" : null} myColor={view.me.crestColor} oppColor={opponent.crestColor} slogan="EL CLASICO" />
        <div className="flex justify-between px-0.5 pt-2 text-[11px] font-semibold tracking-[1px] text-text-4">
          <span>TVOJ GOL</span>
          <span>PROTIVNIČKI GOL</span>
        </div>
      </div>

      <div className="flex flex-[1_0_auto] flex-col gap-3 px-5 pt-4 pb-[18px]">
        <Away view={view} />
        {reveal ? <Reveal view={view} /> : <Question key={step} view={view} offset={offset} onAnswer={onAnswer} />}
        <ErrorText>{error}</ErrorText>
        <div className="mt-auto flex justify-center gap-5 pt-2 text-[13px] font-semibold">
          {leaving ? (
            <>
              <button type="button" onClick={onLeave} className="p-1.5 text-danger underline">
                Predaj duel
              </button>
              <button type="button" onClick={() => setLeaving(false)} className="p-1.5 text-text-2 underline">
                Igraj dalje
              </button>
            </>
          ) : (
            <button type="button" onClick={() => setLeaving(true)} className="p-1.5 text-text-4 underline">
              Napusti
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function Team({ club }: { club: { name: string; crestId: number | null; crestColor: number } }) {
  return (
    <div className="flex w-[104px] flex-col items-center gap-[5px]">
      <Crest crestId={club.crestId} color={club.crestColor} size={36} />
      <span className="max-w-[104px] truncate font-display text-sm font-semibold tracking-[1px]">{shortClub(club.name)}</span>
    </div>
  );
}

function Question({ view, offset, onAnswer }: { view: DuelView; offset: number; onAnswer: PlayProps["onAnswer"] }) {
  const now = useClock(offset);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const sending = useRef(false);
  const { step, mine } = view;
  const left = Math.max(0, view.answerEnds! - now);
  // The question is here a moment before its clock starts.
  const seconds = Math.min(25, Math.ceil(left / 1000));
  const color = seconds <= 5 ? "#FF8A80" : "#3FBF6E";
  const timeUp = left === 0;

  const submit = useCallback(
    async (answer: string) => {
      if (sending.current) return;
      sending.current = true;
      setBusy(true);
      try {
        // A lost connection must not swallow the answer: sent again, which the server recognises.
        let v = null;
        for (let i = 0; !v; i++) {
          try {
            v = await onAnswer(step, answer);
          } catch (e) {
            if (i >= 3 || !(e instanceof ApiError) || !["network", "conflict"].includes(e.code)) throw e;
            setNote("Veza je slaba, šaljem ponovo…");
            await new Promise((r) => setTimeout(r, 500));
          }
        }
        setNote("");
        if (v.unknown) {
          setNote(answer.trim() ? `„${answer.trim()}“ nije na listi. Imaš još jedan pokušaj.` : "Upiši odgovor.");
          setText("");
          input.current?.focus();
        }
      } catch (e) {
        setNote(errorMessage(e));
      } finally {
        sending.current = false;
        setBusy(false);
      }
    },
    [onAnswer, step],
  );

  // Time is up: whatever is typed goes in, once.
  const submitRef = useRef(submit);
  useEffect(() => {
    submitRef.current = submit;
  }, [submit]);
  useEffect(() => {
    if (timeUp && !mine) void submitRef.current(input.current?.value ?? "");
  }, [timeUp, mine]);

  useEffect(() => {
    input.current?.focus();
  }, []);

  return (
    <>
      <div className="flex items-center justify-between text-xs font-semibold tracking-[1.5px]">
        <span className="text-text-3">{view.question!.category.toUpperCase()}</span>
        <span className="text-[15px] tracking-normal tabular-nums" style={{ color }}>
          0:{String(seconds).padStart(2, "0")}
        </span>
      </div>
      <div className="h-1 flex-none overflow-hidden rounded-sm bg-track" aria-hidden="true">
        <div className="h-1 rounded-sm" style={{ width: `${Math.min(100, left / 250)}%`, background: color }} />
      </div>
      <h2 className="m-0 text-[24px] leading-[1.25] font-semibold">{view.question!.prompt}</h2>
      {mine ? (
        <p role="status" className="m-0 rounded-2xl border border-line bg-surface px-4 py-4 text-[15px] text-text-2">
          Tvoj odgovor: <b className="text-white [overflow-wrap:anywhere]">{mine.answer ?? (mine.input.trim() || "bez odgovora")}</b>
          <br />
          Čekamo protivnika…
        </p>
      ) : (
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void submit(text);
          }}
        >
          <input
            ref={input}
            aria-label="Tvoj odgovor"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Upiši odgovor"
            maxLength={60}
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            readOnly={busy}
            className="h-[54px] min-w-0 flex-1 rounded-2xl border-[1.5px] border-accent bg-surface px-4 text-[17px] text-white"
          />
          <button type="submit" disabled={busy} className="h-[54px] rounded-2xl bg-accent px-[18px] text-base font-bold text-bg disabled:opacity-60">
            {busy ? "Šaljem…" : "Pošalji"}
          </button>
        </form>
      )}
      {!mine && (
        <span role="status" className={`text-[13px] ${note ? "font-semibold text-gold" : "text-text-3"} [overflow-wrap:anywhere]`}>
          {note || (view.opponentAnswered ? "Protivnik je već odgovorio!" : view.golden ? "Zlatni gol: bolji odgovor odlučuje utakmicu." : "Rjeđi odgovor gura loptu.")}
        </span>
      )}
    </>
  );
}

function Reveal({ view }: { view: DuelView }) {
  const r = view.reveal!;
  const mineWon = r.winner === "me";
  let why = "Oba odgovora su netačna. Lopta stoji.";
  if (r.winner === null && r.mine.tier > 0) why = "Potpuno izjednačeno. Lopta stoji.";
  else if (r.winner && r.bySpeed) why = mineWon ? "Jednako rijetko, ali tvoj je bio brži." : "Jednako rijetko, ali protivnik je bio brži.";
  else if (r.winner && (mineWon ? r.theirs : r.mine).tier === 0) why = mineWon ? "Protivnik nema tačan odgovor." : "Nemaš tačan odgovor.";
  else if (r.winner) why = mineWon ? "Tvoj odgovor je rjeđi." : "Protivnikov odgovor je rjeđi.";
  return (
    <>
      <h2 className="m-0 text-[17px] leading-[1.3] font-semibold text-text-2">{view.question!.prompt}</h2>
      <div className="flex flex-col gap-2" aria-live="polite">
        <Row who="Ti" a={r.mine} won={mineWon} />
        <Row who={shortClub(view.opponent!.name)} a={r.theirs} won={r.winner === "opponent"} />
        <span className="text-[15px] font-semibold" style={{ color: mineWon ? "#8FE0AB" : r.winner ? "#FF9C94" : "#C7D3CB" }}>
          {why}
        </span>
      </div>
    </>
  );
}

function Row({ who, a, won }: { who: string; a: DuelAnswer; won: boolean }) {
  const s = TIER_STYLES[a.tier];
  return (
    <div className="flex items-center gap-3 rounded-2xl border bg-surface px-4 py-2.5" style={{ borderColor: won ? "#E7C873" : "var(--color-line)" }}>
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-[11px] font-semibold tracking-[1px] text-text-3">{who}</span>
        <span className="text-[17px] font-semibold [overflow-wrap:anywhere]">{a.answer ?? (a.input.trim() || "Bez odgovora")}</span>
      </div>
      <div className="flex flex-none flex-col items-end gap-1">
        <span className="rounded-full px-2.5 py-1 text-[11px] font-bold" style={{ background: s.bg, color: s.fg }}>
          {s.label}
        </span>
        {a.tier > 0 && <span className="text-xs text-text-3 tabular-nums">{(a.ms / 1000).toFixed(1).replace(".", ",")} s</span>}
      </div>
    </div>
  );
}

function Over({ view, error, onRematch, onHome }: { view: DuelView; error: string; onRematch: () => void; onHome: () => void }) {
  const o = view.over!;
  const won = o.winner === "me";
  const again = o.reason === "wins";
  const sub = o.reason === "wins" ? "" : o.winner === null ? "Duel je prekinut." : o.reason === "left" ? (won ? "Protivnik je napustio duel." : "Duel je predan.") : won ? "Protivnik se nije vratio." : "Predugo bez veze.";
  return (
    <div className={`flex flex-1 flex-col items-center justify-center-safe gap-6 overflow-y-auto px-6 py-6 text-center ${won ? "arena arena-10" : ""}`}>
      <span className="text-[11px] font-semibold tracking-[3px] text-gold">EL CLASICO</span>
      <h1 className="m-0 font-display text-[52px] leading-none font-bold tracking-[2px]" style={{ color: won ? "#E7C873" : o.winner ? "#FF8A80" : "#fff" }}>
        {won ? "POBJEDA!" : o.winner ? "PORAZ" : "PREKID"}
      </h1>
      {sub && <p className="m-0 text-text-2">{sub}</p>}
      {view.opponent && <Versus view={view} />}
      <span className="font-display text-[56px] leading-none font-bold">
        {view.wins[0]} : {view.wins[1]}
      </span>
      {view.results.length > 0 && (
        <ul className="m-0 flex list-none gap-2 p-0">
          {view.results.map((r, i) => (
            <li key={i} className="rounded-xl border border-line bg-surface px-3.5 py-2 text-sm">
              <span className="text-text-3">{i + 1}. </span>
              <b>
                {r[0]} : {r[1]}
              </b>
            </li>
          ))}
        </ul>
      )}
      <div className="flex w-full flex-col gap-2.5">
        {again && (
          <PrimaryButton onClick={onRematch} disabled={view.rematch.me}>
            {view.rematch.me ? "Čekamo protivnika…" : view.rematch.opponent ? "Prihvati revanš" : "Revanš"}
          </PrimaryButton>
        )}
        <OutlineButton onClick={onHome}>Izlaz</OutlineButton>
      </div>
      <ErrorText>{error}</ErrorText>
    </div>
  );
}
