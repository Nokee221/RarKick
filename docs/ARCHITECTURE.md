# Daily Football Quiz – Tehnička arhitektura (Faza 2)

Status: **zaključeno** · Datum: 2026-12-11 · Povezano: [GAME_DESIGN.md](GAME_DESIGN.md)

---

## 1. Stack

| Sloj | Tehnologija |
|---|---|
| Frontend + API | Next.js (App Router) + React + TypeScript + Tailwind CSS |
| Logika igre | Čist TypeScript u `src/domain/`, testiran s Vitestom |
| Baza | Supabase Postgres |
| Prijava | Supabase Auth, **samo Google**. Google vraća igrača na `/auth/google/callback`, pa mu prikazuje našu adresu (`src/server/googleSignIn.ts`). Bez `GOOGLE_CLIENT_ID` i `GOOGLE_CLIENT_SECRET` prijava ide preko Supabasea |
| Scheduler | Supabase pg_cron (+ pg_net) poziva `/api/cron/daily` |
| Hosting | Vercel |
| Planovi (odluka iz Faze 4) | Supabase Free i Vercel Hobby: igra je za sada bez zarade (bez reklama). Prelazak na Supabase Pro kad baza pređe ~400 MB ili saobraćaj ~4 GB mjesečno; na Vercel Pro ako igra ikad počne donositi zaradu (Hobby je samo za nekomercijalnu upotrebu). |
| Verzionisanje | GitHub |

Referenca: dokle.eu koristi Next.js (App Router) s vlastitim API rutama na vlastitom serveru (Caddy) iza Cloudflarea. Mi koristimo Vercel i Supabase jer nema servera za održavanje. Prelazak na vlastiti server kasnije je moguć bez prepisivanja koda.

## 2. Arhitektura

```
Browser (React UI: samo prikaz)
   │  fetch
   ▼
Next.js na Vercelu
  ├─ /api/day                GET   današnja utakmica i stanje igrača
  ├─ /api/match/start        POST  kreira utakmicu (ili nastavlja otvorenu), pokreće 1. pitanje
  ├─ /api/match/next         POST  „Sljedeće pitanje": pokreće tajmer i tek tada šalje pitanje
  ├─ /api/match/answer       POST  validira odgovor, vraća rezultat (bez sljedećeg pitanja)
  ├─ /api/match/current      GET   nastavak nakon refresha
  ├─ /api/report             POST  prijava odbijenog odgovora
  ├─ /api/leaderboard        GET   ?period=month|all
  ├─ /api/club               POST  kreiranje kluba
  ├─ /api/cron/daily         POST  dnevni job (tajni ključ)
  ├─ /admin/* + /api/admin/* admin ekrani (uloga admin)
  └─ src/domain/
       normalize.ts      ćirilica→latinica, mala slova, bez kvačica i interpunkcije
       matchAnswer.ts    tačno poklapanje → tolerancija na greške (Damerau-Levenshtein)
       tiers.ts          nivo iz statistike ili urednički
       ball.ts           pomak, gol, reset
       match.ts          tok utakmice, timeout, završetak
       dailySet.ts       automatska rezerva pitanja
       opponent.ts       dnevni AI protivnik
       share.ts          tekst za dijeljenje
   │  service_role (samo na serveru)
   ▼
Supabase Postgres (RLS uključen, bez politika za klijenta)
```

Serverski sloj (`src/server/`): `game.ts` (servisi), `repo.ts` (interfejs prema bazi), `supabaseRepo.ts` (Supabase), `memoryRepo.ts` (za testove). Upisi koji moraju biti atomski idu kroz SQL funkcije `prepare_day` i `apply_answers`; pravila ostaju u TypeScriptu.

**Pravilo:** domain funkcije ne znaju za bazu ni HTTP. Primaju podatke i vraćaju rezultat, pa su potpuno testabilne.

## 3. Šema baze

### Sadržaj
| Tabela | Polja | Ograničenja |
|---|---|---|
| `categories` | id, slug, name | slug unique |
| `questions` | id, locale, category_id, prompt, status (`draft`/`approved`/`archived`), last_used_on, created_at | |
| `answers` | id, question_id, canonical, editorial_tier (1–4), active | |
| `answer_aliases` | id, answer_id, question_id, normalized | **unique(question_id, normalized)** |
| `crests` | id, file_path, active | jednobojne siluete |

