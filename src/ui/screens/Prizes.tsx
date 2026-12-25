"use client";

import { useEffect, useState } from "react";
import { competitionPhase } from "@/domain/competition";
import { PRIZES } from "@/domain/prizes";
import type { LeaderboardView } from "@/server/leaderboard";
import { api, type TodayView } from "../api";
import { PrimaryButton } from "../parts";
import { daysLeft, leftText, pointsWord, shortDate } from "../time";

const PLACE_COLOR = ["#EBC668", "#D5DEE0", "#E39A66"];

export function Prizes({ today, competition, onShowTable }: { today: string; competition: TodayView["competition"]; onShowTable: () => void }) {
  const phase = competition ? competitionPhase(competition, today) : null;
  const [table, setTable] = useState<LeaderboardView | null>(null);

  useEffect(() => {
    if (phase !== "running") return;
    let live = true;
    // The prizes read fine without the player's place.
    api.leaderboard("competition").then((v) => live && setTable(v), () => undefined);
    return () => {
      live = false;
    };
  }, [phase]);

  const me = table?.me ?? null;
  const third = table?.top.filter((r) => r.rank <= 3).at(-1);
  const missing = me && third && me.rank > 3 ? third.points - me.points : 0;

  return (
    <div className="flex flex-1 flex-col gap-3 px-4 pb-5 lg:overflow-y-auto [&>*]:shrink-0">
      <section className="card card-gold goal-view flex h-[168px] flex-col justify-end gap-1 p-4">
        <h2 className="m-0 font-display text-[30px] leading-none font-bold">{competition ? `${competition.name}: prva tri mjesta` : "Januar: prva tri mjesta"}</h2>
        <p className="m-0 text-[15px] text-text-2">
          {!competition && "Takmičenje traje od 1.1. do 31.1."}
          {competition && phase === "before" && `Počinje ${shortDate(competition.from)} i traje do ${shortDate(competition.to)}`}
          {competition && phase === "running" && `Traje do ${shortDate(competition.to)}, ${leftText(daysLeft(today, competition.to))}.`}
          {competition && phase === "over" && `Završeno ${shortDate(competition.to)}`}
        </p>
      </section>

      <ol className="card m-0 flex list-none flex-col px-4 py-1">
        {PRIZES.map((p, i) => (
          <li key={p.place} className={`flex items-center gap-4 py-3.5 ${i ? "border-t border-divider" : ""}`}>
            <span className="w-7 text-center font-display text-[40px] leading-none font-bold" style={{ color: PLACE_COLOR[i] }}>
              {p.place}
            </span>
            <span className="flex flex-col">
              <strong className="text-[17px] leading-snug">{p.title}</strong>
              <span className="text-[14px] text-text-3">{p.sub}</span>
            </span>
          </li>
        ))}
      </ol>

      {me && (
        <div className="card flex items-baseline justify-between gap-3 px-4 py-3.5">
          <span className="flex items-baseline gap-2">
            <span className="font-display text-[40px] leading-none font-bold text-gold">{me.rank}.</span>
            <span className="text-[14px] text-text-2">tvoje mjesto</span>
          </span>
          {missing > 0 && (
            <span className="flex items-baseline gap-2">
              <span className="font-display text-[34px] leading-none font-bold">{missing}</span>
              <span className="text-[14px] text-text-2">{pointsWord(missing)} do trećeg</span>
            </span>
          )}
        </div>
      )}

      <section className="flex flex-col gap-2 px-1 pt-2 text-[15px] leading-normal text-text-2">
        <h2 className="m-0 text-[17px] font-semibold text-white">Kako se osvaja</h2>
        <p className="m-0">Svaki dan je jedna utakmica. Pobjeda nosi 3 boda, neriješeno 1. Računaju se sve utakmice odigrane tokom mjeseca.</p>
        <p className="m-0">Ako dvojica imaju isto bodova, odlučuje gol-razlika, zatim dati golovi, broj pobjeda i brzina odgovora.</p>
      </section>

      <PrimaryButton onClick={onShowTable} className="mt-auto">
        Pogledaj tabelu
      </PrimaryButton>
    </div>
  );
}
