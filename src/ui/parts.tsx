import type { ReactNode } from "react";
import Image from "next/image";
import type { Tier } from "@/domain/config";
import { Icon } from "./Icon";
import type { MatchView } from "@/server/game";
import { TIER_DELTAS, TIER_STYLES, VAR_STYLES, answerSquare, crestColor, crestShape, shortClub, signed } from "./theme";
import type { VarStatus } from "@/domain/var";

/** Crests from the ComfyUI set have ids from 101 and a mask at /assets/crests/<id>.webp; ids below are placeholders. */
export const FIRST_IMAGE_CREST = 101;

export function Crest({ crestId, color, size = 44 }: { crestId: number | null; color: number; size?: number }) {
  if (crestId !== null && crestId >= FIRST_IMAGE_CREST) {
    const mask = `url(/assets/crests/${crestId}.webp) center / contain no-repeat`;
    const rim = size < 30 ? 0.75 : 1;
    // The silhouette is painted in the club colour through the mask; the
    // wrapper's drop shadows draw a thin gold rim, so dark colours stay visible.
    return (
      <span
        aria-hidden="true"
        className="inline-block flex-none"
        style={{
          width: size,
          height: (size * 52) / 44,
          filter: `drop-shadow(${rim}px 0 0 #EBC668) drop-shadow(-${rim}px 0 0 #EBC668) drop-shadow(0 ${rim}px 0 #EBC668) drop-shadow(0 -${rim}px 0 #EBC668)`,
        }}
      >
        <span className="block h-full w-full" style={{ background: crestColor(color), mask, WebkitMask: mask }} />
      </span>
    );
  }
  return (
    <svg width={size} height={(size * 52) / 44} viewBox="0 0 44 52" aria-hidden="true" className="flex-none">
      <path d={crestShape(crestId)} fill={crestColor(color)} stroke="#EBC668" strokeWidth={size < 30 ? 2 : 1.5} />
      <circle cx="22" cy="27" r="6" fill="#FFFFFF" />
    </svg>
  );
}

export function TierBadge({ tier, small = false }: { tier: Tier; small?: boolean }) {
  const s = TIER_STYLES[tier];
  return (
    <span
      className={`inline-block flex-none rounded-full font-bold uppercase ${small ? "px-2 py-1 text-[10px] tracking-[0.5px]" : "px-2.5 py-1 text-[11px] tracking-[1px]"}`}
      style={{ background: s.bg, color: s.fg }}
      title={s.label}
    >
      {s.move}
    </span>
  );
}

export function VarBadge({ status, small = false }: { status: VarStatus; small?: boolean }) {
  const s = VAR_STYLES[status];
  return (
    <span
      className={`inline-block flex-none rounded-full font-bold uppercase ${small ? "px-2 py-1 text-[10px] tracking-[0.5px]" : "px-2.5 py-1 text-[11px] tracking-[1px]"}`}
      style={{ background: s.bg, color: s.fg }}
      title={s.note}
    >
      {s.badge}
    </span>
  );
}

export function PrimaryButton({ children, onClick, disabled, className = "" }: { children: ReactNode; onClick?: () => void; disabled?: boolean; className?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`h-14 flex-none rounded-xl bg-accent px-5 text-[17px] font-semibold text-bg transition-opacity disabled:opacity-60 ${className}`}
    >
      {children}
    </button>
  );
}

export function OutlineButton({ children, onClick, className = "" }: { children: ReactNode; onClick?: () => void; className?: string }) {
  return (
    <button type="button" onClick={onClick} className={`h-[52px] flex-none rounded-xl border border-accent bg-transparent text-base font-semibold text-accent ${className}`}>
      {children}
    </button>
  );
}

/** Top of a screen that is opened from another one. */
export function BackTitle({ text, onBack, children }: { text: string; onBack: () => void; children?: ReactNode }) {
  return (
    <div className="flex min-h-[64px] flex-none items-center gap-1 px-4">
      <button type="button" onClick={onBack} aria-label="Nazad" className="-ml-3 flex h-11 w-11 flex-none items-center justify-center text-gold">
        <Icon name="back" size={26} />
      </button>
      <h1 className="m-0 mr-auto truncate font-display text-[28px] leading-none font-bold">{text}</h1>
      {children}
    </div>
  );
}

/** Something was not read: why, and a way to try again. */
export function Retry({ text, onRetry }: { text: string; onRetry: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-center gap-3 px-4 py-8 text-center">
      <p className="m-0 text-[15px] leading-normal text-text-2">{text}</p>
      <button type="button" onClick={onRetry} className="h-11 rounded-xl border border-accent px-5 text-[15px] font-semibold text-accent">
        Pokušaj ponovo
      </button>
    </div>
  );
}

