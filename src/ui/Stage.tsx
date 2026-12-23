/**
 * The ground of each league in "Put do vrha", from a meadow with sheep (1) to
 * the top of the world (10). Only the surroundings are drawn here; grass, lines,
 * goals and light come from the `.stage-N` rules in globals.css.
 */

/** Rows of heads in a stand: x from–to, y of each row. */
function Crowd({ x0, x1, rows, step = 5, r = 1.7, colors, lively = false }: { x0: number; x1: number; rows: number[]; step?: number; r?: number; colors: string[]; lively?: boolean }) {
  return (
    <>
      {rows.map((y, row) => (
        <g key={y} className={lively ? "crowd-jump" : undefined} style={{ animationDelay: `${row * -0.23}s` }}>
          {Array.from({ length: Math.floor((x1 - x0) / step) }, (_, i) => (
            <circle key={i} cx={x0 + i * step + (row % 2) * (step / 2)} cy={y} r={r} fill={colors[(i * 7 + row * 3) % colors.length]} />
          ))}
        </g>
      ))}
    </>
  );
}

const FOLK = ["#e8c39e", "#d9a679", "#c8322b", "#f0f0f0", "#1f4e9c", "#e0b040"];
const FANS = ["#dfe8ff", "#e7c873", "#8fb6a0", "#c8322b", "#ffffff", "#3a8fd1"];

function Tree({ x, y, s = 1, color = "#3f7a3a" }: { x: number; y: number; s?: number; color?: string }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <rect x="-1.2" y="-6" width="2.4" height="6" fill="#6b4a2c" />
      <circle cy="-10" r="6" fill={color} />
      <circle cx="-4" cy="-7" r="4" fill={color} />
      <circle cx="4" cy="-7" r="4" fill={color} />
    </g>
  );
}

function House({ x, y, s = 1, wall = "#efe3cb" }: { x: number; y: number; s?: number; wall?: string }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <rect x="-8" y="-10" width="16" height="10" fill={wall} />
      <path d="M-10 -10 L0 -18 L10 -10 Z" fill="#a8432e" />
      <rect x="-5" y="-7" width="3.5" height="3.5" fill="#5b7f95" />
      <rect x="1.5" y="-6.5" width="3.5" height="6.5" fill="#6b4a2c" />
      <rect x="4" y="-17" width="2.4" height="5" fill="#8a5b46" />
    </g>
  );
}

function Sheep({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <path d="M-3 0 V-3 M3 0 V-3" stroke="#3a332c" strokeWidth="1.2" />
      <ellipse cy="-5" rx="5.5" ry="3.6" fill="#f7f3ea" />
      <circle cx="6" cy="-6.5" r="2" fill="#3a332c" />
    </g>
  );
}

function Mast({ x, h = 40, glow = "#fff4cf" }: { x: number; h?: number; glow?: string }) {
  return (
    <g>
      <circle cx={x} cy={54 - h} r="17" fill={glow} opacity="0.22" />
      <rect x={x - 1} y={54 - h} width="2" height={h} fill="#5c6b66" />
      <rect x={x - 7} y={50 - h} width="14" height="6" rx="1" fill={glow} />
    </g>
  );
}

/** Deterministic scatter, so server and browser draw the same picture. */
const scatter = (n: number, w: number, h: number) => Array.from({ length: n }, (_, i) => ({ x: (i * 97 + 31) % w, y: (i * 53 + 7) % h, d: ((i * 37) % 30) / 10 }));

