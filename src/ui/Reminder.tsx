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

  return (
    <div className="flex flex-col gap-2.5 rounded-[20px] border border-line bg-surface px-[18px] py-4">
      <span className="text-xs font-semibold tracking-[2px] text-text-2">PODSJETNIK</span>
      {state === "iphone" ? (
        <span className="text-[14px] leading-snug text-text-3">
          Na iPhoneu podsjetnik radi kad igru dodaš na početni ekran: u Safariju dodirni <b className="text-text-2">Podijeli</b>, pa{" "}
          <b className="text-text-2">Dodaj na početni ekran</b>. Otvori Derbi s ikonice i ovdje uključi podsjetnik.
        </span>
      ) : state === "denied" ? (
        <span className="text-[14px] leading-snug text-text-3">
          Obavještenja su blokirana za ovu stranicu. Dozvoli ih u postavkama preglednika pa se vrati ovdje.
        </span>
      ) : state === "on" ? (
        <>
          <span className="text-[14px] leading-snug text-text-3">
            Uključen ✓ Javimo ti se u 18:00, samo ako taj dan još nisi odigrao.
          </span>
          <button type="button" onClick={turnOff} className="self-start text-[13px] font-semibold text-text-3 underline">
            Isključi podsjetnik
          </button>
        </>
      ) : (
        <>
          <span className="text-[14px] leading-snug text-text-3">
            {state === "error" ? "Nije uspjelo. Pokušaj ponovo." : "Javimo ti se u 18:00, samo ako taj dan još nisi odigrao."}
          </span>
          <button
            type="button"
            onClick={turnOn}
            disabled={state === "busy"}
            className="h-12 rounded-[14px] border border-accent bg-transparent text-[15px] font-semibold text-accent disabled:opacity-60"
          >
            {state === "busy" ? "Uključujem…" : "🔔 Podsjeti me svaki dan"}
          </button>
        </>
      )}
    </div>
  );
}
