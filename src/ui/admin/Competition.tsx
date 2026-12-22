"use client";

import { useState } from "react";
import { csvLine } from "@/domain/competition";
import { shortDate } from "../time";
import { Notice, secondary } from "./Admin";
import { adminApi, adminError, type CompetitionTable } from "./adminApi";

const HEAD = ["Pozicija", "Klub", "Ime", "Email", "Bodovi", "Odigrano", "Pobjede", "Neriješeno", "Porazi", "Dati", "Primljeni", "Gol-razlika", "Prosjek odgovora (s)"];

function toCsv(t: CompetitionTable): string {
  const rows = t.rows.map((r) => [
    r.rank, r.clubName, r.displayName, r.email, r.points, r.played, r.won, r.drawn, r.lost, r.goalsFor, r.goalsAgainst, r.goalDiff,
    (r.avgAnswerMs / 1000).toFixed(1).replace(".", ","),
  ]);
  // The BOM makes Excel read č, ć, š, đ and ž correctly.
  return "\uFEFF" + [HEAD, ...rows].map(csvLine).join("\r\n");
}

/** Download of the competition table, with emails so the winners can be contacted. */
export function Competition() {
  const [note, setNote] = useState<{ kind: "ok" | "warn" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const download = async () => {
    setBusy(true);
    try {
      const t = await adminApi.competition();
      if (!t) return setNote({ kind: "warn", text: "Takmičenje još nije uključeno." });
      const url = URL.createObjectURL(new Blob([toCsv(t)], { type: "text/csv;charset=utf-8" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = `takmicenje-${t.from}-${t.to}.csv`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      const state = t.phase === "over" ? "završna tabela" : t.phase === "running" ? "još traje, tabela nije konačna" : "još nije počelo";
      setNote({
        kind: t.phase === "over" ? "ok" : "warn",
        text: `${shortDate(t.from)}–${shortDate(t.to)} · ${state} · igrača: ${t.rows.length} · isključenih naloga: ${t.excluded}`,
      });
    } catch (e) {
      setNote({ kind: "error", text: adminError(e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-2 rounded-xl border border-line bg-surface/50 p-4">
      <div className="flex items-center justify-between gap-3">
        <span className="flex flex-col">
          <span className="text-sm font-semibold">Takmičenje</span>
          <span className="text-xs text-text-3">Cijela tabela za Excel, sa email adresama. Ne dijeli fajl dalje.</span>
        </span>
        <button type="button" className={secondary} disabled={busy} onClick={() => void download()}>
          {busy ? "Pripremam…" : "Preuzmi tabelu"}
        </button>
      </div>
      {note && <Notice kind={note.kind}>{note.text}</Notice>}
    </div>
  );
}
