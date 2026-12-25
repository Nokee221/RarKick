"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { AnswerResultView, MatchView } from "@/server/game";
import type { Club } from "@/server/repo";
import { ApiError, api, errorMessage, serverNow } from "../api";
import { Crest, ErrorText, PrimaryButton } from "../parts";
import { AnswerForm } from "../AnswerForm";
import { Icon } from "../Icon";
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
  const timerColor = seconds <= 5 ? "#FF8A80" : "#46C878";
  const shownPosition = result ? result.match.position : match.position; // 0-based index of the question on screen
  const questionNumber = Math.min((result ? shownPosition - 1 : shownPosition) + 1, match.total);

  return (
    <div className={`flex flex-1 flex-col lg:overflow-y-auto ${stage ? `arena arena-${stage}` : ""}`} data-scene={stage ? undefined : "utakmica"}>
      {celebration && (
        <Celebration
          kind={celebration}
          score={`${match.goalsFor} : ${match.goalsAgainst}`}
          club={club}
          opponent={match.opponent}
          stage={stage}
        />
      )}
      {/* The scoreboard hangs over the empty top of the stands; the pitch keeps its full size. */}
      <div className="relative flex-none px-3 pt-[54px]">
        <div className="overflow-hidden rounded-2xl border border-gold/80" role="img" aria-label={`Lopta je na poziciji ${signed(ball)}. Napadaš udesno.`}>
          <Pitch
            ball={ball}
            possession={possession}
            myColor={club.crestColor}
            oppColor={match.opponent.color}
            stage={stage}
            // The full-screen celebration shows the goal; the pitch banner is only the fallback.
            banner={
              goal && !celebration
                ? { text: goal === "for" ? "Gol!" : "Gol protivnika", sub: `${match.goalsFor} : ${match.goalsAgainst}`, color: goal === "for" ? "#EBC668" : "#FF8A80" }
                : null
            }
          />
        </div>
        <div className="absolute inset-x-5 top-2 grid h-[86px] grid-cols-[1fr_auto_1fr] items-center rounded-2xl border border-gold/80 bg-[linear-gradient(180deg,#0c1512,#05090a)] px-1.5 shadow-[0_10px_24px_rgba(0,0,0,0.6)]">
          <Side name={club.name} crestId={club.crestId} color={club.crestColor} />
          <span className="px-2 font-display text-[60px] leading-none font-bold text-gold tabular-nums" aria-label={`Rezultat ${score.for} : ${score.against}`}>
            {score.for}:{score.against}
          </span>
          <Side name={match.opponent.name} crestId={match.opponent.crestId} color={match.opponent.color} />
        </div>
        <SoundToggle className="top-[106px] right-3" />
      </div>
      {label && <span className="px-4 pt-2 text-center text-[13px] font-semibold text-text-3">{label}</span>}

      {/* Question area */}
      <div className="flex flex-[1_0_auto] flex-col gap-3 px-4 pt-3 pb-[max(18px,env(safe-area-inset-bottom))]">
        {phase === "question" && q && (
          <>
            <h2 className="m-0 text-[22px] leading-[1.25] font-semibold [overflow-wrap:anywhere]">{q.prompt}</h2>
            <div className="flex items-center gap-3">
              <span className="flex-none text-[14px] text-text-2">
                {questionNumber}. od {match.total}
              </span>
              <span className="h-2 flex-1 overflow-hidden rounded-full bg-track" aria-hidden="true">
                <span className="block h-2 rounded-full" style={{ width: `${(left / (q.answerSeconds * 1000)) * 100}%`, background: timerColor }} />
              </span>
              <span className="w-7 flex-none text-right font-display text-[26px] leading-none font-bold tabular-nums" style={{ color: seconds <= 5 ? timerColor : "#fff" }} aria-live="off">
                {seconds}
              </span>
            </div>
            <AnswerForm inputRef={inputRef} value={answer} onChange={setAnswer} onSend={(text) => void submit(text)} busy={busy} />
            <ErrorText>{error}</ErrorText>
            {retry ? (
              <span role="status" className="text-[14px] font-semibold text-gold [overflow-wrap:anywhere]">
                {retry}
              </span>
            ) : (
              <span className="text-[14px] leading-snug text-text-3">{hint}</span>
            )}
          </>
        )}

        {phase === "reveal" && result && (
          <>
            <Progress match={match} />
            {asked && <h2 className="m-0 text-[16px] leading-snug font-normal text-text-3">{asked.prompt}</h2>}
            <div className={`card flex items-center gap-4 px-4 py-4 ${result.delta > 0 ? "card-gold" : ""}`} aria-live="polite">
              <span
                className="w-[58px] flex-none text-center font-display text-[46px] leading-none font-bold"
                style={{ color: result.delta > 0 ? "#EBC668" : result.tier === 0 ? "#FF8A80" : "#C6D9CC" }}
              >
                {signed(result.delta)}
              </span>
              <span className="flex min-w-0 flex-col gap-1">
                <span className="text-[21px] leading-tight font-semibold [overflow-wrap:anywhere]">{revealTitle(result, answer)}</span>
                <span className="text-[15px] leading-snug text-text-2">{revealMessage(result, heldScore === null)}</span>
              </span>
            </div>
            {result.var === "pending" && (
              <p className="m-0 text-[14px] leading-normal text-text-2">
                Odgovora nema na našoj listi, pa ga provjeravamo. Za sada se računa kao promašaj. Ako je tačan, rezultat se sam ispravi.
              </p>
            )}
            <ErrorText>{error}</ErrorText>
            <PrimaryButton onClick={next} disabled={busy} className="mt-auto">
              {result.match.status === "finished" ? "Pogledaj rezultat" : "Sljedeće pitanje"}
            </PrimaryButton>
          </>
        )}

        {phase === "ready" && (
          <>
            {match.history.length > 0 && <Progress match={match} />}
            <p className="m-0 text-base leading-normal text-text-2">
              {match.history.length === 0 ? "Utakmica počinje kad klikneš. Tajmer kreće tek tada." : "Spreman za sljedeće pitanje? Tajmer kreće tek kad klikneš."}
            </p>
            <ErrorText>{error}</ErrorText>
            <PrimaryButton onClick={next} disabled={busy} className="mt-auto">
              {match.history.length === 0 ? "Prvo pitanje" : "Sljedeće pitanje"}
            </PrimaryButton>
          </>
        )}
      </div>
    </div>
  );
}

