"use client";

import type { Tab } from "./Admin";
import { Help, secondary } from "./Admin";
import type { Overview as OverviewData } from "./adminApi";

const days = (n: number) => `${n} ${n === 1 ? "dan" : "dana"}`;

export function Overview({ data, go }: { data: OverviewData | null; go: (t: Tab) => void }) {
  if (!data) return <p className="m-0 text-sm text-text-3">Učitavam…</p>;
  const empty = data.categories.filter((c) => c.ready === 0);
  return (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Card label="Danas" value={data.todayReady ? "Spremno" : "Nije spremno"} bad={!data.todayReady} />
        <Card label="Pitanja ima za još" value={days(data.daysCovered)} bad={data.daysCovered < 3} />
        <Card label="Čeka VAR odluku" value={String(data.varPending)} bad={data.varPending > 0} onClick={() => go("var")} />
      </div>

      {data.daysCovered < 3 && (
        <Help>
          Svaki dan treba 8 pitanja iz 8 <b>različitih</b> kategorija, a pitanje se ne ponavlja 60 dana. Zato prazna kategorija smanjuje broj dana iako ostale imaju
          dosta pitanja. Nova pitanja pravi noćni posao (AI), a možeš ih dodati i sam u kartici „Pitanja“.
        </Help>
      )}

      <section className="flex flex-col gap-2">
        <h2 className="m-0 text-sm font-semibold text-text-2">Zaliha po kategorijama</h2>
        <div className="overflow-hidden rounded-xl border border-line">
          {data.categories.map((c) => (
            <div key={c.id} className="flex items-center gap-3 border-b border-divider px-4 py-2.5 text-sm last:border-b-0">
              <span className="flex-1">{c.name}</span>
              <Bar ready={c.ready} />
              <span className={`w-40 text-right tabular-nums ${c.ready === 0 ? "text-danger" : "text-text-2"}`}>
                {c.ready === 0 ? "prazno, treba dopuniti" : `${c.ready} neiskorištenih`}
              </span>
            </div>
          ))}
        </div>
        <p className="m-0 text-xs text-text-3">
          „Neiskorišteno“ = u igri i nije bilo u zadnjih 60 dana.{empty.length > 0 && ` Prazne kategorije: ${empty.map((c) => c.name).join(", ")}.`}
        </p>
      </section>

      <div className="flex flex-wrap gap-2">
        <button type="button" className={secondary} onClick={() => go("questions")}>
          Pregledaj pitanja
        </button>
        <button type="button" className={secondary} onClick={() => go("days")}>
          Raspored po danima
        </button>
      </div>
    </div>
  );
}

function Card({ label, value, bad, onClick }: { label: string; value: string; bad: boolean; onClick?: () => void }) {
  const body = (
    <>
      <span className="text-xs text-text-3">{label}</span>
      <span className={`text-2xl font-bold ${bad ? "text-gold" : "text-white"}`}>{value}</span>
    </>
  );
  const cls = "flex flex-col gap-1 rounded-xl border border-line bg-surface px-4 py-3 text-left";
  return onClick ? (
    <button type="button" onClick={onClick} className={`${cls} hover:border-accent`}>
      {body}
    </button>
  ) : (
    <div className={cls}>{body}</div>
  );
}

/** Up to 15 marks: one per day the category can cover. */
function Bar({ ready }: { ready: number }) {
  return (
    <span className="hidden gap-0.5 sm:flex" aria-hidden="true">
      {Array.from({ length: 15 }, (_, i) => (
        <span key={i} className={`h-3 w-1.5 rounded-sm ${i < ready ? "bg-accent" : "bg-track"}`} />
      ))}
    </span>
  );
}
