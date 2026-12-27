/**
 * The match pitch, seen from above: two teams of six and the ball.
 * Purely visual. The ball position comes from the server; the players follow it:
 * the whole team shifts with the ball, and the team that just won the ball
 * puts its nearest player on it.
 */

import { memo } from "react";
import { Backdrop, StageLights } from "./Stage";
import { crestColor } from "./theme";

const GOAL = 3;

/** Ball x (% of pitch width) for a position −3…3; ±3 is the goal line. */
export function ballX(pos: number): number {
  const p = Math.max(-GOAL, Math.min(GOAL, pos));
  if (Math.abs(p) === GOAL) return p > 0 ? 97 : 3;
  return 50 + (p / GOAL) * 38;
}

/** A little vertical play so passes look like passes, not a slider. */
const BALL_Y: Record<number, number> = { [-3]: 50, [-2]: 34, [-1]: 64, 0: 50, 1: 36, 2: 62, 3: 50 };
export const ballY = (pos: number) => BALL_Y[Math.max(-GOAL, Math.min(GOAL, Math.round(pos)))] ?? 50;

/** Home team formation (attacking right): goalkeeper, two defenders, two midfielders, a forward. */
const FORMATION: Array<[x: number, y: number, keeper?: boolean]> = [
  [5, 50, true],
  [21, 28],
  [21, 72],
  [36, 40],
  [36, 63],
  [47, 52],
];

export type Possession = "me" | "opp" | null;

interface Player {
  key: string;
  x: number;
  y: number;
  color: string;
}

export function layoutPlayers(ball: number, possession: Possession, myColor: string, oppColor: string): Player[] {
  const bx = ballX(ball);
  const by = ballY(ball);
  const shift = (Math.max(-GOAL, Math.min(GOAL, ball)) / GOAL) * 14; // the block moves with the ball
  const clamp = (x: number) => Math.max(3, Math.min(97, x));

  const team = (side: "me" | "opp", color: string): Player[] =>
    FORMATION.map(([x, y, keeper], i) => {
      const baseX = side === "me" ? x : 100 - x;
      const s = keeper ? shift * 0.15 : shift;
      return { key: `${side}${i}`, x: clamp(baseX + s), y: side === "me" ? y : 100 - y, color };
    });

  const me = team("me", myColor);
  const opp = team("opp", oppColor);

  // The team in possession sends its nearest outfield player to the ball, just behind it.
  const carrierTeam = possession === "me" ? me : possession === "opp" ? opp : null;
  if (carrierTeam) {
    const outfield = carrierTeam.slice(1);
    const nearest = outfield.reduce((a, b) => (Math.hypot(b.x - bx, b.y - by) < Math.hypot(a.x - bx, a.y - by) ? b : a));
    nearest.x = clamp(bx + (possession === "me" ? -3.5 : 3.5));
    nearest.y = by;
  }
  return [...me, ...opp];
}

/** Opponent kit: its crest colour, or white when both clubs share a colour. */
export function kitColors(myColor: number, oppColor: number): { me: string; opp: string } {
  return { me: crestColor(myColor), opp: myColor === oppColor ? "#EDEDED" : crestColor(oppColor) };
}

interface Props {
  ball: number;
  possession: Possession;
  myColor: number;
  oppColor: number;
  /** Text on the advertising boards of the daily stadium. */
  slogan?: string;
  /** Ground of a league in "Put do vrha" (Stage.tsx); without it, the stadium of the daily match. */
  stage?: number;
  /** Shown over the pitch after a goal. */
  banner?: { text: string; sub: string; color: string } | null;
}

/** Shirt numbers in FORMATION order. */
const NUMBERS = [1, 4, 5, 8, 6, 10];

