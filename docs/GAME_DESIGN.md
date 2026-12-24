# Daily Football Quiz – Game Design (Faza 1)

Status: **zaključeno** · Datum: 2026-12-11

Osnovni test za svaku funkcionalnost:
> „Da li ova funkcionalnost poboljšava osnovno iskustvo dnevne utakmice ili leaderboarda?"

---

## 1. Osnovni ciklus

Otvori igru → prijava (Google) → današnja utakmica → 8 pitanja (~3–4 min) → rezultat i bodovi → tabela → izlaz.

- Jedna utakmica dnevno po korisniku.
- Novi dan počinje u 00:00 po zoni **Europe/Sarajevo**.
- Propuštena utakmica se ne može naknadno odigrati.
- Svi igrači istog jezika dobijaju isti set od 8 pitanja tog dana.
- Jezik: bosanski/hrvatski/srpski (`locale = "bs"`). Arhitektura je spremna za druge jezike, ali ih MVP ne implementira.

## 2. Pitanja

- Pitanja su otvorenog tipa: igrač sam upisuje odgovor.
- **Svako pitanje mora imati konačnu listu tačnih odgovora** (orijentaciono 5–300).
  - Loše: „Navedi poznatog glumca".
  - Dobro: „Navedi glumca koji je glumio Jamesa Bonda".
- Kategorije: geografija, historija, nauka i tehnologija, filmovi i serije, muzika, hrana i piće, priroda i životinje, sport, opća kultura, poznate ličnosti.
- Svaki tačan odgovor ima kanonski naziv, listu sinonima (npr. Beč / Vienna / Wien / Беч) i urednički nivo rijetkosti.
- **Pitanja pravi AI, unaprijed**, u razgovoru s Claudeom, bez troška API kredita (odluka 23.12.2026.; ranije ih je pravio noćni posao). Za svako pitanje nastaju tekst, što potpunija lista tačnih odgovora, sinonimi i početni nivoi. Vlasnik pregleda pitanja prije upisa u bazu.
- Admin **nije obavezan** odobravati svako pitanje. Može pregledati zalihu, ispraviti je ili izbaciti pitanje prije nego što dođe na red.
- AI nikad ne radi tokom utakmice. Pitanje i lista odgovora za dan su gotovi prije ponoći.
- Pitanje se može ponoviti najranije nakon **60 dana** (podesivo). Izuzetak: ako za neki dan nema dovoljno takvih pitanja, uzimaju se ona koja najduže nisu korištena, da dan ne ostane prazan.

## 3. Validacija odgovora

- Normalizacija: mala slova, uklanjanje dijakritika, ćirilica u latinicu, uklanjanje viška razmaka i interpunkcije.
- Upoređivanje sa kanonskim nazivom i sinonimima, uz toleranciju na sitne greške u kucanju (prag se definiše u Fazi 2).
- **Jedan pokušaj po pitanju.** Neprepoznat odgovor se u tom trenutku računa kao netačan, a zatim ide na AI presudu (vidi 10). Ako AI prihvati odgovor, rezultat se ispravlja.
- Nema automatskog dopunjavanja (autocomplete), jer bi otkrilo odgovore.
- Validacija i bodovanje rade isključivo na backendu. Nijedan LLM ne učestvuje u realnom vremenu: tokom utakmice odlučuje samo lista.

**Zabranjeni zapisi (odluka iz Faze 4):** stvarna, ali netačna riječ koja se od tačnog odgovora razlikuje za slovo („malina" kraj „Maslina", „Kupa" kraj „Krupa") ne prolazi kao greška u kucanju kad je jednom proglašena netačnom (VAR, admin, ili provjera pitanja koja takve riječi traži unaprijed). Tačan zapis odgovora uvijek ima prednost. Zabrana važi od sljedećeg dana, da pravilo bude isto za sve igrače tog dana. Greške u kucanju i padežni oblici tačnog odgovora se ne zabranjuju.

**Bez prijedloga „Jeste li mislili…?“ (odluka iz Faze 4):** igra ne nudi odgovore ni dok igrač kuca ni poslije slanja. Prijedlozi bi otkrivali listu, a izbor između ponuđenih odgovora nagrađivao bi biranje rjeđeg umjesto znanja. Greške u kucanju pokrivaju tolerancija, VAR (dio 10) i sinonimi iz provjere pitanja.

