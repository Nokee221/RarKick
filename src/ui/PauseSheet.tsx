import type { PauseView } from "@/domain/pause";
import { shortDate } from "./time";

/** Opens with the game on days without a match: when the next one is, and that the prize league starts then. */
export function PauseSheet({ pause, onClose }: { pause: PauseView; onClose: () => void }) {
  const day = shortDate(pause.resumes);
  return (
    <div className="fixed inset-0 z-20 flex flex-col justify-end bg-[rgba(3,8,6,0.72)] lg:absolute" role="dialog" aria-modal="true" aria-labelledby="pause-title" onClick={onClose}>
      <div className="sheet-in flex max-h-full flex-col gap-5 overflow-y-auto overscroll-contain rounded-t-[22px] border-t border-gold/70 bg-surface px-5 pt-6 pb-[max(20px,env(safe-area-inset-bottom))]" onClick={(e) => e.stopPropagation()}>
        <div className="flex flex-col gap-2.5">
          <h2 id="pause-title" className="m-0 font-display text-[36px] leading-none font-bold">
            Sljedeća utakmica je <span className="whitespace-nowrap">{day}</span>
          </h2>
          <p className="m-0 text-[17px] leading-normal text-text-2">Tada počinje liga za nagrade. Do tada nema utakmica.</p>
        </div>
        <button type="button" onClick={onClose} autoFocus className="h-14 flex-none rounded-xl bg-accent text-[17px] font-semibold text-bg">
          Vidimo se {day}
        </button>
      </div>
    </div>
  );
}
