"use client";

import Image from "next/image";
import { useState } from "react";
import type { Trophy, TrophyId, TrophyKind } from "@/domain/trophies";
import { Icon, type IconName } from "../Icon";
import { BackTitle, Retry } from "../parts";
import { longDate } from "../time";
import { useClubView } from "./MyClub";

/** `how`: what wins it, shown under a trophy that is tapped. */
export const TROPHY_TEXT: Record<TrophyId, { name: string; how: string }> = {
  mjesec: { name: "Prvak mjeseca", how: "Prvo mjesto na kraju mjeseca" },
  top3: { name: "Top 3", how: "Jedno od prva tri mjesta na kraju mjeseca" },
  sezona: { name: "Prvak sezone", how: "Prvo mjesto na kraju godine" },
  niz5: { name: "5 u nizu", how: "Igraj pet dana zaredom" },
  pobjede10: { name: "10 pobjeda", how: "Pobijedi u deset utakmica" },
  niz20: { name: "20 u nizu", how: "Igraj dvadeset dana zaredom" },
  rijedak: { name: "Rijedak odgovor", how: "Daj odgovor koji nosi +3" },
  "bez-greske": { name: "Bez greške", how: "Svih osam tačnih odgovora u jednoj utakmici" },
  kralj: { name: "Derbi kralj", how: "Pobijedi u trideset utakmica" },
};

const SHELVES: Array<[TrophyKind, string, IconName]> = [
  ["kup", "Kupovi", "cup"],
  ["medalja", "Nizovi i pobjede", "medal"],
  ["posebno", "Specijalno", "star"],
];

const FILTERS = [
  ["sve", "Sve"],
  ["trofeji", "Trofeji"],
  ["medalje", "Medalje"],
  ["zakljucano", "Zaključano"],
] as const;

/** Four for "Moj klub": the won ones first, then what is closest. */
export function showcase(list: Trophy[]): Trophy[] {
  const near = (t: Trophy) => (t.wonOn ? 2 : t.progress ? t.progress.now / t.progress.goal : t.id === "rijedak" ? 0.5 : -1);
  return [...list].sort((a, b) => near(b) - near(a)).slice(0, 4);
}

/** One place on the shelf: the trophy, or its shadow with a lock. */
export function TrophySlot({ trophy, small = false }: { trophy: Trophy; small?: boolean }) {
  const won = trophy.wonOn !== null;
  return (
    <span className={`lamp relative flex items-end justify-center ${small ? "h-[132px] px-2 pt-8" : "h-[148px] px-3 pt-8"}`}>
      <Image
        src={`/assets/trofeji/${trophy.id}.webp`}
        alt=""
        width={160}
        height={190}
        unoptimized
        className={`${small ? "max-h-[88px]" : "max-h-[112px]"} h-full w-auto max-w-full object-contain object-bottom ${won ? "drop-shadow-[0_5px_8px_rgba(0,0,0,0.7)]" : "opacity-55 [filter:grayscale(1)_brightness(0.42)]"}`}
      />
      {!won && <Icon name="lock" size={small ? 22 : 26} className={`absolute text-[#b7c8bd] ${small ? "bottom-[34px]" : "bottom-[44px]"}`} />}
    </span>
  );
}

