"use client";

import { useState } from "react";
import type { MatchView } from "@/server/game";
import type { Club } from "@/server/repo";
import { Icon } from "../Icon";
import { MatchScore, MoveSquares, PrimaryButton, VarNote } from "../parts";
import { OUTCOME, answerSquare } from "../theme";
import { ReminderOffer } from "../Reminder";
import { pointsWord } from "../time";

export function shareText(match: MatchView): string {
  const squares = match.history.map((h) => answerSquare(h).emoji).join("");
  const outcome = match.result ? OUTCOME[match.result.outcome].label : "";
  return `Dnevni derbi ${match.date}\n${match.goalsFor}:${match.goalsAgainst} · ${outcome}\n${squares}\nhttps://dnevniderbi.com`;
}

/** The phone's own share sheet, or a copy where there is none. */
export function useShare() {
  const [copied, setCopied] = useState(false);
  async function share(text: string) {
    try {
      if (navigator.share) await navigator.share({ text });
      else {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }
    } catch {
      // Share sheet closed: nothing to do.
    }
  }
  return { copied, share };
}

interface Props {
  club: Club;
  match: MatchView;
  /** Place in the table now, and before the match. */
  rank: number | null;
  rankBefore: number | null;
  onBack: () => void;
  onShowTable: () => void;
}

export function Result({ club, match, rank, rankBefore, onBack, onShowTable }: Props) {
  const { copied, share } = useShare();
  const points = match.result?.points ?? 0;
  const pending = match.history.filter((h) => h.var === "pending").length;

  return (
    <div className="flex flex-1 flex-col gap-5 px-4 pt-[7vh] pb-[max(20px,env(safe-area-inset-bottom))] lg:overflow-y-auto [&>*]:shrink-0">
      <h1 className="m-0 text-center font-display text-[46px] leading-none font-bold">{match.result ? OUTCOME[match.result.outcome].label : "Kraj"}</h1>
      <MatchScore club={club} opponent={match.opponent} middle={`${match.goalsFor}:${match.goalsAgainst}`} big />
      <MoveSquares history={match.history} />

      <div className="card card-gold grid grid-cols-2 py-4 text-center">
        <span className="flex flex-col gap-1">
          <span className="font-display text-[42px] leading-none font-bold text-gold">+{points}</span>
          <span className="text-[14px] text-text-2">{pointsWord(points)}</span>
        </span>
        <span className="flex flex-col gap-1">
          <span className="font-display text-[42px] leading-none font-bold">{rank ? `${rank}.` : "–"}</span>
          <span className="text-[14px] text-text-2">{rank && rankBefore && rankBefore !== rank ? `mjesto, bio si ${rankBefore}.` : "mjesto"}</span>
        </span>
      </div>

      {pending > 0 && <VarNote count={pending} />}
      <ReminderOffer />

      <div className="mt-auto flex flex-col gap-1">
        <PrimaryButton onClick={() => void share(shareText(match))} className="flex items-center justify-center gap-2.5">
          <Icon name="share" size={20} />
          {copied ? "Kopirano!" : "Podijeli rezultat"}
        </PrimaryButton>
        <div className="grid grid-cols-2">
          <button type="button" onClick={onBack} className="h-12 text-[16px] font-semibold text-text-2">
            Nazad na Danas
          </button>
          <button type="button" onClick={onShowTable} className="h-12 text-[16px] font-semibold">
            Pogledaj tabelu
          </button>
        </div>
      </div>
    </div>
  );
}
