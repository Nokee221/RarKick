"use client";

import { useEffect, useState } from "react";
import { Tile, TileSteps } from "./Tile";

/** Chrome's install event (Android, desktop). Not in the TypeScript DOM types yet. */
interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

/** Caught by the script in the root layout, which runs before the game loads. */
type InstallWindow = Window & { __installPrompt?: InstallPromptEvent | null };

type Phone = "android" | "iphone" | null;

/** The phone, if the game runs in its browser rather than from the home screen. */
function phoneBrowser(): Phone {
  const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
  if (standalone) return null;
  if (/Android/i.test(navigator.userAgent)) return "android";
  if (/iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)) return "iphone";
  return null;
}

/**
 * "Add to home screen": one tap where Chrome allows it, otherwise the steps
 * (iPhone Safari, Samsung Internet, Viber/WhatsApp/Instagram browsers).
 */
export function InstallApp() {
  const [event, setEvent] = useState<InstallPromptEvent | null>(null);
  const [phone, setPhone] = useState<Phone>(null);
  const [help, setHelp] = useState(false);

  useEffect(() => {
    const w = window as InstallWindow;
    const take = () => {
      setEvent(w.__installPrompt ?? null);
      setPhone(phoneBrowser());
    };
    const onInstalled = () => {
      w.__installPrompt = null;
      setEvent(null);
      setPhone(null);
    };
    take();
    window.addEventListener("install-ready", take);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("install-ready", take);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (!event && !phone) return null;

  async function install() {
    if (!event) return setHelp((h) => !h);
    await event.prompt();
    await event.userChoice;
    (window as InstallWindow).__installPrompt = null; // the event works only once
    setEvent(null);
  }

  return (
    <>
      <Tile icon="📲" title="Derbi kao aplikacija" sub={event ? "Dodaj na početni ekran jednim dodirom" : "Dodaj na početni ekran · upute"} onClick={install} />
      {!event && help && phone === "iphone" && (
        <TileSteps>
          <li>
            U Safariju dodirni <b className="text-white">Podijeli</b> (kvadrat sa strelicom gore).
          </li>
          <li>
            Izaberi <b className="text-white">Dodaj na početni ekran</b>, pa <b className="text-white">Dodaj</b>.
          </li>
          <li>Derbi otvaraj s nove ikonice na početnom ekranu.</li>
        </TileSteps>
      )}
      {!event && help && phone === "android" && (
        <TileSteps>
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
        </TileSteps>
      )}
    </>
  );
}
