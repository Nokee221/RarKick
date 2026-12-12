"use client";

import { useCallback, useEffect, useState } from "react";
import { adminApi, adminError, STATUS_LABEL, type AnswerDetail, type Category, type QuestionDetail, type QuestionListItem } from "./adminApi";
import { input, Notice, primary, secondary, TIER_OPTIONS } from "./Admin";

export function Questions() {
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  const [list, setList] = useState<QuestionListItem[] | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [selected, setSelected] = useState<string | "new" | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(() => {
    adminApi.questions(status, search).then(
      (r) => {
        setError("");
        setList(r.questions);
        setCategories(r.categories);
      },
      (e) => setError(adminError(e)),
    );
  }, [status, search]);

  useEffect(() => {
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
  }, [load]);

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
      <section className="flex flex-col gap-3">
        <div className="flex gap-2">
          <input className={`${input} flex-1`} placeholder="Traži pitanje…" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Traži pitanje" />
          <select className={input} value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status">
            <option value="">Svi statusi</option>
            {Object.entries(STATUS_LABEL).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
          <button type="button" className={primary} onClick={() => setSelected("new")}>
            Novo pitanje
          </button>
        </div>
        <Notice>{error}</Notice>
        <div className="flex flex-col overflow-hidden rounded-xl border border-line">
          {list === null && <p className="m-0 p-4 text-sm text-text-3">Učitavam…</p>}
          {list?.length === 0 && <p className="m-0 p-4 text-sm text-text-3">Nema pitanja.</p>}
          {list?.map((q) => (
            <button
              key={q.id}
              type="button"
              onClick={() => setSelected(q.id)}
              className={`flex flex-col gap-1 border-b border-divider px-4 py-3 text-left last:border-b-0 ${selected === q.id ? "bg-surface" : "hover:bg-surface/60"}`}
            >
              <span className="text-sm font-medium">{q.prompt}</span>
              <span className="text-xs text-text-3">
                {q.category} · {STATUS_LABEL[q.status]} · {q.answers} odg.{q.source === "ai" ? " · AI" : ""}
                {q.lastUsedOn ? ` · zadnji put ${q.lastUsedOn}` : ""}
              </span>
            </button>
          ))}
        </div>
      </section>

      <section>
        {selected === "new" && (
          <NewQuestion
            categories={categories}
            onCreated={(q) => {
              setSelected(q.id);
              load();
            }}
          />
        )}
        {selected && selected !== "new" && <QuestionEditor key={selected} id={selected} categories={categories} onChanged={load} />}
        {!selected && <p className="m-0 text-sm text-text-3">Izaberi pitanje s liste ili napravi novo.</p>}
      </section>
    </div>
  );
}

function QuestionFields({
  value,
  categories,
  onChange,
}: {
  value: { prompt: string; shortLabel: string; categoryId: number };
  categories: Category[];
  onChange: (v: { prompt: string; shortLabel: string; categoryId: number }) => void;
}) {
  return (
    <>
      <label className="flex flex-col gap-1 text-xs font-semibold text-text-3">
        Pitanje
        <input className={input} value={value.prompt} onChange={(e) => onChange({ ...value, prompt: e.target.value })} />
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="flex flex-col gap-1 text-xs font-semibold text-text-3">
          Kratki naziv (za pregled odgovora)
          <input className={input} value={value.shortLabel} onChange={(e) => onChange({ ...value, shortLabel: e.target.value })} />
        </label>
        <label className="flex flex-col gap-1 text-xs font-semibold text-text-3">
          Kategorija
          <select className={input} value={value.categoryId} onChange={(e) => onChange({ ...value, categoryId: Number(e.target.value) })}>
            <option value={0}>Izaberi…</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
      </div>
    </>
  );
}

function NewQuestion({ categories, onCreated }: { categories: Category[]; onCreated: (q: QuestionDetail) => void }) {
  const [value, setValue] = useState({ prompt: "", shortLabel: "", categoryId: 0 });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-line p-4">
      <h2 className="m-0 font-display text-xl font-bold">Novo pitanje</h2>
      <QuestionFields value={value} categories={categories} onChange={setValue} />
      <Notice>{error}</Notice>
      <button
        type="button"
        className={`${primary} self-start`}
        disabled={busy}
        onClick={() => {
          setBusy(true);
          adminApi
            .createQuestion(value)
            .then(onCreated, (e) => setError(adminError(e)))
            .finally(() => setBusy(false));
        }}
      >
        Napravi nacrt
      </button>
      <p className="m-0 text-xs text-text-3">Pitanje počinje kao nacrt. Dodaj odgovore pa ga odobri.</p>
    </div>
  );
}

