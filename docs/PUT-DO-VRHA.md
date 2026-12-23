# Put do vrha – mod „pobjeđuj ili ispadaš“

Status: **napravljeno, isključeno za igrače** · 23.12.2026. · Povezano: [GAME_DESIGN.md](GAME_DESIGN.md), [ARCHITECTURE.md](ARCHITECTURE.md)

Seoski klub ide od livade do krova svijeta, utakmicu za utakmicom, dok ne naiđe na prvu koju ne dobije. Radni naziv je bio „Zidare“. U kodu se mod zove `rush`.

## Pravila

- Utakmica ima **8 pitanja**. Lopta i golovi rade kao u dnevnoj utakmici (gol na ±3).
- **Samo pobjeda** vodi dalje. Neriješeno i poraz završavaju put.
- **Dvije pobjede** vode u višu ligu. Kraja nema: poslije desete lige idu Legende igre 1, 2, 3…
- **2 pokušaja dnevno** (`runsPerDay`). Ko izađe iz igre ili osvježi stranicu, izgubio je pokušaj. Pobjede do tada ostaju za rekord.
- Kratak prelazak u drugu aplikaciju ne prekida put, ali vrijeme pitanja teče.

| Liga | Utakmice | Vrijeme | Pokušaja po pitanju | Netačno | Čest | Srednji | Rijedak | Vrlo rijedak | Teren |
|---|---|---|---|---|---|---|---|---|---|
| Seoska livada | 1–2 | 25 s | 3 | −2 | 0 | +1 | +2 | +3 | ovce, ograda, drveni golovi |
| Općinska liga | 3–4 | 25 s | 3 | −2 | −1 | +1 | +2 | +3 | klupa s krovom, reklame za pekaru i mesnicu |
| Regionalna liga | 5–6 | 22 s | 2 | −2 | −1 | +1 | +2 | +3 | prava tribina, mreže |
| Druga liga | 7–8 | 20 s | 2 | −3 | −1 | +1 | +2 | +3 | zalazak sunca, prvi reflektori |
| Prva liga | 9–10 | 18 s | 2 | −3 | −2 | +1 | +2 | +3 | noćni stadion |
| Premijer liga | 11–12 | 16 s | 1 | −3 | −2 | +1 | +2 | +3 | navijači skaču, svjetlosni snopovi, pokretne reklame |
| Evropa | 13–14 | 15 s | 1 | −3 | −3 | +1 | +2 | +3 | plava noć, blicevi |
| Liga prvaka | 15–16 | 14 s | 1 | −3 | −3 | 0 | +2 | +3 | ljubičasta noć, zastava sa zvijezdama |
| Mundijal | 17–18 | 13 s | 1 | −3 | −3 | −1 | +2 | +3 | zalazak sunca, zastave, šarene konfete |
| Krov svijeta | 19–20 | 12 s | 1 | −3 | −3 | −1 | +1 | +3 | zlatni stadion, zlatne konfete |
| Legende igre n | 21+ | 11 s, pa 10 s | 1 | −3 | −3 | −1 | +1 | +3 | kao Krov svijeta, a protivnik počinje s n golova prednosti |

Slavlje gola raste s ligom: više konfeta, a od Premijer lige i vatromet. Pri ulasku u višu ligu ekran pokaže novi teren i šta je tačno postalo teže.

Simulacija (osnova je 1.200 stvarnih odgovora iz decembra 2026, a profili igrača su pretpostavka):

| Igrač | Pobjeda zaredom (sredina) | Najboljih 1 % | Najbolje za mjesec (90 pokušaja*) |
|---|---|---|---|
| Slab | 1 | 4 | 5 |
| Prosječan | 3 | 9 | 9 |
| Jak | 7 | 13 | 13 |
| Najbolji | 10 | 17 | 18 |

\* Računato dok su bila 3 pokušaja dnevno. Sa 2 dnevno (60 mjesečno) najbolji mjesečni rezultat je nešto niži.

## Bez VAR-a

