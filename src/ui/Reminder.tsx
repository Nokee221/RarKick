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

/** Another reminder control changed the subscription: re-check. */
const CHANGED = "reminder-changed";
/** "Ne sad" on the offer card hides it on every screen for a few days. */
const SNOOZE_KEY = "reminder-snoozed-until";
const SNOOZE_DAYS = 3;

function snoozedNow(): boolean {
  return Date.now() < Number(localStorage.getItem(SNOOZE_KEY) ?? 0);
}

/** Subscription state and the on/off actions, shared by the tile and the card. */
function useReminder() {
  const [state, setState] = useState<State>("loading");

  useEffect(() => {
    let alive = true;
    const set = (s: State) => alive && setState(s);
    const check = () =>
      (async () => {
        if (!supported()) return set(isIphoneBrowser() ? "iphone" : "unsupported");
        if (Notification.permission === "denied") return set("denied");
        const reg = await navigator.serviceWorker.register("/sw.js");
        set((await reg.pushManager.getSubscription()) ? "on" : "off");
      })().catch(() => set("unsupported"));
    void check();
    window.addEventListener(CHANGED, check);
    return () => {
      alive = false;
      window.removeEventListener(CHANGED, check);
    };
  }, []);

  const done = (s: State) => {
    setState(s);
    window.dispatchEvent(new Event(CHANGED));
  };

  async function turnOn() {
    setState("busy");
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") return done(permission === "denied" ? "denied" : "off");
      const reg = await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;
      const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(PUBLIC_KEY) }));
      await call("POST", "/api/push", sub.toJSON());
      done("on");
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
      done("off");
    } catch {
      setState("error");
    }
  }

  return { state, turnOn, turnOff };
}

function IphoneSteps({ as: List = TileSteps }: { as?: (p: { children: React.ReactNode }) => React.ReactNode }) {
  return (
    <List>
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
    </List>
  );
}

/**
 * Big offer card: after the match (Result) and on Danas once the match is
 * played. Shown only while the reminder can still be turned on and the player
 * has not said "Ne sad" in the last few days; says thanks once it is on.
 */
export function ReminderOffer() {
  const { state, turnOn } = useReminder();
  const [snoozed, setSnoozed] = useState(true);
  const [turnedOn, setTurnedOn] = useState(false);
  const [help, setHelp] = useState(false);

  useEffect(() => {
    const check = () => setSnoozed(snoozedNow());
    check();
    window.addEventListener(CHANGED, check);
    return () => window.removeEventListener(CHANGED, check);
  }, []);

  async function accept() {
    await turnOn();
    setTurnedOn(true);
  }

  function later() {
    localStorage.setItem(SNOOZE_KEY, String(Date.now() + SNOOZE_DAYS * 86_400_000));
    setSnoozed(true);
    window.dispatchEvent(new Event(CHANGED));
  }

  if (state === "on" && turnedOn) {
    return (
      <div className="card flex items-center gap-3 p-4">
        <span aria-hidden="true" className="flex h-11 w-11 flex-none items-center justify-center rounded-full bg-accent/20 text-[22px]">
          🔔
        </span>
        <span className="flex flex-col text-[14px] leading-snug">
          <b>Dogovoreno!</b>
          <span className="text-text-2">Javimo ti se sutra u 18:00, ako još nisi odigrao.</span>
        </span>
      </div>
    );
  }
  if (snoozed || !["off", "busy", "error", "iphone"].includes(state)) return null;

  const iphone = state === "iphone";
  return (
    <div className="card flex flex-col gap-3 p-4">
      <div className="flex items-center gap-3">
        <span aria-hidden="true" className="flex h-11 w-11 flex-none items-center justify-center rounded-full bg-white/8 text-[22px]">
          🔔
        </span>
        <span className="flex flex-col text-[14px] leading-snug">
          <b className="text-[16px]">Sutra nova utakmica</b>
          <span className="text-text-2">
            {state === "error"
              ? "Nije uspjelo. Pokušaj ponovo."
              : iphone
                ? "Na iPhoneu prvo dodaj Derbi na početni ekran, pa te možemo podsjetiti u 18:00."
                : "Da te podsjetimo u 18:00, ako još nisi odigrao?"}
          </span>
        </span>
      </div>
      {iphone && help && <IphoneSteps as={CardSteps} />}
      <div className="flex gap-2">
        <button
          type="button"
          onClick={iphone ? () => setHelp((h) => !h) : accept}
          disabled={state === "busy"}
          className="h-12 flex-1 rounded-[14px] bg-accent text-[15px] font-bold text-bg disabled:opacity-60"
        >
          {state === "busy" ? "Samo trenutak…" : iphone ? (help ? "Sakrij upute" : "Pokaži kako") : "Podsjeti me"}
        </button>
        <button type="button" onClick={later} className="h-12 rounded-[14px] px-4 text-[14px] font-semibold text-text-3">
          Ne sad
        </button>
      </div>
    </div>
  );
}

function CardSteps({ children }: { children: React.ReactNode }) {
  return <ol className="m-0 flex list-decimal flex-col gap-1.5 rounded-[14px] bg-black/20 py-3 pr-3 pl-7 text-[13px] leading-snug text-[#D6E6DA]">{children}</ol>;
}

/**
 * Small "Podsjeti me" tile at the bottom of Danas: turns the reminder off, or
 * on when the offer card is not showing (before the match, after "Ne sad").
 */
export function Reminder({ withOffer = false }: { withOffer?: boolean }) {
  const { state, turnOn, turnOff } = useReminder();
  const [help, setHelp] = useState(false);
  const [snoozed, setSnoozed] = useState(false);

  useEffect(() => {
    const check = () => setSnoozed(snoozedNow());
    check();
    window.addEventListener(CHANGED, check);
    return () => window.removeEventListener(CHANGED, check);
  }, []);

  if (state === "loading" || state === "unsupported") return null;
  // The offer card above already asks.
  if (withOffer && !snoozed && state !== "on" && state !== "denied") return null;

  if (state === "on") {
    return (
      <Tile
        icon="🔔"
        title="Podsjetnik uključen"
        sub="Svaki dan u 18:00, ako nisi igrao"
        on
        extra={
          <button type="button" onClick={turnOff} className="mt-0.5 text-[12px] font-semibold text-text-3 underline">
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
      {state === "iphone" && help && <IphoneSteps />}
    </>
  );
}
