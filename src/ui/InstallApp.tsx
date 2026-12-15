"use client";

import { useEffect, useState } from "react";

/** Chrome's install event (Android, desktop). Not in the TypeScript DOM types yet. */
interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

/** "Add to home screen" in one tap, where the browser allows it (Chrome on Android). */
export function InstallApp() {
  const [event, setEvent] = useState<InstallPromptEvent | null>(null);

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault(); // keep it for our button instead of Chrome's own mini-bar
      setEvent(e as InstallPromptEvent);
    };
    const onInstalled = () => setEvent(null);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (!event) return null;

  async function install() {
    if (!event) return;
    await event.prompt();
    await event.userChoice;
    setEvent(null); // the event works only once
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
