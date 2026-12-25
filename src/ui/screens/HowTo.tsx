import type { Tier } from "@/domain/config";
import { TIER_DELTAS, TIER_STYLES, signed } from "../theme";

const ORDER: Tier[] = [4, 3, 2, 1, 0];

export function HowTo({
  cta,
  answerSeconds,
  rush = false,
  onClose,
}: {
  cta: string;
  answerSeconds: number;
  /** Rules of "Put do vrha" instead of the daily match. */
  rush?: boolean;
  onClose: () => void;
}) {
  return (
    <div
      className="fixed inset-0 z-20 lg:absolute flex flex-col justify-end bg-[rgba(5,12,8,0.72)]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="howto-title"
    >
      <div className="flex max-h-full flex-col overflow-hidden rounded-t-[22px] border-t border-line bg-surface">
        {/* Only the text scrolls; the button stays at the bottom. */}
        <div className="flex min-h-0 flex-col gap-3.5 overflow-y-auto overscroll-contain px-[22px] pt-[26px] pb-4">
          <div
            className="h-1 w-10 self-center rounded-sm bg-line"
            aria-hidden="true"
          />
          <h2
            id="howto-title"
            className="m-0 font-display text-[32px] leading-none font-bold"
          >
            {rush ? "Put do vrha" : "Kako se igra"}
          </h2>
          {rush ? <RushRules /> : <DailyRules answerSeconds={answerSeconds} />}
        </div>
        <div className="flex-none border-t border-line px-[22px] pt-3 pb-6">
          <button
            type="button"
            onClick={onClose}
            autoFocus
            className="h-14 w-full rounded-xl bg-accent text-[17px] font-semibold text-bg"
          >
            {cta}
          </button>
        </div>
      </div>
    </div>
  );
}

function DailyRules({ answerSeconds }: { answerSeconds: number }) {
  return (
    <>
      <p className="m-0 text-[16px] leading-normal text-text-2">
        Osam pitanja, jedan odgovor za {answerSeconds} sekundi. Što ga manje igrača napiše, to lopta ide dalje.
      </p>
      <ul className="m-0 flex list-none flex-col gap-3 p-0">
        {ORDER.map((t) => (
          <li key={t} className="flex items-center gap-4">
            <span className="w-11 flex-none text-center font-display text-[32px] leading-none font-bold" style={{ color: TIER_STYLES[t].square }}>
              {signed(TIER_DELTAS[t])}
            </span>
            <span className="flex min-w-0 flex-col leading-snug">
              <strong className="text-[16px]">{TIER_STYLES[t].move}</strong>
              <span className="text-[14px] text-text-3">{MEANING[t]}</span>
            </span>
          </li>
        ))}
      </ul>
      <p className="m-0 text-[16px] leading-normal text-text-2">Tri polja od centra je gol, pa lopta ide nazad na centar. Pobjeda nosi 3 boda, neriješeno 1.</p>
      <details className="rounded-xl border border-line px-4 py-3">
        <summary className="cursor-pointer text-[16px] font-semibold">Šta je VAR provjera?</summary>
        <p className="mt-2 mb-0 text-[15px] leading-normal text-text-2">
          Odgovor koji ne prepoznamo, npr. drugačije napisan, ide na provjeru i dok čeka računa se kao Kiks. Ako je tačan, rezultat se sam ispravi, obično za sat vremena, najkasnije do kraja dana.
        </p>
      </details>
    </>
  );
}

const MEANING: Record<Tier, string> = {
  4: "vrlo rijedak odgovor, manje od 0,5 % igrača",
  3: "rijedak odgovor, 0,5 do 2 % igrača",
  2: "srednje čest odgovor, 2 do 8 % igrača",
  1: "tačno, ali često: 8 % igrača i više",
  0: "netačno ili bez odgovora",
};

const RUSH_RULES: Array<[icon: string, title: string, text: string]> = [
  ["⚽", "Osam pitanja po utakmici", "Lopta i golovi rade kao u dnevnoj utakmici: rjeđi odgovor je nosi dalje."],
  ["🏆", "Samo pobjeda vodi dalje", "Dvije pobjede vode u višu ligu. Neriješeno ili poraz završavaju put."],
  ["⏱️", "Svaka liga je teža", "Manje vremena, manje pokušaja i skuplje greške. Prije nove lige piše šta se mijenja."],
  ["🔁", "Nema VAR-a", "Odgovor koji ne prepoznamo troši jedan pokušaj na tom pitanju. Kad pokušaja nema više, računa se kao netačan."],
  ["🚪", "Ne izlazi usred puta", "Ako osvježiš stranicu ili izađeš iz igre, put je završen. Pobjede do tada ostaju za rekord."],
];

function RushRules() {
  return (
    <ul className="m-0 flex list-none flex-col gap-4 p-0">
      {RUSH_RULES.map(([icon, title, text]) => (
        <li key={title} className="flex items-start gap-3">
          <span aria-hidden="true" className="w-7 flex-none text-center text-[20px] leading-6">
            {icon}
          </span>
          <span className="flex min-w-0 flex-col gap-0.5">
            <span className="text-[15px] font-semibold">{title}</span>
            <span className="text-sm leading-normal text-[var(--color-text-2)]">{text}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}
