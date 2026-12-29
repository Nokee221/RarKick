"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Icon, type IconName } from "./Icon";
import { InstallSteps, useInstall } from "./InstallApp";
import { shortDate } from "./time";
import { SETUP_KEY, snoozeReminder, useReminder } from "./Reminder";

/** Time to see the result first. */
const DELAY_MS = 1800;

/**
 * Once per phone, after the first match: the reminder and the icon on the home screen, together.
 * Also when the game is first opened from the new icon (an iPhone allows notifications only there).
 * `resumes`: day of the next match, when it is not tomorrow.
 */
export function SetupSheet({ afterMatch, resumes }: { afterMatch: boolean; resumes?: string }) {
  const { state, turnOn } = useReminder();
  const install = useInstall();
  const [open, setOpen] = useState(false);
  const [help, setHelp] = useState(false);

  const canRemind = ["off", "error", "iphone"].includes(state);
  const due = state !== "loading" && (canRemind || (afterMatch && install.available));

  useEffect(() => {
    if (open || !due || localStorage.getItem(SETUP_KEY)) return;
    if (!afterMatch && !install.standalone) return;
    const t = setTimeout(() => setOpen(true), DELAY_MS);
    return () => clearTimeout(t);
  }, [open, due, afterMatch, install.standalone]);

  if (!open) return null;

  const reminded = state === "on";
  const iphone = install.phone === "iphone";
  const allDone = reminded && !install.available;

  function close() {
    localStorage.setItem(SETUP_KEY, "1");
    if (!reminded) snoozeReminder();
    setOpen(false);
  }

  const reminder = (
    <Step
      key="reminder"
      icon="bell"
      title="Podsjetnik u 18:00"
      sub={
        reminded
          ? "Javimo ti se samo kad do tada ne odigraš."
          : state === "error"
            ? "Nije uspjelo. Pokušaj ponovo."
            : state === "denied"
              ? "Obavještenja su blokirana. Dozvoli ih u postavkama preglednika."
              : state === "unsupported"
                ? "Radi kad igru otvoriš u Chromeu ili Safariju."
                : state === "iphone"
                  ? "Uključuješ ga kad otvoriš Derbi s nove ikonice."
                  : "Samo ako do tada ne odigraš."
      }
      done={reminded}
      action={["off", "error", "busy"].includes(state) ? { text: state === "busy" ? "Trenutak…" : "Uključi", busy: state === "busy", run: () => void turnOn() } : null}
    />
  );
  const icon = (install.available || install.installed) && (
    <Step
      key="icon"
      icon="phone"
      title="Derbi na početnom ekranu"
      sub={install.installed ? "Otvaraj ga s ikonice." : "Otvara se jednim dodirom, kao aplikacija."}
      done={install.installed}
      action={install.installed || iphone ? null : install.canPrompt ? { text: "Dodaj", run: () => void install.prompt() } : { text: help ? "Sakrij" : "Pokaži", run: () => setHelp((h) => !h) }}
    >
      {!install.installed && !install.canPrompt && (iphone || help) && <InstallSteps phone={install.phone} />}
    </Step>
  );

  return (
    <div className="fixed inset-0 z-20 flex flex-col justify-end bg-[rgba(3,8,6,0.72)] lg:absolute" role="dialog" aria-modal="true" aria-labelledby="setup-title" onClick={close}>
      <div className="sheet-in flex max-h-full flex-col gap-4 overflow-y-auto overscroll-contain rounded-t-[22px] border-t border-gold/70 bg-surface px-5 pt-6 pb-[max(20px,env(safe-area-inset-bottom))]" onClick={(e) => e.stopPropagation()}>
        <div className="flex flex-col gap-1.5">
          <h2 id="setup-title" className="m-0 font-display text-[32px] leading-none font-bold">
            Vidimo se {resumes ? shortDate(resumes) : "sutra"}
          </h2>
          <p className="m-0 text-[16px] leading-normal text-text-2">{resumes ? "Tada kreće nova utakmica svaki dan." : "Svaki dan je nova utakmica."} Podesi ovo jednom i nećeš je propustiti.</p>
        </div>
        <div className="flex flex-col divide-y divide-divider rounded-2xl border border-line bg-bg/60 px-3.5">{iphone ? [icon, reminder] : [reminder, icon]}</div>
        <button type="button" onClick={close} className={`h-14 flex-none rounded-xl text-[17px] font-semibold ${allDone ? "bg-accent text-bg" : "border border-line text-white"}`}>
          {allDone ? "Gotovo" : reminded || install.installed ? "Zatvori" : "Kasnije"}
        </button>
      </div>
    </div>
  );
}

function Step({ icon, title, sub, done, action, children }: { icon: IconName; title: string; sub: string; done: boolean; action: { text: string; busy?: boolean; run: () => void } | null; children?: ReactNode }) {
  return (
    <div className="flex flex-col py-3">
      <div className="flex min-h-11 items-center gap-3">
        <Icon name={icon} size={24} className="text-gold" />
        <span className="flex min-w-0 flex-1 flex-col leading-snug">
          <span className="text-[16px] font-semibold">{title}</span>
          <span className="text-[14px] text-text-2" role="status">
            {sub}
          </span>
        </span>
        {done ? (
          <span role="img" aria-label="Podešeno" className="flex h-9 w-9 flex-none items-center justify-center rounded-full bg-accent text-bg">
            <Icon name="check" size={20} />
          </span>
        ) : (
          action && (
            <button type="button" onClick={action.run} disabled={action.busy} className="h-11 flex-none rounded-xl bg-accent px-4 text-[15px] font-semibold text-bg disabled:opacity-60">
              {action.text}
            </button>
          )
        )}
      </div>
      {children}
    </div>
  );
}