function Drawing({ stage }: { stage: number }) {
  switch (stage) {
    case 1:
      return (
        <>
          <circle cx="306" cy="11" r="7" fill="#fff3b0" />
          <path d="M0 34 Q60 12 130 30 T260 26 T360 32 V54 H0 Z" fill="#86b46a" />
          <path d="M0 42 Q90 26 190 40 T360 38 V54 H0 Z" fill="#6a9d50" />
          <House x={62} y={41} />
          <House x={246} y={38} s={0.8} wall="#dfe6e0" />
          <Tree x={26} y={44} />
          <Tree x={96} y={42} s={0.8} color="#4d8a42" />
          <Tree x={284} y={43} s={1.1} />
          <Tree x={340} y={42} color="#5a9148" />
          <path d="M150 46 a8 8 0 0 1 16 0 Z" fill="#d9b24c" />
          <Sheep x={188} y={47} />
          <Sheep x={208} y={45} />
          <Sheep x={128} y={48} />
          {/* Fence instead of boards */}
          <path d="M0 47 H360 M0 51 H360" stroke="#8a6a45" strokeWidth="1.4" />
          <path d={Array.from({ length: 19 }, (_, i) => `M${i * 20} 43 V54`).join(" ")} stroke="#75573a" strokeWidth="2" />
        </>
      );
    case 2:
      return (
        <>
          <path d="M0 30 Q90 16 180 28 T360 24 V54 H0 Z" fill="#6f9966" />
          <House x={34} y={36} s={0.9} />
          <House x={326} y={36} s={0.9} wall="#e7d3b0" />
          <Tree x={70} y={38} />
          <Tree x={292} y={38} s={0.9} />
          <rect x="112" y="16" width="136" height="3" fill="#8b9691" />
          <path d="M116 19 V42 M244 19 V42" stroke="#6d7773" strokeWidth="2" />
          <rect x="112" y="34" width="136" height="8" fill="#9a7a50" />
          <Crowd x0={118} x1={246} rows={[31]} step={9} r={2.4} colors={FOLK} />
          <Crowd x0={8} x1={104} rows={[41]} step={17} r={2.4} colors={FOLK} />
          <Crowd x0={262} x1={356} rows={[41]} step={15} r={2.4} colors={FOLK} />
        </>
      );
    case 3:
      return (
        <>
          <path d="M0 24 Q90 10 180 20 T360 18 V54 H0 Z" fill="#5d8a63" />
          <Tree x={16} y={38} s={1.1} />
          <Tree x={346} y={38} s={1.1} />
          <path d="M44 42 V20 H316 V42 Z" fill="#7d8a86" />
          <path d="M38 12 H322 L316 17 H44 Z" fill="#a8432e" />
          <path d="M60 17 V42 M180 17 V42 M300 17 V42" stroke="#59625f" strokeWidth="1.6" />
          <Crowd x0={50} x1={314} rows={[24, 30, 36]} step={7} r={2} colors={FOLK} />
        </>
      );
    case 4:
      return (
        <>
          <circle cx="180" cy="32" r="15" fill="#ffd27a" opacity="0.75" />
          <path d="M0 42 V22 L22 16 H338 L360 22 V42 Z" fill="#3a3b46" />
          <Crowd x0={6} x1={356} rows={[22, 27, 32, 37]} step={6} r={1.8} colors={FOLK} />
          <Mast x={24} />
          <Mast x={336} />
        </>
      );
    case 5:
      return (
        <>
          <path d="M0 42 V12 H360 V42 Z" fill="#17251e" />
          <Crowd x0={2} x1={360} rows={[15, 20, 25, 30, 35]} step={5} r={1.5} colors={["#8fa39a", "#66796f", "#e7c873", "#b8c7c0", "#52645b"]} />
          <Mast x={20} h={46} />
          <Mast x={340} h={46} />
        </>
      );
    case 6:
      return (
        <>
          <path d="M0 42 V6 H360 V42 Z" fill="#142a22" />
          <Crowd x0={2} x1={360} rows={[9, 14, 19, 24, 29, 34]} step={5} r={1.6} colors={FANS} lively />
          <path d="M0 21.5 H360" stroke="#3fbf6e" strokeWidth="1.6" opacity="0.8" />
          {[20, 120, 240, 340].map((x) => (
            <Mast key={x} x={x} h={50} />
          ))}
        </>
      );
    case 7:
      return (
        <>
          {scatter(22, 360, 10).map((s, i) => (
            <circle key={i} cx={s.x} cy={s.y} r="0.7" fill="#fff" />
          ))}
          <path d="M0 42 V10 Q180 -4 360 10 V42 Z" fill="#101c46" />
          <Crowd x0={2} x1={360} rows={[12, 17, 22, 27, 32, 37]} step={4.6} r={1.6} colors={["#cfdcff", "#6f8fe8", "#ffffff", "#e7c873", "#3f5fc4"]} lively />
          {scatter(16, 360, 26).map((s, i) => (
            <circle key={`f${i}`} className="camera-flash" cx={s.x} cy={11 + s.y} r="2.4" fill="#fff" style={{ animationDelay: `${s.d}s` }} />
          ))}
          <path d="M0 10 Q180 -4 360 10" stroke="#9db7ff" strokeWidth="2.5" fill="none" />
        </>
      );
    case 8:
      return (
        <>
          <path d="M0 42 V8 Q180 -6 360 8 V42 Z" fill="#1c1040" />
          <Crowd x0={2} x1={360} rows={[10, 15, 20, 25, 30, 35]} step={4.5} r={1.6} colors={["#e9e4ff", "#9a7bff", "#ffffff", "#5b3fc4", "#c9d3e6"]} lively />
          {/* A banner of stars across the stand */}
          <rect x="92" y="13" width="176" height="17" rx="2" fill="#f4f2ff" />
          {Array.from({ length: 9 }, (_, i) => (
            <path key={i} transform={`translate(${104 + i * 19} 21.5)`} d="M0 -6 L1.8 -1.9 L5.7 -1.9 L2.6 0.8 L3.6 5 L0 2.6 L-3.6 5 L-2.6 0.8 L-5.7 -1.9 L-1.8 -1.9 Z" fill="#3a1fa8" />
          ))}
          {scatter(24, 360, 28).map((s, i) => (
            <circle key={`f${i}`} className="camera-flash" cx={s.x} cy={9 + s.y} r="2.5" fill="#fff" style={{ animationDelay: `${s.d}s` }} />
          ))}
          <path d="M0 8 Q180 -6 360 8" stroke="#d9d2ff" strokeWidth="2.5" fill="none" />
        </>
      );
    case 9:
      return (
        <>
          <path d="M0 42 V13 Q180 1 360 13 V42 Z" fill="#7a1f4a" />
          <Crowd x0={2} x1={360} rows={[14, 19, 24, 29, 34]} step={4.5} r={1.7} colors={["#ffd23f", "#ffffff", "#19a974", "#e63946", "#2f6fed", "#ff8c2b"]} lively />
          {/* Flags of made-up nations, in two waves */}
          {Array.from({ length: 13 }, (_, i) => (
            <g key={i} className="crowd-jump" style={{ animationDelay: `${i * -0.17}s` }}>
              <path d={`M${14 + i * 27} ${i % 2 ? 31 : 26} v-15`} stroke="#fff3d6" strokeWidth="1.2" />
              {[0, 1, 2].map((k) => (
                <rect key={k} x={14 + i * 27} y={(i % 2 ? 16 : 11) + k * 3.2} width="15" height="3.2" fill={["#e63946", "#ffffff", "#19a974", "#ffd23f", "#2f6fed"][(i * 2 + k) % 5]} />
              ))}
            </g>
          ))}
          <path d="M0 13 Q180 1 360 13" stroke="#ffd23f" strokeWidth="2.5" fill="none" />
        </>
      );
    default:
      return (
        <>
          <path d="M0 42 V8 Q180 -8 360 8 V42 Z" fill="#2a1c06" />
          <Crowd x0={2} x1={360} rows={[10, 14.5, 19, 23.5, 28, 32.5, 37]} step={4.4} r={1.7} colors={["#ffe9a8", "#e7c873", "#ffffff", "#c98f1e", "#fff6d8", "#c8322b"]} lively />
          {scatter(30, 360, 30).map((s, i) => (
            <circle key={i} className="camera-flash" cx={s.x} cy={8 + s.y} r="2.6" fill="#fff" style={{ animationDelay: `${s.d}s` }} />
          ))}
          <path d="M0 8 Q180 -8 360 8" stroke="#ffdf80" strokeWidth="3" fill="none" />
        </>
      );
  }
}