### Dnevni ciklus
| Tabela | Polja | Ograničenja |
|---|---|---|
| `daily_sets` | date, locale, opponent_name, opponent_crest_id, opponent_color, source (`manual`/`auto`), published | **PK(date, locale)** |
| `daily_set_questions` | date, locale, position (1–8), question_id | PK(date, locale, position) |
| `daily_tier_snapshot` | date, locale, answer_id, tier | PK(date, locale, answer_id), zamrznut nakon kreiranja |
| `answer_stats` | question_id, answer_id, count | PK(question_id, answer_id) |
| `question_totals` | question_id, total_answers | PK(question_id) |
| `stats_aggregated_days` | date, locale | sprečava duplu agregaciju |

### Igrači i utakmice
| Tabela | Polja | Ograničenja |
|---|---|---|
| `clubs` | user_id, name, display_name, crest_id, crest_color, created_at | **user_id unique**, **lower(name) unique** |
| `matches` | id, user_id, date, locale, status (`in_progress`/`finished`), current_position, ball_pos, goals_for, goals_against, question_started_at, started_at, finished_at | **unique(user_id, date)** |
| `match_answers` | match_id, position, raw_input, normalized, answer_id (null = neprepoznat), tier (0–4), delta, ball_after, goal (`for`/`against`/null), timed_out, answered_at | **PK(match_id, position)** |
| `answer_reports` | id, match_id, position, user_id, question_id, normalized, status (`pending`/`alias`/`new`/`rejected`), resolved_at | **unique(match_id, position)** |
| `app_config` | key, value (jsonb) | |

### `app_config` (početne vrijednosti)
```json
{
  "tier_thresholds": { "common": 0.08, "medium": 0.02, "rare": 0.005 },
  "tier_deltas":     { "4": 3, "3": 2, "2": 1, "1": -1, "0": -2 },
  "goal_distance": 3,
  "questions_per_match": 8,
  "answer_seconds": 20,
  "answer_grace_seconds": 2,
  "question_repeat_days": 60,
  "stats_min_answers": 200,
  "answer_max_length": 60,
  "timezone": "Europe/Sarajevo"
}
```

## 4. Prepoznavanje odgovora

1. **Normalizacija** (unos i sinonimi): ćirilica → latinica (љ→lj, њ→nj, џ→dž…) → mala slova → č/ć→c, š→s, ž→z, đ→dj, dž→dz → bez interpunkcije → jedan razmak → trim.
2. **Tačno poklapanje** među `answer_aliases` tog pitanja.
3. **Tolerancija na greške** (Damerau-Levenshtein), samo ako nema tačnog poklapanja:
   - do 4 slova: 0 grešaka
   - 5–8 slova: 1 greška
   - 9 i više slova: 2 greške
   - ako je unos jednako blizu dvama različitim odgovorima, ne prihvata se nijedan
4. **Padeži** se dodaju kao sinonimi (LLM predlaže pri kreiranju pitanja) i preko prijava odbijenih odgovora.

## 5. Nivo rijetkosti

```
udio = answer_stats.count / question_totals.total_answers   (uključujući netačne)
ako total_answers >= stats_min_answers → nivo iz udjela
inače                                  → editorial_tier
```
Kad se snapshot kreira za dan, više se ne mijenja.

**Kalibracija (prije lansiranja) — otkazano u Fazi 4, ne pravi se:** način ankete prikazuje odobrena pitanja bez bodova i tajmera. Prepoznati odgovori povećavaju `answer_stats.count`, a svaki odgovor povećava `question_totals.total_answers`, isto kao kod utakmica. Neprepoznati odgovori idu na AI presudu (dio 11). Anketa koristi isto prepoznavanje odgovora (`src/domain/matchAnswer.ts`). Za kalibraciju se `stats_min_answers` spušta na oko 50, kao promjena u `app_config` bez novog koda. Kako učesnici ulaze u anketu (Google prijava ili link s pozivnim kodom) odlučuje se kad dođemo do tog koraka.

## 6. Dnevni job

pg_cron svakih 10 min šalje `POST /api/cron/daily` s tajnim ključem. Job je **idempotentan**: kad je dan već pripremljen, ne radi ništa.

