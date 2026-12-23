"use client";

import { useEffect, useState } from "react";
import { adminApi, adminError, type DecisionInput, type UnrecognizedView } from "./adminApi";
import { Help, input, Notice, primary, secondary, TIER_OPTIONS } from "./Admin";

export function Unrecognized({ onChanged }: { onChanged: () => void }) {
  const [view, setView] = useState<UnrecognizedView | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    adminApi.unrecognized().then(setView, (e) => setError(adminError(e)));
  }, []);

  if (!view) return <Notice>{error || null}</Notice>;
  return (
    <div className="flex flex-col gap-3">
      <Help>
        Ovo su odgovori igrača koje lista nije prepoznala (u igri su dobili „VAR provjera“, privremeno −2). AI noću sam riješi većinu; ovdje ostaju oni za koje
        nije siguran. Tvoja odluka važi za sve igrače koji su upisali isto, i njihove utakmice se odmah preračunaju.
      </Help>
      <Notice>{error}</Notice>
      {view.items.length === 0 && <p className="m-0 rounded-xl border border-line p-4 text-sm text-text-3">Ništa ne čeka odluku.</p>}
      <div className="flex flex-col gap-2">
        {view.items.map((item) => (
          <Item
            key={item.questionId + item.normalized}
            item={item}
            answers={view.answers[item.questionId] ?? []}
            meta={`${item.players} ${item.players === 1 ? "igrač" : "igrača"} · ${item.lastDate}`}
            unsure={item.unsure}
            wrongHint="Ostaje −2. Isti tekst se ubuduće ne priznaje ni kao greška u kucanju."
            onDecide={(input) =>
              adminApi.decide(input).then(
                (v) => (setError(""), setView(v), onChanged()),
                (e) => setError(adminError(e)),
              )
            }
          />
        ))}
      </div>
    </div>
  );
}

/** One unknown answer with its three possible decisions; also used for "Put do vrha". */
export function Item({
  item,
  answers,
  meta,
  unsure = false,
  wrongHint,
  onDecide,
}: {
  item: { questionId: string; prompt: string; normalized: string; sample: string };
  answers: Array<{ id: string; canonical: string }>;
  meta: string;
  unsure?: boolean;
  wrongHint: string;
  onDecide: (input: DecisionInput) => Promise<void>;
}) {
  const [aliasOf, setAliasOf] = useState("");
  const [canonical, setCanonical] = useState(item.sample);
  const [tier, setTier] = useState(3);
  const [busy, setBusy] = useState(false);

  const decide = (input: Omit<DecisionInput, "questionId" | "normalized">) => {
    setBusy(true);
    void onDecide({ questionId: item.questionId, normalized: item.normalized, ...input }).finally(() => setBusy(false));
  };

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-line p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="text-xs text-text-3">{item.prompt}</span>
          <span className="text-lg font-semibold">„{item.sample}“</span>
        </div>
        <span className="flex-none text-right text-xs text-text-3">
          {meta}
          {unsure && <span className="block font-semibold text-gold">AI nije siguran</span>}
        </span>
      </div>
      <div className="grid gap-3 md:grid-cols-3">
        <Choice title="Isto kao postojeći odgovor" hint="Npr. drugačije napisano. Igrač dobija nivo tog odgovora.">
          <select className={input} value={aliasOf} onChange={(e) => setAliasOf(e.target.value)} aria-label="Isto kao">
            <option value="">Izaberi odgovor…</option>
            {answers.map((a) => (
              <option key={a.id} value={a.id}>
                {a.canonical}
              </option>
            ))}
          </select>
          <button type="button" className={primary} disabled={busy || !aliasOf} onClick={() => decide({ verdict: "alias", answerId: aliasOf })}>
            Priznaj
          </button>
        </Choice>
        <Choice title="Novi tačan odgovor" hint="Tačno je, a nema ga na listi. Dodaje se na listu.">
          <input className={input} value={canonical} onChange={(e) => setCanonical(e.target.value)} aria-label="Naziv novog odgovora" />
          <select className={input} value={tier} onChange={(e) => setTier(Number(e.target.value))} aria-label="Nivo novog odgovora">
            {TIER_OPTIONS.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
          <button type="button" className={primary} disabled={busy || !canonical.trim()} onClick={() => decide({ verdict: "new", canonical, tier })}>
            Dodaj i priznaj
          </button>
        </Choice>
        <Choice title="Netačno" hint={wrongHint}>
          <button type="button" className={secondary} disabled={busy} onClick={() => decide({ verdict: "wrong" })}>
            Odbij
          </button>
        </Choice>
      </div>
    </div>
  );
}

function Choice({ title, hint, children }: { title: string; hint: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-divider p-3">
      <span className="text-sm font-semibold">{title}</span>
      <span className="text-xs text-text-3">{hint}</span>
      {children}
    </div>
  );
}
