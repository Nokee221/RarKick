import Image from "next/image";
import { ErrorText, MadeBy } from "../parts";

export function Login({ demo, busy, error, onDemo }: { demo: boolean; busy: boolean; error: string; onDemo: () => void }) {
  const line = "2px solid rgba(255,255,255,0.45)";
  return (
    <div className="flex flex-1 flex-col lg:overflow-y-auto pb-8">
      <div className="pitch relative h-[300px] flex-none" aria-hidden="true">
        <div className="absolute rounded" style={{ inset: "24px 20px", border: line }} />
        <div className="absolute left-1/2 top-6 bottom-6" style={{ borderLeft: line }} />
        <div className="absolute left-1/2 top-1/2 -ml-[45px] -mt-[45px] h-[90px] w-[90px] rounded-full" style={{ border: line }} />
        <div className="absolute left-5 top-[95px] h-[110px] w-[54px]" style={{ border: line, borderLeft: "none" }} />
        <div className="absolute right-5 top-[95px] h-[110px] w-[54px]" style={{ border: line, borderRight: "none" }} />
        <div className="absolute left-[72%] top-1/2 -ml-[11px] -mt-[11px] h-[22px] w-[22px] rounded-full bg-white shadow-[0_0_0_6px_rgba(255,255,255,0.16),0_0_24px_rgba(255,255,255,0.35)]" />
        <div className="absolute inset-x-0 bottom-0 h-[90px] bg-gradient-to-b from-transparent to-bg" />
        <Image
          src="/icons/logo-192.png"
          alt=""
          width={88}
          height={88}
          priority
          className="absolute left-7 bottom-3 rounded-[22px] shadow-[0_14px_30px_rgba(0,0,0,0.45)]"
        />
      </div>
      <div className="flex flex-1 flex-col gap-6 px-7 pt-2">
        <div className="flex flex-col gap-3">
          <h1 className="m-0 font-display text-[52px] leading-[0.95] font-bold tracking-[1px]">
            DNEVNI
            <br />
            DERBI
          </h1>
          <span className="font-display text-[26px] leading-none font-bold tracking-[0.5px] text-gold">KVIZ OPĆEG ZNANJA</span>
          <p className="m-0 text-base leading-[1.55] text-text-2">
            Svaki dan osam novih pitanja. Što rjeđi odgovor, to lopta ide dalje.
          </p>
        </div>
        <div className="flex-1" />
        <ErrorText>{error}</ErrorText>
        <a
          href="/auth/google"
          className="flex h-14 items-center justify-center gap-2.5 rounded-2xl bg-white text-base font-semibold text-bg"
        >
          <span className="flex h-6 w-6 items-center justify-center rounded-full border-[1.5px] border-bg text-[13px] font-bold">G</span>
          Nastavi s Google računom
        </a>
        {demo && (
          <button
            type="button"
            onClick={onDemo}
            disabled={busy}
            className="h-14 rounded-2xl bg-accent text-base font-bold text-bg disabled:opacity-60"
          >
            {busy ? "Ulazim…" : "Uđi kao demo igrač"}
          </button>
        )}
        <p className="m-0 text-center text-[13px] leading-normal text-text-3">
          {demo ? "Demo prijava radi samo lokalno, za testiranje." : "Na tabeli se prikazuju samo naziv kluba i ime koje sam izabereš."}{" "}
          <a href="/privatnost" className="underline hover:text-white">
            Privatnost
          </a>
        </p>
        <MadeBy className="mt-2" />
      </div>
    </div>
  );
}
