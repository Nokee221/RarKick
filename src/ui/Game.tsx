"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import type { MatchView } from "@/server/game";
import type { Club } from "@/server/repo";
import { localDate } from "@/domain/time";
import { ApiError, api, errorMessage, serverNow, type TodayView } from "./api";
import { Crest, Splash } from "./parts";
import { CreateClub } from "./screens/CreateClub";
import { HowTo } from "./screens/HowTo";
import { Login } from "./screens/Login";
import { Match } from "./screens/Match";
import { Result } from "./screens/Result";
import { Rush } from "./screens/Rush";
import { Table } from "./screens/Table";
import { Today } from "./screens/Today";

/** Loaded only when opened: most players never see it. */
const Clasico = dynamic(() => import("./screens/Clasico").then((m) => m.Clasico), {
  ssr: false,
  loading: () => <p className="m-auto text-text-3">Učitavanje…</p>,
});

type Screen = "loading" | "login" | "club" | "today" | "match" | "result" | "table" | "rush" | "duel" | "error";
type Tab = "today" | "rush" | "duel" | "table";
const SEEN_HOWTO = "du:seen-howto";
const TITLES = { today: "DANAS", result: "REZULTAT", table: "TABELA", rush: "PUT DO VRHA", duel: "1 NA 1" } as const;
const TITLE_ICONS = { today: "⚽", result: "📋", table: "🏆", rush: "⛰️", duel: "⚔️" } as const;

/** A friend's link to a duel: kept through the Google sign-in, for this tab only. */
const INVITE = "du:poziv";

/** `rush` and `duel`: tabs of the extra modes, only while they are open to this player. */
export function TabBar({ active, rush = false, duel = false, onChange }: { active: Tab; rush?: boolean; duel?: boolean; onChange: (s: Tab) => void }) {
  const tabs: Array<[Tab, string, string]> = [
    ["today", "Danas", "M4 11l8-6 8 6v8a1 1 0 0 1-1 1h-4v-6h-6v6H5a1 1 0 0 1-1-1z"],
    ...(rush ? [["rush", "Put do vrha", "M2.5 20 9.5 8l4 6.5 2-3L21.5 20zM9.5 8V3l4.5 1.8-4.5 1.8"] as [Tab, string, string]] : []),
    ...(duel ? [["duel", "El Clasico", "M8 7a3 3 0 1 0 0 .01M16 7a3 3 0 1 0 0 .01M2.5 20v-2a4 4 0 0 1 4-4h2M21.5 20v-2a4 4 0 0 0-4-4h-2M12 11v9"] as [Tab, string, string]] : []),
    ["table", "Tabela", "M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0zM7 6H4v1a3 3 0 0 0 3 3M17 6h3v1a3 3 0 0 1-3 3"],
  ];
  return (
    <nav
      className="flex h-[68px] flex-none rounded-t-[22px] border-t border-[rgba(92,196,122,0.24)] bg-[linear-gradient(180deg,#1f3b2a,#162d1f)]"
      aria-label="Glavna navigacija"
    >
      {tabs.map(([id, label, d]) => {
        const on = active === id;
        return (
          <button
            key={id}
            type="button"
            onClick={() => onChange(id)}
            aria-current={on ? "page" : undefined}
            className="relative flex flex-1 flex-col items-center justify-center gap-1 text-[12px] font-semibold"
            style={{ color: on ? "#3FBF6E" : "#7E9686" }}
          >
            {on && <span aria-hidden="true" className="absolute top-0 h-[3px] w-14 rounded-b-full bg-accent shadow-[0_0_14px_#3FBF6E]" />}
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d={d} />
            </svg>
            {label}
          </button>
        );
      })}
    </nav>
  );
}

