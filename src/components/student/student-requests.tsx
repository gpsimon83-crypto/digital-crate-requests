"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CalendarDays, Check, ChevronLeft, ChevronRight, CircleAlert, ListMusic, Loader2, Music2, Search, ShieldCheck, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { coverUrl } from "@/lib/cover-url";

/**
 * The student song-request page for a school dance (/dance). Students type
 * the code their school shared (a school QR link fills it in), browse or
 * search Spotify through the app's own /api/spotify/* routes (no Spotify
 * account needed; credentials stay on the server), and request a song.
 * Every request goes through /api/requests/create-intent, which applies the
 * dance's rules on the server; My Requests only changes after it succeeds.
 */

interface DanceEvent {
  id: string;
  event_code: string;
  title: string | null;
  starts_at: string | null;
  venues?: { name: string | null } | null;
  djs?: { display_name: string | null } | null;
  schoolRules?: { cleanOnly: boolean; note: string; hasBlocked: boolean } | null;
  requestsClosed?: boolean;
  guest_request_settings?: { requestsPaused?: boolean } | null;
}

interface Track {
  id: string;
  title: string;
  artist: string;
  albumArt: string | null;
  albumArtLarge?: string | null;
  explicit: boolean;
}

interface MyRequest {
  id: string;
  title: string;
  artist: string | null;
  albumArt: string | null;
  spotifyId: string | null;
  status: string;
  at: string;
}

type Tab = "picks" | "popular" | "top40" | "tiktok";
const TABS: { id: Tab; label: string }[] = [
  { id: "picks", label: "DJ Picks" },
  { id: "popular", label: "Popular" },
  { id: "top40", label: "Top 40" },
  { id: "tiktok", label: "TikTok Tracks" }
];

const STATUS: Record<string, { label: string; cls: string }> = {
  pending: { label: "With the DJ", cls: "border-[#ffc928]/45 bg-[#ffc928]/12 text-[#ffd966]" },
  approved: { label: "Approved", cls: "border-[#3ecf8e]/45 bg-[#3ecf8e]/12 text-[#86efbf]" },
  played: { label: "Played", cls: "border-[#5aa9ff]/45 bg-[#5aa9ff]/12 text-[#b4d6ff]" },
  declined: { label: "Not this time", cls: "border-[#ff5a64]/45 bg-[#ff5a64]/12 text-[#ffb0b5]" }
};

/* The look: deep navy with teal and violet glows, glassy panels with thin light borders, yellow pill buttons. */
const panel = "rounded-[18px] border border-white/25 bg-[#0e1622]/70 shadow-[0_20px_60px_-30px_rgba(0,0,0,0.8)] backdrop-blur-md";
const panelHead = "border-b border-white/15 px-5 py-3 text-[15px] font-semibold tracking-tight text-white/90 sm:px-6";
const field =
  "w-full rounded-[12px] border border-white/35 bg-[#0b111b]/70 px-4 py-3 text-base text-white placeholder:text-white/55 focus:border-white/70 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#ffc928]/40 sm:text-[15px]";
const yellowBtn =
  "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-[10px] bg-[linear-gradient(180deg,#ffd43b,#f5b700)] px-5 text-[15px] font-bold text-[#141006] shadow-[0_6px_18px_-8px_rgba(255,196,0,0.8)] transition hover:brightness-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffe17a] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0e1622] disabled:cursor-not-allowed disabled:opacity-45";

