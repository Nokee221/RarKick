/**
 * Prints the match balance for each assumed player profile.
 * Usage: npm run simulate [-- <matches>]
 */

import { DEFAULT_CONFIG } from "../src/domain/config";
import { PLAYER_PROFILES, simulateMatches } from "../src/domain/simulate";

const matches = Number(process.argv[2] ?? 100_000);
const pct = (x: number) => `${Math.round(x * 100)} %`.padStart(5);

console.log(`Simulacija: ${matches.toLocaleString("bs")} utakmica po profilu`);
console.log(`Pomaci: ${JSON.stringify(DEFAULT_CONFIG.tierDeltas)} · gol na ±${DEFAULT_CONFIG.goalDistance}\n`);
console.log("Profil      Golova  Pobjeda  Remi  Poraz");

for (const [name, dist] of Object.entries(PLAYER_PROFILES)) {
  const s = simulateMatches(dist, matches);
  console.log(
    `${name.padEnd(10)}  ${s.goalsPerMatch.toFixed(1).padStart(6)}  ${pct(s.winRate).padStart(7)}  ${pct(s.drawRate)}  ${pct(s.lossRate)}`,
  );
}
