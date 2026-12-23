"use client";

import { Crest } from "./parts";

export type CelebrationKind = "joga" | "goal-for" | "goal-against";

/** How long each overlay stays on screen (ms); the match screen times its steps with these. */
export const CELEBRATION_MS: Record<CelebrationKind, number> = { joga: 1700, "goal-for": 2300, "goal-against": 1900 };

interface Props {
  kind: CelebrationKind;
  score: string;
  club: { crestId: number | null; crestColor: number };
  opponent: { crestId: number | null; color: number };
  /** League ground in "Put do vrha": the higher, the bigger the party. */
  stage?: number;
}

/** Sparks flying out from the centre: angle (deg), distance (vmin), delay (s), colour. */
const SPARKS = Array.from({ length: 18 }, (_, i) => ({
  angle: (360 / 18) * i + (i % 2) * 9,
  dist: 28 + ((i * 7) % 5) * 6,
  delay: (i % 4) * 0.04,
  color: ["#E7C873", "#C9B4F2", "#FFFFFF", "#8B5FD0"][i % 4],
}));

/** Confetti for a goal: left position (%), delay (s), colour, spin direction. */
const CONFETTI = Array.from({ length: 90 }, (_, i) => ({
  left: (i * 37) % 100,
  delay: ((i * 13) % 10) / 20,
  color: ["#E7C873", "#3FBF6E", "#FFFFFF", "#8FE0AB"][i % 4],
  spin: i % 2 ? 1 : -1,
}));

/** Bursts at fixed places, one after another. */
function Fireworks({ count }: { count: number }) {
  return Array.from({ length: count }, (_, i) => (
    <span
      key={i}
      className="firework absolute"
      style={{ left: `${12 + ((i * 41) % 76)}%`, top: `${10 + ((i * 23) % 32)}%`, color: ["#FFDF80", "#FFFFFF", "#7FA5FF", "#FF8A80"][i % 4], animationDelay: `${i * 0.22}s` }}
    />
  ));
}

/**
 * Full-screen moment over the match: "Joga bonito" for the rarest answers, and
 * the goal scenes. It ignores clicks and is hidden from screen readers (the
 * reveal panel says the same in text). Reduced motion shows it without movement.
 */
export function Celebration({ kind, score, club, opponent, stage }: Props) {
  return (
    <div aria-hidden="true" className={`celebration celebration-${kind} pointer-events-none fixed inset-0 z-50 flex items-center justify-center overflow-hidden`}>
      <div className="celebration-backdrop absolute inset-0" />

      {kind === "joga" && (
        <>
          <div className="joga-rays absolute top-1/2 left-1/2 h-[160vmax] w-[160vmax] -translate-x-1/2 -translate-y-1/2" />
          {SPARKS.map((s, i) => (
            <span
              key={i}
              className="spark absolute top-1/2 left-1/2 h-2 w-2 rounded-full"
              style={{ background: s.color, ["--a" as string]: `${s.angle}deg`, ["--d" as string]: `${s.dist}vmin`, animationDelay: `${s.delay}s` }}
            />
          ))}
          <div className="relative flex flex-col items-center gap-2 text-center">
            <span className="celebration-kicker text-xs font-semibold tracking-[4px] text-[#E7C873]">VRLO RIJEDAK ODGOVOR</span>
            <span className="joga-title font-display text-[clamp(56px,14vw,120px)] leading-[0.9] font-bold tracking-[2px]">JOGA BONITO</span>
            <span className="celebration-sub font-display text-[40px] leading-none font-bold text-[#E7C873]">+3</span>
          </div>
        </>
      )}

      {kind === "goal-for" && (
        <>
          <div className="goal-flash absolute inset-0" />
          {stage !== undefined && stage >= 6 && <Fireworks count={(stage - 5) * 2} />}
          {CONFETTI.slice(0, stage ? Math.min(90, 4 + stage * 11) : 34).map((c, i) => (
            <span
              key={i}
              className="confetti absolute top-[-4vh] h-3.5 w-2 rounded-[2px]"
              style={{ left: `${c.left}%`, background: c.color, ["--spin" as string]: c.spin, animationDelay: `${c.delay}s` }}
            />
          ))}
          <div className="relative flex flex-col items-center gap-3 text-center">
            <div className="celebration-crest">
              <Crest crestId={club.crestId} color={club.crestColor} size={72} />
            </div>
            <span className="goal-title font-display text-[clamp(72px,18vw,150px)] leading-[0.85] font-bold tracking-[4px] text-[#E7C873]">GOOOL!</span>
            <span className="celebration-sub font-display text-[44px] leading-none font-bold tracking-[3px] text-white">{score}</span>
          </div>
        </>
      )}

      {kind === "goal-against" && (
        <>
          <div className="against-vignette absolute inset-0" />
          <div className="relative flex flex-col items-center gap-3 text-center">
            <div className="celebration-crest">
              <Crest crestId={opponent.crestId} color={opponent.color} size={64} />
            </div>
            <span className="against-title font-display text-[clamp(44px,11vw,96px)] leading-[0.9] font-bold tracking-[3px] text-[#FF8A80]">GOL PROTIVNIKA</span>
            <span className="celebration-sub font-display text-[40px] leading-none font-bold tracking-[3px] text-white/90">{score}</span>
          </div>
        </>
      )}
    </div>
  );
}
