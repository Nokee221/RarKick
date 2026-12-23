# Zidare – mod „igraj dok ne izgubiš“

Status: **napravljeno, isključeno za igrače** · 23.12.2026. · Povezano: [GAME_DESIGN.md](GAME_DESIGN.md), [ARCHITECTURE.md](ARCHITECTURE.md)

Igrač igra utakmicu za utakmicom protiv sve težih AI protivnika dok ne izgubi. Svi vide ko drži rekord.

## Pravila

- Utakmica ima **5 pitanja** iz različitih kategorija. Lopta i golovi rade kao u dnevnoj utakmici (gol na ±3).
- **Pobjeda** vodi dalje i broji se. **Neriješeno** vodi dalje, ali se ne broji. **Poraz** završava niz.
- **3 niza dnevno** (`runsPerDay`). Započet niz se čuva i može se nastaviti kasnije, i drugi dan.
- Protivnik je teži svake 2 utakmice:

| Utakmica | Val | Vrijeme | Netačno | Čest | Srednji | Rijedak | Vrlo rijedak |
|---|---|---|---|---|---|---|---|
| 1–2 | Mahala | 25 s | −2 | 0 | +1 | +2 | +3 |
| 3–4 | Mjesna liga | 25 s | −2 | −1 | +1 | +2 | +3 |
| 5–6 | Druga liga | 20 s | −2 | −1 | +1 | +2 | +3 |
| 7–8 | Prva liga | 20 s | −3 | −2 | +1 | +2 | +3 |
| 9–10 | Evropa | 15 s | −3 | −2 | +1 | +2 | +3 |
| 11+ | Zid | 15 s | −3 | −3 | 0 | +1 | +3 |

Simulacija (osnova je 1.200 stvarnih odgovora iz decembra 2026, a profili igrača su pretpostavka):

| Igrač | Pobjeda u nizu (sredina) | Najboljih 1 % nizova |
|---|---|---|
| Slab | 1 | 4 |
| Prosječan | 4 | 9 |
| Jak | 7 | 12 |
| Najbolji | 10 | 24 |

## Bez VAR-a

Sljedeća utakmica ne može čekati provjeru, pa lista presudi odmah:

- Odgovor koji lista ne prepozna **ne završava pitanje**. Igrač može probati drugi dok teče vrijeme, najviše 3 pokušaja po pitanju. Treći neprepoznat je netačan.
- Prazan odgovor ne troši pokušaj, samo vrijeme.
- Priznato je sve što je na listi, uključujući ono što je VAR dodao u dnevnim utakmicama (kašnjenje do 10 minuta).
- Neprepoznati odgovori se skupljaju u `rush_misses` (jedan red po tekstu, bez podataka o igraču), za grupni pregled u razgovoru s Claudeom. Rezultat se ne ispravlja naknadno.
- API kredit se ne troši.

## Zaštita takmičenja

- Koriste se **samo pitanja koja su već bila** u dnevnoj utakmici ranijeg dana (`last_used_on < danas`). Tako mod nikad ne otkriva pitanje koje tek dolazi, a zaliha sama raste za 8 dnevno.
- Zato se `last_used_on` ne smije brisati dok je mod otvoren ili dok traje takmičenje.
- Rezultati ne ulaze u `matches`, tabelu, statistiku odgovora ni VAR.
- Igrači isključeni iz takmičenja (`competition.excluded`) nisu ni na tabeli rekorda.
- Greška u ovom modu ne ruši ekran „Danas“.

## Rekord

Računa se najbolji niz svakog igrača: pobjede → gol-razlika → dati golovi → brzina → ko je prvi stigao. Niz u toku se računa sa završenim utakmicama.

## Tehnički

- Pravila: `src/domain/rush.ts` · server: `src/server/rush.ts`, `rushStore.ts`, `rushDeps.ts` · ekran: `src/ui/screens/Rush.tsx` (utakmica je isti `Match.tsx`).
- Baza: `supabase/migrations/20261223000100_rush.sql` (tabele `rush_runs` i `rush_misses`, funkcije `rush_table` i `rush_miss`).
- Dupli klik ne može dvaput upisati odgovor: svaki upis provjerava `rev`.
- **Proba na računaru:** `npm run dev`, pa `http://localhost:3000/dev-zidare`. Pitanja se čitaju iz baze, a nizovi su samo u memoriji. Na živoj stranici te adrese nema.

## Uključivanje

1. U Supabase SQL Editoru pokrenuti `20261223000100_rush.sql` (mod ostaje zatvoren).
2. Objaviti kod.
3. Otvoriti mod:
   `update public.app_config set value = '{"open": true, "runsPerDay": 3}', updated_at = now() where key = 'rush';`

Zatvaranje je ista naredba s `"open": false`. Promjena se vidi za najviše minutu.