1. **Zatvori napuštene utakmice.** Za `in_progress` utakmice ranijih dana preostala pitanja postaju timeout i utakmica se završava. Jučerašnja se zatvara tek u 00:15, da je dovrši ko je počeo pred ponoć. Današnje ostaju otvorene do kraja dana.
2. **Agregiraj jučer**, tek kad nema otvorenih jučerašnjih utakmica i kad dan nije u `stats_aggregated_days`.
3. **Pripremi danas** (datum po Europe/Sarajevo):
   - Ako nema objavljenog seta, automatska rezerva bira 8 `approved` pitanja iz 8 različitih kategorija s `last_used_on` starijim od 60 dana (`source = 'auto'`). Ako takvih nema u 8 kategorija, ostatak popunjavaju pitanja koja najduže nisu korištena.
   - Kreiraj `daily_tier_snapshot` i ažuriraj `last_used_on`.
   - Odredi AI protivnika (ime, grb, boja) deterministički iz datuma.
4. **Rezervni put:** `/api/match/start` poziva istu funkciju za pripremu dana ako dan još nije pripremljen.

**Izvedba (Faza 4):** `POST /api/cron/daily` (`src/server/daily.ts`) radi redom: zatvara napuštene utakmice, otprilike jednom na sat pokreće AI presude (ako postoji `ANTHROPIC_API_KEY`), zatvara prošle dane funkcijom `aggregate_day` (migracija `20261214000900`), pa priprema danas. Svaki korak se smije ponoviti, a greška u jednom ne zaustavlja ostale. `aggregate_day` dodaje +1 u `answer_stats` po prepoznatom odgovoru i +1 u `question_totals` po datom odgovoru (netačni uključeni, timeouti ne); dan se agregira samo jednom i tek kad nema otvorenih utakmica, a nakon toga nema ispravki. Raspored je u `supabase/schedule.sql` (pg_cron + pg_net, adresa i tajni ključ u Vaultu): dnevni posao svakih 10 min, podsjetnik u 17:00 UTC. Pokreće se jednom nakon objave na Vercelu. Lokalno: `npm run cron -- daily | verdicts | remind`.

**Provjera utakmice (2.1.2027):** isti posao svakih 10 min provjerava današnju i već izvučenu sutrašnju utakmicu (`src/server/dayCheck.ts`), prije AI presuda: ima li 8 pitanja, ima li svako svoj spisak u `daily_tier_snapshot` i priznaje li igra svaki odgovor s tog spiska. Ako na spisku nema ni pola aktivnih odgovora, sama ga dopuni. Nalaz ide adminu kao obavještenje na telefon, jednom po nalazu (`app_config.day_check`), a stoji i u odgovoru posla (`check`). Dopuna važi za igrače za najviše 2 min (keš spiska). Odgovore koji su u međuvremenu ocijenjeni kao pogrešni ispravlja VAR u narednom prolazu.

Admin ekran upozorava kad su ručni setovi pripremljeni za manje od 3 dana unaprijed.

**Admin ekrani (`/admin`, Faza 4):**
- **Pitanja i odgovori:** lista s pretragom i filterom statusa, novo pitanje (počinje kao nacrt), izmjena, odobravanje i arhiviranje. Odgovori imaju nivo 1–4, sinonime i uključeno/isključeno. Isti zapis ne smije pripadati dvama odgovorima (`spellingConflict`). Pitanje bez aktivnih odgovora ne može biti odobreno.
- **Dnevni setovi:** narednih 14 dana. Ručni set ima tačno 8 različitih odobrenih pitanja (upozorenje ako nisu iz 8 kategorija) i može biti objavljen ili nacrt. Pripremljen dan je zaključan. Protivnik se bira istom funkcijom kao za automatski set.
- **Neprepoznati odgovori:** zadnjih 7 dana, po pitanju i normalizovanom tekstu, s brojem igrača (`unrecognized_answers`). Admin bira sinonim, novi tačan odgovor s nivoom, ili netačno. Presuda se upisuje funkcijom `record_verdict` (migracija `20261212000700`), koju će koristiti i AI posao. Novi tačan odgovor odmah ulazi u snapshot već pripremljenih dana od danas, pa važi isto za sve. Ponovni obračun već odigranih utakmica dolazi s AI presudama.
- Validacija je u `src/domain/admin.ts`, server u `src/server/admin.ts`, rute u `src/app/api/admin/`.

