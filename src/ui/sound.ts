/** Match sounds: goal, Joga bonito (+3), crowd (+1/+2) and minus answers. Off switch is remembered. */

export type SoundKind = "goal" | "joga" | "cheer" | "minus";

const FILES: Record<SoundKind, string[]> = {
  goal: ["/sounds/gol-1.mp3", "/sounds/gol-2.mp3"],
  joga: ["/sounds/joga.mp3"],
  // CC0, BigSoundBank #0236 and #0237 (DenisChardonnet)
  cheer: ["/sounds/navijaci-1.mp3", "/sounds/navijaci-2.mp3"],
  minus: ["/sounds/minus-1.mp3", "/sounds/minus-2.mp3", "/sounds/minus-3.mp3", "/sounds/minus-4.mp3"],
};

const KEY = "derbi-zvuk";
let players: Map<string, HTMLAudioElement> | null = null;
let current: HTMLAudioElement | null = null;

function all(): Map<string, HTMLAudioElement> {
  if (!players) {
    players = new Map();
    for (const src of Object.values(FILES).flat()) {
      const a = new Audio(src);
      a.preload = "auto";
      players.set(src, a);
    }
  }
  return players;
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
  if (!on) stopSound();
}

/**
 * Phones only let a page play sound that a tap started. The answer arrives after
 * a network call, so on the first tap every sound is started silently once.
 */
export function unlockSounds(): void {
  for (const a of all().values()) {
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
  const a = all().get(list[Math.floor(Math.random() * list.length)])!;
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
