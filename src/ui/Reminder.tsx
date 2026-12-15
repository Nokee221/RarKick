"use client";

import { useEffect, useState } from "react";
import { call } from "./api";

type State = "loading" | "off" | "on" | "busy" | "denied" | "iphone" | "unsupported" | "error";

const PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "";

function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const pad = "=".repeat((4 - (base64url.length % 4)) % 4);
  const raw = atob((base64url + pad).replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

function isIphoneBrowser(): boolean {
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
  return ios && !standalone;
}

function supported(): boolean {
  return Boolean(PUBLIC_KEY) && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

/** "Podsjeti me" card: daily push reminder at 18:00 if today's match is not played yet. */
export function Reminder() {
  const [state, setState] = useState<State>("loading");
  const [help, setHelp] = useState(false);

  useEffect(() => {
    let alive = true;
    const set = (s: State) => alive && setState(s);
    (async () => {
      if (!supported()) return set(isIphoneBrowser() ? "iphone" : "unsupported");
      if (Notification.permission === "denied") return set("denied");
      const reg = await navigator.serviceWorker.register("/sw.js");
      set((await reg.pushManager.getSubscription()) ? "on" : "off");
    })().catch(() => set("unsupported"));
    return () => {
      alive = false;
    };
  }, []);

  async function turnOn() {
    setState("busy");
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") return setState(permission === "denied" ? "denied" : "off");
      const reg = await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;
      const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(PUBLIC_KEY) }));
      await call("POST", "/api/push", sub.toJSON());
      setState("on");
    } catch {
      setState("error");
    }
  }

  async function turnOff() {
    setState("busy");
    try {
      const reg = await navigator.serviceWorker.getRegistration("/sw.js");
      const sub = await reg?.pushManager.getSubscription();
      if (sub) {
        await call("DELETE", "/api/push", { endpoint: sub.endpoint });
        await sub.unsubscribe();
      }
      setState("off");
    } catch {
      setState("error");
    }
  }

  if (state === "loading" || state === "unsupported") return null;

  if (state === "on") {
    return (
      <div className="flex items-center justify-between gap-3 rounded-[18px] border border-line bg-surface px-[18px] py-3">
        <span className="text-[14px] text-text-2">🔔 Podsjetnik uključen · 18:00</span>
        <button type="button" onClick={turnOff} className="text-[13px] font-semibold text-text-3 underline">
          Isključi
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2.5 rounded-[18px] border border-line bg-surface px-[18px] py-4">
      <span className="text-[14px] leading-snug text-text-3">
        {state === "denied"
          ? "Obavještenja su blokirana za ovu stranicu. Dozvoli ih u postavkama preglednika pa se vrati ovdje."
          : state === "error"
            ? "Nije uspjelo. Pokušaj ponovo."
            : "Ne propusti derbi: javimo ti se u 18:00, samo ako taj dan još nisi odigrao."}
      </span>
      {state !== "denied" && (
        <button
          type="button"
          onClick={state === "iphone" ? () => setHelp((h) => !h) : turnOn}
          disabled={state === "busy"}
          className="h-12 rounded-[14px] border border-accent bg-transparent text-[15px] font-semibold text-accent disabled:opacity-60"
        >
          {state === "busy" ? "Uključujem…" : "🔔 Podsjeti me svaki dan"}
        </button>
      )}
      {state === "iphone" && help && (
        <ol className="m-0 flex list-decimal flex-col gap-1.5 pl-5 text-[14px] leading-snug text-text-2">
          <li>
            U Safariju dodirni <b className="text-white">Podijeli</b> (kvadrat sa strelicom gore).
          </li>
          <li>
            Izaberi <b className="text-white">Dodaj na početni ekran</b>, pa <b className="text-white">Dodaj</b>.
          </li>
          <li>Otvori Derbi s nove ikonice na početnom ekranu.</li>
          <li>
            Dodirni ponovo <b className="text-white">Podsjeti me svaki dan</b> i dozvoli obavještenja.
          </li>
        </ol>
      )}
    </div>
  );
}
