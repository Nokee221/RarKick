"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { AnswerResultView, MatchView } from "@/server/game";
import type { Club } from "@/server/repo";
import { ApiError, api, errorMessage, serverNow } from "../api";
import { Crest, ErrorText, PrimaryButton, TierBadge, VarBadge } from "../parts";
import { Pitch, type Possession } from "../Pitch";
import { CELEBRATION_MS, Celebration, type CelebrationKind } from "../Celebration";
import { playSound, setSoundOn, soundOn, stopSound, unlockSounds } from "../sound";
import { TIER_STYLES, answerSquare, shortClub, signed } from "../theme";


/** Where the match is played: the daily one, or a match of Put do vrha. */
export interface MatchActions {
  answer: (position: number, answer: string) => Promise<AnswerResultView>;
  next: () => Promise<MatchView>;
  current: () => Promise<MatchView>;
}

interface Props {
  club: Club;
  match: MatchView;
  onMatch: (m: MatchView) => void;
  onFinished: (m: MatchView) => void;
  /** Must keep its identity between renders. */
  actions?: MatchActions;
  /** Small line under the score. */
  label?: string;
  hint?: string;
  /** Ground of a league in "Put do vrha". */
  stage?: number;
}

export function Match({ club, match, onMatch, onFinished, actions = api, label, hint = "Jedan pokušaj. Što rjeđi tačan odgovor, to lopta ide dalje.", stage }: Props) {
  const [answer, setAnswer] = useState("");
  const [result, setResult] = useState<AnswerResultView | null>(null);
  /** The question just answered, kept on screen during the reveal. */
  const [asked, setAsked] = useState<{ category: string; prompt: string } | null>(null);
  const [ball, setBall] = useState(match.ball);
  const [goal, setGoal] = useState<"for" | "against" | null>(null);
  const [celebration, setCelebration] = useState<CelebrationKind | null>(null);
  /** Score shown until the goal scene starts, so the scoreboard does not give the goal away early. */
  const [heldScore, setHeldScore] = useState<{ for: number; against: number } | null>(null);
  const [possession, setPossession] = useState<Possession>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  /** Put do vrha: the last answer is not on the list, another one may be tried. */
  const [retry, setRetry] = useState("");
  const [now, setNow] = useState(() => serverNow());
  const sending = useRef(false);
  const inputRef = useRef<HTMLInputElement>(null);
  /** After a failed send the clock tries again later and later, not five times a second. */
  const failed = useRef({ count: 0, until: 0 });

  const q = match.question;
  const phase: "question" | "reveal" | "ready" = result ? "reveal" : q ? "question" : "ready";

  /** Something got out of step (another tab, a refresh): take the server's state. */
  const resync = useCallback(async () => {
    try {
      const m = await actions.current();
      setResult(null);
      setBall(m.ball);
      if (m.status === "finished") onFinished(m);
      else onMatch(m);
    } catch (e) {
      setError(errorMessage(e));
    }
  }, [actions, onFinished, onMatch]);

  const submit = useCallback(
    async (text: string) => {
      if (!q || sending.current) return;
      sending.current = true;
      setBusy(true);
      setError("");
      try {
        const r = await actions.answer(q.position, text);
        failed.current = { count: 0, until: 0 };
        if (r.retriesLeft !== undefined) {
          setRetry(text.trim() ? `„${text.trim()}“ nije na listi. Probaj drugi, još ${r.retriesLeft === 1 ? "jedan pokušaj" : `${r.retriesLeft} pokušaja`}.` : "Upiši odgovor.");
          setAnswer("");
          inputRef.current?.focus();
          return;
        }
        setRetry("");
        setAnswer(text);
        setAsked({ category: q.category, prompt: q.prompt });
        setResult(r);
        setBall(r.displayBall);
        setPossession(r.delta > 0 ? "me" : r.delta < 0 ? "opp" : null);
        onMatch(r.match);
        // Joga bonito first (the rarest answers), then the goal scene once the ball reaches the net.
        let after = 0;
        if (r.tier === 4) playSound("joga");
        else if (r.delta > 0) playSound("cheer");
        else if (r.delta < 0 && !r.goal) playSound("minus");
        if (r.tier === 4) {
          setCelebration("joga");
          after = CELEBRATION_MS.joga;
        }
        if (r.goal) {
          const g = r.goal;
          const kind: CelebrationKind = g === "for" ? "goal-for" : "goal-against";
          const at = Math.max(after, 750);
          setHeldScore({
            for: r.match.goalsFor - (g === "for" ? 1 : 0),
            against: r.match.goalsAgainst - (g === "against" ? 1 : 0),
          });
          setTimeout(() => {
            playSound(g === "for" ? "goal" : "minus");
            setGoal(g);
            setCelebration(kind);
            setHeldScore(null);
          }, at);
          // Kick off again from the centre.
          setTimeout(() => {
            setGoal(null);
            setCelebration(null);
            setBall(r.match.ball);
            setPossession(null);
          }, at + CELEBRATION_MS[kind]);
        } else if (after) {
          setTimeout(() => setCelebration(null), after);
        }
      } catch (e) {
        // The first retry still fits into the server's two seconds of grace.
        failed.current = { count: failed.current.count + 1, until: serverNow() + Math.min(10_000, 1000 * 2 ** failed.current.count) };
        if (e instanceof ApiError && ["conflict", "wrong_position", "question_not_started", "no_open_match"].includes(e.code)) await resync();
        else setError(errorMessage(e));
      } finally {
        sending.current = false;
        setBusy(false);
      }
    },
    [q, actions, onMatch, resync],
  );

  // Countdown; when it reaches zero, send whatever is typed.
  useEffect(() => {
    if (phase !== "question" || !q) return;
    const t = setInterval(() => {
      const n = serverNow();
      setNow(n);
      if (n >= q.endsAt && n >= failed.current.until) void submit(inputRef.current?.value ?? "");
    }, 200);
    return () => clearInterval(t);
  }, [phase, q, submit]);

  // Phones allow sound only after a tap: unlock on the first one, stop on leaving.
  useEffect(() => {
    const unlock = () => unlockSounds();
    window.addEventListener("pointerdown", unlock, { once: true });
    window.addEventListener("keydown", unlock, { once: true });
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
      stopSound();
    };
  }, []);

  useEffect(() => {
    if (phase === "question") inputRef.current?.focus();
  }, [phase, q?.position]);

  async function next() {
    stopSound();
    if (match.status === "finished") return onFinished(match);
    setBusy(true);
    setError("");
    try {
      const m = await actions.next();
      setResult(null);
      setGoal(null);
      setCelebration(null);
      setHeldScore(null);
      setAnswer("");
      setBall(m.ball);
      setNow(serverNow());
      if (m.status === "finished") onFinished(m);
      else onMatch(m);
    } catch (e) {
      if (e instanceof ApiError && e.code === "no_open_match") await resync();
      else setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  const left = q ? Math.max(0, q.endsAt - now) : 0;
  const score = heldScore ?? { for: match.goalsFor, against: match.goalsAgainst };
  const seconds = Math.ceil(left / 1000);
  const timerColor = seconds <= 5 ? "#FF8A80" : "#3FBF6E";
  const shownPosition = result ? result.match.position : match.position; // 0-based index of the question on screen
  const questionNumber = Math.min((result ? shownPosition - 1 : shownPosition) + 1, match.total);

  return (
    // The whole screen scrolls, wherever the finger is.
    <div className={`flex flex-1 flex-col overflow-y-auto ${stage ? `arena arena-${stage}` : ""}`}>
      {celebration && (
        <Celebration
          kind={celebration}
          score={`${match.goalsFor} : ${match.goalsAgainst}`}
          club={club}
          opponent={match.opponent}
          stage={stage}
        />
      )}
      {/* Scoreboard */}
      <div className="relative flex flex-none flex-col gap-3.5 px-[18px] pt-5 pb-3.5">
        <SoundToggle />
        <div className="flex items-center justify-between">
          <div className="flex w-[104px] flex-col items-center gap-[5px]">
            <Crest crestId={club.crestId} color={club.crestColor} size={36} />
            <span className="max-w-[104px] truncate font-display text-sm font-semibold tracking-[1px]">{shortClub(club.name)}</span>
          </div>
          <div className="flex flex-col items-center gap-1">
            <span className="font-display text-[52px] leading-none font-bold tracking-[2px] tabular-nums" aria-label={`Rezultat ${score.for} : ${score.against}`}>
              {score.for} : {score.against}
            </span>
            <span className="text-[11px] font-semibold tracking-[2px] text-gold">
              PITANJE {questionNumber} / {match.total}
            </span>
          </div>
          <div className="flex w-[104px] flex-col items-center gap-[5px]">
            <Crest crestId={match.opponent.crestId} color={match.opponent.color} size={36} />
            <span className="max-w-[104px] truncate font-display text-sm font-semibold tracking-[1px]">{shortClub(match.opponent.name)}</span>
          </div>
        </div>
        {label && <span className="-my-1 text-center text-[11px] font-semibold tracking-[1.5px] text-text-3">{label}</span>}
        <div className="grid gap-[5px]" style={{ gridTemplateColumns: `repeat(${match.total}, 1fr)` }} aria-hidden="true">
          {Array.from({ length: match.total }, (_, i) => {
            const h = match.history[i];
            const bg = h ? answerSquare(h).square : i === match.position && phase === "question" ? "#E7C873" : "#24392B";
            return <div key={i} className="h-[5px] rounded-[3px]" style={{ background: bg }} />;
          })}
        </div>
      </div>

      {/* Pitch */}
      <div className="flex-none px-4">
        <div role="img" aria-label={`Lopta je na poziciji ${signed(ball)}`}>
          <Pitch
            ball={ball}
            possession={possession}
            myColor={club.crestColor}
            oppColor={match.opponent.color}
            stage={stage}
            // The full-screen celebration shows the goal; the pitch banner is only the fallback.
            banner={
              goal && !celebration
                ? { text: goal === "for" ? "GOL!" : "GOL PROTIVNIKA", sub: `${match.goalsFor} : ${match.goalsAgainst}`, color: goal === "for" ? "#E7C873" : "#FF8A80" }
                : null
            }
          />
        </div>
        {/* The player attacks to the right: the left goal is theirs. */}
        <div className="flex justify-between px-0.5 pt-2 text-[11px] font-semibold tracking-[1px] text-text-4">
          <span>TVOJ GOL</span>
          <span>PROTIVNIČKI GOL</span>
        </div>
      </div>

      {/* Question area */}
      <div className="flex flex-[1_0_auto] flex-col gap-3.5 px-5 pt-[18px] pb-[22px]">
        {phase === "question" && q && (
          <>
            <div className="flex items-center justify-between text-xs font-semibold tracking-[1.5px]">
              <span className="text-text-3">{q.category.toUpperCase()}</span>
              <span className="text-[15px] tracking-normal tabular-nums" style={{ color: timerColor }} aria-live="off">
                0:{String(seconds).padStart(2, "0")}
              </span>
            </div>
            <div className="h-1 overflow-hidden rounded-sm bg-track" aria-hidden="true">
              <div className="h-1 rounded-sm" style={{ width: `${(left / (q.answerSeconds * 1000)) * 100}%`, background: timerColor }} />
            </div>
            <h2 className="mt-1 mb-0 text-[25px] leading-[1.25] font-semibold">{q.prompt}</h2>
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                void submit(answer);
              }}
            >
              <label htmlFor="answer" className="sr-only">
                Tvoj odgovor
              </label>
              <input
                id="answer"
                ref={inputRef}
                value={answer}
                onChange={(e) => setAnswer(e.target.value)}
                placeholder="Upiši odgovor"
                maxLength={60}
                autoComplete="off"
                autoCapitalize="off"
                spellCheck={false}
                // Not disabled: that would close the phone keyboard between two tries.
                readOnly={busy}
                className="h-[54px] min-w-0 flex-1 rounded-2xl border-[1.5px] border-accent bg-surface px-4 text-[17px] text-white"
              />
              <button type="submit" disabled={busy} className="h-[54px] rounded-2xl bg-accent px-[18px] text-base font-bold text-bg disabled:opacity-60">
                {busy ? "Šaljem…" : "Pošalji"}
              </button>
            </form>
            <ErrorText>{error}</ErrorText>
            {retry ? (
              <span role="status" className="text-[14px] font-semibold text-gold [overflow-wrap:anywhere]">
                {retry}
              </span>
            ) : (
              <span className="text-[13px] text-text-3">{hint}</span>
            )}
          </>
        )}

        {phase === "reveal" && result && (
          <>
            {asked && (
              <>
                <span className="text-xs font-semibold tracking-[1.5px] text-text-3">{asked.category.toUpperCase()}</span>
                <h2 className="m-0 text-[22px] leading-[1.25] font-semibold text-text-2">{asked.prompt}</h2>
              </>
            )}
            <div className="flex items-center justify-between gap-3 rounded-[18px] border border-line bg-surface px-[18px] py-4" aria-live="polite">
              <div className="flex min-w-0 flex-col gap-2">
                <span className="text-xl font-semibold [overflow-wrap:anywhere]">{revealTitle(result, answer)}</span>
                <div className="flex flex-wrap items-center gap-2">
                  {result.var ? <VarBadge status={result.var} /> : <TierBadge tier={result.tier} />}
                  <span className="text-[13px] text-text-2">{revealMessage(result, heldScore === null)}</span>
                </div>
              </div>
              <span className="font-display text-[38px] font-bold" style={{ color: result.delta > 0 ? "#3FBF6E" : result.delta < 0 ? "#FF8A80" : "#C7D3CB" }}>
                {signed(result.delta)}
              </span>
            </div>
            {result.var === "pending" && (
              <p className="m-0 text-[13px] leading-normal text-text-2">
                Odgovora nema na našoj listi, pa ga provjeravamo. Za sada se računa kao promašaj. Ako je tačan, rezultat se sam ispravi.
              </p>
            )}
            <ErrorText>{error}</ErrorText>
            <PrimaryButton onClick={next} disabled={busy}>
              {result.match.status === "finished" ? "Pogledaj rezultat" : "Sljedeće pitanje"}
            </PrimaryButton>
          </>
        )}

        {phase === "ready" && (
          <>
            <p className="m-0 text-base leading-normal text-text-2">
              {match.history.length === 0 ? "Utakmica počinje kad klikneš. Tajmer kreće tek tada." : "Spreman za sljedeće pitanje? Tajmer kreće tek kad klikneš."}
            </p>
            <ErrorText>{error}</ErrorText>
            <PrimaryButton onClick={next} disabled={busy}>
              {match.history.length === 0 ? "Prvo pitanje" : "Sljedeće pitanje"}
            </PrimaryButton>
          </>
        )}
      </div>
    </div>
  );
}

