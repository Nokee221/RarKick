/**
 * The match pitch, seen from above: two teams of six and the ball.
 * Purely visual. The ball position comes from the server; the players follow it:
 * the whole team shifts with the ball, and the team that just won the ball
 * puts its nearest player on it.
 */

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
  /** Shown over the pitch after a goal. */
  banner?: { text: string; sub: string; color: string } | null;
}

export function Pitch({ ball, possession, myColor, oppColor, banner }: Props) {
  const kits = kitColors(myColor, oppColor);
  const players = layoutPlayers(ball, possession, kits.me, kits.opp);
  const line = "border-white/55";

  return (
    <div className="pitch relative h-[200px] overflow-hidden rounded-2xl shadow-[0_14px_30px_rgba(0,0,0,0.4)] lg:h-[240px]">
      <div aria-hidden="true">
        <div className={`absolute inset-2 rounded-[3px] border-[1.5px] ${line}`} />
        <div className={`absolute top-2 bottom-2 left-1/2 border-l-[1.5px] ${line}`} />
        <div className={`absolute top-1/2 left-1/2 h-[64px] w-[64px] -translate-x-1/2 -translate-y-1/2 rounded-full border-[1.5px] ${line}`} />
        <div className={`absolute top-1/2 left-2 h-[96px] w-[44px] -translate-y-1/2 border-[1.5px] border-l-0 ${line}`} />
        <div className={`absolute top-1/2 right-2 h-[96px] w-[44px] -translate-y-1/2 border-[1.5px] border-r-0 ${line}`} />
        <div className={`absolute top-1/2 left-2 h-[44px] w-[16px] -translate-y-1/2 border-[1.5px] border-l-0 ${line}`} />
        <div className={`absolute top-1/2 right-2 h-[44px] w-[16px] -translate-y-1/2 border-[1.5px] border-r-0 ${line}`} />
        <div className="absolute top-1/2 left-0 h-9 w-1.5 -translate-y-1/2 bg-white/85" />
        <div className="absolute top-1/2 right-0 h-9 w-1.5 -translate-y-1/2 bg-white/85" />
      </div>

      {players.map((p, i) => (
        <div
          key={p.key}
          aria-hidden="true"
          className="player absolute -mt-[9px] -ml-[9px] h-[18px] w-[18px] rounded-full border-2 border-white/90 shadow-[0_3px_6px_rgba(0,0,0,0.45)] lg:-mt-[10px] lg:-ml-[10px] lg:h-5 lg:w-5"
          style={{ left: `${p.x}%`, top: `${p.y}%`, background: p.color, animationDelay: `${(i % 6) * -0.37}s` }}
        />
      ))}

      <div
        aria-hidden="true"
        className="ball absolute -mt-[6px] -ml-[6px] h-3 w-3 rounded-full bg-white shadow-[0_0_0_3px_rgba(255,255,255,0.2),0_0_12px_rgba(255,255,255,0.6)]"
        style={{ left: `${ballX(ball)}%`, top: `${ballY(ball)}%` }}
      />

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
}
