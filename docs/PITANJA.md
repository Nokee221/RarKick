# Kako se prave pitanja

Za ljude i za njihovog Claudea. Dovoljno je napisati, na primjer: „Napravi 20 novih pitanja iz historije“. Claude radi po koracima ispod.

## Koraci

1. **Preuzmi spisak postojećih pitanja** (samo čita bazu):
   `npm run questions -- list .tmp/postojeca-pitanja.md`
   U spisku su sva pitanja po kategorijama, a u zagradi je broj odgovora.
2. **Pročitaj cijeli spisak**, ne samo traženu kategoriju. Isto pitanje drugim riječima je duplikat. Duplikat je i pitanje koje traži skoro iste odgovore („Navedi državu u Evropi“ i „Navedi evropsku zemlju“).
3. **Predloži teme vlasniku** i sačekaj potvrdu prije pisanja odgovora.
4. **Napiši paket** u `.tmp/`, najviše oko 20 pitanja po fajlu.
5. **Provjeri paket** (ništa ne upisuje):
   `npm run questions -- check .tmp/paket.json`
   - `!` je greška i mora se ispraviti.
   - `? slično` znači da postojeće pitanje već priznaje bar pola istih odgovora. Ako je to ustvari isto pitanje, izbaci novo. Ako je razlika jasna (npr. „grad u Srbiji“ i „grad na Dunavu“), može ostati.
6. **Pokaži vlasniku** tekstove pitanja i broj odgovora, pa traži pristanak za upis.
7. **Napravi kopiju i upiši:** `npm run questions -- apply .tmp/paket.json`
   Pored paketa nastaje fajl `.povrat-….json` sa svime što je upisano. Sačuvaj ga, jer se po njemu upis može poništiti.
8. **Zapiši upis** u `docs/BAZA.md`: datum, broj pitanja i kategorije, bez tekstova pitanja.

Upisana pitanja su odmah u igri. S `"draft": true` pitanje ostaje nacrt dok ga neko ne pusti u adminu.

## Dobro pitanje

- Traži **jednu stvar iz grupe** i ima mnogo tačnih odgovora, od očiglednih do vrlo rijetkih. Najmanje 15 odgovora, a bolje 40 i više.
- Počinje sa „Navedi“, ima jasnu granicu i ne traži mišljenje.
- **Traži znanje i konkretan pojam**, ne naviku, razlog, osjećaj ili mišljenje. Ne pišu se pitanja „nešto što ljudi rade kad…“, „razlog zbog kojeg…“ ni „nešto što te nervira“.
- **Bez primjera u tekstu** (nema „npr.“, „kao što su“, „poput“), jer bi primjer bio besplatan odgovor.
- Ako se odgovori s vremenom mijenjaju, ima datum: „(do kraja 2025. godine)“.
- Ijekavica, latinica, najbolje do 120 znakova. Kratki naziv ima 2–40 znakova.
- Može biti za Balkan ili za cijeli svijet. Dobro je miješati, jer će igra možda ići i na druga tržišta.

| Loše | Zašto | Bolje |
|---|---|---|
| Navedi najljepši grad u Evropi | mišljenje | Navedi glavni grad evropske države |
| Navedi voće, npr. jabuku | daje odgovor | Navedi voće |
| Navedi predsjednika BiH | premalo odgovora, mijenja se | Navedi državu koja ima predsjednika i premijera |
| Navedi razlog zbog kojeg se parovi svađaju | apstraktno, nije znanje | Navedi bračni par iz historije |
| Navedi nešto što je ravno | neodređeno, odgovara bilo šta | Navedi geometrijski oblik |
| Navedi vrstu povrća (biljku čiji se plod, list ili korijen koristi kao povrće) | pretrpan tekst | Navedi povrće |
| Navedi nešto plavo | nema granice | Navedi državu koja ima plavu boju na zastavi |

## Odgovori

- Spisak mora biti što potpuniji: tačan odgovor kojeg nema na listi igraču donosi −2 dok ga VAR ne provjeri.
- Upisuj samo ono u šta si siguran. Ako nisi, provjeri ili izostavi.
- `canonical` je uobičajen naziv, do 60 znakova i bez zagrada. Jedan pojam je jedan odgovor.
- `aliases` su drugi načini pisanja: srpska i hrvatska varijanta, original ili engleski, poznata skraćenica, samo prezime ako je jasno na koga se misli, i padeži koji se jako razlikuju. Mala i velika slova, kvačice i sitne greške u kucanju igra priznaje sama.
- Isti zapis ne smije pripadati dvama odgovorima istog pitanja.

`tier` je procjena koliko bi igrača upisalo taj odgovor:

| tier | Koliko igrača | U igri |
|---|---|---|
| 1 | 8 % i više | −1 |
| 2 | 2–8 % | +1 |
| 3 | 0,5–2 % | +2 |
| 4 | manje od 0,5 % | +3 |

Samo nekoliko odgovora je 1, a većina je 3 ili 4. Kad se skupi dovoljno igrača, igra nivo računa sama.

## Kategorije

1 Geografija · 2 Historija · 3 Nauka i tehnologija · 4 Filmovi i serije · 5 Muzika · 6 Hrana i piće · 7 Priroda i životinje · 8 Sport · 9 Opća kultura · 10 Poznate ličnosti · 11 Balkan · 12 Svakodnevni život · 13 Knjige i jezik · 14 Tijelo i zdravlje · 15 Igre i internet · 16 Putovanja i saobraćaj · 17 Posao i novac · 18 Dom i porodica · 19 Moda i ljepota · 20 Umjetnost i arhitektura · 21 Mitovi i misterije · 22 Škola i djetinjstvo · 23 Ljubav i prijateljstvo · 24 Mašta i šta ako · 25 Svijet i rekordi

Svaki dan dolazi 8 pitanja iz 8 različitih kategorija. Što kategorija ima više pitanja, to češće dolazi na red.

## Izgled paketa

```json
{
  "questions": [
    {
      "prompt": "Navedi planetu ili patuljastu planetu Sunčevog sistema",
      "shortLabel": "Planete",
      "categoryId": 3,
      "answers": [
        { "canonical": "Mars", "aliases": [], "tier": 1 },
        { "canonical": "Zemlja", "aliases": ["planeta zemlja"], "tier": 1 },
        { "canonical": "Haumea", "aliases": ["haumeja"], "tier": 4 }
      ],
      "blocked": ["mjesec"]
    }
  ],
  "additions": []
}
```

- `blocked` (nije obavezno): česti pogrešni odgovori koji liče na tačan, pa ih igra ne smije priznati kao grešku u kucanju. Pišu se malim slovima, bez kvačica.
- `additions` dopunjava postojeće pitanje: `{ "id": "…", "answers": [...], "spellings": [{ "answerId": "…", "normalized": "…" }] }`. Ako ga nema, ostaje `[]`.
- Primjer iznad je skraćen. Pravo pitanje ima bar 15 odgovora.

## Ko pravi pitanja, ne igra za nagradu

Ko vidi pitanja i odgovore, mora biti isključen iz takmičenja. `supabase/takmicenje.sql` sam isključi sve naloge koji su admini u trenutku pokretanja, a ostale treba dodati u `competition.excluded`.