function revealTitle(r: AnswerResultView, typed: string): string {
  if (r.answer) return r.answer;
  if (r.reason === "timeout") return "Isteklo vrijeme";
  if (r.reason === "empty" || !typed.trim()) return "Bez odgovora";
  return typed.trim();
}

/** showGoal is false until the goal scene starts. */
function revealMessage(r: AnswerResultView, showGoal: boolean): string {
  let why: string;
  if (r.var === "pending") why = "VAR provjera";
  else if (r.var === "rejected") why = "Već provjereno: netačno";
  else if (r.reason === "ambiguous") why = "Nije jasno koji odgovor si mislio";
  else if (r.reason === "no_match") why = "Nije među tačnim odgovorima";
  else if (r.tier === 0) why = "Bez odgovora";
  else why = `${TIER_STYLES[r.tier].label} odgovor`;
  if (showGoal && r.goal === "for") return `${why} · gol!`;
  if (showGoal && r.goal === "against") return `${why} · gol protivnika`;
  return why;
}

export function SoundToggle() {
  const [on, setOn] = useState(soundOn);
  return (
    <button
      type="button"
      onClick={() => {
        setSoundOn(!on);
        setOn(!on);
      }}
      aria-label={on ? "Isključi zvuk" : "Uključi zvuk"}
      className="absolute top-1.5 right-2 z-10 rounded-full px-2 py-1 text-base opacity-80"
    >
      {on ? "🔊" : "🔇"}
    </button>
  );
}
