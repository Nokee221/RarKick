import type { ReactNode } from "react";
import { Icon, type IconName } from "./Icon";

/** One line of a list: icon, text, and what a tap does. `children` opens under it. */
export function Row({ icon, title, sub, onClick, right, disabled = false, children }: {
  icon: IconName;
  title: string;
  sub?: ReactNode;
  onClick?: () => void;
  right?: ReactNode;
  disabled?: boolean;
  children?: ReactNode;
}) {
  const body = (
    <>
      <Icon name={icon} className="text-gold" />
      <span className="flex min-w-0 flex-1 flex-col py-2 text-left leading-snug">
        <span className="text-[16px] font-semibold">{title}</span>
        {sub && <span className="text-[13px] text-text-3">{sub}</span>}
      </span>
    </>
  );
  return (
    <div className="flex flex-col">
      {onClick ? (
        <button type="button" onClick={onClick} disabled={disabled} className="flex min-h-[52px] items-center gap-3.5 disabled:opacity-60">
          {body}
          {right ?? <Icon name="next" size={18} className="text-text-3" />}
        </button>
      ) : (
        <div className="flex min-h-[52px] items-center gap-3.5">
          {body}
          {right}
        </div>
      )}
      {children}
    </div>
  );
}

export function Switch({ on, label, onChange, disabled = false }: { on: boolean; label: string; onChange: () => void; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={onChange} disabled={disabled} className="flex h-11 w-[52px] flex-none items-center disabled:opacity-60">
      <span className={`flex h-[30px] w-[52px] items-center rounded-full p-[3px] transition-colors ${on ? "bg-accent" : "bg-[#2c4a39]"}`}>
        <span className={`h-6 w-6 rounded-full bg-white transition-transform ${on ? "translate-x-[22px]" : ""}`} />
      </span>
    </button>
  );
}

/** Numbered steps under a row. */
export function Steps({ children }: { children: ReactNode }) {
  return <ol className="m-0 mb-3 flex list-decimal flex-col gap-1.5 rounded-xl bg-black/25 py-3 pr-3 pl-7 text-[13px] leading-snug text-text-2">{children}</ol>;
}