/** Local sponsors down in the villages, the big stage at the top. The meadow has only its fence. */
const BOARDS: Record<number, string[]> = {
  2: ["PEKARA SLOGA", "MESNICA KOD ĆIRE", "STOČNA HRANA"],
  3: ["KAFANA OFSAJD", "AUTOLIMAR", "PEKARA SLOGA"],
  4: ["DRUGA LIGA", "⚽", "GRIJANJE I KLIMA"],
  5: ["DNEVNI DERBI", "⚽ PRVA LIGA", "DNEVNI DERBI"],
  6: ["PREMIJER LIGA", "⚽", "DNEVNI DERBI", "⚽", "PREMIJER LIGA"],
  7: ["★ EVROPA ★", "DNEVNI DERBI", "★ EVROPA ★"],
  8: ["LIGA PRVAKA", "DNEVNI DERBI", "LIGA PRVAKA"],
  9: ["🌍 MUNDIJAL", "DNEVNI DERBI", "MUNDIJAL 🌎"],
  10: ["👑 KROV SVIJETA", "LEGENDE IGRE", "KROV SVIJETA 👑"],
};

/** Everything behind the far touchline: 53 px high, as in the daily match. */
export function Backdrop({ stage }: { stage: number }) {
  return (
    <div aria-hidden="true" className="absolute inset-x-0 top-0 h-[54px]">
      <svg className="sky absolute inset-0 h-full w-full" viewBox="0 0 360 54" preserveAspectRatio="none">
        <Drawing stage={stage} />
      </svg>
      {BOARDS[stage] && (
        <div className="stage-boards absolute inset-x-0 bottom-0 flex h-[13px] items-center justify-around overflow-hidden text-[8px] font-bold tracking-[1.5px] whitespace-nowrap">
          {BOARDS[stage].map((t, i) => (
            <span key={i}>{t}</span>
          ))}
        </div>
      )}
    </div>
  );
}

/** Light shows over the pitch in the top leagues. */
export function StageLights({ stage }: { stage: number }) {
  if (stage < 6) return null;
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
      <span className="beam left-[12%]" />
      <span className="beam beam-right right-[12%]" />
      {stage >= 9 &&
        scatter(16, 100, 10).map((s, i) => (
          <span key={i} className="glitter" style={{ left: `${s.x}%`, animationDelay: `${-s.d * 1.6}s`, background: (stage === 9 ? ["#e63946", "#ffd23f", "#2f6fed", "#19a974"] : ["#ffdf80", "#ffffff", "#e7a92c"])[i % (stage === 9 ? 4 : 3)] }} />
        ))}
    </div>
  );
}

/** A small picture of the league's ground, for the list of leagues. */
export function StageThumb({ stage, className = "" }: { stage: number; className?: string }) {
  return (
    <div aria-hidden="true" className={`stage-${stage} relative overflow-hidden ${className}`}>
      <svg className="sky absolute inset-x-0 top-0 h-[72%] w-full" viewBox="0 0 360 54" preserveAspectRatio="xMidYMax slice">
        <Drawing stage={stage} />
      </svg>
      <div className="turf absolute inset-x-0 bottom-0 h-[29%]" />
    </div>
  );
}
