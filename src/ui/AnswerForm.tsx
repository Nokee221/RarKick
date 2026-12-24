"use client";

import { useEffect, useRef, useState, type RefObject } from "react";

/** After this long without a reply the player is told why nothing has happened yet. */
const SLOW_MS = 2500;
/** The finger may end up this far outside the button. */
const SLIP = 24;

interface Props {
  inputRef: RefObject<HTMLInputElement | null>;
  value: string;
  onChange: (v: string) => void;
  /** Must ignore a second call while the first is on its way. */
  onSend: (text: string) => void;
  busy: boolean;
}

/** The answer box with "Pošalji", the same in every mode. */
export function AnswerForm({ inputRef, value, onChange, onSend, busy }: Props) {
  const [slow, setSlow] = useState(false);
  /** When a finger last sent the answer: the click that follows must not send it again. */
  const touched = useRef(0);

  useEffect(() => {
    if (!busy) return;
    const t = setTimeout(() => setSlow(true), SLOW_MS);
    return () => {
      clearTimeout(t);
      setSlow(false);
    };
  }, [busy]);

  // What is in the box counts, also while the phone keyboard is still finishing a word.
  const send = () => onSend(inputRef.current?.value ?? value);

  return (
    <>
      <form
        className="flex flex-none gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        <input
          ref={inputRef}
          aria-label="Tvoj odgovor"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="Upiši odgovor"
          maxLength={60}
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          enterKeyHint="send"
          // Not disabled: that would close the phone keyboard between two tries.
          readOnly={busy}
          className="h-[54px] min-w-0 flex-1 rounded-2xl border-[1.5px] border-accent bg-surface px-4 text-[17px] text-white"
        />
        <button
          type="submit"
          disabled={busy}
          // touch-none: a finger that slips a little on the button is still a tap, not the start of a scroll.
          className="h-[54px] touch-none rounded-2xl bg-accent px-[18px] text-base font-bold text-bg select-none active:scale-95 active:brightness-90 disabled:opacity-60"
          // Both keep the keyboard open, so the button does not move away under the finger.
          onMouseDown={(e) => e.preventDefault()}
          onTouchEnd={(e) => e.preventDefault()}
          onPointerUp={(e) => {
            if (e.pointerType === "mouse") return;
            const r = e.currentTarget.getBoundingClientRect();
            if (e.clientX < r.left - SLIP || e.clientX > r.right + SLIP || e.clientY < r.top - SLIP || e.clientY > r.bottom + SLIP) return;
            touched.current = e.timeStamp;
            send();
          }}
          onClick={(e) => {
            if (touched.current && e.timeStamp - touched.current < 700) e.preventDefault();
            touched.current = 0;
          }}
        >
          {busy ? "Šaljem…" : "Pošalji"}
        </button>
      </form>
      {busy && slow && (
        <span role="status" className="text-[13px] font-semibold text-gold">
          Veza je slaba, šaljem ponovo…
        </span>
      )}
    </>
  );
}
