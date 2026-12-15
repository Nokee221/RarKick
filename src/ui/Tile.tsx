import type { ReactNode } from "react";

/**
 * Square-ish tile on the blue "tribina" of Danas (install, reminder).
 * Tiles share a wrapping row; `TileSteps` opens full width under them.
 */
export function Tile({
  icon,
  title,
  sub,
  onClick,
  on = false,
  busy = false,
  extra,
}: {
  icon: string;
  title: string;
  sub: string;
  onClick?: () => void;
  on?: boolean;
  busy?: boolean;
  /** A small second action under the text (e.g. "Isključi"). */
  extra?: ReactNode;
}) {
  const body = (
    <>
      <span
        aria-hidden="true"
        className={`flex h-9 w-9 items-center justify-center rounded-full text-[18px] ${on ? "bg-accent/20" : "bg-stand-line/70"}`}
      >
        {icon}
      </span>
      <span className="text-[14px] leading-tight font-semibold text-white">{title}</span>
      <span className={`text-[12px] leading-snug ${on ? "text-[#8FE0AB]" : "text-stand-text"}`}>{busy ? "Samo trenutak…" : sub}</span>
    </>
  );
  const box = `order-1 flex min-h-[112px] min-w-[140px] flex-1 basis-[calc(50%-5px)] flex-col items-start gap-1.5 rounded-[18px] border p-3.5 text-left ${
    on ? "border-accent/45 bg-[#14301f]" : "border-stand-line bg-stand-2"
  }`;
  if (!onClick) {
    return (
      <div className={box}>
        {body}
        {extra}
      </div>
    );
  }
  return (
    <div className={`${box} relative`}>
      <button type="button" onClick={onClick} disabled={busy} className="absolute inset-0 rounded-[18px] disabled:opacity-60" aria-label={title} />
      {body}
      {extra && <span className="relative">{extra}</span>}
    </div>
  );
}

/** Numbered steps that open full width under the tiles. */
export function TileSteps({ children }: { children: ReactNode }) {
  return (
    <ol className="order-2 m-0 flex basis-full list-decimal flex-col gap-1.5 rounded-[18px] border border-stand-line bg-stand-2 py-3.5 pr-4 pl-8 text-[13px] leading-snug text-[#D6E0EE]">
      {children}
    </ol>
  );
}
