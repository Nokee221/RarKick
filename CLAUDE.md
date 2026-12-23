@AGENTS.md

# Dnevni derbi: pravila rada za Claudea

Na projektu radi više ljudi, svako sa svojim Claudeom. S vlasnicima razgovaraj na bosanskom, kratko i jednostavno. Kod je na engleskom, dokumenti u `docs/` na bosanskom.

## Najvažnije

- **Baza je prava. Testne baze nema.** I `npm run dev` radi s njom: sve što se tamo promijeni odmah vide igrači.
- Prije svake izmjene podataka: objasni šta mijenjaš, napravi kopiju, pa traži izričit pristanak. Čitanje je slobodno.
- Svaku pokrenutu SQL skriptu i ručnu izmjenu podataka upiši s datumom u `docs/BAZA.md`, bez ključeva, emailova i oznaka igrača.
- Radi samo sa Supabase projektom iz `.env.local`. Druge projekte na istom nalogu ne diraj.
- Ključeve i `.env.local` nikad ne ispisuj, ne šalji i ne stavljaj u git.
- Tekstove pravih pitanja i odgovora ne stavljaj u git, jer bi ih igrači mogli naći. Radni fajlovi idu u `.tmp/` (git ga ne prati).

## Kod i objava

- Sve što stigne na `master` **odmah ide na živu stranicu**. Radi na svojoj grani i otvori pull request. Na `master` ide samo kad vlasnik to izričito kaže.
- Prije početka uradi `git pull`, a prije pull requesta: `npm test`, `npm run typecheck`, `npm run lint`, `npm run build`.
- Mod „Put do vrha“ (`rush`) je u kodu, ali je zatvoren. Ne otvaraj ga i ne spominji ga nigdje gdje ga igrači mogu vidjeti dok vlasnik ne kaže.

## Pitanja

Kad neko traži nova pitanja ili dopunu starih, prvo pročitaj **`docs/PITANJA.md`** i radi tačno po tim koracima. Pitanja pišeš ti u razgovoru. **Plaćeni API se za pitanja ne koristi**, on je samo za VAR.

## Gdje je šta

`docs/GAME_DESIGN.md` pravila igre · `docs/ARCHITECTURE.md` baza, API i sigurnost · `docs/UI_UX.md` izgled · `docs/PUT-DO-VRHA.md` drugi mod · `docs/BAZA.md` šta je pokrenuto u bazi
