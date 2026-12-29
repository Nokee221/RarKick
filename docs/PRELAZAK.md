# Prelazak na novu bazu DnevniDerbi (31.12.2026. i 1.1.2027.)

Igra prelazi u novi Supabase projekat **DnevniDerbi**. Tih dana nema utakmica. Stara baza se samo čita i ostaje kakva jeste, pa je povratak moguć u svakom trenutku.

Prenosi se sve: pitanja, spiskovi, VAR presude, klubovi, nalozi, podsjetnici i postavke. **Ne prenose se probni rezultati**, pa se brisanje iz `BAZA.md` ne radi. Nalozi zadržavaju isti broj, zato svako dobija svoj klub.

SQL skripte pravi `npm run nova -- sql` u `D:\fq-assets\deploy\nova-baza`. Četvrta sadrži tajni ključ: ne dijeli se i ne ide u projekat. Svaka skripta se sama zaustavi ako je pokrenuta u pogrešnoj bazi.

| # | Ko | Korak | Provjera |
|---|---|---|---|
| 1 | vlasnik | U organizaciji uzeti Pro i otvoriti projekat **DnevniDerbi**: ista regija kao stara baza, veličina Micro, Data API uključen | – |
| 2 | vlasnik | SQL Editor **nove** baze: `1-NOVA-struktura.sql` | „Baza DnevniDerbi je spremna za podatke", 21 tabela |
| 3 | vlasnik | U `.env.nova` upisati adresu i dva ključa nove baze | – |
| 4 | vlasnik | Google Cloud, isti OAuth klijent: **dodati** redirect `https://<nova>.supabase.co/auth/v1/callback`; stari ostaje | – |
| 5 | vlasnik | Nova baza, Authentication: uključiti Google s istim Client ID i Secret. Site URL `https://dnevniderbi.com`, Redirect URLs `https://dnevniderbi.com/**` i `http://localhost:3000/**` | – |
| 6 | Claude | U staroj bazi: pregled VAR-a za 30.12, preostalih 10 pitanja u nacrte, `npm run kopija` | „Kopija je potpuna" |
| 7 | vlasnik | SQL Editor **stare** baze: `2-STARA-zaustavi-poslove.sql` | 0 poslova |
| 8 | Claude | `npm run nova -- prenesi` | „Baze su iste" |
| 9 | vlasnik | SQL Editor **nove** baze: `3-NOVA-zavrsi.sql` (uključuje i takmičenje) | tabela provjere; utakmica za 2.1. smije biti „još nije" |
| 10 | oba | `npm run nova -- igra`, pa na `http://localhost:3000` prijava Googleom | vidi se **svoj** klub, a ne pravljenje novog |
| 11 | vlasnik | Vercel, Environment Variables: tri vrijednosti iz `.env.nova` (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`), pa Redeploy | `dnevniderbi.com` traži prijavu i pokaže svoj klub |
| 12 | vlasnik | SQL Editor **nove** baze: `4-NOVA-poslovi.sql` | dva posla, na `dnevniderbi.com` |
| 13 | vlasnik | Vercel, Domains: stara adresa se preusmjerava na `dnevniderbi.com`. Projekat na Vercelu se **ne briše** | stara adresa otvara novu |
| 14 | vlasnik | Nova baza, Authentication: isključiti Email prijavu | – |
| 15 | Claude | Je li se neko u međuvremenu upisao u staru bazu; `.env.local` na novu bazu; nova oznaka baze u `BAZA.md`, `create-demo-user.mts` i `seed-demo.mts` | – |
| 16 | oba | 1.1. poslije 11:30: `provjera-prije-takmicenja.sql` u novoj bazi | sve „DA" |

**Ako korak 10 ne pokaže svoj klub, tu se staje.** Igrači su i dalje na staroj bazi i ništa se nije promijenilo.

**Povratak poslije koraka 11:** na Vercelu vratiti stare tri vrijednosti i uraditi Redeploy, pa u staroj bazi ponovo zakazati dva posla (zadnje dvije naredbe `cron.schedule` u `schedule.sql`).

**Poslije koraka 9** prenos se više ne može pokrenuti. To je namjerno, jer bi obrisao ono što je u novoj bazi novo.

**Stara baza** se gasi tek kad takmičenje neko vrijeme radi kako treba, uz još jednu kopiju prije toga.

**Igrači** se jednom ponovo prijave Googleom. Podsjetnik uključen na `dnevniderbi.com` radi dalje; ko ga je uključio na staroj adresi, neka ga uključi ponovo.
