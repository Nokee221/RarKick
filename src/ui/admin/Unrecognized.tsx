"use client";

import { useEffect, useState } from "react";
import { adminApi, adminError, type UnrecognizedItem, type UnrecognizedView } from "./adminApi";
import { input, Notice, primary, secondary, TIER_OPTIONS } from "./Admin";

export function Unrecognized() {
  const [view, setView] = useState<UnrecognizedView | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    adminApi.unrecognized().then(setView, (e) => setError(adminError(e)));
  }, []);

  if (!view) return <Notice>{error || null}</Notice>;
  return (
    <div className="flex flex-col gap-3">
      <p className="m-0 text-sm text-text-2">
        Odgovori koje lista nije prepoznala od {view.since}, po pitanju i tekstu. Presuda važi za sve igrače koji su upisali isti tekst, i za buduće.
      </p>
      <p className="m-0 text-xs text-text-3">
        Prihvaćen odgovor odmah ulazi na listu i u današnji set. Ponovni obračun već odigranih utakmica dolazi zajedno s AI presudama.
      </p>
      <Notice>{error}</Notice>
      {view.items.length === 0 && <p className="m-0 rounded-xl border border-line p-4 text-sm text-text-3">Nema neprepoznatih odgovora.</p>}
      <div className="flex flex-col gap-2">
        {view.items.map((item) => (
          <Item
            key={item.questionId + item.normalized}
            item={item}
            answers={view.answers[item.questionId] ?? []}
            onDone={setView}
            onError={setError}
          />
        ))}
      </div>
    </div>
  );
}

function Item({
  item,
  answers,
  onDone,
  onError,
}: {
  item: UnrecognizedItem;
  answers: Array<{ id: string; canonical: string }>;
  onDone: (v: UnrecognizedView) => void;
  onError: (s: string) => void;
}) {
  const [aliasOf, setAliasOf] = useState("");
  const [canonical, setCanonical] = useState(item.sample);
  const [tier, setTier] = useState(3);
  const [busy, setBusy] = useState(false);

  const decide = (input: Omit<Parameters<typeof adminApi.decide>[0], "questionId" | "normalized">) => {
    setBusy(true);
    adminApi
      .decide({ questionId: item.questionId, normalized: item.normalized, ...input })
      .then(
        (v) => {
          onError("");
          onDone(v);
        },
        (e) => onError(adminError(e)),
      )
      .finally(() => setBusy(false));
  };

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-line p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="text-xs text-text-3">{item.prompt}</span>
          <span className="text-lg font-semibold">„{item.sample}“</span>
        </div>
        <span className="flex-none text-right text-xs text-text-3">
          {item.players} {item.players === 1 ? "igrač" : "igrača"} · {item.lastDate}
          {item.unsure && <span className="block font-semibold text-gold">AI nije siguran</span>}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <select className={input} value={aliasOf} onChange={(e) => setAliasOf(e.target.value)} aria-label="Sinonim od">
          <option value="">Sinonim od…</option>
          {answers.map((a) => (
            <option key={a.id} value={a.id}>
              {a.canonical}
            </option>
          ))}
        </select>
        <button type="button" className={secondary} disabled={busy || !aliasOf} onClick={() => decide({ verdict: "alias", answerId: aliasOf })}>
          Sinonim
        </button>
        <span className="mx-1 h-6 border-l border-line" aria-hidden="true" />
        <input className={`${input} w-48`} value={canonical} onChange={(e) => setCanonical(e.target.value)} aria-label="Naziv novog odgovora" />
        <select className={input} value={tier} onChange={(e) => setTier(Number(e.target.value))} aria-label="Nivo novog odgovora">
          {TIER_OPTIONS.map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
        <button type="button" className={primary} disabled={busy || !canonical.trim()} onClick={() => decide({ verdict: "new", canonical, tier })}>
          Novi tačan
        </button>
        <span className="mx-1 h-6 border-l border-line" aria-hidden="true" />
        <button type="button" className={secondary} disabled={busy} onClick={() => decide({ verdict: "wrong" })}>
          Netačno
        </button>
      </div>
    </div>
  );
}
