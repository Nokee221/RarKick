/**
 * The eight demo questions from the Phase 3 prototype. Used by tests and by
 * `npm run db:seed-demo` to fill the test database. Not production content.
 *
 * Answer lists: "Name,Alias|Name2" per editorial tier (1 = common … 4 = very rare).
 */

import type { AnswerTier } from "@/domain/tiers";

interface Compact {
  slug: string;
  prompt: string;
  shortLabel: string;
  tiers: Record<AnswerTier, string>;
}

const COMPACT: Compact[] = [
  {
    slug: "geografija", prompt: "Navedi državu u Aziji", shortLabel: "Država u Aziji",
    tiers: {
      1: "Kina,China|Japan|Indija,India",
      2: "Tajland|Vijetnam|Iran|Irak|Turska|Indonezija|Pakistan|Južna Koreja,Koreja|Sjeverna Koreja|Saudijska Arabija|Rusija",
      3: "Mongolija|Nepal|Kazahstan|Sirija|Jordan|Filipini|Malezija|Singapur|Afganistan|Izrael|Uzbekistan|Liban|Kuvajt|Katar|Bangladeš",
      4: "Butan,Bhutan|Laos|Brunej|Kirgistan,Kirgizija|Tadžikistan|Turkmenistan|Mjanmar,Burma|Kambodža|Bahrein|Oman|Jemen|Šri Lanka|Maldivi|Istočni Timor|Tajvan",
    },
  },
  {
    slug: "nauka-tehnologija", prompt: "Navedi planetu Sunčevog sistema", shortLabel: "Planeta",
    tiers: { 1: "Mars|Zemlja|Jupiter", 2: "Saturn|Venera", 3: "Merkur|Neptun", 4: "Uran" },
  },
  {
    slug: "priroda-zivotinje", prompt: "Navedi životinju koja živi u vodi", shortLabel: "Životinja u vodi",
    tiers: {
      1: "Riba|Ajkula,Morski pas|Kit|Delfin",
      2: "Hobotnica|Rak|Kornjača|Foka|Meduza|Pastrmka|Losos",
      3: "Som|Štuka|Jegulja|Morski konjic|Sipa|Lignja|Šaran|Tuljan|Morska zvijezda|Školjka",
      4: "Aksolotl|Orka,Kit ubica|Narval|Dugong|Morska krava|Raža|Manta|Barakuda|Piranja|Vidra|Mladica",
    },
  },
  {
    slug: "muzika", prompt: "Navedi muzički instrument sa žicama", shortLabel: "Instrument sa žicama",
    tiers: {
      1: "Gitara|Violina",
      2: "Bas gitara,Bas|Harfa|Violončelo,Čelo|Klavir",
      3: "Viola|Kontrabas|Mandolina|Bendžo|Saz|Tambura,Tamburica",
      4: "Šargija|Gusle|Sitar|Buzuki|Ukulele|Citra|Lutnja|Balalajka|Lira",
    },
  },
  {
    slug: "hrana-pice", prompt: "Navedi tradicionalno jelo iz BiH", shortLabel: "Jelo iz BiH",
    tiers: {
      1: "Ćevapi,Ćevapčići,Ćevap|Burek",
      2: "Sarma|Begova čorba|Pita|Japrak|Dolma|Bosanski lonac",
      3: "Klepe|Sogan dolma|Tufahija|Hurmašice|Pilav|Grah|Sudžuk|Baklava",
      4: "Ćimbur|Tarhana|Zeljanica|Sirnica|Krompiruša,Krumpiruša|Uštipci|Kljukuša|Ćulbastija|Keške|Hadžijski ćevap",
    },
  },
  {
    slug: "filmovi-serije", prompt: "Navedi glumca koji je glumio Jamesa Bonda", shortLabel: "James Bond glumac",
    tiers: {
      1: "Sean Connery,Connery|Daniel Craig,Craig",
      2: "Roger Moore,Moore|Pierce Brosnan,Brosnan",
      3: "Timothy Dalton,Dalton",
      4: "George Lazenby,Lazenby|David Niven,Niven",
    },
  },
  {
    slug: "sport", prompt: "Navedi državu koja je osvojila Svjetsko prvenstvo u fudbalu", shortLabel: "Svjetski prvak u fudbalu",
    tiers: {
      1: "Brazil|Njemačka,Nemačka,Germany|Argentina",
      2: "Francuska|Italija",
      3: "Španija,Španjolska,Spanija",
      4: "Engleska|Urugvaj",
    },
  },
  {
    slug: "historija", prompt: "Navedi rimskog cara", shortLabel: "Rimski car",
    tiers: {
      1: "Neron|Kaligula|Avgust,August,Oktavijan",
      2: "Marko Aurelije,Marcus Aurelius|Konstantin|Trajan|Hadrijan|Dioklecijan",
      3: "Tiberije|Vespazijan|Klaudije|Komod|Karakala|Tit",
      4: "Galba|Oton|Vitelije|Nerva|Pertinaks|Elagabal,Heliogabal|Valerijan|Aurelijan|Probus|Teodosije|Julijan|Domicijan",
    },
  },
];

export interface DemoQuestion {
  slug: string;
  prompt: string;
  shortLabel: string;
  answers: Array<{ canonical: string; aliases: string[]; editorialTier: AnswerTier }>;
}

export const DEMO_QUESTIONS: DemoQuestion[] = COMPACT.map((q) => ({
  slug: q.slug,
  prompt: q.prompt,
  shortLabel: q.shortLabel,
  answers: ([1, 2, 3, 4] as AnswerTier[]).flatMap((tier) =>
    q.tiers[tier].split("|").map((entry) => {
      const [canonical, ...aliases] = entry.split(",");
      return { canonical, aliases, editorialTier: tier };
    }),
  ),
}));

/** Inputs that play the prototype's demo match to 2:0. */
export const DEMO_INPUTS = ["Japan", "Uran", "hobotnica", "sargija", "cevapi", "Lazenby", "Hrvatska", "Neron"];