Sljedeća utakmica ne može čekati provjeru, pa lista presudi odmah:

- Dok liga dozvoljava više pokušaja, odgovor koji lista ne prepozna troši pokušaj, a ne pitanje. Zadnji neprepoznat je netačan.
- Prazan odgovor ne troši pokušaj, samo vrijeme.
- Priznato je sve što je na listi, uključujući ono što je VAR dodao u dnevnim utakmicama (kašnjenje do 10 minuta).
- Neprepoznati odgovori se skupljaju u `rush_misses` (jedan red po tekstu, bez podataka o igraču). Rezultat se ne ispravlja naknadno.
- API kredit se ne troši.

### Provjera nepriznatih odgovora

Odvojena je od VAR-a: druga tabela, druga kartica, druga naredba. Priznat odgovor ulazi na zajedničku listu pitanja, pa odmah važi i za dnevnu utakmicu. Odbijen se samo više ne prikazuje.

- **Jedan po jedan:** admin, kartica „Put do vrha“ (60 najčešćih).
- **Sve odjednom:** vlasnik u razgovoru napiše „pregledaj Put do vrha“, a Claude pokrene `npm run put -- list <fajl>`, zapiše samo prihvaćene odgovore, pa `check` i `apply`. `apply` prvo pravi kopiju lista.

## Testeri

Dok je mod zatvoren, igraju ga samo nalozi iz `testers` u `app_config` „rush“. Dodaju se i uklanjaju u adminu, kartica „Put do vrha“, po emailu; čuva se samo oznaka naloga. Tester se prvo mora prijaviti u igru i napraviti klub.

## Zaštita takmičenja

- Koriste se **sva odobrena pitanja**, nasumično po 8 iz različitih kategorija (odluka vlasnika, 23.12.2026.). Preskaču se samo pitanja već pripremljene dnevne utakmice (danas i sutra).
- Posljedica: igrač ovdje može sresti pitanje koje tek dolazi u takmičenju. Tačne odgovore mod ne pokazuje.
- Igraču prvo dolaze pitanja koja nije imao u zadnjih 30 pokušaja.
- Jedan put od 10 utakmica troši 80 pitanja.
- Rezultati ne ulaze u `matches`, tabelu, statistiku odgovora ni VAR.
- Igrači isključeni iz takmičenja (`competition.excluded`) ne mogu držati rekord.
- Greška u ovom modu ne ruši ekran „Danas“.

## Rekord

Vide se samo **ko drži rekord** i **tvoj lični rekord**, bez tabele. Redoslijed: pobjede → gol-razlika → dati golovi → brzina → ko je prvi stigao.

## Tehnički

- Pravila i lige: `src/domain/rush.ts` · server: `src/server/rush.ts`, `rushStore.ts`, `rushDeps.ts` · ekran: `src/ui/screens/Rush.tsx` (utakmica je isti `Match.tsx`) · tereni: `src/ui/Stage.tsx` i `.stage-N` u `globals.css`.
- Baza: `supabase/migrations/20261223000100_rush.sql` (tabele `rush_runs` i `rush_misses`, funkcije `rush_records` i `rush_miss`).
- Stranica uz svaki poziv šalje oznaku svog niza. Nova stranica je nema, pa niz ne može nastaviti.
- **Proba na računaru:** `npm run dev`, pa `http://localhost:3000/dev-put`. Sa `?liga=7` počinje se u sedmoj ligi (`11` su Legende igre 1). Pitanja se čitaju iz baze, a nizovi su samo u memoriji. Na živoj stranici te adrese nema.

## Uključivanje

1. U Supabase SQL Editoru pokrenuti `20261223000100_rush.sql` (mod ostaje zatvoren).
2. Objaviti kod.
3. Dodati testere u adminu (nije obavezno).
4. Otvoriti mod svima:
   `update public.app_config set value = value || '{"open": true}', updated_at = now() where key = 'rush';`

Zatvaranje je ista naredba s `"open": false`. Promjena se vidi za najviše minutu.
