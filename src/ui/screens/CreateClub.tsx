"use client";

import { useState } from "react";
import { ApiError, api, errorMessage } from "../api";
import { Crest, ErrorText, FIRST_IMAGE_CREST } from "../parts";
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

export function CreateClub({ crestIds, suggestedName, onCreated }: { crestIds: number[]; suggestedName: string | null; onCreated: (club: Club) => void }) {
  const [name, setName] = useState("");
  const [displayName, setDisplayName] = useState((suggestedName ?? "").slice(0, 20));
  const [crestId, setCrestId] = useState<number | null>(crestIds[0] ?? null);
  const [color, setColor] = useState(0);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<{ name?: string; displayName?: string; form?: string }>({});

  async function submit() {
    setBusy(true);
    setErrors({});
    try {
      onCreated(await api.createClub({ name, displayName, crestId, crestColor: color }));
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

  const input = "h-[50px] rounded-[14px] border border-line bg-surface px-4 text-base text-white";
  return (
    <form
      className="flex flex-1 flex-col gap-5 lg:overflow-y-auto px-6 pt-9 pb-7"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <div className="flex flex-col gap-1.5">
        <span className="text-xs font-semibold tracking-[3px] text-gold">KORAK 1 OD 1</span>
        <h1 className="m-0 font-display text-[38px] leading-none font-bold">OSNUJ SVOJ KLUB</h1>
      </div>

      <div className="flex items-center gap-4 rounded-[18px] border border-line bg-surface p-[18px]">
        <Crest crestId={crestId} color={color} size={56} />
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="truncate font-display text-2xl font-bold tracking-[0.5px]">{(name.trim() || "TVOJ KLUB").toUpperCase()}</span>
          <span className="truncate text-sm text-text-2">{displayName.trim() || "Ime na tabeli"}</span>
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="club-name" className="label text-text-2">Naziv kluba</label>
        <input id="club-name" value={name} onChange={(e) => {
            setName(e.target.value);
            setErrors((x) => ({ ...x, name: undefined }));
          }} placeholder="FK Zmajevi" maxLength={24} autoComplete="off" className={input} />
        <ErrorText>{errors.name}</ErrorText>
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="display-name" className="label text-text-2">Ime na tabeli</label>
        <input id="display-name" value={displayName} onChange={(e) => {
            setDisplayName(e.target.value);
            setErrors((x) => ({ ...x, displayName: undefined }));
          }} placeholder="Amar H." maxLength={20} autoComplete="off" className={input} />
        <span className="text-[13px] text-text-3">Ovo vide drugi igrači. Možeš upisati i nadimak.</span>
        <ErrorText>{errors.displayName}</ErrorText>
      </div>

      {crestIds.length > 0 && (
        <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
          <legend className="label mb-2 text-text-2">Grb</legend>
          <div className="grid max-h-[296px] grid-cols-5 gap-2 overflow-y-auto pr-1">
            {crestIds.map((id, i) => (
              <button
                key={id}
                type="button"
                onClick={() => setCrestId(id)}
                aria-label={id >= FIRST_IMAGE_CREST ? `Grb ${i + 1}` : CREST_SHAPES[(id - 1) % CREST_SHAPES.length][0]}
                aria-pressed={crestId === id}
                className="flex aspect-square items-center justify-center rounded-2xl bg-surface"
                style={{ border: crestId === id ? "2px solid #E7C873" : "1px solid #2C4634" }}
              >
                <Crest crestId={id} color={color} size={36} />
              </button>
            ))}
          </div>
          {crestIds.every((id) => id < FIRST_IMAGE_CREST) && <span className="text-xs text-text-3">Privremeni oblici. Pravi grbovi dolaze uskoro.</span>}
        </fieldset>
      )}

      <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
        <legend className="label mb-2 text-text-2">Boja</legend>
        <div className="grid grid-cols-8 gap-1.5">
          {CREST_PALETTE.map(([label, hex], i) => (
            <button
              key={hex}
              type="button"
              onClick={() => setColor(i)}
              aria-label={label}
              aria-pressed={color === i}
              className="h-9 rounded-[10px]"
              style={{ background: hex, border: color === i ? "2px solid #FFFFFF" : "1px solid rgba(255,255,255,0.12)" }}
            />
          ))}
        </div>
      </fieldset>

      <ErrorText>{errors.form}</ErrorText>
      <button type="submit" disabled={busy} className="h-14 flex-none rounded-2xl bg-accent text-[17px] font-semibold text-bg disabled:opacity-60">
        {busy ? "Osnivam…" : "Osnuj klub"}
      </button>
    </form>
  );
}