/** Seen from a TV camera: the pitch is tilted away; players and goals stand up in it. Drawn again only when something on it changes. */
export const Pitch = memo(function Pitch({ ball, possession, myColor, oppColor, banner, stage, slogan = "JEDNA UTAKMICA DNEVNO" }: Props) {
  const kits = kitColors(myColor, oppColor);
  const players = layoutPlayers(ball, possession, kits.me, kits.opp);
  const carrier = possession ? players.filter((p) => p.key.startsWith(possession)).find((p) => p.x === Math.max(3, Math.min(97, ballX(ball) + (possession === "me" ? -3.5 : 3.5))) && p.y === ballY(ball)) : null;

  return (
    <div className={`stand ${stage ? `stage-${stage}` : ""} relative h-[214px] overflow-hidden rounded-2xl shadow-[0_14px_30px_rgba(0,0,0,0.45)] lg:h-[250px]`}>
      {/* Stands, floodlights and the advertising boards behind the far touchline */}
      {stage ? (
        <Backdrop stage={stage} />
      ) : (
        <>
          <div aria-hidden="true" className="crowd absolute inset-x-0 top-0 h-[46px]" />
          <div aria-hidden="true" className="boards absolute inset-x-0 top-[40px] flex h-[13px] items-center justify-around text-[8px] font-bold tracking-[2px]">
            <span>DNEVNI DERBI</span>
            <span className="text-gold">⚽ {slogan}</span>
            <span>DNEVNI DERBI</span>
          </div>
        </>
      )}

      {/* The pitch plane */}
      <div className="absolute inset-x-0 top-[53px] bottom-0 [perspective:520px] [perspective-origin:50%_-30%]">
        <div className="turf absolute inset-x-[3%] top-[2px] bottom-0 origin-bottom [transform-style:preserve-3d] [transform:rotateX(40deg)]">
          <svg aria-hidden="true" className="pitch-lines absolute inset-0 h-full w-full" viewBox="0 0 1000 400" preserveAspectRatio="none" fill="none" stroke="rgba(255,255,255,0.75)" strokeWidth="3">
            <rect x="30" y="20" width="940" height="360" />
            <line x1="500" y1="20" x2="500" y2="380" />
            <ellipse cx="500" cy="200" rx="62" ry="62" />
            <circle cx="500" cy="200" r="4" fill="rgba(255,255,255,0.85)" />
            <rect x="30" y="100" width="130" height="200" />
            <rect x="840" y="100" width="130" height="200" />
            <rect x="30" y="155" width="45" height="90" />
            <rect x="925" y="155" width="45" height="90" />
            <circle cx="120" cy="200" r="4" fill="rgba(255,255,255,0.85)" />
            <circle cx="880" cy="200" r="4" fill="rgba(255,255,255,0.85)" />
            <path d="M160 155 A 60 60 0 0 1 160 245" />
            <path d="M840 155 A 60 60 0 0 0 840 245" />
          </svg>

          <Goal side="left" />
          <Goal side="right" />

          {players.map((p, i) => (
            <div key={p.key} aria-hidden="true" className="player absolute [transform-style:preserve-3d]" style={{ left: `${p.x}%`, top: `${p.y}%`, animationDelay: `${(i % 6) * -0.37}s` }}>
              <span className="absolute -left-[12px] -top-[5px] h-[10px] w-[24px] rounded-full bg-[radial-gradient(closest-side,rgba(0,0,0,0.5),transparent)]" />
              {p === carrier && <span className="absolute shadow-[0_0_10px_rgba(231,200,115,0.8)] -left-[15px] -top-[7px] h-[14px] w-[30px] rounded-full border-2 border-gold/90" />}
              <span className="absolute bottom-0 left-0 block origin-bottom [transform:translateX(-50%)_rotateX(-40deg)]">
                <Shirt color={i % 6 === 0 ? keeperKit(p.key) : p.color} number={NUMBERS[i % 6]} />
              </span>
            </div>
          ))}

          <div aria-hidden="true" className="ball absolute [transform-style:preserve-3d]" style={{ left: `${ballX(ball)}%`, top: `${ballY(ball)}%` }}>
            <span className="absolute -left-[7px] -top-[4px] h-[8px] w-[14px] rounded-full bg-[radial-gradient(closest-side,rgba(0,0,0,0.55),transparent)]" />
            <span className="absolute bottom-[2px] left-0 block origin-bottom [transform:translateX(-50%)_rotateX(-40deg)]">
              <svg width="13" height="13" viewBox="0 0 20 20" className="drop-shadow-[0_0_6px_rgba(255,255,255,0.7)]">
                <circle cx="10" cy="10" r="9.3" fill="#fff" stroke="#1d2a22" strokeWidth="1" />
                <path d="M10 5.6l3.4 2.5-1.3 4h-4.2l-1.3-4z" fill="#1d2a22" />
                <path d="M10 5.6V1.2M13.4 8.1l4.2-1.4M12.1 12.1l2.6 3.6M7.9 12.1l-2.6 3.6M6.6 8.1L2.4 6.7" stroke="#1d2a22" strokeWidth="1" />
              </svg>
            </span>
          </div>
        </div>
      </div>

      {stage && <StageLights stage={stage} />}

      {/* Floodlight glow and a soft vignette over everything */}
      <div aria-hidden="true" className="vignette pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_70%_60%_at_50%_45%,transparent_55%,rgba(0,0,0,0.45))]" />

      {banner && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-[rgba(13,26,18,0.72)]">
          <span className="font-display text-5xl leading-none font-bold tracking-[3px]" style={{ color: banner.color }}>
            {banner.text}
          </span>
          <span className="text-[11px] font-semibold tracking-[2px] text-white">{banner.sub}</span>
        </div>
      )}
    </div>
  );
});

