/** Match sounds: goal, Joga bonito (+3), crowd (+1/+2) and minus answers. Off switch is remembered. */

export type SoundKind = "goal" | "joga" | "cheer" | "minus";

/** In the order they are downloaded: the first answer needs a cheer or a minus. */
const FILES: Record<SoundKind, string[]> = {
  // CC0, BigSoundBank #0236 and #0237 (DenisChardonnet)
  cheer: ["/sounds/navijaci-1.mp3", "/sounds/navijaci-2.mp3"],
  minus: ["/sounds/minus-1.mp3", "/sounds/minus-2.mp3", "/sounds/minus-3.mp3", "/sounds/minus-4.mp3"],
  goal: ["/sounds/gol-1.mp3", "/sounds/gol-2.mp3"],
  joga: ["/sounds/joga.mp3"],
};

const KEY = "derbi-zvuk";
/** A moment of silence: opens a player on the first tap when its sound has not arrived yet. */
const SILENCE = "data:audio/wav;base64,UklGRiwAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQgAAACAgICAgICAgA==";

let players: Map<string, HTMLAudioElement> | null = null;
let current: HTMLAudioElement | null = null;
let preparing = false;

function all(): Map<string, HTMLAudioElement> {
  players ??= new Map(Object.values(FILES).flat().map((src) => [src, new Audio()]));
  return players;
}

/**
 * Downloads the sounds one after another, before they are needed. All nine at once (650 KB)
 * would take the whole of a weak connection just when the first question is on its way.
 */
export async function prepareSounds(): Promise<void> {
  if (preparing || !soundOn()) return;
  preparing = true;
  for (const [src, a] of all()) {
    if (a.src && a.src !== SILENCE) continue;
    try {
      const r = await fetch(src, { priority: "low" });
      if (!r.ok) continue;
      const url = URL.createObjectURL(await r.blob());
      // Played straight from its address in the meantime: leave it.
      if (a.src && a.src !== SILENCE) URL.revokeObjectURL(url);
      else a.src = url;
    } catch {
      // playSound then takes it from its address
    }
  }
  preparing = false;
}

export function soundOn(): boolean {
  try {
    return localStorage.getItem(KEY) !== "off";
  } catch {
    return true;
  }
}

export function setSoundOn(on: boolean): void {
  try {
    localStorage.setItem(KEY, on ? "on" : "off");
  } catch {
    // private mode: the switch just won't be remembered
  }
  if (on) void prepareSounds();
  else stopSound();
}

/**
 * Phones only let a page play sound that a tap started. The answer arrives after
 * a network call, so on the first tap every sound is started silently once.
 */
export function unlockSounds(): void {
  for (const a of all().values()) {
    if (!a.src) a.src = SILENCE;
    a.muted = true;
    a.play()
      .then(() => {
        if (a === current) return; // a real sound already took over this player
        a.pause();
        a.currentTime = 0;
        a.muted = false;
      })
      .catch(() => {
        a.muted = false;
      });
  }
}

export function playSound(kind: SoundKind): void {
  if (!soundOn()) return;
  const list = FILES[kind];
  const src = list[Math.floor(Math.random() * list.length)];
  const a = all().get(src)!;
  if (!a.src || a.src === SILENCE) a.src = src;
  stopSound();
  current = a;
  a.currentTime = 0;
  a.muted = false;
  a.play().catch(() => {});
}

export function stopSound(): void {
  if (current) {
    current.pause();
    current.currentTime = 0;
    current = null;
  }
}
