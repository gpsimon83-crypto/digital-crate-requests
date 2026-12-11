"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, CircleAlert, KeyRound, ListMusic, Loader2, Music2, PenLine, Search, ShieldCheck } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * The student song-request page for a school dance (/dance). Students type
 * the code their school shared (a school QR link fills it in), search
 * Spotify through the app's own /api/spotify/search (no Spotify account
 * needed; the credentials stay on the server), and request a song. Every
 * request goes through /api/requests/create-intent, which applies the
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

const STATUS: Record<string, { label: string; cls: string }> = {
  pending: { label: "With the DJ", cls: "border-[#d79a32]/45 bg-[#d79a32]/15 text-[#f4c56e]" },
  approved: { label: "Approved", cls: "border-[#4f9b73]/45 bg-[#4f9b73]/15 text-[#8fdcb0]" },
  played: { label: "Played", cls: "border-[#4c86ff]/45 bg-[#4c86ff]/15 text-[#b9d0ff]" },
  declined: { label: "Not this time", cls: "border-[#c85b52]/45 bg-[#c85b52]/15 text-[#ee9a93]" }
};

const panel = "rounded-[16px] border border-[#c99428]/25 bg-[#141414]/90 backdrop-blur";
const field =
  "w-full rounded-[10px] border border-[#c99428]/30 bg-[#0e0e0e] px-3.5 py-3 text-base text-[#efe7d8] placeholder:text-[#8d8577] focus:border-[#e5b647] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#e5b647]/40 sm:text-sm";
const yellowBtn =
  "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-[10px] bg-[#f2c230] px-4 text-sm font-semibold text-[#1a1406] transition-colors hover:bg-[#ffd451] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffd451] focus-visible:ring-offset-2 focus-visible:ring-offset-[#141414] disabled:cursor-not-allowed disabled:opacity-50";
const label = "mb-1.5 block text-[10px] font-semibold uppercase tracking-[0.18em] text-[#b3aa9a]";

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

