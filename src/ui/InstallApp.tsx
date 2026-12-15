"use client";

import { useEffect, useState } from "react";

/** Chrome's install event (Android, desktop). Not in the TypeScript DOM types yet. */
interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

/** Caught by the script in the root layout, which runs before the game loads. */
type InstallWindow = Window & { __installPrompt?: InstallPromptEvent | null };

/** "Add to home screen" in one tap, where the browser allows it (Chrome on Android). */
export function InstallApp() {
  const [event, setEvent] = useState<InstallPromptEvent | null>(null);

  useEffect(() => {
    const w = window as InstallWindow;
    const take = () => setEvent(w.__installPrompt ?? null);
    const onInstalled = () => {
      w.__installPrompt = null;
      setEvent(null);
    };
    take();
    window.addEventListener("install-ready", take);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("install-ready", take);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (!event) return null;

  async function install() {
    if (!event) return;
    await event.prompt();
    await event.userChoice;
    (window as InstallWindow).__installPrompt = null; // the event works only once
    setEvent(null);
  }

  return (
    <button
      type="button"
      onClick={install}
      className="h-12 rounded-[14px] border border-line bg-surface text-[15px] font-semibold text-text-2"
    >
      📲 Dodaj Derbi na početni ekran
    </button>
  );
}
