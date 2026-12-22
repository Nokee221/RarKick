import type { ReactNode } from "react";
import Image from "next/image";
import type { Tier } from "@/domain/config";
import { TIER_STYLES, VAR_STYLES, crestColor, crestShape } from "./theme";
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
          filter: `drop-shadow(${rim}px 0 0 #E7C873) drop-shadow(-${rim}px 0 0 #E7C873) drop-shadow(0 ${rim}px 0 #E7C873) drop-shadow(0 -${rim}px 0 #E7C873)`,
        }}
      >
        <span className="block h-full w-full" style={{ background: crestColor(color), mask, WebkitMask: mask }} />
      </span>
    );
  }
  return (
    <svg width={size} height={(size * 52) / 44} viewBox="0 0 44 52" aria-hidden="true" className="flex-none">
      <path d={crestShape(crestId)} fill={crestColor(color)} stroke="#E7C873" strokeWidth={size < 30 ? 2 : 1.5} />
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
      className={`h-14 flex-none rounded-2xl bg-accent px-5 text-[17px] font-bold text-bg transition-opacity disabled:opacity-60 ${className}`}
    >
      {children}
    </button>
  );
}

export function OutlineButton({ children, onClick, className = "" }: { children: ReactNode; onClick?: () => void; className?: string }) {
  return (
    <button type="button" onClick={onClick} className={`h-[52px] flex-none rounded-2xl border border-accent bg-transparent text-base font-semibold text-accent ${className}`}>
      {children}
    </button>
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
      {count === 1 ? "Jedan odgovor je" : `${count} odgovora je`} na VAR provjeri. Rezultat je privremen: ako je odgovor tačan, ispravi se sam.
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
