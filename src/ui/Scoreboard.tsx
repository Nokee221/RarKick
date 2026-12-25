import { Crest } from "./parts";
import { shortClub } from "./theme";

interface Side {
  name: string;
  crestId: number | null;
  color: number;
}

/** The stadium scoreboard: an LED panel on two posts, standing above the pitch. */
export function Scoreboard({ home, away, score }: { home: Side; away: Side; score: [number, number] }) {
  return (
    <div className="relative px-1 pb-2.5">
      <span aria-hidden="true" className="scoreboard-post left-[22%]" />
      <span aria-hidden="true" className="scoreboard-post right-[22%]" />
      <div className="scoreboard relative">
        <div className="scoreboard-led grid h-[80px] grid-cols-[1fr_auto_1fr] items-center gap-1 px-1.5">
          <Club {...home} />
          <span role="img" aria-label={`Rezultat ${score[0]} : ${score[1]}`} className="flex items-center gap-2">
            <Digits n={score[0]} />
            <span aria-hidden="true" className="flex flex-col gap-3">
              <i className="scoreboard-dot" />
              <i className="scoreboard-dot" />
            </span>
            <Digits n={score[1]} />
          </span>
          <Club {...away} />
        </div>
      </div>
    </div>
  );
}

function Club({ name, crestId, color }: Side) {
  return (
    <span className="flex min-w-0 flex-col items-center gap-1.5">
      <Crest crestId={crestId} color={color} size={32} />
      <span className="max-w-full truncate font-display text-[17px] leading-none font-semibold tracking-[0.5px] uppercase">{shortClub(name)}</span>
    </span>
  );
}

/** Seven segments: top, top right, bottom right, bottom, bottom left, top left, middle. */
const LIT = ["1111110", "0110000", "1101101", "1111001", "0110011", "1011011", "1011111", "1110000", "1111111", "1111011"];
const SEGMENTS = [
  "M5 1h18l-4 4.500H9z",
  "M24 2v19.500l-2.250 2L19.500 21V6.500z",
  "M24 46V26.500l-2.250-2L19.500 27v14.500z",
  "M5 47h18l-4-4.500H9z",
  "M4 46V26.500l2.250-2L8.500 27v14.500z",
  "M4 2v19.500l2.250 2L8.500 21V6.500z",
  "M9 21.750h10l2.500 2.250-2.500 2.250H9L6.500 24z",
];

function Digits({ n }: { n: number }) {
  return (
    <span aria-hidden="true" className="flex gap-1">
      {[...String(n)].map((d, i) => (
        <svg key={i} width="31" height="54" viewBox="0 0 28 48" className="scoreboard-digit">
          {SEGMENTS.map((path, s) => (
            <path key={s} d={path} fill={LIT[Number(d)][s] === "1" ? "#FFC83D" : "#231c0c"} />
          ))}
        </svg>
      ))}
    </span>
  );
}