const storeKey = (eventId: string) => `dcdj_dance_requests_${eventId}`;
const readMine = (eventId: string): MyRequest[] => {
  try {
    const v = JSON.parse(localStorage.getItem(storeKey(eventId)) ?? "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
};
const writeMine = (eventId: string, rows: MyRequest[]) => {
  try {
    localStorage.setItem(storeKey(eventId), JSON.stringify(rows.slice(0, 50)));
  } catch {
    // private mode: the list still shows for this visit
  }
};

/** Code DEMO (only on /dance?demo=1): a sample dance to try the page. Nothing is sent or saved. */
const DEMO_EVENT: DanceEvent = {
  id: "demo",
  event_code: "DEMO",
  title: "Ozaukee Winter Ball",
  starts_at: "2027-02-06T19:00:00-06:00",
  venues: { name: "Ozaukee High School (demo)" },
  djs: { display_name: "DJ Peace" },
  schoolRules: { cleanOnly: true, note: "No songs with profanity or drug references. Slow songs are welcome.", hasBlocked: true },
  requestsClosed: false,
  guest_request_settings: {}
};

/**
 * preview: the school (or staff) looking at their own dance's page from the
 * client portal ("See what students see"). Songs can be browsed and searched
 * even before requests are on; nothing is ever sent from a preview.
 */
export function StudentRequests({ initialCode, demo = false, preview = false }: { initialCode: string; demo?: boolean; preview?: boolean }) {
  const [code, setCode] = useState(initialCode.toUpperCase());
  const [checking, setChecking] = useState(false);
  const [codeError, setCodeError] = useState<string | null>(null);
  const [event, setEvent] = useState<DanceEvent | null>(null);

  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Track[]>([]);
  const [searchState, setSearchState] = useState<"idle" | "loading" | "done" | "unavailable">("idle");
  const [tab, setTab] = useState<Tab>("picks");
  const [tabTracks, setTabTracks] = useState<Partial<Record<Tab, Track[] | "error">>>({});
  const [manualTitle, setManualTitle] = useState("");
  const [manualArtist, setManualArtist] = useState("");

  const [mine, setMine] = useState<MyRequest[]>([]);
  const [mineOpen, setMineOpen] = useState(false);
  const [sending, setSending] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const railRef = useRef<HTMLUListElement>(null);
  const demoSeq = useRef(0);

  const validate = useCallback(async (raw: string) => {
    const c = raw.trim().toUpperCase();
    if (!/^[A-Z0-9-]{3,40}$/.test(c)) {
      setCodeError("Invalid code. Please check and try again.");
      return;
    }
    if (demo && c === "DEMO") {
      setCodeError(null);
      setEvent(DEMO_EVENT);
      setMine(readMine(DEMO_EVENT.id));
      return;
    }
    setChecking(true);
    setCodeError(null);
    try {
      const r = await fetch(`/api/events/code/${encodeURIComponent(c)}`);
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.event) {
        setCodeError(r.status === 404 ? "Invalid code. Please check and try again." : "We couldn't check that code right now. Try again in a moment.");
        return;
      }
      setEvent(j.event as DanceEvent);
      setMine(readMine(j.event.id));
      try {
        const u = new URL(window.location.href);
        u.searchParams.set("code", c);
        window.history.replaceState(null, "", u.toString());
      } catch {}
    } finally {
      setChecking(false);
    }
  }, [demo]);

  // A school QR link (/dance?code=…) checks the code straight away.
  const autoChecked = useRef(false);
  useEffect(() => {
    if (initialCode && !autoChecked.current) {
      autoChecked.current = true;
      void validate(initialCode);
    }
  }, [initialCode, validate]);

  useEffect(() => {
    if (event) searchRef.current?.focus();
  }, [event]);

  // Gallery tabs, loaded once each.
  useEffect(() => {
    if (!event || tabTracks[tab]) return;
    let cancelled = false;
    fetch(`/api/spotify/browse?tab=${tab}`)
      .then(async (r) => {
        const j = await r.json().catch(() => ({}));
        if (!cancelled) setTabTracks((m) => ({ ...m, [tab]: r.ok ? ((j.tracks ?? []) as Track[]) : "error" }));
      })
      .catch(() => {
        if (!cancelled) setTabTracks((m) => ({ ...m, [tab]: "error" }));
      });
    return () => {
      cancelled = true;
    };
  }, [event, tab, tabTracks]);

  // Search as they type (the app's own Spotify search; no Spotify login).
  useEffect(() => {
    const q = query.trim();
    if (!event || q.length < 2) return;
    let cancelled = false;
    const t = setTimeout(async () => {
      setSearchState("loading");
      try {
        const r = await fetch(`/api/spotify/search?q=${encodeURIComponent(q)}`);
        const j = await r.json().catch(() => ({}));
        if (cancelled) return;
        if (!r.ok) {
          setResults([]);
          setSearchState("unavailable");
          return;
        }
        setResults((j.tracks ?? []) as Track[]);
        setSearchState("done");
      } catch {
        if (!cancelled) {
          setResults([]);
          setSearchState("unavailable");
        }
      }
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [query, event]);

  // Statuses from the DJ (approved, played…) for the requests this browser sent.
  const refreshStatuses = useCallback(async () => {
    if (!event || event.id === "demo") return;
    const local = readMine(event.id);
    if (!local.length) return;
    try {
      const r = await fetch(`/api/events/${event.id}/requests`);
      const j = await r.json();
      if (!r.ok) return;
      const byId = new Map<string, { status: string }>((j.requests ?? []).map((x: { id: string; status: string }) => [x.id, x]));
      const next = local.map((m) => ({ ...m, status: byId.get(m.id)?.status ?? m.status }));
      writeMine(event.id, next);
      setMine(next);
    } catch {}
  }, [event]);

  useEffect(() => {
    if (!event) return;
    const first = setTimeout(refreshStatuses, 0);
    const t = setInterval(refreshStatuses, 30_000);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, [event, refreshStatuses]);

  useEffect(() => {
    if (!mineOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMineOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mineOpen]);

  // A query under 2 letters shows the gallery tab again.
  const searching = !!event && query.trim().length >= 2;
  const shownState = searching ? searchState : "idle";
  const tabData = tabTracks[tab];
  const cards: Track[] = searching ? (searchState === "done" ? results : []) : Array.isArray(tabData) ? tabData : [];
  const loadingCards = searching ? searchState === "loading" && results.length === 0 : !!event && tabData === undefined;
  const searchDown = shownState === "unavailable" || (!searching && tabData === "error");
  const noMatches = shownState === "done" && results.length === 0;

  const requestedIds = useMemo(() => new Set(mine.map((m) => m.spotifyId).filter(Boolean)), [mine]);
  const rules = event?.schoolRules ?? null;
  const reallyClosed = !!event && (event.requestsClosed || event.guest_request_settings?.requestsPaused);
  const closed = reallyClosed && !preview;

  async function send(song: { title: string; artist: string | null; track?: Track }) {
    if (!event) return;
    if (preview && event.id !== "demo") {
      setNotice({ kind: "ok", text: `Preview: students would request "${song.title}" here. Nothing was sent.` });
      return;
    }
    const key = song.track?.id ?? "manual";
    setSending(key);
    setNotice(null);
    if (event.id === "demo") {
      // Demo: the rules are checked here and nothing is sent.
      await new Promise((r) => setTimeout(r, 400));
      if (rules?.cleanOnly && song.track?.explicit) {
        setNotice({ kind: "error", text: "This dance is clean versions only. Pick the clean version of this song (it won't have the E label)." });
      } else {
        let art = song.track?.albumArt ?? null;
        if (!song.track) {
          // A typed-in song: find its cover, as the real flow does on the server.
          try {
            const j = await (await fetch(`/api/spotify/search?q=${encodeURIComponent([song.title, song.artist].filter(Boolean).join(" "))}`)).json();
            art = j.tracks?.[0]?.albumArt ?? null;
          } catch {}
        }
        const row: MyRequest = { id: `demo-${++demoSeq.current}-${mine.length}`, title: song.title, artist: song.artist, albumArt: art, spotifyId: song.track?.id ?? null, status: "pending", at: new Date().toISOString() };
        const next = [row, ...readMine("demo")];
        writeMine("demo", next);
        setMine(next);
        setNotice({ kind: "ok", text: `"${row.title}" is in! DJ Peace will review it. (Demo: nothing was sent.)` });
        if (!song.track) {
          setManualTitle("");
          setManualArtist("");
        }
      }
      setSending(null);
      return;
    }
    try {
      const customerId = (() => {
        try {
          return localStorage.getItem("dcdj_guest_id") || undefined;
        } catch {
          return undefined;
        }
      })();
      const r = await fetch("/api/requests/create-intent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          eventId: event.id,
          songTitle: song.title,
          artist: song.artist,
          amountCents: 0,
          customerId,
          explicit: song.track?.explicit === true,
          spotifyTrackId: song.track?.id
        })
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.request?.id) {
        setNotice({ kind: "error", text: j.error || "Your request didn't go through. Try again." });
        return;
      }
      // Only now does it join My Requests.
      const row: MyRequest = {
        id: j.request.id,
        title: j.request.song_title ?? song.title,
        artist: j.request.artist ?? song.artist,
        albumArt: song.track?.albumArt ?? j.request.album_art_url ?? null,
        spotifyId: song.track?.id ?? null,
        status: j.request.status ?? "pending",
        at: new Date().toISOString()
      };
      const next = [row, ...readMine(event.id).filter((m) => m.id !== row.id)];
      writeMine(event.id, next);
      setMine(next);
      setNotice({ kind: "ok", text: `"${row.title}" is in! ${event.djs?.display_name ?? "Your DJ"} will review it.` });
      if (!song.track) {
        setManualTitle("");
        setManualArtist("");
      }
    } catch {
      setNotice({ kind: "error", text: "Your request didn't go through. Check your connection and try again." });
    } finally {
      setSending(null);
    }
  }

  const scrollRail = (dir: 1 | -1) => {
    const el = railRef.current;
    if (el) el.scrollBy({ left: dir * Math.max(240, el.clientWidth * 0.8), behavior: "smooth" });
  };

  const when = event?.starts_at ? new Date(event.starts_at).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" }) : null;
  const djName = event?.djs?.display_name ?? null;

  return (
    <div className="relative isolate min-h-dvh overflow-x-clip bg-[#0a101a] text-white">
      <div
        aria-hidden
        className="pointer-events-none fixed inset-0 -z-10 bg-[radial-gradient(ellipse_55%_45%_at_18%_20%,rgba(20,130,140,0.5),transparent_70%),radial-gradient(ellipse_45%_40%_at_70%_55%,rgba(24,90,110,0.28),transparent_70%),radial-gradient(ellipse_40%_50%_at_98%_12%,rgba(130,40,130,0.45),transparent_70%),radial-gradient(ellipse_50%_40%_at_10%_95%,rgba(60,40,110,0.25),transparent_70%)]"
      />
      {preview && (
        <p className="mx-auto mt-3 w-fit max-w-[92vw] rounded-full border border-[#ffc928]/50 bg-[#ffc928]/10 px-4 py-1.5 text-center text-xs text-[#ffd966]" data-tour="dance-preview-banner">
          Preview of your students&apos; page{event ? (reallyClosed ? ": requests are off right now, so students can't send yet" : ": requests are on") : ""}. Nothing is sent from this preview.
        </p>
      )}
      {demo && (
        <p className="mx-auto mt-3 w-fit rounded-full border border-[#ffc928]/50 bg-[#ffc928]/10 px-4 py-1.5 text-center text-xs text-[#ffd966]">
          Demo mode: use code <b className="font-mono tracking-[0.1em]">DEMO</b>. Search and the gallery are real Spotify; requests aren&apos;t sent or saved.
        </p>
      )}
      <main className="mx-auto grid w-full max-w-[1400px] gap-5 px-3 py-5 sm:px-5 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-7 lg:py-8">
        {/* Left: the album gallery */}
        <section className={cn(panel, "min-w-0 lg:order-1", event ? "order-1" : "order-2")} aria-label="Request a song" data-tour="dance-request-form">
          <div className={cn(panelHead, "flex items-center justify-between gap-3 py-2.5")}>
            <span className="text-[17px] sm:text-xl">Digital Crate DJs</span>
            <button
              type="button"
              onClick={() => setMineOpen(true)}
              disabled={!event}
              className="inline-flex min-h-10 items-center gap-2 rounded-[10px] border border-white/45 px-4 text-sm font-medium text-white/90 transition hover:border-white/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffc928] disabled:opacity-40"
              data-tour="dance-my-requests"
            >
              My Requests
              {mine.length > 0 && <span className="grid h-5 min-w-5 place-items-center rounded-full bg-[#ffc928] px-1 text-[11px] font-bold text-[#141006]">{mine.length}</span>}
            </button>
          </div>

          <div className="px-4 pb-6 pt-6 sm:px-8 sm:pt-8">
            <header className="text-center">
              <h1 className="text-[30px] font-extrabold leading-tight tracking-tight sm:text-[44px]">{event?.title ?? "Request a song for the dance"}</h1>
              <p className="mt-1.5 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-base text-white/85 sm:text-xl">
                {event ? (
                  <>
                    {when && (
                      <span className="inline-flex items-center gap-2">
                        <CalendarDays size={20} aria-hidden /> {when}
                      </span>
                    )}
                    {when && djName && <span aria-hidden>·</span>}
                    {djName && <span>{djName}</span>}
                  </>
                ) : (
                  <span className="text-white/70">Enter your dance code to start. No Spotify account needed.</span>
                )}
              </p>
            </header>

            <div className="relative mx-auto mt-6 max-w-[740px]">
              <Search size={20} className="pointer-events-none absolute left-5 top-1/2 -translate-y-1/2 text-white/80" aria-hidden />
              <label htmlFor="dance-search" className="sr-only">
                Search by song or artist
              </label>
              <input
                id="dance-search"
                ref={searchRef}
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                disabled={!event || !!closed}
                placeholder={event ? "Search by song or artist..." : "Enter your dance code to search"}
                autoComplete="off"
                className="w-full rounded-full border border-white/40 bg-[#0b111b]/60 py-3.5 pl-14 pr-12 [&::-webkit-search-cancel-button]:appearance-none text-base text-white placeholder:text-white/70 focus:border-white/80 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#ffc928]/40 disabled:opacity-60 sm:text-lg"
                data-tour="dance-search"
              />
              {shownState === "loading" ? (
                <Loader2 size={18} className="absolute right-5 top-1/2 -translate-y-1/2 animate-spin text-[#ffc928]" aria-label="Searching" />
              ) : (
                query && (
                  <button
                    type="button"
                    onClick={() => {
                      setQuery("");
                      searchRef.current?.focus();
                    }}
                    aria-label="Clear search"
                    className="absolute right-3 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-full text-white/70 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffc928]"
                  >
                    <X size={18} aria-hidden />
                  </button>
                )
              )}
            </div>

            {!searching && (
              <div className="mt-5 flex flex-wrap justify-center gap-x-2 gap-y-2 sm:gap-x-6" role="tablist" aria-label="Browse songs">
                {TABS.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    role="tab"
                    aria-selected={tab === t.id}
                    disabled={!event}
                    onClick={() => setTab(t.id)}
                    className={cn(
                      "min-h-10 rounded-full px-5 text-[15px] font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffc928] disabled:opacity-50 sm:text-lg",
                      tab === t.id ? "bg-[linear-gradient(180deg,#ffd43b,#f5b700)] text-[#141006]" : "text-white/90 hover:text-white"
                    )}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            )}
            {searching && (
              <p className="mt-5 min-h-10 text-center text-sm leading-10 text-white/70" role="status">
                {shownState === "loading" ? "Searching…" : shownState === "done" && results.length ? `Results for “${query.trim()}”` : ""}
              </p>
            )}
            <div className="mx-auto mt-4 h-px max-w-[1000px] bg-white/20" />

            {notice && (
              <p
                role={notice.kind === "error" ? "alert" : "status"}
                className={cn(
                  "mx-auto mt-4 flex max-w-[740px] items-start gap-2 rounded-[12px] border px-4 py-2.5 text-sm",
                  notice.kind === "ok" ? "border-[#3ecf8e]/50 bg-[#3ecf8e]/12 text-[#c6f6dd]" : "border-[#ff5a64]/50 bg-[#ff5a64]/12 text-[#ffd2d5]"
                )}
                data-tour="dance-confirmation"
              >
                {notice.kind === "ok" ? <Check size={16} className="mt-0.5 shrink-0" aria-hidden /> : <CircleAlert size={16} className="mt-0.5 shrink-0" aria-hidden />}
                {notice.text}
              </p>
            )}

            {/* Album cards */}
            <div className="relative mt-5">
              {!event ? (
                <EmptyRail text="Enter the code your school shared to see songs." />
              ) : closed ? (
                <EmptyRail text={event.guest_request_settings?.requestsPaused ? "Requests are paused right now. Check back in a bit." : "Song requests aren't open for this dance yet. Check back closer to the dance."} />
              ) : loadingCards ? (
                <EmptyRail text="Loading songs…" spinner />
              ) : searchDown ? (
                <EmptyRail text="Song search is temporarily unavailable. Add your song with the form on this page." />
              ) : noMatches ? (
                <EmptyRail text={`No matches for “${query.trim()}”. Check the spelling, or add it manually.`} />
              ) : cards.length === 0 ? (
                <EmptyRail text="No songs here yet. Try searching." />
              ) : (
                <>
                  <button type="button" onClick={() => scrollRail(-1)} aria-label="Previous songs" className="absolute -left-3 top-[118px] z-10 hidden h-12 w-12 place-items-center rounded-full bg-[#1b2433]/90 text-white shadow-lg ring-1 ring-white/15 hover:bg-[#25314a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffc928] sm:grid">
                    <ChevronLeft size={24} aria-hidden />
                  </button>
                  <ul ref={railRef} className="flex snap-x snap-mandatory gap-5 overflow-x-auto scroll-smooth px-1 pb-2 [scrollbar-width:none] sm:px-8 [&::-webkit-scrollbar]:hidden" aria-label={searching ? "Search results" : `${TABS.find((t) => t.id === tab)?.label} songs`} data-tour="dance-results">
                    {cards.map((t, i) => {
                      const done = requestedIds.has(t.id);
                      const blockedExplicit = !!rules?.cleanOnly && t.explicit;
                      const art = coverUrl(t.albumArtLarge ?? t.albumArt);
                      return (
                        <li key={t.id} className="flex w-[200px] shrink-0 snap-start flex-col items-center text-center sm:w-[250px]">
                          <div className="relative aspect-square w-full overflow-hidden rounded-[14px] bg-[#16202e] ring-1 ring-white/15">
                            {art ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img src={art} alt="" loading={i < 6 ? "eager" : "lazy"} decoding="async" className="h-full w-full object-cover" />
                            ) : (
                              <span className="grid h-full w-full place-items-center" aria-hidden>
                                <Music2 size={40} className="text-white/40" />
                              </span>
                            )}
                            {t.explicit && (
                              <span className="absolute left-2 top-2 rounded-[4px] bg-white/90 px-1.5 text-[11px] font-bold leading-5 text-black" title="Explicit" aria-label="Explicit">
                                E
                              </span>
                            )}
                          </div>
                          <p className="mt-3 line-clamp-1 text-lg font-bold leading-snug sm:text-[22px]">{t.title}</p>
                          <p className="line-clamp-1 text-sm text-white/80 sm:text-base">{t.artist}</p>
                          {blockedExplicit && <p className="mt-1 text-xs text-[#ffd966]">Clean versions only</p>}
                          {done ? (
                            <span className="mt-3 inline-flex min-h-11 w-[170px] items-center justify-center gap-1.5 rounded-[10px] border border-[#3ecf8e]/60 text-[15px] font-bold text-[#86efbf]">
                              <Check size={16} aria-hidden /> Requested
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => void send({ title: t.title, artist: t.artist, track: t })}
                              disabled={!!sending || blockedExplicit}
                              aria-label={`Request ${t.title} by ${t.artist}`}
                              className={cn(yellowBtn, "mt-3 w-[170px] text-lg")}
                            >
                              {sending === t.id ? <Loader2 size={16} className="animate-spin" aria-hidden /> : null}
                              {sending === t.id ? "Sending" : "Request"}
                            </button>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                  <button type="button" onClick={() => scrollRail(1)} aria-label="More songs" className="absolute -right-3 top-[118px] z-10 hidden h-12 w-12 place-items-center rounded-full bg-[#1b2433]/90 text-white shadow-lg ring-1 ring-white/15 hover:bg-[#25314a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffc928] sm:grid">
                    <ChevronRight size={24} aria-hidden />
                  </button>
                </>
              )}
            </div>
          </div>
        </section>

        {/* Right: dance code, manual request, guidelines */}
        <aside className={cn("flex min-w-0 flex-col gap-5 lg:order-2 lg:gap-7", event ? "order-2" : "order-1")}>
          <section className={panel} aria-labelledby="dance-code-h" data-tour="dance-code">
            <div className={panelHead}>Digital Crate DJs</div>
            <div className="px-5 pb-6 pt-4 sm:px-8">
              <h2 id="dance-code-h" className="text-center text-[28px] font-extrabold tracking-tight sm:text-[32px]">
                Dance code
              </h2>
              {event ? (
                <div className="mt-4 flex flex-col items-center gap-3 text-center">
                  <p className="inline-flex items-center gap-2 rounded-[12px] border border-[#3ecf8e]/50 bg-[#3ecf8e]/10 px-4 py-2.5 text-[15px]">
                    <ShieldCheck size={17} className="text-[#86efbf]" aria-hidden />
                    <b className="font-mono tracking-[0.12em]">{event.event_code}</b> confirmed
                  </p>
                  {event.venues?.name && <p className="text-sm text-white/75">{event.venues.name}</p>}
                  <button
                    type="button"
                    onClick={() => {
                      setEvent(null);
                      setQuery("");
                      setNotice(null);
                      setTabTracks({});
                    }}
                    className="rounded-[6px] text-sm text-white/80 underline underline-offset-4 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffc928]"
                  >
                    Use a different code
                  </button>
                </div>
              ) : (
                <form
                  className="mt-4"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void validate(code);
                  }}
                >
                  <label htmlFor="dance-code" className="sr-only">
                    Dance code
                  </label>
                  <input
                    id="dance-code"
                    value={code}
                    onChange={(e) => {
                      setCode(e.target.value.toUpperCase());
                      if (codeError) setCodeError(null);
                    }}
                    autoComplete="off"
                    autoCapitalize="characters"
                    spellCheck={false}
                    placeholder="Code from your school"
                    aria-invalid={!!codeError}
                    aria-describedby={codeError ? "dance-code-error" : undefined}
                    className={cn(field, "text-lg tracking-[0.06em]", codeError && "border-[#ff5a64] focus:border-[#ff5a64]")}
                  />
                  {codeError && (
                    <p id="dance-code-error" role="alert" className="mt-2.5 text-center text-[15px] text-[#ff6b74]">
                      {codeError}
                    </p>
                  )}
                  <button type="submit" disabled={checking || !code.trim()} className={cn(yellowBtn, "mt-4 w-full text-lg")}>
                    {checking ? <Loader2 size={17} className="animate-spin" aria-hidden /> : null}
                    {checking ? "Checking…" : "Continue"}
                  </button>
                </form>
              )}
            </div>
          </section>

          {event && !closed && (
            <section className={panel} aria-labelledby="dance-manual-h" data-tour="dance-manual">
              <div className={panelHead}>Digital Crate DJs</div>
              <form
                className="flex flex-col gap-4 px-5 pb-6 pt-4 sm:px-8"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (manualTitle.trim()) void send({ title: manualTitle.trim(), artist: manualArtist.trim() || null });
                }}
              >
                <h2 id="dance-manual-h" className="text-center text-xl font-bold leading-snug sm:text-2xl">
                  {searchDown ? "Song search is temporarily unavailable." : noMatches ? "Can't find it? Add it here." : "Add a song manually"}
                </h2>
                <label className="block">
                  <span className="sr-only">Song title</span>
                  <input value={manualTitle} onChange={(e) => setManualTitle(e.target.value)} maxLength={200} className={field} placeholder="Song title" />
                </label>
                <label className="block">
                  <span className="sr-only">Artist</span>
                  <input value={manualArtist} onChange={(e) => setManualArtist(e.target.value)} maxLength={200} className={field} placeholder="Artist (optional)" />
                </label>
                <button type="submit" disabled={!manualTitle.trim() || !!sending} className={cn(yellowBtn, "w-full text-lg")}>
                  {sending === "manual" ? <Loader2 size={17} className="animate-spin" aria-hidden /> : null}
                  {sending === "manual" ? "Sending" : "Send request"}
                </button>
              </form>
            </section>
          )}

          <section className={panel} aria-labelledby="dance-guidelines-h" data-tour="dance-guidelines">
            <h2 className={panelHead} id="dance-guidelines-h">
              Music Guidelines
            </h2>
            <ul className="flex flex-col gap-2 px-5 pb-5 pt-4 text-sm text-white/85 sm:px-6">
              {rules?.cleanOnly && (
                <li>
                  Clean versions only. Songs marked{" "}
                  <b className="rounded-[3px] bg-white/90 px-1 text-[10px] text-black">E</b> can&apos;t be requested.
                </li>
              )}
              {rules?.hasBlocked && <li>Some songs and artists aren&apos;t allowed by the school.</li>}
              {rules?.note && <li className="whitespace-pre-wrap">{rules.note}</li>}
              <li>Every request goes to the DJ, who decides what fits the night.</li>
              <li>Request each song once. Check My Requests for what the DJ decided.</li>
            </ul>
          </section>
        </aside>
      </main>

      {mineOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-sm sm:items-center sm:p-6" onClick={() => setMineOpen(false)}>
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="dance-mine-h"
            onClick={(e) => e.stopPropagation()}
            className={cn(panel, "max-h-[85dvh] w-full max-w-md overflow-hidden rounded-b-none bg-[#0e1622]/95 sm:rounded-[18px]")}
          >
            <div className={cn(panelHead, "flex items-center justify-between")}>
              <span id="dance-mine-h" className="flex items-center gap-2">
                <ListMusic size={17} aria-hidden /> My Requests
              </span>
              <button type="button" onClick={() => setMineOpen(false)} aria-label="Close" autoFocus className="grid h-9 w-9 place-items-center rounded-full text-white/70 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffc928]">
                <X size={18} aria-hidden />
              </button>
            </div>
            <div className="max-h-[70dvh] overflow-y-auto px-5 py-4 pb-[max(16px,env(safe-area-inset-bottom))]">
              {mine.length === 0 ? (
                <p className="py-6 text-center text-sm text-white/70">Songs you request show up here, with what the DJ decided.</p>
              ) : (
                <ul className="flex flex-col gap-3">
                  {mine.map((m) => {
                    const s = STATUS[m.status] ?? STATUS.pending;
                    return (
                      <li key={m.id} className="flex items-center gap-3">
                        {m.albumArt ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={coverUrl(m.albumArt) ?? ""} alt="" className="h-12 w-12 shrink-0 rounded-[8px] object-cover ring-1 ring-white/15" />
                        ) : (
                          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-[8px] bg-[#16202e] ring-1 ring-white/15" aria-hidden>
                            <Music2 size={16} className="text-white/50" />
                          </span>
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[15px] font-semibold">{m.title}</p>
                          <p className="truncate text-xs text-white/70">{m.artist ?? "—"}</p>
                        </div>
                        <span className={cn("shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold", s.cls)}>{s.label}</span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

function EmptyRail({ text, spinner }: { text: string; spinner?: boolean }) {
  return (
    <div className="grid min-h-[260px] place-items-center rounded-[14px] border border-dashed border-white/15 px-6 text-center" role="status">
      <p className="flex max-w-sm items-center gap-2 text-[15px] text-white/75">
        {spinner && <Loader2 size={16} className="animate-spin text-[#ffc928]" aria-hidden />}
        {text}
      </p>
    </div>
  );
}
