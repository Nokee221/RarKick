"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import type { MatchView } from "@/server/game";
import type { Club } from "@/server/repo";
import { localDate } from "@/domain/time";
import { ApiError, api, errorMessage, serverNow, type TodayView } from "./api";
import { Icon, type IconName } from "./Icon";
import { Crest, Splash } from "./parts";
import { PauseSheet } from "./PauseSheet";
import { preparePictures } from "./pictures";
import { SetupSheet } from "./SetupSheet";
import { prepareSounds } from "./sound";
import { dateLabel } from "./time";
import { CreateClub } from "./screens/CreateClub";
import { HowTo } from "./screens/HowTo";
import { Login } from "./screens/Login";
import { Match } from "./screens/Match";
import { MyClub } from "./screens/MyClub";
import { Result } from "./screens/Result";
import { Table } from "./screens/Table";
import { Today } from "./screens/Today";
import { useScrollTop } from "./useScrollTop";

/** Loaded only when opened: not needed for the daily match. */
const Loading = () => <p className="m-auto text-text-3">Učitavanje…</p>;
const Clasico = dynamic(() => import("./screens/Clasico").then((m) => m.Clasico), { ssr: false, loading: Loading });
const Rush = dynamic(() => import("./screens/Rush").then((m) => m.Rush), { ssr: false, loading: Loading });
const Cabinet = dynamic(() => import("./screens/Cabinet").then((m) => m.Cabinet), { ssr: false, loading: Loading });

type Screen = "loading" | "login" | "club" | "today" | "match" | "result" | "table" | "myclub" | "cabinet" | "editclub" | "rush" | "duel" | "error";
type Tab = "today" | "rush" | "duel" | "table";
const SEEN_HOWTO = "du:seen-howto";

/** A friend's link to a duel: kept through the Google sign-in, for this tab only. */
const INVITE = "du:poziv";

