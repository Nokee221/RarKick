"use client";

import { useState } from "react";
import { call } from "@/ui/api";

const KINDS = [
  ["igrac", "Igrač usred mjeseca", "Pet utakmica, prvi bedž u vitrini"],
  ["pehari", "Igrač s peharima", "Osvojio prošli mjesec i skoro sve medalje"],
  ["nov", "Potpuno nov igrač", "Osniva klub, prazna vitrina"],
] as const;

export function ProbaMenu() {
  const [busy, setBusy] = useState(false);
  const start = async (kind: string) => {
    setBusy(true);
    // The first-match rules and the other small notes show again.
    localStorage.clear();
    sessionStorage.clear();
    await call("POST", "/api/dev/proba", { kind }).finally(() => window.location.replace("/"));
  };
  return (
    <main className="mx-auto flex min-h-dvh max-w-[540px] flex-col gap-3 px-5 py-10">
      <h1 className="m-0 font-display text-[40px] leading-none font-bold">Proba</h1>
      <p className="mt-0 mb-3 text-[15px] leading-normal text-text-2">Sve je izmišljeno i ostaje na ovom računaru. Prava igra i prava baza se ne diraju. Za novi početak se vrati na ovu stranicu.</p>
      {KINDS.map(([kind, title, sub]) => (
        <button key={kind} type="button" disabled={busy} onClick={() => void start(kind)} className="card flex flex-col gap-1 p-4 text-left disabled:opacity-60">
          <strong className="text-[17px]">{title}</strong>
          <span className="text-[14px] text-text-2">{sub}</span>
        </button>
      ))}
    </main>
  );
}
