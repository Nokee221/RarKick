"use client";

import { useEffect, useState } from "react";
import { Row, Steps } from "./Row";

/** Chrome's install event (Android, desktop). Not in the TypeScript DOM types yet. */
interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

/** Caught by the script in the root layout, which runs before the game loads. */
type InstallWindow = Window & { __installPrompt?: InstallPromptEvent | null };

type Phone = "android" | "iphone" | null;

/** Opened from the icon on the home screen. */
function isStandalone(): boolean {
  return window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
}

/** The phone, if the game runs in its browser rather than from the home screen. */
function phoneBrowser(): Phone {
  if (isStandalone()) return null;
  if (/Android/i.test(navigator.userAgent)) return "android";
  if (/iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)) return "iphone";
  return null;
}

/** Whether the game can be put on the home screen, and how. */
export function useInstall() {
  const [event, setEvent] = useState<InstallPromptEvent | null>(null);
  const [phone, setPhone] = useState<Phone>(null);
  const [standalone, setStandalone] = useState(false);
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    const w = window as InstallWindow;
    const take = () => {
      setEvent(w.__installPrompt ?? null);
      setPhone(phoneBrowser());
      setStandalone(isStandalone());
    };
    const onInstalled = () => {
      w.__installPrompt = null;
      setEvent(null);
      setPhone(null);
      setInstalled(true);
    };
    take();
    window.addEventListener("install-ready", take);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("install-ready", take);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  async function prompt() {
    if (!event) return;
    await event.prompt();
    await event.userChoice;
    (window as InstallWindow).__installPrompt = null; // the event works only once
    setEvent(null);
  }

  return { phone, standalone, installed, available: !installed && Boolean(event || phone), canPrompt: Boolean(event), prompt };
}

/**
 * "Add to home screen": one tap where Chrome allows it, otherwise the steps
 * (iPhone Safari, Samsung Internet, Viber/WhatsApp/Instagram browsers).
 */
export function InstallApp({ card = false }: { card?: boolean }) {
  const { phone, available, canPrompt, prompt } = useInstall();
  const [help, setHelp] = useState(false);
  if (!available) return null;
  return (
    <div className={card ? "card px-4 py-1.5" : undefined}>
      <Row icon="phone" title="Dodaj na početni ekran" onClick={() => (canPrompt ? void prompt() : setHelp((h) => !h))} />
      {!canPrompt && help && <InstallSteps phone={phone} />}
    </div>
  );
}

export function InstallSteps({ phone }: { phone: Phone }) {
  if (phone === "iphone")
    return (
      <Steps>
          <li>
            U Safariju dodirni <b className="text-white">Podijeli</b> (kvadrat sa strelicom gore).
          </li>
          <li>
            Izaberi <b className="text-white">Dodaj na početni ekran</b>, pa <b className="text-white">Dodaj</b>.
          </li>
          <li>Derbi otvaraj s nove ikonice na početnom ekranu.</li>
        </Steps>
    );
  if (phone === "android")
    return (
      <Steps>
          <li>
            Ako si link otvorio iz Vibera, WhatsAppa ili Instagrama, dodirni <b className="text-white">⋮</b> i izaberi{" "}
            <b className="text-white">Otvori u Chromeu</b>.
          </li>
          <li>
            U Chromeu dodirni <b className="text-white">⋮</b> gore desno (u Samsung Internetu <b className="text-white">☰</b> dolje desno).
          </li>
          <li>
            Izaberi <b className="text-white">Dodaj na početni ekran</b> ili <b className="text-white">Instaliraj aplikaciju</b>, pa potvrdi.
          </li>
          <li>Derbi otvaraj s nove ikonice na početnom ekranu.</li>
        </Steps>
    );
  return null;
}