export function Game({ demo }: { demo: boolean }) {
  const router = useRouter();
  const [screen, setScreen] = useState<Screen>("loading");
  const [today, setToday] = useState<TodayView | null>(null);
  const [match, setMatch] = useState<MatchView | null>(null);
  const [howto, setHowto] = useState<"closed" | "info" | "before-play">("closed");
  const [busy, setBusy] = useState(false);
  /** Code of the duel a friend's link leads to. */
  const [invite, setInvite] = useState<string | null>(null);
  /** In a match of an extra mode. */
  const [modePlaying, setModePlaying] = useState(false);
  const [error, setError] = useState("");

  const apply = useCallback((t: TodayView) => {
    setError("");
    setToday(t);
    setMatch(t.match);
    if (!t.signedIn) setScreen("login");
    else if (!t.club) setScreen("club");
    else if (t.match?.status === "in_progress") setScreen("match");
    else {
      const code = sessionStorage.getItem(INVITE);
      sessionStorage.removeItem(INVITE);
      // To players the mode is closed to, the link is just a link to the game.
      if (code && t.duel) setInvite(code);
      setScreen(code && t.duel ? "duel" : "today");
    }
  }, []);

  const fail = useCallback((e: unknown) => {
    setError(errorMessage(e));
    setScreen("error");
  }, []);

  const load = useCallback(() => api.today().then(apply, fail), [apply, fail]);

  useEffect(() => {
    // /auth/callback sends the player back with ?prijava=greska when Google sign-in failed.
    const params = new URLSearchParams(window.location.search);
    const failed = params.get("prijava") === "greska";
    const code = params.get("kod")?.toUpperCase();
    if (code && /^[A-Z0-9]{5}$/.test(code)) sessionStorage.setItem(INVITE, code);
    if (failed || code) window.history.replaceState(null, "", "/");
    api.today().then((t) => {
      apply(t);
      if (failed) setError("Google prijava nije uspjela. Pokušaj ponovo.");
    }, fail);
  }, [apply, fail]);

  /** New points and place after a match, without changing the screen. */
  const refresh = useCallback(() => {
    api.today().then(
      (t) => {
        if (!t.signedIn) return;
        setToday(t);
        setMatch((m) => (m?.status === "in_progress" ? m : t.match));
      },
      () => undefined,
    );
  }, []);

  // An installed game stays open for days: when a new day has begun, show its match.
  const shownDate = today?.date;
  const idle = screen === "today" || screen === "result" || screen === "table";
  useEffect(() => {
    if (!shownDate || !idle) return;
    const check = () => {
      if (document.visibilityState === "visible" && localDate(new Date(serverNow()), "Europe/Sarajevo") > shownDate) void load();
    };
    const t = setInterval(check, 30_000);
    document.addEventListener("visibilitychange", check);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", check);
    };
  }, [shownDate, idle, load]);

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (e) {
      if (e instanceof ApiError && e.code === "unauthorized") return void load();
      if (e instanceof ApiError && e.code === "already_played") return void load();
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  const demoLogin = () =>
    run(async () => {
      await api.demoLogin();
      await load();
    });

  const startPlaying = () =>
    run(async () => {
      const m = await api.start();
      setMatch(m);
      setScreen(m.status === "finished" ? "result" : "match");
    });

  function play() {
    if (match?.status === "in_progress") return setScreen("match");
    if (!localStorage.getItem(SEEN_HOWTO)) return setHowto("before-play");
    void startPlaying();
  }

  function closeHowto() {
    const before = howto === "before-play";
    localStorage.setItem(SEEN_HOWTO, "1");
    setHowto("closed");
    if (before) void startPlaying();
  }

  const onMatch = useCallback((m: MatchView) => setMatch(m), []);
  const onFinished = useCallback((m: MatchView) => {
    setMatch(m);
    setScreen("result");
    refresh();
  }, [refresh]);

  const demoReset = () =>
    run(async () => {
      await api.demoReset();
      await load();
    });

  const logout = () =>
    run(async () => {
      await api.logout();
      await load();
    });

  const club = today?.club ?? null;
  const inMode = screen === "rush" || screen === "duel";
  const inMatch = screen === "match" || (inMode && modePlaying);
  /** Screens with the title and the tabs. */
  const lobby = inMode && !modePlaying;

  return (
    <Shell club={club} inMatch={inMatch} onLogout={screen === "today" || screen === "table" || lobby ? logout : undefined}>
      {(screen === "today" || screen === "result" || screen === "table" || lobby) && (
        <div className="flex h-16 flex-none items-center justify-between px-5">
          <span className="flex items-center gap-2.5 font-display text-[28px] font-bold tracking-[1px]">
            <span aria-hidden="true" className="text-[24px]">
              {TITLE_ICONS[screen]}
            </span>
            {TITLES[screen]}
          </span>
          <span className="flex items-center gap-2">
            {/* The installed game has no address bar, so this is the only way in. */}
            {today?.admin && (
              <Link href="/admin" prefetch={false} className="flex h-10 items-center rounded-full border border-gold/50 bg-surface px-3.5 text-[13px] font-semibold text-gold">
                Admin
              </Link>
            )}
            {/* El Clasico explains itself on its first screen. */}
            <button
              type="button"
              hidden={screen === "duel"}
              onClick={() => setHowto("info")}
              aria-label="Kako se igra"
              className="h-10 w-10 rounded-full border border-line bg-surface text-[17px] font-semibold text-white"
            >
              ?
            </button>
          </span>
        </div>
      )}

      {screen === "loading" && <Splash />}
      {screen === "error" && (
        <div className="flex flex-1 flex-col items-center justify-center gap-4 px-8 text-center">
          <p className="m-0 text-text-2">{error}</p>
          <button type="button" onClick={() => void load()} className="h-12 rounded-2xl bg-accent px-6 font-bold text-bg">
            Pokušaj ponovo
          </button>
          {demo && (
            // Without today's questions the login screen never shows; the admin still needs a way in.
            <div className="flex gap-3">
              <button type="button" disabled={busy} onClick={() => void api.demoLogin().then(() => router.push("/admin"), fail)} className="h-12 rounded-2xl border border-line px-5 text-text-2">
                Demo prijava → admin
              </button>
            </div>
          )}
        </div>
      )}
      {screen === "login" && <Login demo={demo} busy={busy} error={error} onDemo={demoLogin} />}
      {screen === "club" && today && (
        <CreateClub crestIds={today.crestIds} suggestedName={today.suggestedName} onCreated={(c: Club) => {
          apply({ ...today, club: c });
        }} />
      )}
      {screen === "today" && today && club && (
        <Today
          date={today.date}
          club={club}
          opponent={today.opponent}
          match={match}
          rules={today.rules}
          season={today.season}
          form={today.form ?? []}
          rush={today.rush ?? null}
          onShowRush={() => setScreen("rush")}
          onShowDuel={today.duel ? () => setScreen("duel") : undefined}
          busy={busy}
          error={error}
          demo={demo}
          onPlay={play}
          onShowResult={() => setScreen("result")}
          onShowTable={() => setScreen("table")}
          onDemoReset={demoReset}
          onLogout={logout}
        />
      )}
      {screen === "match" && club && match && <Match club={club} match={match} onMatch={onMatch} onFinished={onFinished} />}
      {screen === "result" && club && match && <Result club={club} match={match} onBack={() => setScreen("today")} />}
      {screen === "table" && today && <Table today={today.date} competition={today.competition} />}

      {screen === "rush" && club && <Rush club={club} onPlaying={setModePlaying} />}

      {screen === "duel" && club && <Clasico onPlaying={setModePlaying} invite={invite} />}

      {(screen === "today" || screen === "table" || lobby) && (
        <TabBar
          active={screen}
          rush={Boolean(today?.rush)}
          duel={Boolean(today?.duel)}
          onChange={(s) => {
            if (s === "today" && screen !== "today") void load();
            setInvite(null);
            setScreen(s);
          }}
        />
      )}

      {howto !== "closed" && <HowTo cta={howto === "before-play" ? "Kreni na utakmicu" : "Razumijem"} answerSeconds={today?.rules.answerSeconds ?? 25} rush={screen === "rush"} onClose={closeHowto} />}
    </Shell>
  );
}

