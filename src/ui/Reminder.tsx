"use client";

import { useEffect, useState } from "react";
import { call } from "./api";
import { syncSubscription, testMessage, type PushDeps } from "./pushClient";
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

/** This player turned the reminder on here: bring it back if the browser loses it. */
const WANTED_KEY = "reminder-on";

async function pushDeps(): Promise<PushDeps> {
  const reg = await navigator.serviceWorker.register("/sw.js");
  return {
    manager: reg.pushManager,
    key: keyBytes(PUBLIC_KEY),
    save: (sub) => call("POST", "/api/push", sub),
    sendTest: (endpoint) => call("POST", "/api/push/test", { endpoint }),
  };
}

/** One sync per page load, shared by the tile and the card; a failed one is tried again. */
let synced: Promise<"on" | "off"> | null = null;

function syncOnce(): Promise<"on" | "off"> {
  synced ??= pushDeps()
    .then((d) => syncSubscription(d, localStorage.getItem(WANTED_KEY) === "1"))
    .then((s) => {
      if (s === "on") localStorage.setItem(WANTED_KEY, "1");
      return s;
    })
    .catch((e) => {
      synced = null;
      throw e;
    });
  return synced;
}

type TestState = "none" | "busy" | "sent" | "failed";

/** Subscription state and the on/off actions, shared by the tile and the card. */
function useReminder() {
  const [state, setState] = useState<State>("loading");
  const [test, setTest] = useState<TestState>("none");

  useEffect(() => {
    let alive = true;
    const set = (s: State) => alive && setState(s);
    const check = () => {
      if (!supported()) return set(isIphoneBrowser() ? "iphone" : "unsupported");
      if (Notification.permission === "denied") return set("denied");
      if (Notification.permission !== "granted") return set("off");
      // "On" only once the server has this phone too.
      syncOnce().then(set, () => set("error"));
    };
    check();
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

  async function sendTest() {
    setTest("busy");
    try {
      setTest((await testMessage(await pushDeps())) ? "sent" : "failed");
    } catch {
      setTest("failed");
    }
  }

  async function turnOn() {
    setState("busy");
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") return done(permission === "denied" ? "denied" : "off");
      const deps = await pushDeps();
      await navigator.serviceWorker.ready;
      await syncSubscription(deps, true);
      localStorage.setItem(WANTED_KEY, "1");
      synced = Promise.resolve("on");
      done("on");
    } catch {
      return setState("error");
    }
    await sendTest();
  }

  async function turnOff() {
    setState("busy");
    try {
      localStorage.removeItem(WANTED_KEY);
      const reg = await navigator.serviceWorker.getRegistration("/sw.js");
      const sub = await reg?.pushManager.getSubscription();
      if (sub) {
        await call("DELETE", "/api/push", { endpoint: sub.endpoint });
        await sub.unsubscribe();
      }
      synced = Promise.resolve("off");
      setTest("none");
      done("off");
    } catch {
      setState("error");
    }
  }

  return { state, test, turnOn, turnOff, sendTest };
}

const TEST_TEXT: Record<Exclude<TestState, "none">, string> = {
  busy: "Šaljemo probnu poruku…",
  sent: "Probna poruka je poslana. Ako je ne vidiš, uključi obavještenja za Derbi ili preglednik u postavkama telefona.",
  failed: "Probna poruka nije poslana. Pokušaj ponovo malo kasnije.",
};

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
  const { state, test, turnOn } = useReminder();
  const [snoozed, setSnoozed] = useState(true);
  const [turnedOn, setTurnedOn] = useState(false);
  const [help, setHelp] = useState(false);

  useEffect(() => {
    const check = () => setSnoozed(snoozedNow());
    check();
    window.addEventListener(CHANGED, check);
    return () => window.removeEventListener(CHANGED, check);
  }, []);

  function accept() {
    setTurnedOn(true);
    void turnOn();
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
          <span className="text-text-2">Javimo ti se u 18:00, samo onih dana kad do tada ne odigraš.</span>
          {test !== "none" && (
            <span role="status" className="mt-1 text-[13px] text-text-3">
              {TEST_TEXT[test]}
            </span>
          )}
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
  const { state, test, turnOn, turnOff, sendTest } = useReminder();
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
        sub="Stiže u 18:00, samo ako do tada ne odigraš"
        on
        extra={
          <>
            {test !== "none" && (
              <span role="status" className="text-[12px] leading-snug text-text-2">
                {TEST_TEXT[test]}
              </span>
            )}
            <span className="-mb-2 flex flex-wrap gap-x-4">
              <button type="button" onClick={sendTest} disabled={test === "busy"} className="py-2 text-[12px] font-semibold text-text-2 underline disabled:opacity-60">
                Pošalji probu
              </button>
              <button type="button" onClick={turnOff} className="py-2 text-[12px] font-semibold text-text-3 underline">
                Isključi
              </button>
            </span>
          </>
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