### Podsjetnik (web push)

Igrač na početnom ekranu (Danas) uključi podsjetnik (`src/ui/Reminder.tsx`): preglednik registruje `public/sw.js`, napravi pretplatu s javnim VAPID ključem i pošalje je na `POST /api/push` (gasi se s `DELETE`). Pri svakom otvaranju igre pretplata se ponovo pošalje serveru (`src/ui/pushClient.ts`), pa „uključeno" piše tek kad je server ima; pretplata koju preglednik izgubi pravi se ponovo ako je igrač podsjetnik uključio. Poslije uključivanja i na dugme „Pošalji probu" ide probna poruka (`POST /api/push/test`). Primaju se samo adrese poznatih push servisa. Pretplate su u `push_subscriptions` (samo server). `POST /api/cron/remind` (`CRON_SECRET`, svaki dan u 17:00 UTC) šalje obavještenje samo pretplatama igrača koji taj dan nisu započeli utakmicu i briše pretplate koje push servis odbije s 404/410; odgovor posla ima i broj neuspjelih slanja (`failed`). Na iPhoneu radi samo kad je igra dodana na početni ekran (`src/app/manifest.ts`). Ključevi: `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`.

## 7. Sigurnost

- RLS je uključen na svim tabelama bez politika za `anon`/`authenticated`. Klijent ne pristupa bazi direktno.
- `service_role` ključ postoji samo u server kodu i varijablama okruženja.
- Klijent dobija samo trenutno pitanje. Odgovori, sinonimi i nivoi nikad ne odlaze u browser.
- Tajmer je na serveru: odgovor se prihvata do `question_started_at + 20 s + 2 s`.
- Ograničenja u bazi: `unique(user_id, date)`, `PK(match_id, position)`, upis samo za `position = current_position` (provjereno u transakciji).
- Unos: odgovor najviše 60 znakova, filter za psovke za naziv kluba i ime na tabeli.
- **Admin:** jedna uloga, `app_metadata.role = 'admin'`, dodjeljuje se u Supabase-u i provjerava se u svakoj `/admin` i `/api/admin` ruti.
- **Demo prijava** (`/api/dev/login`, `/api/dev/reset`) radi samo kad je `NODE_ENV=development` i postoji `DEMO_EMAIL`; inače 404. Služi za testiranje dok Google prijava nije podešena.
- `src/proxy.ts` osvježava Supabase sesiju na svakom zahtjevu; ne štiti rute, svaka API ruta sama provjerava korisnika.
- **Više naloga jedne osobe je dozvoljeno** (odluka iz Faze 4): igrač se može prijaviti s koliko god želi Google naloga, a sistem to ne pokušava otkriti.
- Svjesno van MVP-a: napredna zaštita od botova. Guglanje se ublažava tajmerom od 20 s i brzinom kao zadnjim kriterijem na tabeli.

## 8. Leaderboard

- SQL pogled nad `matches` gdje je `status = 'finished'`, spojen s `clubs`.
- Mjesečno: `date` u tekućem mjesecu (Europe/Sarajevo). Ukupno: bez filtera.
- Kolone: pozicija, grb, naziv kluba, ime na tabeli, O, P, N, I, GR, bodovi.
- Redoslijed: bodovi → gol-razlika → dati golovi → pobjede → prosječno `match_answers.answer_ms` (manje je bolje). **Potpuno izjednačeni dijele poziciju** (`RANK()`: 1, 2, 3, 3, 5).
- `answer_ms` (migracija `20261212000500`) je vrijeme od početka pitanja do odgovora, ograničeno na vrijeme za odgovor (`answer_seconds`, sada 20 s). Isteklo vrijeme se računa kao puno vrijeme, a stari redovi bez vrijednosti također. Mjeri ga server (`answerTime` u `src/domain/match.ts`).
- Prikaz: top 50. Ako igrač nije među njima, ispod liste su njegov red i nekoliko igrača iznad i ispod njega.
- Tabela se računa jednom za sve i čuva 30 sekundi u serverskom procesu (`Standings` u `src/server/supabaseRepo.ts`). Igrač koji je upravo završio utakmicu dobija tabelu pročitanu poslije njenog kraja, a ista tabela se čita najviše jednom u 3 sekunde.
- Utakmica u toku: utakmica i odgovori čitaju se jednim upitom, a presude VAR-a samo kad odgovor nije tačno pogođen. Odgovor zato ide do baze 2 do 3 puta. Pitanja i liste odgovora za cijeli dan učitaju se u memoriju servera poslije odgovora na `/api/day`, `start` i `next` (`warmDay`).
- Telefon skida zvukove jedan po jedan dok je otvoren „Danas“, a pozadine rezultata pri kraju utakmice. Slike i zvukovi se pamte 30 dana, pa nova slika mora dobiti novo ime.
- Svježina: igračev red se uvijek računa svježe, a top 50 se kešira 60 s.
- Indeks: `matches(date) WHERE status = 'finished'`.