/** "Put do vrha" alone, for the local page /dev-put. */
export function RushGame({ club }: { club: Club }) {
  const [playing, setPlaying] = useState(false);
  const [howto, setHowto] = useState(false);
  return (
    <Shell club={club} inMatch={playing}>
      {!playing && (
        <span className="flex h-16 flex-none items-center gap-2.5 px-5 font-display text-[28px] font-bold tracking-[1px]">
          <span aria-hidden="true" className="text-[24px]">
            {TITLE_ICONS.rush}
          </span>
          {TITLES.rush}
          <button type="button" onClick={() => setHowto(true)} aria-label="Kako se igra" className="ml-auto h-10 w-10 rounded-full border border-line bg-surface text-[17px] font-semibold text-white">
            ?
          </button>
        </span>
      )}
      <Rush club={club} onPlaying={setPlaying} />
      {!playing && <TabBar active="rush" rush onChange={() => undefined} />}
      {howto && <HowTo rush cta="Razumijem" answerSeconds={25} onClose={() => setHowto(false)} />}
    </Shell>
  );
}

/** Mobile: exactly the screen height, each screen scrolls inside it, so the tab bar stays put. Desktop (≥1024 px): top bar and a centred 540 px column. */
function Shell({ club, inMatch, onLogout, children }: { club: Club | null; inMatch: boolean; onLogout?: () => void; children: React.ReactNode }) {
  // iPhones sometimes leave the page shifted after the keyboard closes.
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const settle = () => {
      clearTimeout(t);
      t = setTimeout(() => {
        const typing = document.activeElement?.matches("input, textarea");
        if (!typing && window.scrollY && window.matchMedia("(max-width: 1023px)").matches) window.scrollTo(0, 0);
      }, 100);
    };
    window.addEventListener("focusout", settle);
    return () => {
      clearTimeout(t);
      window.removeEventListener("focusout", settle);
    };
  }, []);

  return (
    <div className="relative flex h-dvh flex-col items-center lg:h-auto lg:min-h-dvh lg:pb-8">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 hidden overflow-hidden lg:block">
        <div className="absolute top-[130px] left-1/2 -ml-[620px] h-[700px] w-[1240px] rounded-lg border-2 border-white/5" />
        <div className="absolute top-[130px] left-1/2 h-[700px] border-l-2 border-white/5" />
        <div className="absolute top-[480px] left-1/2 -mt-[130px] -ml-[130px] h-[260px] w-[260px] rounded-full border-2 border-white/5" />
      </div>

      <header className="relative hidden h-[72px] w-full flex-none items-center justify-between border-b border-[#1C2F23] px-10 lg:flex">
        <div className="flex w-[300px] items-center gap-3">
          <svg width="44" height="28" viewBox="0 0 72 44" aria-hidden="true">
            <rect x="1" y="1" width="70" height="42" rx="6" fill="#1E7A44" />
            <g stroke="#FFFFFF" strokeOpacity="0.7" strokeWidth="2" fill="none">
              <rect x="6" y="6" width="60" height="32" rx="2" />
              <line x1="36" y1="6" x2="36" y2="38" />
            </g>
            <circle cx="52" cy="22" r="5" fill="#FFFFFF" />
          </svg>
          <span className="font-display text-2xl font-bold tracking-[1.5px]">DNEVNI DERBI</span>
        </div>
        {inMatch && <span className="text-xs font-semibold tracking-[2px] text-gold">UTAKMICA U TOKU</span>}
        <div className="flex w-[300px] items-center justify-end gap-3">
          {club && (
            <div className="flex items-center gap-2.5 rounded-full border border-line bg-surface py-1.5 pr-3.5 pl-2">
              <Crest crestId={club.crestId} color={club.crestColor} size={26} />
              <div className="flex flex-col">
                <span className="text-[13px] font-semibold">{club.name}</span>
                <span className="text-[11px] text-text-3">{club.displayName}</span>
              </div>
            </div>
          )}
          {onLogout && (
            <button type="button" onClick={onLogout} className="text-xs font-semibold text-text-3 hover:text-white">
              Odjava
            </button>
          )}
        </div>
      </header>

      <main className="relative flex screen-frame min-h-0 w-full flex-1 flex-col bg-bg lg:mt-6 lg:h-[min(920px,calc(100dvh-120px))] lg:w-[540px] lg:flex-none lg:rounded-[28px] lg:border lg:border-line lg:shadow-[0_30px_80px_rgba(0,0,0,0.5)]">
        {children}
      </main>
    </div>
  );
}
