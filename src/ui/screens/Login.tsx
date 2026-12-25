import { ErrorText, MadeBy } from "../parts";

export function Login({ demo, busy, error, onDemo }: { demo: boolean; busy: boolean; error: string; onDemo: () => void }) {
  return (
    <div data-scene="prijava" className="flex flex-1 flex-col justify-end gap-7 px-6 pt-[30dvh] pb-[max(20px,env(safe-area-inset-bottom))] lg:overflow-y-auto [&>*]:shrink-0">
      <div className="flex flex-col gap-3.5">
        <h1 className="m-0 font-display text-[76px] leading-[0.86] font-bold [text-shadow:0_3px_18px_rgba(0,0,0,0.65)]">
          Dnevni
          <br />
          derbi
        </h1>
        <p className="m-0 max-w-[330px] text-[18px] leading-[1.45] text-white/85">Osam pitanja dnevno. Rjeđi odgovor gura loptu prema golu.</p>
      </div>

      <div className="flex flex-col gap-3">
        <ErrorText>{error}</ErrorText>
        <a href="/auth/google" className="flex h-14 items-center justify-center gap-3 rounded-xl bg-white text-[17px] font-semibold text-[#1f1f1f]">
          <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true">
            <path fill="#EA4335" d="M24 9.500c3.540 0 6.710 1.220 9.210 3.600l6.850-6.850C35.900 2.380 30.470 0 24 0 14.620 0 6.510 5.380 2.560 13.220l7.980 6.190C12.430 13.720 17.740 9.500 24 9.500z" />
            <path fill="#4285F4" d="M46.980 24.550c0-1.570-.15-3.090-.38-4.550H24v9.020h12.940c-.58 2.960-2.260 5.480-4.780 7.180l7.730 6c4.510-4.180 7.090-10.360 7.090-17.650z" />
            <path fill="#FBBC05" d="M10.530 28.590c-.48-1.450-.76-2.990-.76-4.590s.27-3.140.76-4.590l-7.980-6.190C.92 16.460 0 20.120 0 24c0 3.880.92 7.540 2.560 10.780l7.970-6.190z" />
            <path fill="#34A853" d="M24 48c6.480 0 11.930-2.130 15.890-5.810l-7.730-6c-2.150 1.450-4.920 2.300-8.160 2.300-6.260 0-11.570-4.220-13.470-9.910l-7.980 6.190C6.510 42.620 14.620 48 24 48z" />
          </svg>
          Nastavi s Googleom
        </a>
        {demo && (
          <button type="button" onClick={onDemo} disabled={busy} className="h-14 rounded-xl bg-accent text-[17px] font-semibold text-bg disabled:opacity-60">
            {busy ? "Ulazim…" : "Uđi kao probni igrač"}
          </button>
        )}
        <p className="m-0 text-center text-[14px] leading-normal text-text-3">
          {demo ? "Probna prijava radi samo na ovom računaru." : "Na tabeli se vide samo klub i ime koje izabereš."}{" "}
          <a href="/privatnost" className="underline hover:text-white">
            Privatnost
          </a>
        </p>
        <MadeBy className="mt-1" />
      </div>
    </div>
  );
}