function QuestionEditor({ id, categories, onChanged }: { id: string; categories: Category[]; onChanged: () => void }) {
  const [q, setQ] = useState<QuestionDetail | null>(null);
  const [fields, setFields] = useState({ prompt: "", shortLabel: "", categoryId: 0 });
  const [message, setMessage] = useState<{ kind: "error" | "ok"; text: string } | null>(null);

  const show = useCallback((d: QuestionDetail) => {
    setQ(d);
    setFields({ prompt: d.prompt, shortLabel: d.shortLabel, categoryId: d.categoryId });
  }, []);

  useEffect(() => {
    adminApi.question(id).then(show, (e) => setMessage({ kind: "error", text: adminError(e) }));
  }, [id, show]);

  const save = (p: Promise<QuestionDetail>, ok: string) =>
    p.then(
      (d) => {
        show(d);
        setMessage({ kind: "ok", text: ok });
        onChanged();
        return true;
      },
      (e) => {
        setMessage({ kind: "error", text: adminError(e) });
        return false;
      },
    );

  if (!q) return <Notice>{message?.text}</Notice>;
  return (
    <div className="flex flex-col gap-4 rounded-xl border border-line p-4">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold tracking-[1px] text-text-3">
          {STATUS_LABEL[q.status].toUpperCase()} · {q.source === "ai" ? "AI" : "RUČNO"} · {q.totalAnswers} odgovora igrača
        </span>
        <div className="flex gap-2">
          {q.status !== "approved" && (
            <button type="button" className={primary} onClick={() => save(adminApi.updateQuestion(id, { status: "approved" }), "Pitanje je odobreno.")}>
              Odobri
            </button>
          )}
          {q.status !== "archived" && (
            <button type="button" className={secondary} onClick={() => save(adminApi.updateQuestion(id, { status: "archived" }), "Pitanje je arhivirano.")}>
              Arhiviraj
            </button>
          )}
          {q.status === "archived" && (
            <button type="button" className={secondary} onClick={() => save(adminApi.updateQuestion(id, { status: "draft" }), "Pitanje je vraćeno u nacrt.")}>
              Vrati u nacrt
            </button>
          )}
        </div>
      </div>
      <QuestionFields value={fields} categories={categories} onChange={setFields} />
      <button type="button" className={`${secondary} self-start`} onClick={() => save(adminApi.updateQuestion(id, fields), "Sačuvano.")}>
        Sačuvaj pitanje
      </button>
      {message && <Notice kind={message.kind}>{message.text}</Notice>}

      <h3 className="m-0 mt-2 text-sm font-semibold">Odgovori ({q.answers.length})</h3>
      <p className="m-0 text-xs text-text-3">
        Sinonimi su odvojeni zarezom. Nivo važi dok odgovor nema dovoljno statistike. Već pripremljeni dani se ne mijenjaju.
      </p>
      <div className="flex flex-col gap-2">
        {q.answers.map((a) => (
          <AnswerRow key={a.id + a.tier + a.aliases.join() + a.active} answer={a} onSave={(input, ok) => save(adminApi.updateAnswer(a.id, input), ok)} />
        ))}
        <NewAnswer onAdd={(input) => save(adminApi.addAnswer(id, input), "Odgovor je dodan.")} />
      </div>
    </div>
  );
}

const splitAliases = (s: string) =>
  s
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);

function AnswerRow({
  answer,
  onSave,
}: {
  answer: AnswerDetail;
  onSave: (input: { canonical?: string; tier?: number; aliases?: string[]; active?: boolean }, ok: string) => Promise<boolean>;
}) {
  const [canonical, setCanonical] = useState(answer.canonical);
  const [tier, setTier] = useState<number>(answer.tier);
  const [aliases, setAliases] = useState(answer.aliases.join(", "));
  const dirty = canonical !== answer.canonical || tier !== answer.tier || aliases !== answer.aliases.join(", ");
  return (
    <div className={`grid grid-cols-[1.2fr_150px_1.6fr_auto] items-center gap-2 ${answer.active ? "" : "opacity-50"}`}>
      <input className={input} value={canonical} onChange={(e) => setCanonical(e.target.value)} aria-label="Odgovor" />
      <select className={input} value={tier} onChange={(e) => setTier(Number(e.target.value))} aria-label="Nivo">
        {TIER_OPTIONS.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
      <input className={input} value={aliases} onChange={(e) => setAliases(e.target.value)} placeholder="sinonimi" aria-label="Sinonimi" />
      <div className="flex items-center gap-2">
        <span className="w-10 text-right text-xs text-text-3 tabular-nums" title="Igrača koji su dali ovaj odgovor">
          {answer.count}
        </span>
        {dirty ? (
          <button type="button" className={primary} onClick={() => void onSave({ canonical, tier, aliases: splitAliases(aliases) }, "Odgovor je sačuvan.")}>
            Sačuvaj
          </button>
        ) : (
          <button
            type="button"
            className={secondary}
            onClick={() => void onSave({ active: !answer.active }, answer.active ? "Odgovor je isključen." : "Odgovor je uključen.")}
          >
            {answer.active ? "Isključi" : "Uključi"}
          </button>
        )}
      </div>
    </div>
  );
}

function NewAnswer({ onAdd }: { onAdd: (input: { canonical: string; tier: number; aliases: string[] }) => Promise<boolean> }) {
  const [canonical, setCanonical] = useState("");
  const [tier, setTier] = useState(2);
  const [aliases, setAliases] = useState("");
  return (
    <div className="grid grid-cols-[1.2fr_150px_1.6fr_auto] items-center gap-2 border-t border-divider pt-3">
      <input className={input} value={canonical} onChange={(e) => setCanonical(e.target.value)} placeholder="Novi odgovor" aria-label="Novi odgovor" />
      <select className={input} value={tier} onChange={(e) => setTier(Number(e.target.value))} aria-label="Nivo novog odgovora">
        {TIER_OPTIONS.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
      <input className={input} value={aliases} onChange={(e) => setAliases(e.target.value)} placeholder="sinonimi" aria-label="Sinonimi novog odgovora" />
      <button
        type="button"
        className={primary}
        disabled={!canonical.trim()}
        onClick={() =>
          void onAdd({ canonical, tier, aliases: splitAliases(aliases) }).then((ok) => {
            if (!ok) return;
            setCanonical("");
            setAliases("");
          })
        }
      >
        Dodaj
      </button>
    </div>
  );
}
