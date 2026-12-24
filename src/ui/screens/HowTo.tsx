import type { Tier } from "@/domain/config";
import { TIER_DELTAS, TIER_STYLES, VAR_STYLES, signed } from "../theme";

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
      <div className="flex max-h-full flex-col overflow-hidden rounded-t-[26px] border-t border-line bg-surface">
        {/* Only the text scrolls; the button stays at the bottom. */}
        <div className="flex min-h-0 flex-col gap-3.5 overflow-y-auto overscroll-contain px-[22px] pt-[26px] pb-4">
          <div
            className="h-1 w-10 self-center rounded-sm bg-line"
            aria-hidden="true"
          />
          <h2
            id="howto-title"
            className="m-0 font-display text-[32px] font-bold tracking-[1px]"
          >
            {rush ? "PUT DO VRHA" : "KAKO SE IGRA"}
          </h2>
          {rush ? <RushRules /> : <DailyRules answerSeconds={answerSeconds} />}
        </div>
        <div className="flex-none border-t border-line px-[22px] pt-3 pb-6">
          <button
            type="button"
            onClick={onClose}
            autoFocus
            className="h-14 w-full rounded-2xl bg-accent text-[17px] font-bold text-bg"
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
      <p className="m-0 text-[15px] leading-[1.55] text-[#C7D3CB]">
        Osam pitanja, jedan pokušaj i {answerSeconds} sekundi po pitanju.
        Bodove ne donosi samo tačan odgovor, nego i koliko je rijedak među
        ostalim igračima. Što rjeđi odgovor, to bolji potez:
      </p>
      <div className="flex flex-col gap-2">
        {ORDER.map((t) => {
          const s = TIER_STYLES[t];
          const d = TIER_DELTAS[t];
          return (
            <div key={t} className="flex items-center gap-2.5">
              <span
                className="w-28 rounded-full px-2.5 py-[5px] text-center text-[11px] font-bold tracking-[0.5px] uppercase"
                style={{ background: s.bg, color: s.fg }}
              >
                {s.move}
              </span>
              <span
                className="w-8 font-display text-[21px] font-bold"
                style={{ color: d > 0 ? "#3FBF6E" : "#FF8A80" }}
              >
                {signed(d)}
              </span>
              <span className="flex min-w-0 flex-col text-sm leading-tight text-[#C7D3CB]">
                <span className="font-semibold">
                  {t === 0 ? "Netačno" : `${s.label} odgovor`}
                </span>
                <span className="text-xs text-text-3">
                  {t === 0
                    ? "ili neprepoznato, ili isteklo vrijeme"
                    : s.hint}
                </span>
              </span>
            </div>
          );
        })}
      </div>
      <p className="m-0 text-[15px] leading-[1.55] text-[#C7D3CB]">
        Kad lopta stigne do protivničkog gola, pada gol i lopta se vraća na
        centar. Pobjeda donosi 3 boda, remi 1.
      </p>
      <div className="flex items-start gap-2.5">
        <span
          className="mt-0.5 w-28 flex-none rounded-full px-2.5 py-[5px] text-center text-[11px] font-bold tracking-[0.5px]"
          style={{
            background: VAR_STYLES.pending.bg,
            color: VAR_STYLES.pending.fg,
          }}
        >
          VAR
        </span>
        <p className="m-0 text-sm leading-[1.5] text-[#C7D3CB]">
          Odgovor koji ne prepoznamo, npr. drugačije napisan, ide na VAR
          provjeru i dok čeka računa se kao Kiks −2. Ako je tačan, priznaje
          se i rezultat se sam ispravi. Odluka stiže obično za sat
          vremena, najkasnije do kraja dana.
        </p>
      </div>
    </>
  );
}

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
            <span className="text-sm leading-normal text-[#C7D3CB]">{text}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}
