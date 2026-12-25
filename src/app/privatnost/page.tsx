import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Privatnost · Dnevni derbi" };

/** Privacy policy, linked from the sign-in screen and required by Google sign-in. */
export default function PrivacyPage() {
  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-5 px-6 py-10 text-text-2 leading-relaxed">
      <Link href="/" className="text-sm font-semibold text-text-3 hover:text-white">
        ← Igra
      </Link>
      <h1 className="m-0 font-display text-4xl font-bold text-white">Privatnost</h1>
      <p className="m-0">Dnevni derbi je besplatna kviz igra. Ovdje piše koje podatke čuvamo i zašto.</p>

      <h2 className="m-0 text-lg font-semibold text-white">Šta čuvamo</h2>
      <ul className="m-0 flex flex-col gap-1.5 pl-5">
        <li>Kad se prijaviš preko Googlea, dobijamo tvoje ime, email adresu i Google oznaku naloga. Koristimo ih da te prepoznamo pri sljedećoj prijavi, a email i da ti se javimo ako osvojiš nagradu.</li>
        <li>Naziv kluba, grb i ime koje sam izabereš za tabelu.</li>
        <li>Tvoje odgovore i rezultate utakmica.</li>
        <li>Ako uključiš podsjetnik, adresu za obavještenja koju tvoj preglednik napravi za ovu igru. Isključiš ga jednim klikom, a adresa se tada briše.</li>
      </ul>

      <h2 className="m-0 text-lg font-semibold text-white">Šta drugi vide</h2>
      <p className="m-0">Na tabeli se vide samo naziv kluba, grb i ime koje si izabrao. Email adresa se nigdje ne prikazuje.</p>

      <h2 className="m-0 text-lg font-semibold text-white">Za šta koristimo odgovore</h2>
      <p className="m-0">
        Odgovori svih igrača, bez imena, služe da izračunamo koliko je koji odgovor rijedak. Neprepoznate odgovore provjerava AI (Anthropic Claude) i to vidi
        samo tekst odgovora, bez podataka o igraču.
      </p>

      <h2 className="m-0 text-lg font-semibold text-white">Šta ne radimo</h2>
      <p className="m-0">Ne prodajemo i ne dijelimo podatke, nema reklama ni praćenja za reklame. Koristimo samo kolačiće potrebne za prijavu.</p>

      <h2 className="m-0 text-lg font-semibold text-white">Gdje su podaci</h2>
      <p className="m-0">Podaci su u bazi kod usluge Supabase, a stranica radi na usluzi Vercel.</p>

      <h2 className="m-0 text-lg font-semibold text-white">Kontakt i brisanje podataka</h2>
      <p className="m-0">
        Za pitanja, prijavu greške ili brisanje naloga piši na{" "}
        <a href="mailto:fwave.info@gmail.com" className="font-semibold break-words text-white underline">
          fwave.info@gmail.com
        </a>{" "}
        ili na Instagram{" "}
        <a href="https://www.instagram.com/fourth_wave_official/" target="_blank" rel="noopener noreferrer" className="font-semibold break-words text-white underline">
          @fourth_wave_official
        </a>
        . Ako tražiš brisanje, navedi naziv kluba. Nalog i sve podatke obrisat ćemo u roku od 30 dana.
      </p>
    </main>
  );
}
