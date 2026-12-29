"use client";

import { useEffect, useState } from "react";
import { call } from "./api";
import { syncSubscription, testMessage, type PushDeps } from "./pushClient";
import { Icon } from "./Icon";
import { Row, Steps, Switch } from "./Row";
import { shortDate } from "./time";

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
/** Set once the player has seen the sheet after the first match (SetupSheet). */
export const SETUP_KEY = "setup-seen";

export function snoozeReminder() {
  localStorage.setItem(SNOOZE_KEY, String(Date.now() + SNOOZE_DAYS * 86_400_000));
  window.dispatchEvent(new Event(CHANGED));
}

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
export function useReminder() {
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

function IphoneSteps() {
  return (
    <Steps>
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
    </Steps>
  );
}

/**
 * Offer card after the match (Result). Shown only while the reminder can still be turned on and the player
 * has not said "Ne sad" in the last few days; says thanks once it is on.
 */
export function ReminderOffer({ resumes }: { resumes?: string }) {
  const { state, test, turnOn } = useReminder();
  const [snoozed, setSnoozed] = useState(true);
  const [turnedOn, setTurnedOn] = useState(false);
  const [help, setHelp] = useState(false);

  useEffect(() => {
    // The first time the sheet asks, not this card.
    const check = () => setSnoozed(snoozedNow() || !localStorage.getItem(SETUP_KEY));
    check();
    window.addEventListener(CHANGED, check);
    return () => window.removeEventListener(CHANGED, check);
  }, []);

  function accept() {
    setTurnedOn(true);
    void turnOn();
  }

  function later() {
    setSnoozed(true);
    snoozeReminder();
  }

  if (state === "on" && turnedOn) {
    return (
      <div className="card flex items-center gap-3 p-4">
        <span aria-hidden="true" className="flex h-11 w-11 flex-none items-center justify-center rounded-full bg-gold/15 text-gold">
          <Icon name="bell" />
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
        <span aria-hidden="true" className="flex h-11 w-11 flex-none items-center justify-center rounded-full bg-gold/15 text-gold">
          <Icon name="bell" />
        </span>
        <span className="flex flex-col text-[14px] leading-snug">
          <b className="text-[16px]">{resumes ? `Nova utakmica je ${shortDate(resumes)}` : "Sutra nova utakmica"}</b>
          <span className="text-text-2">
            {state === "error"
              ? "Nije uspjelo. Pokušaj ponovo."
              : iphone
                ? "Na iPhoneu prvo dodaj Derbi na početni ekran, pa te možemo podsjetiti u 18:00."
                : "Da te podsjetimo u 18:00, ako još nisi odigrao?"}
          </span>
        </span>
      </div>
      {iphone && help && <IphoneSteps />}
      <div className="flex gap-2">
        <button
          type="button"
          onClick={iphone ? () => setHelp((h) => !h) : accept}
          disabled={state === "busy"}
          className="h-12 flex-1 rounded-xl bg-accent text-[15px] font-bold text-bg disabled:opacity-60"
        >
          {state === "busy" ? "Samo trenutak…" : iphone ? (help ? "Sakrij upute" : "Pokaži kako") : "Podsjeti me"}
        </button>
        <button type="button" onClick={later} className="h-12 rounded-xl px-4 text-[14px] font-semibold text-text-3">
          Ne sad
        </button>
      </div>
    </div>
  );
}

/** What a player without the reminder should know; empty when a tap is enough. */
function hint(state: State): string {
  if (state === "error") return "Nije uspjelo. Pokušaj ponovo.";
  if (state === "denied") return "Obavještenja su blokirana. Dozvoli ih u postavkama preglednika.";
  if (state === "unsupported") return "Radi kad igru otvoriš u Chromeu ili Safariju.";
  if (state === "iphone") return "Prvo dodaj Derbi na početni ekran.";
  return "ako do tada ne odigraš";
}

/** The reminder on Danas: always there, with "Podsjeti me" until it is on. */
export function ReminderCard() {
  const { state, turnOn } = useReminder();
  const [help, setHelp] = useState(false);
  const on = state === "on";
  const canAsk = ["off", "busy", "error", "iphone"].includes(state);
  return (
    <div className="card flex flex-col px-4 py-1.5">
      <Row
        icon="bell"
        title="Podsjetnik u 18:00"
        sub={hint(state)}
        right={
          on ? (
            <span className="text-[14px] font-semibold text-accent">Uključen</span>
          ) : canAsk ? (
            <button
              type="button"
              onClick={state === "iphone" ? () => setHelp((h) => !h) : turnOn}
              disabled={state === "busy"}
              className="h-11 flex-none rounded-xl border border-gold/60 px-3.5 text-[14px] font-semibold text-white disabled:opacity-60"
            >
              {state === "busy" ? "Trenutak…" : "Podsjeti me"}
            </button>
          ) : null
        }
      >
        {state === "iphone" && help && <IphoneSteps />}
      </Row>
    </div>
  );
}

/** The reminder in "Moj klub": a switch and a test message. */
export function ReminderRow() {
  const { state, test, turnOn, turnOff, sendTest } = useReminder();
  const [help, setHelp] = useState(false);
  const on = state === "on";
  const change = on ? turnOff : state === "iphone" ? () => setHelp((h) => !h) : turnOn;
  return (
    <Row
      icon="bell"
      title="Podsjetnik u 18:00"
      sub={on ? undefined : hint(state)}
      right={<Switch on={on} label="Podsjetnik u 18:00" onChange={() => void change()} disabled={["loading", "busy", "denied", "unsupported"].includes(state)} />}
    >
      {state === "iphone" && help && <IphoneSteps />}
      {on && (
        <span className="-mt-2 flex flex-col items-start pl-9 text-[13px] leading-snug text-text-3">
          <button type="button" onClick={sendTest} disabled={test === "busy"} className="py-2 font-semibold text-text-2 underline disabled:opacity-60">
            Pošalji probnu poruku
          </button>
          {test !== "none" && (
            <span role="status" className="pb-2">
              {TEST_TEXT[test]}
            </span>
          )}
        </span>
      )}
    </Row>
  );
}
