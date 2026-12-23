# Dnevni derbi

Igra „Dnevni derbi“ (projekat RarKick).

Dnevna igra znanja s fudbalskom prezentacijom: jedna utakmica dnevno, 8 pitanja, a što je odgovor rjeđi među igračima, to lopta ide dalje.

## Dokumentacija

- [docs/GAME_DESIGN.md](docs/GAME_DESIGN.md): pravila igre, rijetkost, kretanje lopte, MVP
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): stack, šema baze, API, dnevni job, sigurnost
- [docs/PITANJA.md](docs/PITANJA.md): kako se prave pitanja
- [CLAUDE.md](CLAUDE.md): pravila rada za Claudea
- [docs/UI_UX.md](docs/UI_UX.md): ekrani, tamna tema „stadion noću", desktop raspored

## Stack

Next.js (App Router) · React · TypeScript · Tailwind CSS · Supabase (Postgres, Auth, Cron) · Vercel · Vitest

## Komande

```bash
npm run dev        # razvojni server na http://localhost:3000
npm test           # svi testovi (Vitest), jednom
npm run test:watch # testovi u watch modu
npm run typecheck  # TypeScript provjera
npm run simulate   # simulacija balansa (100.000 utakmica po profilu igrača)
npm run db:verify  # provjera baze u oblaku (samo čita)
npm run db:smoke   # provjera serverskog koda prema bazi (samo čita)
npm run questions -- list .tmp/postojeca-pitanja.md  # spisak svih pitanja (docs/PITANJA.md)
npm run lint       # ESLint
npm run build      # produkcijski build
```

## Pokretanje na drugom računaru

**Baza je prava, testne nema.** I lokalna igra radi s njom, pa sve što promijeniš odmah vide igrači.

1. Instaliraj [Node.js](https://nodejs.org) 22 ili noviji, [Git](https://git-scm.com) i Claude Code.
2. Preuzmi kod i instaliraj pakete:
   ```
   git clone https://github.com/Nokee221/RarKick.git
   cd RarKick
   npm install
   ```
3. Kopiraj `.env.example` u `.env.local` i upiši prva tri reda (Supabase → Project Settings → API Keys). Svako koristi **svoj** tajni ključ, da se može ugasiti ako procuri. `ANTHROPIC_API_KEY` i ostalo ne treba.
4. Provjeri vezu (samo čita): `npm run questions -- list .tmp/postojeca-pitanja.md`
5. Otvori folder u Claude Code. Pravila iz [CLAUDE.md](CLAUDE.md) učita sam. Za pitanja napiši, na primjer: „Napravi 20 novih pitanja iz historije“.

Igru pokreće `npm run dev` na http://localhost:3000. Mod „Put do vrha“ na http://localhost:3000/dev-put ništa ne upisuje u bazu.

## Admin

http://localhost:3000/admin: pitanja i odgovori, dnevni setovi i neprepoznati odgovori. Ulaz ima samo nalog s `app_metadata.role = 'admin'` (dodjeljuje se u Supabase-u). Nakon dodjele uloge treba se odjaviti i ponovo prijaviti.

## Struktura

```
src/
  app/      Next.js rute i ekrani
  domain/   pravila igre: čist TypeScript, bez baze i HTTP-a, pokriven testovima
  server/   servisi utakmice i pristup bazi
  lib/      Supabase klijenti (samo server) i pomoćne funkcije
  ui/       ekrani igre (React, klijent)
supabase/migrations/  šema baze (pokreće se u SQL Editoru, redom; šta je pokrenuto: docs/BAZA.md)
docs/       dizajn i arhitektura
```
