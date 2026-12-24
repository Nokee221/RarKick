"use client";

import { useEffect } from "react";

/** Shown when a page breaks. A full reload brings the match back from the server. */
export default function ErrorPage({ error }: { error: Error }) {
  useEffect(() => console.error(error), [error]);
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-5 px-8 text-center">
      <h1 className="m-0 font-display text-[32px] font-bold">PREKID IGRE</h1>
      <p className="m-0 text-text-2">Nešto je zapelo. Utakmica je sačuvana, samo učitaj ponovo.</p>
      <button type="button" onClick={() => window.location.reload()} className="h-12 rounded-2xl bg-accent px-6 font-bold text-bg">
        Učitaj ponovo
      </button>
    </main>
  );
}