export function StudentRequests({ initialCode }: { initialCode: string }) {
  const [code, setCode] = useState(initialCode.toUpperCase());
  const [checking, setChecking] = useState(false);
  const [codeError, setCodeError] = useState<string | null>(null);
  const [event, setEvent] = useState<DanceEvent | null>(null);

  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Track[]>([]);
  const [searchState, setSearchState] = useState<"idle" | "loading" | "done" | "unavailable">("idle");
  const [manualOpen, setManualOpen] = useState(false);
  const [manualTitle, setManualTitle] = useState("");
  const [manualArtist, setManualArtist] = useState("");

  const [mine, setMine] = useState<MyRequest[]>([]);
  const [sending, setSending] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const validate = useCallback(async (raw: string) => {
    const c = raw.trim().toUpperCase();
    if (!/^[A-Z0-9-]{3,40}$/.test(c)) {
      setCodeError("Enter the code your school shared. It's letters and numbers, like OHS-0221.");
      return;
    }
    setChecking(true);
    setCodeError(null);
    try {
      const r = await fetch(`/api/events/code/${encodeURIComponent(c)}`);
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.event) {
        setCodeError(r.status === 404 ? "That code doesn't match a dance. Check it with your school and try again." : "We couldn't check that code right now. Try again in a moment.");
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
  }, []);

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
          setManualOpen(true);
          return;
        }
        const tracks = (j.tracks ?? []) as Track[];
        setResults(tracks);
        setSearchState("done");
        if (tracks.length === 0) setManualOpen(true);
      } catch {
        if (!cancelled) {
          setResults([]);
          setSearchState("unavailable");
          setManualOpen(true);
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
    if (!event) return;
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

  // A query under 2 letters shows nothing (results from a longer query are hidden, not kept).
  const searching = !!event && query.trim().length >= 2;
  const shownResults = searching ? results : [];
  const shownState = searching ? searchState : "idle";
  const requestedIds = useMemo(() => new Set(mine.map((m) => m.spotifyId).filter(Boolean)), [mine]);
  const rules = event?.schoolRules ?? null;
  const closed = !!event && (event.requestsClosed || event.guest_request_settings?.requestsPaused);

  async function send(song: { title: string; artist: string | null; track?: Track }) {
    if (!event) return;
    const key = song.track?.id ?? "manual";
    setSending(key);
    setNotice(null);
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
        albumArt: song.track?.albumArt ?? null,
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

  const school = event?.venues?.name ?? null;
  const when = event?.starts_at ? new Date(event.starts_at).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" }) : null;

  return (
    <div className="relative isolate min-h-dvh overflow-x-clip bg-[#0b0b0b] text-[#efe7d8]">
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_20%_0%,rgba(201,148,40,0.16),transparent_55%),radial-gradient(ellipse_at_90%_30%,rgba(201,148,40,0.08),transparent_50%)]" />
      <main className="mx-auto w-full max-w-6xl px-4 pb-16 pt-8 sm:px-6 lg:pt-12">
        <header className="mb-6 lg:mb-8">
          <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-[#e5b647]">{school ? `${school} · Song requests` : "School dance · Song requests"}</p>
          <h1 className="mt-2 font-display text-3xl leading-tight sm:text-4xl">{event?.title ?? "Request a song for the dance"}</h1>
          <p className="mt-1.5 text-sm text-[#b3aa9a]">
            {event ? [when, event.djs?.display_name ? `DJ ${event.djs.display_name.replace(/^dj\s+/i, "")}` : null].filter(Boolean).join(" · ") : "Enter the code your school shared to get started. No Spotify account needed."}
          </p>
        </header>

        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start">
          {/* Left: the request form */}
          <section className="flex min-w-0 flex-col gap-4" aria-label="Request a song" data-tour="dance-request-form">
            {!event ? (
              <form
                className={cn(panel, "p-5 sm:p-6")}
                onSubmit={(e) => {
                  e.preventDefault();
                  void validate(code);
                }}
                data-tour="dance-code"
              >
                <div className="mb-4 flex items-center gap-3">
                  <span className="grid h-10 w-10 place-items-center rounded-full border border-[#c99428]/40 bg-[#1d1a14]" aria-hidden>
                    <KeyRound size={17} className="text-[#e5b647]" />
                  </span>
                  <div>
                    <h2 className="text-base font-semibold">Enter your dance code</h2>
                    <p className="text-xs text-[#b3aa9a]">It&apos;s on the poster or in the message from your school.</p>
                  </div>
                </div>
                <label htmlFor="dance-code" className={label}>
                  Dance code
                </label>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    id="dance-code"
                    value={code}
                    onChange={(e) => setCode(e.target.value.toUpperCase())}
                    autoComplete="off"
                    autoCapitalize="characters"
                    spellCheck={false}
                    placeholder="e.g. OHS-0221"
                    aria-invalid={!!codeError}
                    aria-describedby={codeError ? "dance-code-error" : undefined}
                    className={cn(field, "font-mono tracking-[0.12em]")}
                  />
                  <button type="submit" disabled={checking || !code.trim()} className={cn(yellowBtn, "sm:w-36")}>
                    {checking ? <Loader2 size={16} className="animate-spin" aria-hidden /> : null}
                    {checking ? "Checking…" : "Continue"}
                  </button>
                </div>
                {codeError && (
                  <p id="dance-code-error" role="alert" className="mt-2.5 flex items-start gap-1.5 text-sm text-[#ee9a93]">
                    <CircleAlert size={15} className="mt-0.5 shrink-0" aria-hidden /> {codeError}
                  </p>
                )}
              </form>
            ) : (
              <>
                <div className={cn(panel, "flex items-center justify-between gap-3 px-4 py-2.5 text-xs")}>
                  <span className="flex min-w-0 items-center gap-2 text-[#b3aa9a]">
                    <ShieldCheck size={14} className="shrink-0 text-[#8fdcb0]" aria-hidden />
                    <span className="min-w-0 truncate">
                      Code <b className="whitespace-nowrap font-mono tracking-[0.12em] text-[#efe7d8]">{event.event_code}</b> confirmed
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setEvent(null);
                      setQuery("");
                      setNotice(null);
                    }}
                    className="shrink-0 whitespace-nowrap rounded-[6px] text-[#e5b647] underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e5b647]"
                  >
                    <span className="sm:hidden">Change code</span>
                    <span className="hidden sm:inline">Use a different code</span>
                  </button>
                </div>

                {closed ? (
                  <div className={cn(panel, "p-6 text-center")} role="status">
                    <Music2 size={22} className="mx-auto text-[#e5b647]" aria-hidden />
                    <p className="mt-2 font-semibold">{event.guest_request_settings?.requestsPaused ? "Requests are paused right now" : "Song requests aren't open for this dance yet"}</p>
                    <p className="mt-1 text-sm text-[#b3aa9a]">Check back closer to the dance, or ask your school when requests open.</p>
                  </div>
                ) : (
                  <div className={cn(panel, "p-5 sm:p-6")}>
                    <label htmlFor="dance-search" className={label}>
                      Search by song or artist
                    </label>
                    <div className="relative">
                      <Search size={17} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#8d8577]" aria-hidden />
                      <input
                        id="dance-search"
                        ref={searchRef}
                        type="search"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder="Try a song title or an artist"
                        autoComplete="off"
                        className={cn(field, "pl-10")}
                        data-tour="dance-search"
                      />
                      {shownState === "loading" && <Loader2 size={16} className="absolute right-3.5 top-1/2 -translate-y-1/2 animate-spin text-[#e5b647]" aria-label="Searching" />}
                    </div>

                    {notice && (
                      <p
                        role={notice.kind === "error" ? "alert" : "status"}
                        className={cn(
                          "mt-3 flex items-start gap-2 rounded-[10px] border px-3 py-2.5 text-sm",
                          notice.kind === "ok" ? "border-[#4f9b73]/45 bg-[#4f9b73]/12 text-[#bfeccf]" : "border-[#c85b52]/45 bg-[#c85b52]/12 text-[#ffd0cb]"
                        )}
                        data-tour="dance-confirmation"
                      >
                        {notice.kind === "ok" ? <Check size={16} className="mt-0.5 shrink-0" aria-hidden /> : <CircleAlert size={16} className="mt-0.5 shrink-0" aria-hidden />}
                        {notice.text}
                      </p>
                    )}

                    {shownState === "unavailable" && (
                      <p className="mt-3 text-sm text-[#f4c56e]" role="status">
                        Song search isn&apos;t available right now. Add your song manually below.
                      </p>
                    )}
                    {shownState === "done" && shownResults.length === 0 && (
                      <p className="mt-3 text-sm text-[#b3aa9a]" role="status">
                        No matches for &ldquo;{query.trim()}&rdquo;. Check the spelling, or add it manually below.
                      </p>
                    )}

                    {shownResults.length > 0 && (
                      <ul className="mt-3 divide-y divide-[#c99428]/12 overflow-hidden rounded-[12px] border border-[#c99428]/20" aria-label="Search results" data-tour="dance-results">
                        {shownResults.map((t) => {
                          const done = requestedIds.has(t.id);
                          const blockedExplicit = !!rules?.cleanOnly && t.explicit;
                          return (
                            <li key={t.id} className="flex items-center gap-3 bg-[#0f0f0f] px-3 py-2.5">
                              {t.albumArt ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img src={t.albumArt} alt="" className="h-14 w-14 shrink-0 rounded-[8px] object-cover ring-1 ring-[#c99428]/20" />
                              ) : (
                                <span className="grid h-14 w-14 shrink-0 place-items-center rounded-[8px] bg-[#1d1a14] ring-1 ring-[#c99428]/20" aria-hidden>
                                  <Music2 size={18} className="text-[#e5b647]" />
                                </span>
                              )}
                              <div className="min-w-0 flex-1">
                                <p className="flex items-center gap-1.5 text-sm font-semibold">
                                  {t.explicit && (
                                    <span className="shrink-0 rounded-[3px] bg-[#efe7d8]/85 px-1 text-[10px] font-bold leading-4 text-[#0b0b0b]" title="Explicit" aria-label="Explicit">
                                      E
                                    </span>
                                  )}
                                  <span className="truncate">{t.title}</span>
                                </p>
                                <p className="truncate text-xs text-[#b3aa9a]">{t.artist}</p>
                                {blockedExplicit && <p className="mt-0.5 text-[11px] text-[#f4c56e]">Clean versions only: look for this song without the E.</p>}
                              </div>
                              {done ? (
                                <span className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-[10px] border border-[#4f9b73]/45 px-3 text-xs font-semibold text-[#8fdcb0]">
                                  <Check size={14} aria-hidden /> Requested
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => void send({ title: t.title, artist: t.artist, track: t })}
                                  disabled={!!sending || blockedExplicit}
                                  aria-label={`Request ${t.title} by ${t.artist}`}
                                  className={cn(yellowBtn, "w-[104px] shrink-0")}
                                >
                                  {sending === t.id ? <Loader2 size={15} className="animate-spin" aria-hidden /> : null}
                                  {sending === t.id ? "Sending" : "Request"}
                                </button>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    )}

                    <div className="mt-4 border-t border-[#c99428]/15 pt-3" data-tour="dance-manual">
                      <button
                        type="button"
                        onClick={() => setManualOpen((v) => !v)}
                        aria-expanded={manualOpen}
                        className="flex items-center gap-1.5 rounded-[6px] text-sm font-medium text-[#e5b647] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e5b647]"
                      >
                        <PenLine size={14} aria-hidden /> Add a song manually
                      </button>
                      {manualOpen && (
                        <form
                          className="mt-3 grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end"
                          onSubmit={(e) => {
                            e.preventDefault();
                            if (manualTitle.trim()) void send({ title: manualTitle.trim(), artist: manualArtist.trim() || null });
                          }}
                        >
                          <label className="block">
                            <span className={label}>Song title</span>
                            <input value={manualTitle} onChange={(e) => setManualTitle(e.target.value)} maxLength={200} className={field} placeholder="Song title" />
                          </label>
                          <label className="block">
                            <span className={label}>Artist</span>
                            <input value={manualArtist} onChange={(e) => setManualArtist(e.target.value)} maxLength={200} className={field} placeholder="Artist (optional)" />
                          </label>
                          <button type="submit" disabled={!manualTitle.trim() || !!sending} className={yellowBtn}>
                            {sending === "manual" ? <Loader2 size={15} className="animate-spin" aria-hidden /> : null}
                            {sending === "manual" ? "Sending" : "Request"}
                          </button>
                        </form>
                      )}
                    </div>
                  </div>
                )}
              </>
            )}
          </section>

          {/* Right: guidelines and this student's requests */}
          <aside className="flex min-w-0 flex-col gap-4 lg:sticky lg:top-6">
            <section className={cn(panel, "p-5")} aria-labelledby="dance-guidelines-h" data-tour="dance-guidelines">
              <h2 id="dance-guidelines-h" className="flex items-center gap-2 text-sm font-semibold">
                <ShieldCheck size={16} className="text-[#e5b647]" aria-hidden /> Music Guidelines
              </h2>
              <ul className="mt-3 flex flex-col gap-2 text-sm text-[#d8cfbf]">
                {rules?.cleanOnly && <li>Clean versions only. Songs marked <b className="rounded-[3px] bg-[#efe7d8]/85 px-1 text-[10px] text-[#0b0b0b]">E</b> can&apos;t be requested.</li>}
                {rules?.hasBlocked && <li>Some songs and artists aren&apos;t allowed by the school.</li>}
                {rules?.note && <li className="whitespace-pre-wrap">{rules.note}</li>}
                <li>Every request goes to the DJ, who decides what fits the night.</li>
                <li>Request each song once. Your requests and their status show below.</li>
              </ul>
            </section>

            <section className={cn(panel, "p-5")} aria-labelledby="dance-mine-h" data-tour="dance-my-requests">
              <h2 id="dance-mine-h" className="flex items-center gap-2 text-sm font-semibold">
                <ListMusic size={16} className="text-[#e5b647]" aria-hidden /> My Requests
                {mine.length > 0 && <span className="ml-auto rounded-full border border-[#c99428]/30 px-2 text-[11px] text-[#b3aa9a]">{mine.length}</span>}
              </h2>
              {mine.length === 0 ? (
                <p className="mt-3 text-sm text-[#8d8577]">{event ? "Songs you request show up here, with what the DJ decided." : "Enter your dance code to start requesting."}</p>
              ) : (
                <ul className="mt-3 flex flex-col gap-2.5">
                  {mine.map((m) => {
                    const s = STATUS[m.status] ?? STATUS.pending;
                    return (
                      <li key={m.id} className="flex items-center gap-3">
                        {m.albumArt ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={m.albumArt} alt="" className="h-10 w-10 shrink-0 rounded-[6px] object-cover ring-1 ring-[#c99428]/20" />
                        ) : (
                          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[6px] bg-[#1d1a14] ring-1 ring-[#c99428]/20" aria-hidden>
                            <Music2 size={14} className="text-[#e5b647]" />
                          </span>
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium">{m.title}</p>
                          <p className="truncate text-xs text-[#b3aa9a]">{m.artist ?? "—"}</p>
                        </div>
                        <span className={cn("shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold", s.cls)}>{s.label}</span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </aside>
        </div>
      </main>
    </div>
  );
}