/** `rush` and `duel`: tabs of the extra modes, only while they are open to this player. */
export function TabBar({ active, rush = false, duel = false, onChange }: { active: Tab; rush?: boolean; duel?: boolean; onChange: (s: Tab) => void }) {
  const tabs: Array<[Tab, string, IconName]> = [
    ["today", "Danas", "home"],
    ...(rush ? [["rush", "Put do vrha", "mountain"] as [Tab, string, IconName]] : []),
    ...(duel ? [["duel", "El Clasico", "versus"] as [Tab, string, IconName]] : []),
    ["table", "Tabela", "cup"],
  ];
  return (
    <nav
      className="sticky bottom-0 z-10 flex h-[calc(66px+env(safe-area-inset-bottom))] flex-none border-t border-line bg-[#0b1c13] pb-[env(safe-area-inset-bottom)]"
      aria-label="Glavna navigacija"
    >
      {tabs.map(([id, label, icon]) => {
        const on = active === id;
        return (
          <button
            key={id}
            type="button"
            onClick={() => onChange(id)}
            aria-current={on ? "page" : undefined}
            className={`flex min-w-0 flex-1 flex-col items-center justify-center gap-1 text-[12px] font-semibold ${on ? "text-white" : "text-text-3"}`}
          >
            <Icon name={icon} size={24} className={on ? "text-gold" : ""} />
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
  /** Place in the table before today's match, for the result screen. */
  /** A match was finished since the game was opened. */
  const [justPlayed, setJustPlayed] = useState(false);
  const [rankBefore, setRankBefore] = useState<number | null>(null);
  /** Day on which the message about the pause was closed. */
  const [pauseSeen, setPauseSeen] = useState("");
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

  useScrollTop(screen);

  const fail = useCallback((e: unknown) => {
    setError(errorMessage(e));
    setScreen("error");
  }, []);

  const load = useCallback(() => api.today().then(apply, fail), [apply, fail]);

  useEffect(() => {
    // The sign-in callback sends the player back with ?prijava=greska when Google sign-in failed.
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

  // Before the kick-off, while the player looks at Danas: sounds and the ground of the match.
  const kickoffAhead = screen === "today" && match?.status !== "finished";
  useEffect(() => {
    if (!kickoffAhead) return;
    preparePictures("utakmica");
    void prepareSounds();
  }, [kickoffAhead]);

  // An installed game stays open for days: when a new day has begun, show its match.
  const shownDate = today?.date;
  const idle = ["today", "result", "table", "myclub", "cabinet"].includes(screen);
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
      if (e instanceof ApiError && ["already_played", "day_unavailable"].includes(e.code)) return void load();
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
      setRankBefore(today?.season?.rank ?? null);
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
    setJustPlayed(true);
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
  const pauseNews = screen === "today" && match?.status !== "in_progress" && today?.pause?.now && pauseSeen !== today.date ? today.pause : null;
  const inMode = screen === "rush" || screen === "duel";
  const inMatch = screen === "match" || (inMode && modePlaying);
  /** Screens with the title and the tabs. */
  const lobby = screen === "today" || screen === "table" || (inMode && !modePlaying);
  const titles: Partial<Record<Screen, string>> = {
    today: today ? dateLabel(today.date) : "",
    table: "Tabela",
    rush: "Put do vrha",
    duel: "El Clasico",
  };

  return (
    <Shell club={club} inMatch={inMatch} onLogout={lobby ? logout : undefined}>
      {lobby && (
        <Title text={titles[screen] ?? ""}>
          {screen === "rush" && (
            <button type="button" onClick={() => setHowto("info")} className="h-11 rounded-full border border-line px-4 text-[14px] font-semibold">
              Pravila
            </button>
          )}
          {club && (
            <button
              type="button"
              onClick={() => setScreen("myclub")}
              aria-label="Moj klub"
              className="flex h-11 w-11 items-center justify-center rounded-full border border-gold/70 bg-surface"
            >
              <Crest crestId={club.crestId} color={club.crestColor} size={22} />
            </button>
          )}
        </Title>
      )}

      {screen === "loading" && <Splash />}
      {screen === "error" && (
        <div className="flex flex-1 flex-col items-center justify-center gap-4 px-8 text-center">
          <p className="m-0 text-text-2">{error}</p>
          <button type="button" onClick={() => void load()} className="h-12 rounded-2xl bg-accent px-6 font-semibold text-bg">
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
          pause={today.pause}
          rules={today.rules}
          season={today.season}
          form={today.form ?? []}
          rush={today.rush ?? null}
          onShowRush={() => setScreen("rush")}
          onShowDuel={today.duel ? () => setScreen("duel") : undefined}
          busy={busy}
          error={error}
          demo={demo}
          competition={today.competition ?? null}
          onPlay={play}
          onShowTable={() => setScreen("table")}
          onDemoReset={demoReset}
        />
      )}
      {screen === "match" && club && match && <Match club={club} match={match} onMatch={onMatch} onFinished={onFinished} />}
      {screen === "result" && club && match && (
        <Result club={club} match={match} rank={today?.season?.rank ?? null} rankBefore={rankBefore} resumes={today?.pause?.resumes} onBack={() => setScreen("today")} onShowTable={() => setScreen("table")} />
      )}
      {screen === "table" && today && <Table today={today.date} competition={today.competition} />}
      {screen === "myclub" && club && (
        <MyClub
          club={club}
          admin={Boolean(today?.admin)}
          busy={busy}
          onBack={() => void load()}
          onCabinet={() => setScreen("cabinet")}
          onEdit={() => setScreen("editclub")}
          onRules={() => setHowto("info")}
          onLogout={logout}
        />
      )}
      {screen === "cabinet" && <Cabinet onBack={() => setScreen("myclub")} />}
      {screen === "editclub" && today && club && (
        <CreateClub
          crestIds={today.crestIds}
          suggestedName={null}
          club={club}
          onBack={() => setScreen("myclub")}
          onCreated={(c: Club) => {
            setToday({ ...today, club: c });
            setScreen("myclub");
          }}
        />
      )}

      {screen === "rush" && club && <Rush club={club} onPlaying={setModePlaying} />}

      {screen === "duel" && club && <Clasico onPlaying={setModePlaying} invite={invite} />}

      {lobby && (
        <TabBar
          active={screen as Tab}
          rush={Boolean(today?.rush)}
          duel={Boolean(today?.duel)}
          onChange={(s) => {
            if (s === "today" && screen !== "today") void load();
            setInvite(null);
            setScreen(s);
          }}
        />
      )}

      {/* After the first match, or in the game opened from its new icon by somebody who has already played. */}
      {howto === "closed" && !pauseNews && ["result", "today", "table"].includes(screen) && (justPlayed || today?.form?.some(Boolean)) && <SetupSheet afterMatch={justPlayed} resumes={today?.pause?.resumes} />}

      {pauseNews && today && <PauseSheet pause={pauseNews} onClose={() => setPauseSeen(today.date)} />}

      {howto !== "closed" && <HowTo cta={howto === "before-play" ? "Kreni na utakmicu" : "Razumijem"} answerSeconds={today?.rules.answerSeconds ?? 25} rush={screen === "rush"} onClose={closeHowto} />}
    </Shell>
  );
}

/** Name of the screen on the left, what it offers on the right. */
function Title({ text, children }: { text: string; children?: React.ReactNode }) {
  return (
    <div className="flex min-h-[68px] flex-none items-center justify-between gap-3 px-4">
      <h1 className="m-0 truncate font-display text-[28px] leading-none font-bold">{text}</h1>
      <span className="flex flex-none items-center gap-2">{children}</span>
    </div>
  );
}

/** "Put do vrha" alone, for the local page /dev-put. */
export function RushGame({ club }: { club: Club }) {
  const [playing, setPlaying] = useState(false);
  const [howto, setHowto] = useState(false);
  return (
    <Shell club={club} inMatch={playing}>
      {!playing && (
        <Title text="Put do vrha">
          <button type="button" onClick={() => setHowto(true)} className="h-11 rounded-full border border-line px-4 text-[14px] font-semibold">
            Pravila
          </button>
        </Title>
      )}
      <Rush club={club} onPlaying={setPlaying} />
      {!playing && <TabBar active="rush" rush onChange={() => undefined} />}
      {howto && <HowTo rush cta="Razumijem" answerSeconds={25} onClose={() => setHowto(false)} />}
    </Shell>
  );
}

/**
 * Mobile: the page itself scrolls, so a finger may start anywhere (title and tabs too), and the tab bar
 * sticks to the bottom. Desktop (≥1024 px): top bar and a centred 540 px column
 * whose screens scroll inside it.
 */
function Shell({ club, inMatch, onLogout, children }: { club: Club | null; inMatch: boolean; onLogout?: () => void; children: React.ReactNode }) {
  return (
    <div className="relative flex min-h-dvh flex-col items-center lg:pb-8">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 hidden overflow-hidden lg:block">
        <div className="absolute top-[130px] left-1/2 -ml-[620px] h-[700px] w-[1240px] rounded-lg border-2 border-white/5" />
        <div className="absolute top-[130px] left-1/2 h-[700px] border-l-2 border-white/5" />
        <div className="absolute top-[480px] left-1/2 -mt-[130px] -ml-[130px] h-[260px] w-[260px] rounded-full border-2 border-white/5" />
      </div>

      <header className="relative hidden h-[72px] w-full flex-none items-center justify-between border-b border-divider px-10 lg:flex">
        <div className="flex w-[300px] items-center gap-3">
          <svg width="44" height="28" viewBox="0 0 72 44" aria-hidden="true">
            <rect x="1" y="1" width="70" height="42" rx="6" fill="#1E7A44" />
            <g stroke="#FFFFFF" strokeOpacity="0.7" strokeWidth="2" fill="none">
              <rect x="6" y="6" width="60" height="32" rx="2" />
              <line x1="36" y1="6" x2="36" y2="38" />
            </g>
            <circle cx="52" cy="22" r="5" fill="#FFFFFF" />
          </svg>
          <span className="font-display text-2xl font-bold ">Dnevni derbi</span>
        </div>
        {inMatch && <span className="text-sm font-semibold text-gold">Utakmica u toku</span>}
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

      <main className="relative flex w-full flex-1 flex-col overflow-x-clip bg-bg lg:mt-6 lg:overflow-hidden lg:h-[min(920px,calc(100dvh-120px))] lg:w-[540px] lg:flex-none lg:rounded-[28px] lg:border lg:border-line lg:shadow-[0_30px_80px_rgba(0,0,0,0.5)]">
        <div aria-hidden="true" className="backdrop pointer-events-none fixed inset-0 lg:absolute" />
        <div className="relative flex min-h-0 flex-1 flex-col">{children}</div>
      </main>
    </div>
  );
}
