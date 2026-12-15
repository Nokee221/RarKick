"use client";

import { useEffect, useState } from "react";

/** Chrome's install event (Android, desktop). Not in the TypeScript DOM types yet. */
interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

/** Caught by the script in the root layout, which runs before the game loads. */
type InstallWindow = Window & { __installPrompt?: InstallPromptEvent | null };

/** Android outside the installed app: if Chrome makes no offer, we show the steps instead. */
function isAndroidBrowser(): boolean {
  return /Android/i.test(navigator.userAgent) && !window.matchMedia("(display-mode: standalone)").matches;
}

/**
 * "Add to home screen": one tap where Chrome allows it, otherwise (Samsung
 * Internet, Viber/WhatsApp/Instagram browsers) the steps, on Android only.
 */
export function InstallApp() {
  const [event, setEvent] = useState<InstallPromptEvent | null>(null);
  const [android, setAndroid] = useState(false);
  const [help, setHelp] = useState(false);

  useEffect(() => {
    const w = window as InstallWindow;
    const take = () => {
      setEvent(w.__installPrompt ?? null);
      setAndroid(isAndroidBrowser());
    };
    const onInstalled = () => {
      w.__installPrompt = null;
      setEvent(null);
      setAndroid(false);
    };
    take();
    window.addEventListener("install-ready", take);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("install-ready", take);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (!event && !android) return null;

  async function install() {
    if (!event) return setHelp((h) => !h);
    await event.prompt();
    await event.userChoice;
    (window as InstallWindow).__installPrompt = null; // the event works only once
    setEvent(null);
  }

  return (
    <div className="flex flex-col gap-2.5">
      <button
        type="button"
        onClick={install}
        className="h-12 rounded-[14px] border border-line bg-surface text-[15px] font-semibold text-text-2"
      >
        📲 Dodaj Derbi na početni ekran
      </button>
      {!event && help && (
        <ol className="m-0 flex list-decimal flex-col gap-1.5 rounded-[18px] border border-line bg-surface py-4 pl-9 pr-[18px] text-[14px] leading-snug text-text-2">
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
        </ol>
      )}
    </div>
  );
}