## 9. ComfyUI asset pipeline

```
Repo
  design/comfyui/workflows/*.json
  design/comfyui/prompts.md
  design/assets.manifest.json
  public/assets/crests/*.webp
  public/assets/illustrations/*.webp
  scripts/export-assets.ts

Lokalno (van repoa), npr. D:\fq-assets\
  raw/<tip>/<datum>/   review/   approved/
```

Proces: Z-Image Turbo (fiksni seed) → Qwen Image Edit 2511 (dorada) → uklanjanje pozadine → ručni pregled → `export-assets.ts` (WebP 256/128/64, manifest) → seed u `crests`.

Checklista za pregled:
- čitljivo na 32 px
- bez slova i lažnog teksta
- ne liči na stvarni klub ili brend
- minimal green stil

**Grbovi:** jednobojne siluete na providnoj pozadini, koje aplikacija boji kroz CSS masku. Igrač bira grb i jednu od 8 boja (paleta se definiše u Fazi 3). Najmanje ~40 grbova za lansiranje.

**Izvedba grbova (Faza 4, odluka: štit s motivom):** `scripts/comfy-crests.mts` pravi kandidate preko ComfyUI API-ja (Z-Image Turbo, 8 koraka, fiksni seed po id-u; promptovi u `design/comfyui/crests-v1.json`) u `D:\fq-assets\raw\crests\<serija>`. `scripts/crest-sheet.mts` pravi maske (crno → neprovidno, WebP 256 px) i pregled s brojevima. Iz serije v1 odobrena su 53 od 64 grba. `scripts/install-crests.mts` ih kopira u `public/assets/crests/<id>.webp` (id od 101), piše `design/assets.manifest.json` i migraciju. Aplikacija boji masku bojom kluba i dodaje tanak zlatni obrub; id-evi ispod 101 su stari privremeni oblici, neaktivni.

MVP asseti: grbovi, jedna pozadina, ilustracije za pobjedu, remi i poraz. Promotivni video (Wan 2.2, RIFE/FILM) je van MVP-a.

## 10. Testiranje

- **Unit testovi (Vitest):** sve u `src/domain/`, uključujući normalizaciju, prepoznavanje (tablica primjera), nivoe, kretanje lopte i gol, kraj utakmice i automatsku rezervu.
- **Simulacija balansa:** skripta koja odigra 100.000 utakmica s trenutnom konfiguracijom.
- **Integracioni testovi:** API rute nad lokalnim Supabase-om (`supabase start`), npr. „druga utakmica isti dan je odbijena" i „kasni odgovor je timeout".
- **E2E (Playwright):** jedan prolaz kroz cijeli osnovni ciklus.

## 11. AI: pitanja unaprijed i presude spornih odgovora (Faza 4)

AI nikad ne radi unutar zahtjeva igrača. Sve se dešava u pozadinskim poslovima, a rezultat je uvijek zapis u bazi koji važi za sve.

**Pravljenje pitanja (odluka 23.12.2026.):** pitanja se ne prave preko API-ja. Pišu se u razgovoru s Claudeom (Claude pretplata), vlasnik ih pregleda, pa se upisuju u bazu uz kopiju za povrat. Noćni posao `/api/cron/questions` i skripta za plaćenu provjeru su uklonjeni. Pravila koja lista mora proći ostaju u `src/domain/aiQuestion.ts` i `src/domain/audit.ts`.

Upis pitanja: `npm run questions -- check | apply <paket.json>` (`scripts/add-questions.mts`). Provjerava oblik, duplikate i zajedničke zapise, piše fajl za povrat, a novo pitanje odobrava tek kad je cijelo upisano. Dopuna liste preskače pitanja čiji je dan već pripremljen.

