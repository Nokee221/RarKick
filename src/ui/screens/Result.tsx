"use client";

import type { MatchView } from "@/server/game";
import type { Club } from "@/server/repo";
import { MatchScore, MoveSquares, PrimaryButton, VarNote } from "../parts";
import { OUTCOME } from "../theme";
import { ReminderOffer } from "../Reminder";
import { pointsWord } from "../time";

interface Props {
  club: Club;
  match: MatchView;
  /** Place in the table now, and before the match. */
  rank: number | null;
  rankBefore: number | null;
  /** Day of the next match, when it is not tomorrow. */
  resumes?: string;
  onBack: () => void;
  onShowTable: () => void;
}

export function Result({ club, match, rank, rankBefore, resumes, onBack, onShowTable }: Props) {
  const points = match.result?.points ?? 0;
  const pending = match.history.filter((h) => h.var === "pending").length;

  return (
    <div data-scene={match.result?.outcome ?? "draw"} className="flex flex-1 flex-col gap-5 px-4 pt-[7vh] pb-[max(20px,env(safe-area-inset-bottom))] lg:overflow-y-auto [&>*]:shrink-0">
      <h1 className="m-0 text-center font-display text-[56px] leading-none font-bold [text-shadow:0_3px_18px_rgba(0,0,0,0.75)]">{match.result ? OUTCOME[match.result.outcome].label : "Kraj"}</h1>
      <MatchScore club={club} opponent={match.opponent} middle={`${match.goalsFor}:${match.goalsAgainst}`} big />
      <MoveSquares history={match.history} />

      <div className="card card-gold grid grid-cols-2 py-4 text-center">
        <span className="flex flex-col gap-1">
          <span className="font-display text-[42px] leading-none font-bold text-gold">{points > 0 ? `+${points}` : 0}</span>
          <span className="text-[14px] text-text-2">{pointsWord(points)}</span>
        </span>
        <span className="flex flex-col gap-1">
          <span className="font-display text-[42px] leading-none font-bold">{rank ? `${rank}.` : "–"}</span>
          <span className="text-[14px] text-text-2">{rank && rankBefore && rankBefore !== rank ? `mjesto, bio si ${rankBefore}.` : "mjesto"}</span>
        </span>
      </div>

      {pending > 0 && <VarNote count={pending} />}
      <ReminderOffer resumes={resumes} />

      <div className="mt-auto flex flex-col gap-1">
        <PrimaryButton onClick={onShowTable}>Pogledaj tabelu</PrimaryButton>
        <button type="button" onClick={onBack} className="h-12 text-[16px] font-semibold text-text-2">
          Nazad na Danas
        </button>
      </div>
    </div>
  );
}
