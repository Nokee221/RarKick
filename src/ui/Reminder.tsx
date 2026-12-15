"use client";

import { useEffect, useState } from "react";
import { call } from "./api";
import { Tile, TileSteps } from "./Tile";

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
      <Tile
        icon="🔔"
        title="Podsjetnik uključen"
        sub="Svaki dan u 18:00, ako nisi igrao"
        on
        extra={
          <button type="button" onClick={turnOff} className="mt-0.5 text-[12px] font-semibold text-stand-text underline">
            Isključi
          </button>
        }
      />
    );
  }

  if (state === "denied") {
    return <Tile icon="🔕" title="Obavještenja blokirana" sub="Dozvoli ih u postavkama preglednika pa se vrati ovdje" />;
  }

  return (
    <>
      <Tile
        icon="🔔"
        title="Podsjeti me"
        sub={state === "error" ? "Nije uspjelo. Dodirni za ponovo" : state === "iphone" ? "U 18:00 · prvo dodaj Derbi na početni ekran" : "Javimo ti se u 18:00, ako još nisi igrao"}
        busy={state === "busy"}
        onClick={state === "iphone" ? () => setHelp((h) => !h) : turnOn}
      />
      {state === "iphone" && help && (
        <TileSteps>
          <li>
            U Safariju dodirni <b className="text-white">Podijeli</b> (kvadrat sa strelicom gore).
          </li>
          <li>
            Izaberi <b className="text-white">Dodaj na početni ekran</b>, pa <b className="text-white">Dodaj</b>.
          </li>
          <li>Otvori Derbi s nove ikonice na početnom ekranu.</li>
          <li>
            Dodirni ponovo <b className="text-white">Podsjeti me</b> i dozvoli obavještenja.
          </li>
        </TileSteps>
      )}
    </>
  );
}
