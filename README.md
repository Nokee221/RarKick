# Dnevni derbi

Igra „Dnevni derbi“ (projekat RarKick).

Dnevna igra znanja s fudbalskom prezentacijom: jedna utakmica dnevno, 8 pitanja, a što je odgovor rjeđi među igračima, to lopta ide dalje.

## Dokumentacija

- [docs/GAME_DESIGN.md](docs/GAME_DESIGN.md): pravila igre, rijetkost, kretanje lopte, MVP
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): stack, šema baze, API, dnevni job, sigurnost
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
npm run db:seed-demo # 8 demo pitanja i 4 privremena grba u TESTNU bazu (pravi grbovi: migracija crests_v1)
npm run db:demo-user # demo igrač u TESTNOJ bazi (lozinka ide u .env.local)
npm run lint       # ESLint
npm run build      # produkcijski build
```

## Pokretanje na drugom računaru (proba demo igre)

1. Instaliraj [Node.js](https://nodejs.org) 20 ili noviji i [Git](https://git-scm.com).
2. Preuzmi kod i instaliraj pakete:
   ```
   git clone https://github.com/Nokee221/RarKick.git
   cd RarKick
   npm install
   ```
3. U folder `RarKick` stavi fajl `.env.local` koji ti je vlasnik projekta poslao privatno. Taj fajl nije na GitHubu jer sadrži ključeve. Za probu ne treba `ANTHROPIC_API_KEY`.
4. `npm run dev`, pa otvori http://localhost:3000 i klikni „Uđi kao demo igrač".

Demo igrač je jedan zajednički nalog: svi koji ga koriste dijele isti klub i istu dnevnu utakmicu. „Resetuj demo dan" briše današnju utakmicu pa se može igrati ponovo.

## Demo igrač (dok Google prijava ne bude gotova)

1. `npm run db:demo-user` (jednom; upisuje `DEMO_EMAIL` i `DEMO_PASSWORD` u `.env.local`)
2. `npm run dev` i otvori http://localhost:3000
3. „Uđi kao demo igrač". Nakon utakmice, „Resetuj demo dan" briše današnju utakmicu pa možeš igrati ponovo.

Demo prijava i reset postoje samo u `npm run dev`. U produkcijskom buildu ih nema (rute vraćaju 404).

## Admin

http://localhost:3000/admin: pitanja i odgovori, dnevni setovi i neprepoznati odgovori. Ulaz ima samo nalog s `app_metadata.role = 'admin'` (dodjeljuje se u Supabase-u). U testnoj bazi tu ulogu ima demo igrač. Nakon dodjele uloge treba se odjaviti i ponovo prijaviti.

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