/** Goalkeepers wear a kit of their own. */
function keeperKit(key: string): string {
  return key.startsWith("me") ? "#E7C873" : "#6FD3E8";
}

function Shirt({ color, number }: { color: string; number: number }) {
  return (
    <svg width="22" height="24" viewBox="0 0 22 24" className="block">
      <path d="M7 1.5 L1.5 5 L3.5 10 L5.5 9 L5.5 22.5 H16.5 L16.5 9 L18.5 10 L20.5 5 L15 1.5 Q11 4.5 7 1.5 Z" fill={color} stroke="rgba(0,0,0,0.55)" strokeWidth="1.1" strokeLinejoin="round" />
      <path d="M7 1.5 Q11 4.5 15 1.5" fill="none" stroke="rgba(255,255,255,0.7)" strokeWidth="1.1" />
      <text x="11" y="17.5" textAnchor="middle" fontSize="8.5" fontWeight="800" fill="#fff" stroke="rgba(0,0,0,0.55)" strokeWidth="1.6" paintOrder="stroke" fontFamily="system-ui, sans-serif">
        {number}
      </text>
    </svg>
  );
}

/**
 * A real 3D goal standing in the tilted pitch: posts and crossbar on the goal
 * line, net walls and roof behind it, so it takes the same camera angle as the turf.
 */
const GOAL_LEN = 30; // mouth, along the goal line (px)
const GOAL_H = 22; // height of the posts (px)
const GOAL_D = 11; // depth of the net behind the line (px)

function Goal({ side }: { side: "left" | "right" }) {
  const dir = side === "left" ? -1 : 1; // the net goes outwards
  const lineX = side === "left" ? "3%" : "97%";
  const wall = "absolute [backface-visibility:visible] net3d";
  const post = "goalpost absolute bg-white shadow-[0_0_2px_rgba(0,0,0,0.5)]";
  return (
    <div aria-hidden="true" className="absolute top-1/2 [transform-style:preserve-3d]" style={{ left: lineX }}>
      <div className="absolute [transform-style:preserve-3d]" style={{ top: -GOAL_LEN / 2, left: 0, height: GOAL_LEN, width: 0 }}>
        {/* Back wall of the net */}
        <div className={wall} style={{ left: dir * GOAL_D, top: 0, width: GOAL_H, height: GOAL_LEN, transformOrigin: "0 50%", transform: "rotateY(-90deg)" }} />
        {/* Roof */}
        <div className={wall} style={{ left: dir === 1 ? 0 : -GOAL_D, top: 0, width: GOAL_D, height: GOAL_LEN, transform: `translateZ(${GOAL_H}px)` }} />
        {/* Side nets */}
        {[0, GOAL_LEN].map((y) => (
          <div key={y} className={wall} style={{ left: dir === 1 ? 0 : -GOAL_D, top: y - GOAL_H, width: GOAL_D, height: GOAL_H, transformOrigin: "50% 100%", transform: "rotateX(-90deg)" }} />
        ))}
        {/* Posts */}
        {[0, GOAL_LEN].map((y) => (
          <div key={`p${y}`} className={post} style={{ left: -1.5, top: y - GOAL_H, width: 3, height: GOAL_H, transformOrigin: "50% 100%", transform: "rotateX(-90deg)" }} />
        ))}
        {/* Crossbar */}
        <div className={post} style={{ left: -1.5, top: 0, width: 3, height: GOAL_LEN, transform: `translateZ(${GOAL_H}px)` }} />
      </div>
    </div>
  );
}
