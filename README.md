# Dnevna utakmica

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
npm run db:seed-demo # 8 demo pitanja u TESTNU bazu
npm run lint       # ESLint
npm run build      # produkcijski build
```

## Struktura

```
src/
  app/      Next.js rute i ekrani
  domain/   pravila igre: čist TypeScript, bez baze i HTTP-a, pokriven testovima
  server/   servisi utakmice i pristup bazi
  lib/      Supabase klijenti (samo server) i pomoćne funkcije
supabase/migrations/  šema baze (pokreće se u SQL Editoru, redom)
docs/       dizajn i arhitektura
```