/** Both crests with the score (or a word) between them. */
export function MatchScore({ club, opponent, middle, big = false }: {
  club: { name: string; crestId: number | null; crestColor: number };
  opponent: { name: string; crestId: number | null; color: number };
  middle: string;
  big?: boolean;
}) {
  const side = (name: string, crestId: number | null, color: number) => (
    <span className="flex min-w-0 flex-col items-center gap-2 text-center">
      <Crest crestId={crestId} color={color} size={62} />
      <span className="max-w-full font-display text-[20px] leading-[1.1] font-semibold [overflow-wrap:anywhere]">{shortClub(name)}</span>
    </span>
  );
  return (
    <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
      {side(club.name, club.crestId, club.crestColor)}
      <span className={big ? "font-display text-[68px] leading-none font-bold tabular-nums [text-shadow:0_2px_12px_rgba(0,0,0,0.6)]" : "text-[17px]"}>{middle}</span>
      {side(opponent.name, opponent.crestId, opponent.color)}
    </div>
  );
}

/** How far each answer moved the ball. No answers: everybody gets the same questions. */
export function MoveSquares({ history }: { history: MatchView["history"] }) {
  return (
    <div className="flex gap-1.5" role="img" aria-label={`Potezi: ${history.map((h) => signed(TIER_DELTAS[h.tier])).join(", ")}`}>
      {history.map((h, i) => (
        <span key={i} className="flex h-9 flex-1 items-center justify-center rounded-md font-display text-[18px] font-bold text-bg" style={{ background: answerSquare(h).square }}>
          {signed(TIER_DELTAS[h.tier])}
        </span>
      ))}
    </div>
  );
}

export function ErrorText({ children }: { children: ReactNode }) {
  if (!children) return null;
  return (
    <p role="alert" className="m-0 text-sm text-danger">
      {children}
    </p>
  );
}

/**
 * Field markings drawn over a `.pitch` box: floodlight from above, darker
 * edges, touchline, halfway line, centre circle and both penalty areas.
 */
export function PitchLines({ opacity = 0.35, inset = 10 }: { opacity?: number; inset?: number }) {
  const line = `rgba(255,255,255,${opacity})`;
  const border = `1.5px solid ${line}`;
  const box = { top: "27%", bottom: "27%", width: "15%", border } as const;
  return (
    <div aria-hidden="true">
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(120% 70% at 50% -10%, rgba(255,255,240,0.22), transparent 60%), radial-gradient(140% 120% at 50% 50%, transparent 55%, rgba(0,0,0,0.38))",
        }}
      />
      <div className="absolute rounded" style={{ inset, border }} />
      <div className="absolute left-1/2" style={{ top: inset, bottom: inset, borderLeft: border }} />
      <div className="absolute top-1/2 left-1/2 h-[68px] w-[68px] -translate-x-1/2 -translate-y-1/2 rounded-full" style={{ border }} />
      <div className="absolute top-1/2 left-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full" style={{ background: line }} />
      <div className="absolute" style={{ ...box, left: inset, borderLeft: "none" }} />
      <div className="absolute" style={{ ...box, right: inset, borderRight: "none" }} />
    </div>
  );
}

/** Tells the player the result can still change; shared with the Today screen. */
export function VarNote({ count }: { count: number }) {
  return (
    <p className="m-0 rounded-[14px] px-3.5 py-3 text-[13px] leading-normal" style={{ background: VAR_STYLES.pending.bg, color: VAR_STYLES.pending.fg }}>
      {count === 1 ? "Jedan odgovor je" : `${count} odgovora ${count < 5 ? "su" : "je"}`} na VAR provjeri. Rezultat je privremen i sam se ispravi ako {count === 1 ? "je odgovor tačan" : "ima tačnih"}.
    </p>
  );
}

/** "Powered by fourthwave": the company behind the game. */
export function MadeBy({ className = "" }: { className?: string }) {
  return (
    <div className={`flex items-center justify-center gap-2.5 ${className}`}>
      <span className="text-[11px] font-semibold tracking-[1px] text-text-4">Powered by</span>
      <Image src="/brand/fourthwave.webp" alt="fourthwave" width={104} height={36} className="rounded-[5px]" />
    </div>
  );
}

/** First screen while the game loads. */
export function Splash() {
  return (
    <div className="flex flex-1 flex-col items-center justify-between px-6 pt-[18vh] pb-10">
      <div className="flex flex-col items-center gap-5">
        <Image src="/icons/logo-192.png" alt="" width={96} height={96} priority className="splash-icon rounded-[24px] shadow-[0_14px_30px_rgba(0,0,0,0.45)]" />
        <span className="font-display text-[44px] leading-[0.9] font-bold tracking-[2px] text-center">
          DNEVNI
          <br />
          DERBI
        </span>
        <span role="status" aria-label="Učitavam" className="spinner mt-2 h-9 w-9 rounded-full border-[3px] border-track border-t-accent" />
      </div>
      <MadeBy />
    </div>
  );
}
