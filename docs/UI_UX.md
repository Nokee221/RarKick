# Daily Football Quiz – UI/UX (Faza 3)

Status: **zaključeno** · Datum: 2026-12-11 · Prototip: https://claude.ai/artifact/QRVZ9fa9199g26Kx9auBcJ

## Odluke

| Tema | Odluka |
|---|---|
| Platforma | Prvo mobitel (390 px). Desktop (≥ 1024 px): igra u centriranoj koloni od 540 px s okvirom i sjenom, na tamnoj pozadini s blagim linijama terena. Gornja traka: logo lijevo, Danas i Tabela u sredini (tokom utakmice natpis „UTAKMICA U TOKU"), klub igrača desno. Donja mobilna navigacija se na desktopu ne prikazuje. Bez bočnih panela (odluka: samo kolona). |
| Teren | Teren pogledan odozgo (200 px na mobitelu, 240 px na desktopu) iznad pitanja. Po 6 igrača u bojama klubova (protivnik u bijelom ako su boje iste). Lopta ima 7 pozicija od −3 do +3. Cijela ekipa se pomjera s loptom, a ekipa koja je osvojila loptu šalje najbližeg igrača na nju. Nakon gola slijedi natpis i početni udarac s centra. |
| Nakon odgovora | Prikaz prepoznatog odgovora i nivoa, animacija lopte (0,8 s), eventualno „GOL!". Zatim dugme „Sljedeće pitanje", a **tajmer kreće tek na klik**. |
| Navigacija | Plutajuća donja traka (Danas i Tabela), aktivna stavka popunjena zelenom. Sakrivena tokom utakmice. |
| „Kako se igra" | Automatski prije prve utakmice, kasnije preko ikone „?" |
| Tipografija | Inter (sav tekst) + Saira Condensed (rezultat, nazivi klubova, naslovi, „GOL!") |
| Tema | Tamna, „stadion noću" (vidi ispod) |
| Boje grbova | Crvena #C8322B, Bordo #7A1E35, Narandžasta #E06A1B, Zlatna #D9A100, Nebeska #3A8FD1, Plava #1F4E9C, Ljubičasta #6B3FA0, Antracit #2B2F33 |

## Vizuelni smjer: „stadion noću" (tamna tema)

Odluka: premium tamna tema umjesto svijetle. Minimalizam ostaje, a premium utisak dolaze od detalja: semafor kao TV grafika, pokošene pruge na terenu, zlatni akcenti i mekane sjene.

| Token | Vrijednost | Upotreba |
|---|---|---|
| `bg` | #0D1A12 | Pozadina aplikacije |
| `surface` | #16271C | Kartice, polja za unos, donji panel |
| `border` | #2C4634 | Obrub kartica i polja |
| `divider` | #22372A | Linije između redova |
| `track` | #24392B | Prazna traka tajmera i napretka |
| `text` | #FFFFFF | Glavni tekst |
| `text-2` | #C7D3CB / #A9C2B1 | Sporedni tekst |
| `text-3` | #8FB59B / #6E8A77 | Natpisi i oznake |
| `accent` | #3FBF6E | Glavna dugmad (tekst #0D1A12), tajmer, pozitivan pomak |
| `gold` | #E7C873 | Samo za vrijednost: obrub grba, gol, 1. mjesto, moja pozicija, sitni natpisi iznad naslova |
| `danger` | #FF8A80 / #FF9C94 | Negativan pomak, greške, gol protivnika |
| `field` | pruge #1E7A44 / #1A6D3C | Teren (kod: `repeating-linear-gradient`) |

Paleta iz briefa (#176B3A, #258A4D, #E8F3E9, #17251C) ostaje osnova: tamni tonovi su izvedeni iz #17251C, a zelene iz #258A4D.

Stil:
- natpisi iznad naslova velikim slovima, 11–12 px, razmak slova 1,5–3 px
- veliki brojevi i nazivi klubova u Saira Condensed
- radijusi: dugmad 16 px, kartice 18–22 px
- sjena samo ispod terena i glavnih kartica

## Boje nivoa rijetkosti (tamna tema)

Na oznaci piše **naziv poteza** iz fudbalskog žargona, a nivo rijetkosti stoji sitnije pored. Odluka: žargon umjesto imena stvarnih igrača, zbog prava na ime i lik.

| Nivo | Naziv poteza | Pomak | Pozadina oznake | Tekst | Kvadrat za dijeljenje |
|---|---|---|---|---|---|
| Vrlo rijedak | Joga bonito | +3 | rgba(155,120,220,.20) | #C9B4F2 | #8B5FD0 / 🟪 |
| Rijedak | Kroz noge | +2 | rgba(58,143,209,.20) | #9CCBF2 | #3A8FD1 / 🟦 |
| Srednji | Pas u noge | +1 | rgba(63,191,110,.18) | #8FE0AB | #3FBF6E / 🟩 |
| Čest | Pročitao te | −1 | rgba(255,255,255,.08) | #C7D3CB | #4A5E51 / ⬜ |
| Netačno | Kiks | −2 | rgba(229,83,75,.20) | #FF9C94 | #E5534B / 🟥 |

## Ekrani

1. **Prijava:** naslov, kratko objašnjenje u 3 koraka, dugme „Nastavi s Google računom".
2. **Osnuj klub:** pregled grba uživo, naziv kluba, ime na tabeli (unaprijed popunjeno), oblik grba i 8 boja.
3. **Danas:** datum, kartica „Tvoj klub vs dnevni protivnik" i dugme Igraj. Ako je utakmica odigrana: rezultat, ishod i odbrojavanje do sljedeće utakmice. Ispod je mini kartica sezone.
4. **Kako se igra:** donji panel s pravilima i legendom nivoa.
5. **Utakmica:** semafor, traka napretka od 8 pitanja (boja po nivou), teren, kategorija i broj pitanja, tajmer, pitanje, unos i otkrivanje odgovora.
6. **Rezultat:** konačni rezultat i ishod, svih 8 odgovora s nivoom i pomakom, dugme „Prijavi" kod netačnih odgovora, dijeljenje bez spojlera, dugme za tabelu i odbrojavanje.
7. **Tabela:** tabovi Mjesečno i Ukupno, istaknuta kartica s mojom pozicijom, top lista, „· · ·" i moj red s igračima iznad i ispod.

## Napomene za razvoj

- Pitanja i odgovori u prototipu su demo podaci za testiranje.
- Oblici grbova u prototipu su privremeni i zamijenit će ih ComfyUI set.
- Tekst za dijeljenje koristi emoji kvadrate. Prototip ih prikazuje kao obojene kvadrate.
