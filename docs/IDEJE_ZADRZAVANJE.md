# Dnevni derbi – Ideje za zadržavanje igrača (nakon verzije 1.1)

Status: **ideje, nije odlučeno ni započeto** · Datum: 2026-12-18 · Povezano: [GAME_DESIGN.md](GAME_DESIGN.md), [ARCHITECTURE.md](ARCHITECTURE.md)

Ništa od ovoga ne ide prije izlaska verzije 1.1. Svaka ideja prolazi osnovni test iz Game Designa:
> „Da li ova funkcionalnost poboljšava osnovno iskustvo dnevne utakmice ili leaderboarda?"

---

## Preporučeni redoslijed

| # | Funkcionalnost | Složenost | Zašto ovim redom |
|---|---|---|---|
| 1 | Privatne lige (samo tabela) | Mala | Najmanje posla, odmah zadržava igrače (igraju protiv poznatih ljudi). |
| 2 | Kup od rezultata dnevnih utakmica | Srednja | Razlog da se igra **svaki** dan, bez novog načina igranja. |
| 3 | Motor za stara pitanja | Srednja do velika | Temelj za tačke 4 i 5. |
| 4 | Izazov prijatelju 1 na 1 (svako kad stigne) | Srednja (uz tačku 3) | Dijeli se preko WhatsAppa i Vibera i dovodi nove igrače. |
| 5 | Dodatne utakmice u ligi | Srednja (uz tačku 3) | Više igranja bez trošenja novih pitanja. |
| – | 1 na 1 uživo | Velika | Samo ako se pokaže velika potražnja. |

Tačke 1 i 2 ne troše nova pitanja, ne povećavaju trošak AI-ja i staju u Supabase Free i Vercel Hobby.

---

## 1. Vlastite lige

### 1a. Liga kao privatna tabela (prvo ovo)

- Igrač napravi ligu (npr. „Ekipa s posla"), dobije link ili kod, prijatelji se pridruže.
- Svi i dalje igraju **istu dnevnu utakmicu**; liga je samo tabela tih članova za mjesec.
- Tehnički:
  - nove tabele `leagues` i `league_members`;
  - postojeća funkcija `leaderboard(p_from, p_to)` dobija i filter po članovima lige;
  - link za pridruživanje;
  - u Tabeli prekidač „Svi / Moja liga".

### 1b. Dodatne utakmice sa starim pitanjima

- Uz dnevni derbi, članovi lige igraju dodatne utakmice s pitanjima koja su **već bila** u igri. Tako se ne otkrivaju pitanja za buduće dane.
- Dobra vijest: `daily_tier_snapshot` već čuva zamrznute nivoe (bodove) za svaki odigrani dan, pa staro pitanje ima isto bodovanje bez novog AI posla.
- Šta treba riješiti:
  - **Jedna utakmica dnevno je ugrađena u bazu** (`unique (user_id, date)` na `matches`). Treba posebna vrsta utakmice („prijateljska") koja ne ulazi u glavnu tabelu.
  - **Ko je već igrao taj dan zna odgovore.** Nuditi samo dane koje igrač nije igrao, ili mješavinu pitanja iz dana koje nije vidio.
  - **Odgovori ne smiju ulaziti u `answer_stats`**, jer bi pokvarili računanje nivoa (čest/rijedak) za buduće dane.
  - **Pravilo 60 dana:** koristiti samo već iskorištena pitanja (`last_used_on` postavljen), nikad pitanja koja još nisu bila u derbiju.

---

## 2. Kup

### Preporuka: kup od rezultata dnevnih utakmica

- Npr. jednom mjesečno žrijeb: 16 ili 32 kluba u parovima.
- **Svako kolo = jedan dan.** Pobjeđuje bolji rezultat u dnevnoj utakmici:
  1. gol-razlika;
  2. bodovi;
  3. brzina odgovora (`answer_ms`).
- Igrači ne rade ništa novo, ali svaki dan „igraju meč" protiv stvarnog čovjeka.
- **Zašto bi igrali:**
  - pehar ili oznaka uz ime kluba;
  - napetost „ispadam ako danas ne igram";
  - push obavještenje „Danas igraš četvrtfinale protiv FK X".
- **Pravilo za neodigrano:** ko ne odigra, gubi bez borbe (kao predaja bez dolaska). Ako ne igra niko, prolazi bolje plasirani u mjesečnoj tabeli.
- Tehnički:
  - tabele za kup, kola i parove;
  - dnevni posao (`/api/cron/daily`) po završetku dana proglasi pobjednike i napravi sljedeće kolo;
  - prikaz žrijeba (bracket) u igri.

### Odbačeno: kup protiv AI protivnika

Dnevni protivnik je već izmišljen. „Pobijedi 5 izmišljenih timova" ne donosi ništa novo.

---

## 3. Motor za stara pitanja (temelj za 1b, 4 i 5)

Jedan zajednički dio koda:
- izabere set starih pitanja (već iskorištenih, koje igrač nije vidio);
- igra ih s nivoima iz `daily_tier_snapshot`;
- sprema rezultat kao „prijateljsku" utakmicu, odvojeno od derbija i bez uticaja na `answer_stats`.

---

## 4. Izazov prijatelju 1 na 1

### 4a. Svako igra kad stigne (preporuka)

- „Izazivam te": odigraš 8 starih pitanja i pošalješ link prijatelju.
- Prijatelj odigra **ista** pitanja kad stigne.
- Na kraju oboje vide uporedni rezultat, pitanje po pitanje.
- Koristi motor iz tačke 3. Odličan za dijeljenje i za dovođenje novih igrača.

### 4b. Uživo, u isto vrijeme (kasnije, ako uopšte)

- Treba stalna veza između dva telefona (Supabase Realtime), zajednički sat i rješenja za prekid veze ili zatvorenu aplikaciju usred pitanja.
- Supabase Free podržava do 200 istovremenih veza, ali je ovo najviše posla i najviše mogućih grešaka, a za kviz donosi malo više od verzije 4a.