/** The phone's own share sheet, or a copy where there is none. */
function useShare() {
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

export function Cabinet({ onBack }: { onBack: () => void }) {
  const { view, error, retry } = useClubView();
  const { copied, share } = useShare();
  const [filter, setFilter] = useState<(typeof FILTERS)[number][0]>("sve");
  const [chosen, setChosen] = useState<TrophyId | null>(null);

  const all = view?.trophies ?? [];
  const won = all.filter((t) => t.wonOn);
  const shown = all.filter((t) => filter === "sve" || (filter === "zakljucano" ? t.wonOn === null : (filter === "trofeji") === (t.kind === "kup")));
  const picked = all.find((t) => t.id === chosen) ?? won.at(0) ?? all.at(0);

  return (
    <div className="flex flex-1 flex-col lg:overflow-y-auto [&>*]:shrink-0">
      <BackTitle text="Vitrina" onBack={onBack}>
        {view && <span className="flex h-9 items-center rounded-full border border-gold/80 px-4 text-[15px] font-semibold text-gold">{won.length} od {all.length}</span>}
      </BackTitle>

      <div className="flex flex-1 flex-col gap-3 px-4">
        <div className="grid grid-cols-[1fr_1.3fr_1.3fr_1.6fr] gap-1.5" role="group" aria-label="Prikaži">
          {FILTERS.map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={filter === id}
              onClick={() => setFilter(id)}
              className={`h-11 rounded-full border text-[14px] font-semibold ${filter === id ? "border-gold bg-gold text-bg" : "border-line bg-surface text-text-2"}`}
            >
              {label}
            </button>
          ))}
        </div>

        {error && <Retry text={error} onRetry={retry} />}
        {!view && !error && <p className="m-0 py-10 text-center text-text-3">Učitavam…</p>}
        {view && shown.length === 0 && (
          <p className="m-0 px-4 py-10 text-center text-[16px] leading-normal text-text-2">Osvojio si sve.</p>
        )}

        {SHELVES.map(([kind, title, icon]) => {
          const row = shown.filter((t) => t.kind === kind);
          if (row.length === 0) return null;
          return (
            <section key={kind} className="card flex flex-col gap-2 p-1.5">
              <h2 className="m-0 flex items-center gap-2.5 px-2.5 pt-1.5 font-display text-[23px] leading-none font-bold">
                <Icon name={icon} className="text-gold" />
                {title}
              </h2>
              <div className="cabinet relative grid grid-cols-3">
                <span aria-hidden="true" className="shelf absolute inset-x-1.5 top-[148px]" />
                {row.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    aria-pressed={picked?.id === t.id}
                    aria-label={`${TROPHY_TEXT[t.id].name}, ${t.wonOn ? "osvojeno" : "zaključano"}`}
                    onClick={() => setChosen(t.id)}
                    className="flex flex-col rounded-[10px] focus-visible:outline-offset-[-3px]"
                  >
                    <TrophySlot trophy={t} />
                    <span className="flex min-h-[54px] flex-col items-center gap-0.5 px-1 pt-3 pb-2 text-center">
                      <span className={`text-[14px] leading-tight font-semibold ${picked?.id === t.id ? "text-gold" : t.wonOn ? "" : "text-text-2"}`}>{TROPHY_TEXT[t.id].name}</span>
                      {!t.wonOn && t.progress && <span className="text-[13px] text-text-3">{t.progress.now} od {t.progress.goal}</span>}
                    </span>
                  </button>
                ))}
              </div>
            </section>
          );
        })}
      </div>

      {picked && (
        <div className="sticky bottom-0 mt-3 flex min-h-[84px] items-center gap-4 border-t border-gold/60 bg-[#0b1c13] px-4 pt-3 pb-[max(12px,env(safe-area-inset-bottom))]" aria-live="polite">
          <Image
            src={`/assets/trofeji/${picked.id}.webp`}
            alt=""
            width={44}
            height={52}
            unoptimized
            className={`h-[52px] w-[44px] flex-none object-contain ${picked.wonOn ? "" : "opacity-60 grayscale"}`}
          />
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <strong className="text-[17px] leading-tight">{TROPHY_TEXT[picked.id].name}</strong>
            <span className="text-[14px] leading-snug text-text-2">{TROPHY_TEXT[picked.id].how}</span>
            {picked.wonOn && <span className="text-[13px] text-gold">Osvojeno {longDate(picked.wonOn)}</span>}
          </span>
          {picked.wonOn && (
            <button
              type="button"
              onClick={() => void share(`Osvojio sam „${TROPHY_TEXT[picked.id].name}“ u Dnevnom derbiju.\nhttps://dnevniderbi.com`)}
              aria-label="Podijeli trofej"
              className="flex h-11 w-11 flex-none items-center justify-center rounded-full border border-gold/70 text-gold"
            >
              {copied ? <span className="text-[18px]">✓</span> : <Icon name="share" size={20} />}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
