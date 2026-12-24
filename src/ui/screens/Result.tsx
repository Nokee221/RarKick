"use client";

import { useState } from "react";
import type { MatchView } from "@/server/game";
import type { Club } from "@/server/repo";
import { Answers } from "../Answers";
import { Crest, PitchLines, PrimaryButton, VarNote } from "../parts";
import { OUTCOME, answerSquare } from "../theme";
import { ReminderOffer } from "../Reminder";
import { Countdown } from "./Today";

export function shareText(match: MatchView): string {
  const squares = match.history.map((h) => answerSquare(h).emoji).join("");
  const outcome = match.result ? OUTCOME[match.result.outcome].label : "";
  return `Dnevni derbi ${match.date}\n${match.goalsFor}:${match.goalsAgainst} · ${outcome}\n${squares}\nhttps://dnevniderbi.com`;
}

export function Result({ club, match, onBack }: { club: Club; match: MatchView; onBack: () => void }) {
  const [copied, setCopied] = useState(false);
  const outcome = match.result ? OUTCOME[match.result.outcome] : null;
  const pending = match.history.filter((h) => h.var === "pending").length;

  async function share() {
    const text = shareText(match);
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

  return (
    <div className="flex flex-1 flex-col gap-4 overflow-y-auto px-5 pt-1 pb-6">
      <div className="pitch relative flex flex-none flex-col items-center gap-3 overflow-hidden rounded-[22px] px-5 py-6 shadow-[0_18px_40px_rgba(0,0,0,0.35)]">
        <PitchLines />
        <span className="relative text-[11px] font-semibold tracking-[3px] text-gold">{pending > 0 ? "KRAJ UTAKMICE · PRIVREMENO" : "KRAJ UTAKMICE"}</span>
        <div className="relative flex items-center gap-[18px]">
          <Crest crestId={club.crestId} color={club.crestColor} size={44} />
          <span className="font-display text-[64px] leading-none font-bold tracking-[3px]">
            {match.goalsFor}:{match.goalsAgainst}
          </span>
          <Crest crestId={match.opponent.crestId} color={match.opponent.color} size={44} />
        </div>
        {outcome && (
          <span className="relative rounded-full bg-[rgba(13,26,18,0.75)] px-3.5 py-[7px] text-[13px] font-bold tracking-[1px]" style={{ color: outcome.fg }}>
            {outcome.label.toUpperCase()} · {match.result!.points} {match.result!.points === 1 ? "BOD" : "BODA"}
          </span>
        )}
      </div>

      {pending > 0 && <VarNote count={pending} />}

      <ReminderOffer />

      <Answers review={match.review ?? []} />

      <div className="flex flex-col gap-3 rounded-[20px] border border-line bg-surface px-[18px] py-4">
        <span className="text-xs font-semibold tracking-[2px] text-text-2">PODIJELI BEZ SPOJLERA</span>
        <div className="flex gap-1.5" aria-hidden="true">
          {match.history.map((h, i) => (
            <div key={i} className="h-6 w-6 rounded-md" style={{ background: answerSquare(h).square }} />
          ))}
        </div>
        <button type="button" onClick={share} className="h-12 rounded-[14px] border border-accent bg-transparent text-[15px] font-semibold text-accent">
          {copied ? "Kopirano!" : "Podijeli rezultat"}
        </button>
      </div>

      <PrimaryButton onClick={onBack}>Nazad na Danas</PrimaryButton>
      <span className="text-center text-[13px] text-text-3">
        Sljedeća utakmica za <Countdown />
      </span>
    </div>
  );
}

