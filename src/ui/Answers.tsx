import type { ReviewItem } from "@/server/game";
import { TierBadge, VarBadge } from "./parts";
import { VAR_STYLES, signed } from "./theme";

/** Every question of a finished match with the player's answer and what it was worth. */
export function Answers({ review }: { review: ReviewItem[] }) {
  return (
    <ol className="m-0 flex list-none flex-col rounded-[20px] border border-line bg-surface p-0">
      {review.map((r, i) => (
        <li key={r.position} className="flex items-center gap-2.5 px-3.5 py-[11px]" style={{ borderTop: i ? "1px solid #22372A" : "none" }}>
          <span className="w-[18px] flex-none font-display text-[15px] font-semibold text-text-4">{r.position + 1}</span>
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="text-[12px] leading-snug text-text-3">{r.prompt ?? r.shortLabel}</span>
            <span className="text-[15px] font-semibold [overflow-wrap:anywhere]">
              {r.answer ?? (r.timedOut ? "Isteklo vrijeme" : r.input.trim() || "Bez odgovora")}
            </span>
            {r.var && <span className="text-[11px]" style={{ color: VAR_STYLES[r.var].fg }}>{VAR_STYLES[r.var].note}</span>}
          </div>
          {r.var === "pending" ? <VarBadge status="pending" small /> : <TierBadge tier={r.tier} small />}
          <span className="w-[26px] flex-none text-right font-display text-xl font-bold" style={{ color: r.delta > 0 ? "#3FBF6E" : "#FF8A80" }}>
            {signed(r.delta)}
          </span>
        </li>
      ))}
    </ol>
  );
}