/** One club on the scoreboard. */
function Side({ name, crestId, color }: { name: string; crestId: number | null; color: number }) {
  return (
    <span className="flex min-w-0 flex-col items-center gap-1.5">
      <Crest crestId={crestId} color={color} size={36} />
      <span className="max-w-full truncate font-display text-[19px] leading-none font-semibold">{shortClub(name)}</span>
    </span>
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
  else if (r.tier === 1) why = "Tačno, ali to je napisalo mnogo igrača. Protivnik te pročitao.";
  else why = `${TIER_STYLES[r.tier].move}! ${TIER_STYLES[r.tier].label} odgovor.`;
  if (showGoal && r.goal === "for") return `${why.replace(/\.$/, "")}. Gol!`;
  if (showGoal && r.goal === "against") return `${why.replace(/\.$/, "")}. Gol protivnika.`;
  return why;
}

/** One mark per question, in the colour of the answer. */
function Progress({ match }: { match: MatchView }) {
  return (
    <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${match.total}, 1fr)` }} aria-hidden="true">
      {Array.from({ length: match.total }, (_, i) => (
        <span key={i} className="h-1.5 rounded-full" style={{ background: match.history[i] ? answerSquare(match.history[i]).square : "var(--color-track)" }} />
      ))}
    </div>
  );
}

export function SoundToggle({ className = "top-2.5 right-3" }: { className?: string }) {
  const [on, setOn] = useState(soundOn);
  return (
    <button
      type="button"
      onClick={() => {
        setSoundOn(!on);
        setOn(!on);
      }}
      aria-label={on ? "Isključi zvuk" : "Uključi zvuk"}
      className={`absolute z-10 flex h-11 w-11 items-center justify-center text-white/85 ${className}`}
    >
      <Icon name={on ? "sound" : "mute"} size={20} />
    </button>
  );
}