**Grupni pregled VAR-a, bez API kredita:** kad vlasnik u razgovoru napiše „pregledaj VAR", Claude pokrene `npm run var -- list`, pročita sve što su modeli ostavili nejasnim ili odbili, zapiše samo prihvaćene odgovore (ostalo je netačno), pa `check` i `apply` (`scripts/var-review.mts`). Pregledani tekstovi dobijaju oznaku modela `claude-chat` i ne vraćaju se na spisak. `apply` pravi kopiju i ispravlja utakmice dana koji još nisu zaključani; za ranije dane odgovor samo ulazi na listu.

**API kredit troši samo VAR**, najviše 0,20 $ dnevno.

**Presude (otprilike jednom na sat):**
- Nova tabela `answer_verdicts`: `question_id`, `normalized` (unique zajedno), `verdict` (`alias` / `new` / `wrong` / `unsure`), `answer_id`, `tier`, `decided_by` (`ai` / `admin`), `model`, `decided_at`.
- Posao uzima neprepoznate `match_answers` bez presude, grupiše ih po (`question_id`, `normalized`) i šalje AI-ju pitanje, postojeću listu i sporne tekstove.
- Tekst igrača ide AI-ju samo kao podatak, nikad kao uputa. Odgovor AI-ja mora biti JSON po šemi, a sve što ne odgovara šemi postaje `unsure`.
- `alias` i `new` upisuju `answer_aliases` i `answers`, pa ih prepoznavanje odmah hvata.
- **Ispravka:** za svaku utakmicu tog dana s tim odgovorom, domen ponovo odigra svih 8 odgovora (`submitAnswer` je čista funkcija) i u jednoj transakciji upiše nove `match_answers` i `matches`. Ako je utakmica još u toku, ispravljaju se samo već odigrana pitanja, a igrač nastavlja od nove pozicije lopte.
- Ispravke staju kad dnevni job agregira dan (`stats_aggregated_days`), da statistika i tabela budu konačne.

**Izvedba (Faza 4):**
- Modeli: **Haiku 5.5** presuđuje sve, a **Sonnet 5.6** samo ono gdje Haiku nije siguran, prvo tekstove koje je upisalo najviše igrača. Svaki model tekst gleda jednom; što i Sonnet ostavi nejasnim, ide adminu. Ključ `ANTHROPIC_API_KEY` je samo na serveru. Odgovor je JSON po šemi (structured outputs); provjeru radi `src/domain/aiVerdict.ts`.
- **Dnevna granica** (`src/domain/aiBudget.ts`): 0,20 $ ukupno, od toga Sonnet najviše 0,10 $. Potrošnja dana je red `ai_spend` u `app_config`. Poziv kreće samo ako i njegova najveća moguća cijena stane u granicu. Ako se potrošnja ne može upisati, nema poziva.
- Kad: dnevni posao (svakih 10 min) pokreće presude ako je od zadnjeg puta prošlo bar 55 min, i uvijek pri prvom prolazu u novom danu, prije zaključavanja jučerašnjeg dana. Tada počinje i nova granica. Odgovori koji ni tada ne stignu na red ostaju Kiks. Ručno: `POST /api/cron/verdicts` (ista granica).
- Test na 152 stvarna odgovora (23.12.2026.), u poređenju s ranijim presudama: Haiku je od 87 netačnih priznao 2, a od 65 tačnih priznao 38, 20 ostavio kao nejasno i 7 odbio. Cijena: oko 0,00007 $ po tekstu.
- AI vraća broj odgovora s liste, ne id, pa ne može pokazati na tuđi odgovor. „Novi" odgovor čiji naziv već postoji postaje sinonim.
- Ispravka: `answers_to_rescore` nalazi odgovore čiji rezultat ne odgovara presudi, `rescore_match` upisuje ponovo odigranu utakmicu (migracija `20261214000800`). `match_answers.by_verdict` označava rezultate koje je postavila presuda, pa ih promjena presude može vratiti; odgovor koji je lista prepoznala tokom igre se nikad ne dira. Isto se pokreće i nakon presude admina.

**Troškovi i kvar:** ako AI nije dostupan, igra radi normalno. Sporni odgovori samo čekaju sljedeći prolaz.

