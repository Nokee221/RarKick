/** Backgrounds of the next screens (globals.css), asked for before the screen opens. */

const asked = new Set<string>();

export function preparePictures(...names: Array<"utakmica" | "pobjeda" | "remi" | "poraz">): void {
  for (const name of names) {
    if (asked.has(name)) continue;
    asked.add(name);
    new Image().src = `/pozadine/${name}.webp`;
  }
}