## 4. Rijetkost odgovora (4 nivoa)

| Nivo | Udio igrača sa tim odgovorom | Pomak lopte |
|---|---|---|
| 🟣 Vrlo rijedak | < 0,5 % ili niko do sada | **+3** |
| 🔵 Rijedak | 0,5–2 % | **+2** |
| 🟢 Srednji | 2–8 % | **+1** |
| ⚪ Čest | ≥ 8 % | **−1** |
| ❌ Netačno / neprepoznato / isteklo vrijeme | – | **−2** |

Izvor nivoa:
1. Svaki tačan odgovor dobija **urednički početni nivo** (LLM predlaže, admin potvrđuje).
2. Kad pitanje skupi dovoljno istorijskih odgovora (početno **≥ 200**, podesivo), nivo se računa iz stvarne statistike.
3. U 00:00 nivoi se **zamrzavaju u dnevni snapshot**. Današnji odgovori ne mijenjaju današnje nivoe, nego se koriste pri sljedećem pojavljivanju pitanja.

Pragovi procenata, pomaci i udaljenost gola su **konfiguracija**, ne vrijednosti fiksirane u kodu.

### Kalibracija prije lansiranja (odluka iz Faze 4, kasnije OTKAZANA)

> **Otkazano (Faza 4):** anketa se ne pravi. Nivoi na startu dolaze iz AI procjene uz pitanje, a stvarna statistika ih zamjenjuje po pravilu iz dijela 4, kad pitanje skupi dovoljno odgovora iz utakmica. Prag `stats_min_answers` ostaje 200 dok se ne odluči drugačije. Prijedlog ispod ostaje samo kao zapis.

Urednička procjena je samo pretpostavka, a pitanje se ponavlja tek nakon 60 dana. Zato bi uz malo igrača većina pitanja prvih mjeseci radila bez prave statistike. Da nivoi od prvog dana dolaze od stvarnih ljudi iz regije:

- Prije lansiranja **30–50 ljudi** (prijatelji, porodica, grupa na društvenim mrežama) odgovara na odobrena pitanja u posebnom **načinu ankete**: bez bodova, bez tajmera i bez prikaza nivoa.
- Njihovi odgovori ulaze u istu statistiku kao odgovori iz utakmica.
- Prag za prelazak na statistiku spušta se sa 200 na **oko 50 odgovora** (podesivo).
- Odgovori iz ankete koje sistem ne prepozna idu na istu AI presudu kao u igri (vidi 10). Tako lista odgovora postaje potpunija prije prve prave utakmice.

## 5. Mehanika utakmice

- Teren ima pozicije od −3 (tvoj gol) do +3 (protivnički gol). Lopta kreće sa centra (0).
- **Na kretanje lopte utiče samo igračev odgovor.** AI ne odgovara na pitanja.
- AI protivnik je samo ime i grb, a predstavlja ga stalni „pritisak" ugrađen u tabelu pomaka (Čest −1, Netačno −2).
- `pozicija += pomak(nivo)`
  - pozicija ≥ +3 → **gol za igrača**, lopta se vraća na 0
  - pozicija ≤ −3 → **gol za protivnika**, lopta se vraća na 0
  - višak pomaka nakon gola se ne prenosi
- Pozicija lopte prenosi se iz pitanja u pitanje.
- Nakon 8. pitanja rezultat je konačan.

Simulacija (200.000 utakmica, pretpostavljeni profili igrača; netačan odgovor −2, odluka iz Faze 3):

| Igrač | Golova po utakmici | Pobjeda | Neriješeno | Poraz |
|---|---|---|---|---|
| Slab | 1,5 | 12 % | 25 % | 63 % |
| Prosječan | 1,6 | 57 % | 27 % | 16 % |
| Dobar | 2,5 | 93 % | 6 % | 1 % |

Ove brojeve treba ponovo provjeriti kad budemo imali stvarne podatke.

## 6. Tok jedne utakmice

