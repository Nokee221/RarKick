"use client";

import { useState } from "react";
import { ApiError, api, errorMessage } from "../api";
import { BackTitle, Crest, ErrorText, FIRST_IMAGE_CREST } from "../parts";
import { CREST_PALETTE, CREST_SHAPES } from "../theme";
import type { Club } from "@/server/repo";

const FIELD_ERRORS: Record<string, Record<string, string>> = {
  name: {
    too_short: "Naziv kluba mora imati bar 3 znaka.",
    too_long: "Naziv kluba može imati najviše 24 znaka.",
    invalid_chars: "Naziv kluba smije imati samo slova, brojeve, razmak, crticu, tačku i apostrof.",
    not_allowed: "Taj naziv nije dozvoljen. Izaberi drugi.",
  },
  displayName: {
    too_short: "Ime na tabeli mora imati bar 2 znaka.",
    too_long: "Ime na tabeli može imati najviše 20 znakova.",
    invalid_chars: "Ime smije imati samo slova, brojeve, razmak, crticu, tačku i apostrof.",
    not_allowed: "To ime nije dozvoljeno. Izaberi drugo.",
  },
};

interface Props {
  crestIds: number[];
  suggestedName: string | null;
  /** "Uredi klub": the club as it is now. */
  club?: Club;
  onBack?: () => void;
  onCreated: (club: Club) => void;
}

export function CreateClub({ crestIds, suggestedName, club, onBack, onCreated }: Props) {
  const [name, setName] = useState(club?.name ?? "");
  const [displayName, setDisplayName] = useState(club?.displayName ?? (suggestedName ?? "").slice(0, 20));
  const [crestId, setCrestId] = useState<number | null>(club ? club.crestId : (crestIds[0] ?? null));
  const [color, setColor] = useState(club?.crestColor ?? 0);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<{ name?: string; displayName?: string; form?: string }>({});

  async function submit() {
    setBusy(true);
    setErrors({});
    try {
      const input = { name, displayName, crestId, crestColor: color };
      onCreated(await (club ? api.updateClub(input) : api.createClub(input)));
    } catch (e) {
      if (e instanceof ApiError && e.code === "invalid_club" && e.details) {
        const d = e.details as Record<string, string>;
        setErrors({ name: d.name && FIELD_ERRORS.name[d.name], displayName: d.displayName && FIELD_ERRORS.displayName[d.displayName] });
      } else if (e instanceof ApiError && e.code === "name_taken") {
        setErrors({ name: errorMessage(e) });
      } else {
        setErrors({ form: errorMessage(e) });
      }
    } finally {
      setBusy(false);
    }
  }

  const input = "h-[52px] rounded-xl border-[1.5px] border-white/20 bg-[#080c0f]/85 px-4 text-[17px] text-white";
  return (
    <form
      data-scene="svlacionica"
      className="flex flex-1 flex-col lg:overflow-y-auto [&>*]:shrink-0"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      {onBack && <BackTitle text="Uredi klub" onBack={onBack} />}
      <div className={`flex flex-1 flex-col gap-5 px-5 pb-[max(20px,env(safe-area-inset-bottom))] ${onBack ? "" : "pt-9"}`}>
      {!onBack && <h1 className="m-0 text-center font-display text-[28px] leading-none font-bold">Osnuj svoj klub</h1>}

      <div className="flex flex-col items-center gap-2 text-center">
        <Crest crestId={crestId} color={color} size={onBack ? 76 : 92} />
        <span className="mt-1 max-w-full font-display text-[36px] leading-none font-bold [overflow-wrap:anywhere]">{name.trim() || "Tvoj klub"}</span>
        <span className="max-w-full truncate text-[15px] text-text-2">{displayName.trim() ? `vodi ${displayName.trim()}` : "Ime na tabeli"}</span>
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="club-name" className="text-[15px] font-semibold">Naziv kluba</label>
        <input id="club-name" value={name} onChange={(e) => {
            setName(e.target.value);
            setErrors((x) => ({ ...x, name: undefined }));
          }} placeholder="FK Zmajevi" maxLength={24} autoComplete="off" className={input} />
        <ErrorText>{errors.name}</ErrorText>
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="display-name" className="text-[15px] font-semibold">Tvoje ime na tabeli</label>
        <input id="display-name" value={displayName} onChange={(e) => {
            setDisplayName(e.target.value);
            setErrors((x) => ({ ...x, displayName: undefined }));
          }} placeholder="Amar H." maxLength={20} autoComplete="off" className={input} />
        <span className="text-[14px] text-text-3">Ovo vide drugi igrači. Možeš upisati i nadimak.</span>
        <ErrorText>{errors.displayName}</ErrorText>
      </div>

      {crestIds.length > 0 && (
        <fieldset className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">
          <legend className="mb-2 text-[15px] font-semibold">Grb</legend>
          <div className="-mx-5 flex snap-x scroll-px-5 gap-2 overflow-x-auto overscroll-x-contain px-5 pb-2">
            {crestIds.map((id, i) => (
              <button
                key={id}
                type="button"
                onClick={() => setCrestId(id)}
                aria-label={id >= FIRST_IMAGE_CREST ? `Grb ${i + 1}` : CREST_SHAPES[(id - 1) % CREST_SHAPES.length][0]}
                aria-pressed={crestId === id}
                className={`flex h-[62px] w-[62px] flex-none snap-start items-center justify-center rounded-xl bg-[#080c0f]/85 ${crestId === id ? "border-2 border-gold" : "border border-white/20"}`}
              >
                <Crest crestId={id} color={color} size={36} />
              </button>
            ))}
          </div>
          {crestIds.every((id) => id < FIRST_IMAGE_CREST) && <span className="text-xs text-text-3">Privremeni oblici. Pravi grbovi dolaze uskoro.</span>}
        </fieldset>
      )}

      <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
        <legend className="mb-2 text-[15px] font-semibold">Boja</legend>
        <div className="grid grid-cols-8 gap-1.5">
          {CREST_PALETTE.map(([label, hex], i) => (
            <button
              key={hex}
              type="button"
              onClick={() => setColor(i)}
              aria-label={label}
              aria-pressed={color === i}
              className="h-11 rounded-[10px]"
              style={{ background: hex, border: color === i ? "2px solid #FFFFFF" : "1px solid rgba(255,255,255,0.12)" }}
            />
          ))}
        </div>
      </fieldset>

      <ErrorText>{errors.form}</ErrorText>
      <button type="submit" disabled={busy} className="mt-auto h-14 flex-none rounded-xl bg-accent text-[17px] font-semibold text-bg disabled:opacity-60">
        {club ? (busy ? "Spremam…" : "Sačuvaj") : busy ? "Osnivam…" : "Osnuj klub"}
      </button>
      </div>
    </form>
  );
}

