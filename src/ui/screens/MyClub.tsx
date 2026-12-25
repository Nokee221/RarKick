"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { ClubView } from "@/server/trophies";
import type { Club } from "@/server/repo";
import { api, errorMessage } from "../api";
import { Icon } from "../Icon";
import { InstallApp } from "../InstallApp";
import { BackTitle, Crest, MadeBy, Retry } from "../parts";
import { ReminderRow } from "../Reminder";
import { Row, Switch } from "../Row";
import { setSoundOn, soundOn } from "../sound";
import { winsWord } from "../time";
import { TROPHY_TEXT, TrophySlot, showcase } from "./Cabinet";

interface Props {
  club: Club;
  admin: boolean;
  busy: boolean;
  onBack: () => void;
  onCabinet: () => void;
  onEdit: () => void;
  onRules: () => void;
  onLogout: () => void;
}

/** Numbers and trophies of the signed-in player; `retry` after a failed read. */
export function useClubView() {
  const [view, setView] = useState<ClubView | null>(null);
  const [error, setError] = useState("");
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    let live = true;
    api.club().then(
      (v) => live && (setView(v), setError("")),
      (e) => live && setError(errorMessage(e)),
    );
    return () => {
      live = false;
    };
  }, [turn]);
  return { view, error, retry: () => (setError(""), setTurn((n) => n + 1)) };
}

export function MyClub({ club, admin, busy, onBack, onCabinet, onEdit, onRules, onLogout }: Props) {
  const { view, error, retry } = useClubView();
  const [sound, setSound] = useState(soundOn);
  const won = view?.trophies.filter((t) => t.wonOn).length ?? 0;
  const month = view?.month;
  const stats: Array<[string, string]> = [
    [month?.rank ? `${month.rank}.` : "–", "mjesto"],
    [month ? String(month.wins) : "–", winsWord(month?.wins ?? 0)],
    [month ? `${month.goalsFor}:${month.goalsAgainst}` : "–", "golovi"],
  ];

  return (
    <div className="flex flex-1 flex-col lg:overflow-y-auto [&>*]:shrink-0">
      <BackTitle text="Moj klub" onBack={onBack} />
      <div className="flex flex-1 flex-col gap-3 px-4 pb-6">
        <section className="card">
          <div className="flex items-center gap-4 px-4 pt-4 pb-3.5">
            <Crest crestId={club.crestId} color={club.crestColor} size={58} />
            <span className="flex min-w-0 flex-col gap-1">
              <strong className="font-display text-[30px] leading-none font-bold [overflow-wrap:anywhere]">{club.name}</strong>
              <span className="text-[15px] text-text-2">vodi {club.displayName}</span>
            </span>
          </div>
          <div className="grid grid-cols-3 border-t border-divider py-3 text-center" title="Ovaj mjesec">
            {stats.map(([value, label], i) => (
              <span key={label} className={`flex flex-col gap-1 ${i ? "border-l border-divider" : ""}`}>
                <span className="font-display text-[32px] leading-none font-bold text-gold">{value}</span>
                <span className="text-[14px] text-text-2">{label}</span>
              </span>
            ))}
          </div>
        </section>

        <section className="card card-gold flex flex-col gap-2 p-1.5">
          <button type="button" onClick={onCabinet} className="flex h-11 items-center gap-2.5 px-2.5">
            <Icon name="cup" className="text-gold" />
            <strong className="font-display text-[25px] leading-none font-bold">Vitrina</strong>
            <span className="ml-auto flex items-center gap-1 text-[15px] text-text-2">
              {view && `${won} od ${view.trophies.length}`}
              <Icon name="next" size={18} />
            </span>
          </button>
          {error ? (
            <Retry text={error} onRetry={retry} />
          ) : (
            <button type="button" onClick={onCabinet} aria-label="Otvori vitrinu" className="cabinet block pb-2.5">
              <span className="grid min-h-[132px] grid-cols-4">
                {view && showcase(view.trophies).map((t) => <TrophySlot key={t.id} trophy={t} small />)}
              </span>
              <span aria-hidden="true" className="shelf block" />
              <span className="grid min-h-[30px] grid-cols-4 pt-2">
                {view && showcase(view.trophies).map((t) => (
                  <span key={t.id} className={`px-0.5 text-center text-[12px] leading-tight font-semibold ${t.wonOn ? "" : "text-text-3"}`}>
                    {TROPHY_TEXT[t.id].name}
                  </span>
                ))}
              </span>
            </button>
          )}
        </section>

        <section className="card divide-y divide-divider px-4 [&>*:empty]:hidden">
          <Row icon="pencil" title="Uredi klub" onClick={onEdit} />
          <ReminderRow />
          <Row
            icon={sound ? "sound" : "mute"}
            title="Zvuk"
            right={
              <Switch
                on={sound}
                label="Zvuk"
                onChange={() => {
                  setSoundOn(!sound);
                  setSound(!sound);
                }}
              />
            }
          />
          <InstallApp />
          <Row icon="book" title="Kako se igra" onClick={onRules} />
          <Link href="/privatnost" prefetch={false} className="flex min-h-[52px] items-center gap-3.5 text-[16px] font-semibold">
            <Icon name="mail" className="text-gold" />
            Kontakt i privatnost
            <Icon name="next" size={18} className="ml-auto text-text-3" />
          </Link>
          {admin && (
            <Link href="/admin" prefetch={false} className="flex min-h-[52px] items-center gap-3.5 text-[16px] font-semibold">
              <Icon name="lock" className="text-gold" />
              Admin
              <Icon name="next" size={18} className="ml-auto text-text-3" />
            </Link>
          )}
          <Row icon="exit" title="Odjava" onClick={onLogout} disabled={busy} />
        </section>
        <MadeBy className="mt-auto pt-3 opacity-80" />
      </div>
    </div>
  );
}