1. Početni ekran prikazuje „Tvoj klub vs [dnevni AI klub]" i dugme **Igraj**.
2. Server kreira utakmicu (0:0, lopta na 0). Od tada se utakmica računa kao započeta.
3. Za svako od 8 pitanja:
   1. Server šalje pitanje (kategorija i tekst). Tajmer od **20 s** mjeri server (odluka iz Faze 4: skraćeno s 25 s da guglanje tokom pitanja bude teže).
   2. Igrač upisuje jedan odgovor.
   3. Prikazuje se prepoznati odgovor i njegov nivo, npr. „Butan 🟣 Vrlo rijedak".
   4. Lopta se animirano pomjeri i eventualno pada gol.
4. Kraj: konačan rezultat, osvojeni bodovi, nova pozicija na tabeli, dugmad „Prijavi odbijeni odgovor" i „Podijeli rezultat", te odbrojavanje do sljedeće utakmice.

Rubni slučajevi:
- Refresh ili zatvaranje aplikacije: utakmica se nastavlja tamo gdje je stala, a tajmer na serveru teče dalje. Propuštena pitanja računaju se kao isteklo vrijeme.
- Ponoć usred utakmice: važe pravila dana u kojem je utakmica započeta, a može se dovršiti do 00:15. Poslije toga preostala pitanja su isteklo vrijeme.
- Pitanje se ne šalje klijentu prije nego što dođe na red.

## 7. Bodovanje i leaderboard

- Pobjeda 3, neriješeno 1, poraz 0.
- Dva taba:
  - **Mjesečna sezona** (glavni): reset 1. u mjesecu u 00:00 Europe/Sarajevo. Prošle sezone se čuvaju.
    Boduje se **zbir svih utakmica** u mjesecu (odluka iz Faze 4). Kao u pravoj ligi, ko propusti dan, propušta kolo. Pravilo je jednostavno i nagrađuje redovnost.
  - **Ukupno**.
- Kolone: pozicija, klub (grb, naziv i ime na tabeli), odigrano, pobjede, neriješeno, porazi, gol-razlika, bodovi.
- Redoslijed: bodovi → gol-razlika → dati golovi → broj pobjeda → **brzina** (odluka iz Faze 4). Potpuno izjednačeni **dijele poziciju** (1, 2, 3, 3, 5).
- **Brzina** je prosječno vrijeme odgovora po pitanju u tom periodu. Isteklo vrijeme i zakašnjeli odgovori računaju se kao puno vrijeme za odgovor (20 s). Prosjek po pitanju znači da broj odigranih utakmica ne utiče na brzinu.
- Brzina nikad ne mijenja utakmicu (loptu, golove ni bodove). Služi samo da razdvoji igrače koji su izjednačeni u svemu ostalom.
- Prikaz: top 50, a ispod liste igračev red i nekoliko igrača iznad i ispod njega.
- Pozicija igrača je uvijek istaknuta, čak i kad nije među najboljima.

## 8. Klub

