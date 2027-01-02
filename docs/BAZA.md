# Baza: šta je pokrenuto i kada

Evidencija svih promjena nad produkcijskom bazom. Od 31.12.2026. projekat je **ysfaghlcoklvxliqmvpx** (DnevniDerbi). Stara baza, kdwxhnlexkpukkzilfgs, ostaje kakva jeste kao rezerva: u nju se više ništa ne upisuje.
Projekat ŠANKO je druga baza i ne dira se.

**Pravila**

1. Svaka promjena strukture ili funkcije je novi fajl u `supabase/migrations/`. Pokrenuti fajl se više ne mijenja.
2. Skripte se pokreću ručno u Supabase SQL Editoru, pa baza ne vodi ovaj spisak. Čim skripta prođe, ovdje se upiše datum.
3. Prije izmjene ili brisanja podataka pravi se kopija u `D:\fq-assets\backups`, a izmjena se upiše u „Ručne izmjene podataka".
4. Ključevi, lozinke i email adrese se ovdje ne pišu.

Datumi su po našem vremenu. Upisi do 22.12.2026. su složeni naknadno, iz istorije rada i stanja baze.

## Migracije (`supabase/migrations/`)

| Fajl | Šta radi | Pokrenuto |
|---|---|---|
| `20261211000100_init_schema` | sve osnovne tabele i zaštita (RLS) | 11.12.2026. |
| `20261211000200_seed_config` | postavke igre i kategorije | 11.12.2026. |
| `20261211000300_grant_service_role` | pristup tabelama ima samo server | 11.12.2026. |
| `20261211000400_game_functions` | upis odgovora i priprema dana | 11.12.2026. (navečer ili oko ponoći) |
| `20261212000500_answer_speed` | brzina odgovora i redoslijed na tabeli | 12.12.2026. |
| `20261212000600_answer_20s` | tajmer 20 s | 12.12.2026. |
| `20261212000700_admin_verdicts` | admin ekrani i VAR presude | 12.12.2026. |
| `20261214000800_rescore` | ponovni obračun utakmica poslije presude | 14.12.2026. |
| `20261214000900_aggregate_day` | zatvaranje dana i statistika odgovora | 14.12.2026. |
| `20261214001000_crests_v1` | 53 grba | 14.12.2026. |
| `20261216000100_answer_25s` | tajmer nazad na 25 s | 16.12.2026. (upisano preko API-ja, ne u SQL Editoru) |
| `20261216001100_push_subscriptions` | pretplate za podsjetnik | 15.12.2026. (fajl je kasnije dobio datum 16.12.) |
| `20261220000100_leaderboard_page` | tabela šalje samo vrh i igrača s komšijama | 20.12.2026. |
| `20261222000100_competition` | tabela može izostaviti igrače (admin, diskvalifikacija) | 22.12.2026. |
| `20261223000100_rush` | mod „Put do vrha“, zatvoren (samo testeri) | 24.12.2026. (zajedno sa sljedećom, kao jedna skripta) |
| `20261224000100_duel` | mod 1 na 1, zatvoren (samo testeri) | 24.12.2026. |
| `20261227000100_leaderboard_one_pass` | tabela se računa u jednom prolazu, brža je odmah poslije brisanja; podaci se ne mijenjaju | 29.12.2026. |

## Ostale skripte (`supabase/`)

| Fajl | Šta radi | Stanje |
|---|---|---|
| `schedule.sql` | poslovi u pozadini: `dnevni-posao`, `podsjetnik` | 15.12.2026. (posao `nocna-pitanja` uklonjen 23.12.2026.) |
| `provjera-prije-takmicenja.sql` | samo čita: pokazuje šta još nije gotovo prije takmičenja | može se pokrenuti kad god |
| `brisanje-probnih.sql` | briše probne utakmice do 1.1.2027. (uključujući i taj dan) i probne igre iz oba nova moda; obrisano odloži u dio baze `kopija` | **nije pokrenuta**, prije 31.12. se sama zaustavi |
| `vrati-probne.sql` | vraća sve što je obrisano | samo ako nešto pođe po zlu |
| `takmicenje.sql` | takmičenje za nagradu od 2.1. do 31.1.2027.; igrači vide samo jednu tabelu „Januar" | **nije pokrenuta**; ne takmiče se admini, FK TEST i FK Klotivac |

Pokrenuta verzija `schedule.sql` s pravom adresom i ključem je van projekta, u `D:\fq-assets\deploy`. Sadrži tajni ključ, pa se ne dijeli i ne commita.

Šta je stvarno zakazano u bazi:

```sql
select jobname, schedule, command, active from cron.job order by jobname;
```

## Ručne izmjene podataka

| Datum | Šta | Kopija za povrat |
|---|---|---|
| 14.12.2026. | duplikat pitanja o žičanim instrumentima arhiviran | – |
| 15.12.2026. | provjera pitanja: ispravljeni nivoi za 189 odgovora, dodano 118 odgovora i 10 zapisa, 3 pitanja arhivirana | `backup.json` (uz `applied*.json`) |
| 15.12.2026. | sva pitanja označena kao neiskorištena | `last-used-2026-12-15.json` |
| 15.12.2026. | protivnik u pripremljenim danima: FK Iskra → FK Bedem | – |
| 15.12.2026. | dodijeljena admin uloga jednom nalogu | – |
| 15.12.2026. | duplikat pitanja o siru arhiviran | – |
| 15.12.2026. | prije puštanja: obrisan demo igrač, njegove 2 utakmice, probna statistika, setovi za 12. i 14.12. i sinonim „jasika crvena" | `before-cleanup-2026-12-15.json` |
| 15.12.2026. | iz teksta 23 pitanja uklonjeni primjeri („npr.") | `questions-before-npr-cleanup-2026-12-15.json` |
| 23.12.2026. | dodana 22 nova pitanja (12 iz opće kulture i po jedno iz svake kategorije), 6 postojećih dobilo duže liste | `paket1.povrat-1797996559718.json` |
| 23.12.2026. | grupni pregled 140 odbijenih VAR odgovora: 3 priznata, 137 potvrđeno netačno | `odluke.kopija-1797996572310.json` |
| 23.12.2026. | dodana druga grupa, 15 pitanja | `paket2.povrat-1797997229707.json` |
| 23.12.2026. | dodano još 78 pitanja, ukupno 256 (4 s preko 300 odgovora odobrena naknadno, poslije objave popravljenog upita) | `paket3.povrat-1797998393187.json` |
| 23.12.2026. | dodano još 30 pitanja, po 3 iz svake kategorije, ukupno 286 odobrenih | `paket4.povrat-1797999263104.json` |
| 23.12.2026. | dodane kategorije 11 „Balkan“ i 12 „Svakodnevni život“ | nema; za povrat obrisati ta dva reda, tek kad su prazni |
| 23.12.2026. | dodano 214 pitanja, ukupno 500 odobrenih (87.447 odgovora, 128.400 zapisa); 90 je samo za Balkan, vidi `PITANJA-TRZISTE.md` | `paket5.povrat-1798026847402.json`, `paket6u0`–`paket6u3` (`.povrat-*.json`) (5 fajlova) |
| 23.12.2026. | dodano 120 pitanja, po 10 iz svake kategorije, ukupno 620 odobrenih (119.554 odgovora i 165.954 zapisa u bazi, s arhiviranim); 103 su samo za Balkan | `paket7u0`–`paket7u3` (`.povrat-*.json`); cijela kopija prije upisa: `pitanja-prije-paketa7-2026-12-23.json` |
| 23.–24.12.2026. | uvezeno 339 novih pitanja kao nacrti (oko 52.000 odgovora): Geografija 25, Historija 35, Nauka 50, Film 19, Muzika 21, Hrana 35, Priroda 27, Sport 28, Poznate ličnosti 17, Balkan 30, Svakodnevni život 52 | nema |
| 24.12.2026. | pregled tih 339 pitanja: 334 odobrena, 5 arhivirano; obrisan 121 pogrešan odgovor i 109 pogrešnih sinonima, jedan odgovor preimenovan, dodano 257 odgovora u 6 pitanja i 441 zapis u 4 pitanja. Ukupno 954 odobrena (171.672 odgovora i 258.914 zapisa u bazi, s arhiviranim). Cijele liste odgovora pročitane su za 79 pitanja, ostale po uzorku | `pregled-339.povrat-2026-12-24.json`, `dopune.povrat-1798127905549.json`; cijela kopija prije izmjena: `pitanja-prije-pregleda-339-2026-12-24.json` |
| 24.12.2026. | pregled 44 nepriznata odgovora iz testiranja oba nova moda: 37 priznato (13 novih odgovora, ostalo drugi zapisi), 4 netačna, 3 otvorena | `put-odluke.kopija-1798133388425.json` |
| 24.12.2026. | u 106 pitanja o osobama dodano 17.746 zapisa, da prolazi i samo prezime; preskočena su prezimena koja dijeli više jednako rijetkih osoba. Iz dva imena uklonjen skriveni znak. Poslije upisa: 171.685 odgovora i 276.697 zapisa | `prezimena-upis.povrat-1798133405725.json` (id-jevi za brisanje) |
| 24.12.2026. | dodano 13 kategorija, 13–25 (spisak je u `PITANJA.md`) | nema; za povrat obrisati te redove, tek kad su prazni |
| 24.12.2026. | dodano 729 pitanja iz svih 25 kategorija: 699 odobrenih i 30 nacrta (odgovor je cijela rečenica, čuvaju se za opušteniji mod). Ukupno 1.653 odobrena; 281.799 odgovora i 419.443 zapisa u bazi, s arhiviranim. Poslije upisa svako pitanje upoređeno s paketom, bez razlike | `upis-1-pravi`–`upis-4-pravi` (`.povrat-*.json`); cijela kopija prije upisa: `pitanja-prije-paketa8-9-2026-12-24.json` |
| 24.12.2026. | čišćenje nelogičnih odgovora: arhivirano 10 pitanja, isključena 502 odgovora u 126 pitanja (`active = false`, ništa nije obrisano). Ukupno 1.643 odobrena. Pitanja sa spiskovima (gradovi, filmovi, igrači) nisu čitana odgovor po odgovor | `nelogicni-odgovori.povrat-1798152215928.json`; cijela kopija prije izmjena: `pitanja-prije-ciscenja-2026-12-24.json` |
| 25.12.2026. | pregled 32 nepriznata odgovora iz testiranja Puta do vrha: 25 priznato (dodano 8 novih odgovora, 16 kao drugi zapis postojećih), 7 netačnih | `put-odluke-2512.kopija-1798167985489.json` |
| 26.12.2026. | pregled 65 nepriznatih odgovora iz Puta do vrha: 52 priznata (dodano 17 novih odgovora, 34 kao drugi zapis postojećih, 1 kao drugi zapis novog), 13 netačnih | `put-odluke-2612.kopija-1798289869668.json` |
| 24.–26.12.2026. | 132 pitanja arhivirana mimo ovog dnevnika (vjerovatno u admin panelu), primijećeno 26.12. | nema |
| 26.12.2026. | arhivirano 287 apstraktnih pitanja (navike, mišljenja, razlozi, osjećaji). Ukupno 1.224 odobrena, 439 arhiviranih, 30 nacrta. Utakmica za 27.12. poništena prije igranja i ponovo izvučena | `apstraktna.kopija-1798301541809.json` |
| 26.12.2026. | dopunjene liste odgovora: 5.463 nova odgovora u 80 pitanja s kratkim listama i 48.039 načina pisanja, prenesenih između pitanja, ukupno preko 1.190 pitanja. Isključeno 8 pogrešnih odgovora (`active = false`). Preskočeno 10 pitanja čiji je dan već pripremljen. U bazi 287.307 odgovora i 475.223 zapisa, s arhiviranim. Preneseni zapisi provjereni po uzorku | `liste-dio0`–`liste-dio3` (`.povrat-*.json`), `ugaseni.kopija-1798303149699.json` |
| 27.12.2026. | čišćenje cijele baze: arhivirana 223 pitanja (216 neodređenih, 7 preuskih), promijenjen tekst 205 pitanja, isključena 4 loša odgovora, dodano 12 novijih igrača u pitanje o reprezentaciji BiH. Preskočen novi tekst jednog pitanja iz utakmice za 27.12. Ukupno 999 odobrenih, 664 arhivirana (2 su arhivirana mimo ovog dnevnika), 30 nacrta | `ciscenje.kopija-1798331765038.json`, `bih-paket.povrat-1798331782026.json` |
| 27.12.2026. | pročitani svi najčešći i srednji odgovori (nivoi 1 i 2) u 999 aktivnih pitanja: isključeno 192 loša odgovora (`active = false`), promijenjen nivo za 39 odgovora, tekst 2 pitanja i naziv 4 odgovora. Zbog utakmice za 27.12. preskočeno je u 3 pitanja: 3 isključenja i 3 nivoa. Nivoi 3 i 4 nisu čitani | `losi-odgovori.kopija-1798332699292.json` |
| 27.12.2026. | pročitani rijetki i vrlo rijetki odgovori (nivoi 3 i 4) u 999 aktivnih pitanja: isključen 771 loš odgovor (`active = false`), promijenjen tekst 1 pitanja i naziv 34 odgovora. U pitanjima „na slovo“ imena koja se javljaju i u drugom pitanju provjerena su samo programom. Zbog utakmice za 27.12. preskočeno je 7 isključenja i 1 naziv. Broj pitanja je isti: 999 odobrenih, 664 arhivirana, 30 nacrta | `losi-rijetki.kopija-1798333975783.json` |
| 29.12.2026. | upisano ono što je 27.12. preskočeno zbog utakmice: u 5 pitanja isključeno 10 loših odgovora (`active = false`), promijenjen nivo za 3 odgovora, naziv 1 odgovora i tekst 1 pitanja | `ceka-27.kopija-1798501587139.json` |
| 29.12.2026. | 314 odobrenih pitanja vraćeno u nacrte, jer im se svi tačni odgovori ne mogu napisati (npr. pjesma, film ili poznata osoba na neko slovo). Odgovori nisu dirani. Još 4 takva pitanja su u utakmici za 29.12. i sklanjaju se poslije nje. Ukupno 685 odobrenih, 344 nacrta, 664 arhivirana. Pravilo ubuduće: pitanje ide u igru samo ako mu se može napisati cijeli spisak odgovora | `beskrajna.kopija-1798502938307.json` (u njoj su id-jevi za povrat) |
| 29.12.2026. | još 144 široka pitanja vraćena u nacrte („pojam vezan za…“, „nešto po čemu je poznat…“). Za 26 je određen uži tekst i vraćaju se kad im se srede spiskovi (`siroka-odluke-2026-12-29.json`). Ukupno 541 odobreno, 488 nacrta, 664 arhivirana | `siroka.kopija-1798503140340.json` |
| 29.12.2026. | 25 od tih 26 suženih pitanja vraćeno u igru s novim tekstom, kratkim nazivom i spiskom: 2.914 odgovora (1.344 nova), isključena 3.264 odgovora koji ne odgovaraju užem tekstu (`active = false`), dodano 3.474 načina pisanja, premješteno 36, obrisan 91 loš zapis i 1 stara presuda. Jedno pitanje ostaje nacrt, jer nema dovoljno pouzdanih odgovora. Ukupno 566 odobrenih (488 neiskorištenih), 463 nacrta, 664 arhivirana | `suzena.kopija-1798503842365.json` |
| 29.12.2026. | dodano 20 novih pitanja u kategoriju 10 „Poznate ličnosti“, svako s cijelim spiskom: 1.241 odgovor i 3.596 zapisa. Poslije upisa svako pitanje upoređeno sa spiskom, bez razlike. Ukupno 586 odobrenih (508 neiskorištenih), 463 nacrta, 664 arhivirana | `paket-licnosti.povrat-1798504972925.json`; tabela pitanja prije upisa: `pitanja-prije-licnosti-1798504954274.json` |
| 29.12.2026. | dodano 20 novih pitanja u kategoriju 5 „Muzika“, svako s ograničenim spiskom: 2.852 odgovora i 3.840 zapisa. Poslije upisa svako pitanje upoređeno sa spiskom, bez razlike. Ukupno 606 odobrenih (528 neiskorištenih), 463 nacrta, 664 arhivirana | `paket-muzika.povrat-1798506344469.json`; tabela pitanja prije upisa: `pitanja-prije-muzike-1798506300254.json` |
| 29.12.2026. | dodano 150 novih pitanja s ograničenim spiskom iz 22 kategorije (sve osim 5, 23 i 24): 9.856 odgovora i 19.822 zapisa. Sportski spiskovi upoređeni s Wikipedijom, ostali nisu provjereni izvana. Poslije upisa svako pitanje upoređeno sa spiskom, bez razlike. Ukupno 756 odobrenih (678 neiskorištenih), 463 nacrta, 664 arhivirana | `paket-1`–`paket-8` (`.povrat-17985189*`, `.povrat-17985190*`, `.povrat-17985191*`); tabela pitanja prije upisa: `pitanja-prije-150-1798518899281.json` |
| 29.12.2026. | 280 odobrenih pitanja vraćeno u nacrte: preširoka su ili neodređena, pa previše odgovora ide na VAR. Odgovori nisu dirani. Još 9 takvih je u utakmicama za 29. i 30.12. i sklanjaju se poslije njih. Ukupno 476 odobrenih (407 neiskorištenih), 743 nacrta, 664 arhivirana | `presiroka2.kopija-1798555611389.json` (u njoj su id-jevi za povrat) |
| 30.12.2026. | Dopunjeni spiskovi za 363 pitanja (neiskorištena odobrena i jedno odigrano): 1.087 novih odgovora i 3.297 drugih naziva za postojeće. Skinuta 2 pogrešna odgovora, vraćena 2, ispravljena jedna presuda VAR-a i pogrešno vezani nazivi kod olimpijskih sportova. Broj odobrenih pitanja je isti (476) | `dopuna-spiskova.kopija-1798640130342.json`, `koplje.kopija-1798640182675.json` (u njima su id-jevi za povrat) |
| 31.12.2026. | Pregledan VAR za 30.12 (9 odgovora, svi ostaju netačni). Zadnjih 10 preširokih pitanja vraćeno u nacrte: 466 odobrenih, 753 nacrta, 664 arhivirana. Poslije toga puna kopija stare baze | `zadnjih10.kopija-1798679415532.json` |
| 31.12.2026. | **Prelazak na novu bazu DnevniDerbi** po `PRELAZAK.md`: struktura, prenos 848.502 reda i 58 naloga (bez probnih rezultata), poređenje bez razlika. Takmičenje uključeno (2.1.–31.1.2027), igra na `dnevniderbi.com` prebačena, poslovi u pozadini zakazani u novoj, a ugašeni u staroj bazi | puna kopija `kopija-2026-12-31-01-10` |
| 31.12.2026. | Nova baza: pregledano svih 128 odigranih pitanja, dopunjeno 12 spiskova (272 nova odgovora), priznato 12 ranije odbijenih odgovora, spojen jedan dupli odgovor i ispravljena 2 naziva. Jedno pitanje vraćeno iz nacrta. Stanje: 467 odobrenih, 752 nacrta, 664 arhivirana | `odigrana.kopija-1798683143329.json`, `racunar.kopija-1798683146460.json` |
| 1.1.2027. | U utakmici za 2.1. zamijenjena 3 preteška pitanja (mjesta 1, 6 i 8) prije početka dana, dok još nije bilo nijedne utakmice. Izbačena tri su ostala odobrena i slobodna za kasnije | `zamjena-0201.kopija-1798842513756.json` |
| 2.1.2027. | Ispravka sinoćnje zamjene: na dnevni spisak (`daily_tier_snapshot`) za 2.1. dodano 396 odgovora za 3 zamijenjena pitanja, koji su nedostajali pa igra nije priznavala nijedan odgovor. Ponovo izračunate 2 završene utakmice. **Kad se mijenja pitanje u već izvučenoj utakmici, uvijek zamijeniti i `daily_tier_snapshot`** | `spisak-0201.kopija-1798851338543.json` |

VAR presude i izmjene u admin panelu nastaju redovno i ne upisuju se ovdje.

## Čeka na red

| Kada | Šta |
|---|---|
| 31.12.2026. | ostatak prelaska: preusmjeriti staru adresu, isključiti Email prijavu (koraci 13 i 14 u `PRELAZAK.md`) |
| 1.1.2027. poslije 11:30 | `provjera-prije-takmicenja.sql` u novoj bazi: sve „DA" |
| sredina ili kraj januara | otvaranje Puta do vrha za sve po `PUT-DO-VRHA.md`; 1 na 1 se otvara odvojeno |

### Rezervni plan: takmičenje na staroj bazi

Samo ako se od prelaska odustane. Tada i adresu za poslove u pozadini prebaciti na `https://dnevniderbi.com` (naredba je na dnu `schedule.sql`).

Tih dana nema utakmica, pa niko ne igra dok ovo traje. Sve skripte su isprobane na lažnoj bazi (`src/db/competitionStart.test.ts`).

1. „Pregledaj VAR" za 30.12, jer se odgovori igrača brišu u koraku 4.
2. `provjera-prije-takmicenja.sql`: pogledati koliko čega ima. Pod „još u toku" mora biti 0.
3. `npm run kopija`: puna kopija baze na računar, u `D:\fq-assets\backups`. Na kraju mora pisati da je potpuna. Naloge (emailove) ne kopira, a ništa ih i ne briše.
4. `brisanje-probnih.sql`: u zadnjoj koloni mora svuda biti 0. Nalozi, klubovi, pitanja, spiskovi i oznake iskorištenih pitanja ostaju, da se u januaru ništa ne ponovi. Ako nešto nije u redu: `vrati-probne.sql`.
5. Skloniti u nacrte preostalih 10 pitanja iz utakmica za 29. i 30.12. (`ceka` u tri kopije od 29.12.: `beskrajna`, `siroka`, `presiroka2`; neka se ponavljaju).
6. `takmicenje.sql`: u rezultatu provjeriti datume i ko se ne takmiči.
7. `provjera-prije-takmicenja.sql` još jednom: sve „DA", osim utakmice za 2.1. Ona se izvlači 1.1. u 11:30, pa tada provjeriti zadnji put.
8. Poslije takmičenja, kad kopija više ne treba: `drop schema kopija cascade;`