- Naziv kluba: 3–24 znaka, jedinstven, filter za psovke.
- **Ime na tabeli:** unaprijed popunjeno iz Google naloga („Amar H."), igrač ga može promijeniti (2–20 znakova, filter za psovke). Profilna slika se ne koristi.
- **Grb:** jednobojna ComfyUI silueta koju aplikacija boji. Igrač bira grb i jednu od 8 boja.
  - Uslov za lansiranje: najmanje ~40 odobrenih grbova (40 × 8 = 320 kombinacija).
- Dnevni AI protivnik dobija ime, grb i boju iz istog skupa.

## 9. Prijava

- **Samo Google** (Supabase Auth). Kod je pisan tako da se drugi načini prijave mogu dodati kasnije.

## 10. Neprepoznati odgovori: AI presuda i ispravka (odluka iz Faze 4)

Cilj je da nijedan tačan odgovor ne ostane odbijen samo zato što ga nema na listi, i da isti odgovor uvijek dobije istu odluku.

1. Svaki odgovor koji lista ne prepozna skuplja se po pitanju i normalizovanom tekstu, uz brojač koliko ga je igrača upisalo.
2. Otprilike jednom na sat AI presuđuje nove sporne odgovore, uz dnevnu granicu troška od 0,20 $. Svaki **jedinstveni** odgovor presuđuje se **jednom**, a presuda važi za sve koji su ga upisali, i ranije i kasnije.
3. Moguće presude:
   - **sinonim** postojećeg odgovora, pa dobija njegov nivo;
   - **novi tačan odgovor** s nivoom;
   - **netačno**;
   - **nisam siguran**, pa ide adminu.
4. Prihvaćen odgovor se odmah dodaje na listu. Igrači koji ga upisuju poslije toga dobijaju ga odmah.
5. **Ispravka:** utakmice svih koji su taj odgovor upisali ranije istog dana ponovo se izračunaju iz njihovih odgovora (lopta, golovi, ishod, bodovi). Igrač na ekranu „Danas" vidi da je rezultat ispravljen.
6. Ispravke se rade dok se dan ne zatvori (dnevni job nakon ponoći). Poslije toga prihvaćen odgovor samo ostaje na listi za sljedeća pojavljivanja.
7. Svaka presuda se čuva (ko ili šta je odlučilo i kada), pa admin može promijeniti odluku. I tada vrijedi ista ispravka za sve.

**VAR (odluka iz Faze 4):** neprepoznat upisan odgovor igrač vidi kao „VAR provjera". Do presude se računa kao Kiks (**privremeno −2**, lopta se pomjera kao inače); razmatrana opcija „lopta stoji do presude" je odbijena, jer bi rezultat češće padao nadole poslije meča, upisana besmislica bi privremeno bila bolja od isteklog vremena, a neriješeni odgovori na kraju dana bi trajno vrijedili 0. Isteklo vrijeme i prazan odgovor ne idu na VAR. Status po odgovoru: na provjeri, priznato, nije priznato, ili bez promjene ako se dan zatvorio prije prihvatanja. Dok ima odgovora na provjeri, ekrani pišu da je rezultat privremen.

Nivo novog tačnog odgovora (odluka): **AI procjena** koju AI daje uz presudu. Važi cijeli dan za sve igrače, pa jutarnji i večernji igrači dobijaju isto. Prava statistika ga kasnije zamijeni po uobičajenom pravilu (dio 4).

Otvoreno, odlučuje se pri izradi:
- ostaje li dugme „Prijavi" kad se svi neprepoznati odgovori ionako presuđuju sami.

## 11. „Podijeli rezultat"

```
⚽ Dnevna utakmica #42
FK Zmajevi 2:1 FK Ponoć
🟣🔵⚪❌🟢🟣⚪🔵
<link>
```

- Bez konkretnih odgovora, da nema spojlera.
- Ni igrač poslije utakmice ne vidi listu svojih odgovora (odluka 24.12.2026): svi imaju ista pitanja, pa bi se rijetki odgovori mogli prepričati drugima. Server ih zato više i ne šalje.
- Na mobitelu koristi ugrađeni meni za dijeljenje (Web Share API), a na računaru kopira tekst.

## 12. Ekrani

Igrač:
1. Prijava
2. Kreiraj klub (naziv i grb), jednokratno
3. Danas (početni ekran)
4. Utakmica (pitanje, unos, prikaz odgovora i završni rezultat)
5. Tabela (Mjesečno / Ukupno)
- Modal „Kako se igra"

Admin:
1. Pitanja i odgovori (sinonimi, nivoi, odobravanje)
2. Dnevni setovi (kalendar, 8 pitanja po danu)
3. Zaliha pitanja koju je napravio AI (pregled, ispravka, izbacivanje)
4. Presude koje AI nije siguran i istorija presuda
5. Statistika odgovora

## 13. Van MVP-a

XP i leveli, nagrade, virtualna valuta, privatne lige, prijatelji, chat, više nivoa težine, igra bez prijave, drugi jezici, push notifikacije, arhiva prošlih utakmica, bonus za brzinu unutar utakmice, niz uzastopnih dana, prijava emailom.

## 14. Odluke iz Faze 2 (detalji u [ARCHITECTURE.md](ARCHITECTURE.md))

- Logika igre je u TypeScriptu (`src/domain/`), a ne u bazi.
- Tolerancija na greške u kucanju je umjerena: 0 / 1 / 2 greške zavisno od dužine odgovora.
- Ako za dan nema objavljenog seta, sistem sam bira 8 pitanja (automatska rezerva).
- Postoji samo uloga `admin`.
- Grbovi su jednobojni, a igrač bira boju.
