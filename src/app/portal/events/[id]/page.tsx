"use client";

import { ClientPackageCard } from "@/components/project/client-package-card";
import type { ClientPackageSummary } from "@/lib/client-package";
import { SHARED_PROJECT_TABS } from "@/lib/project-tabs";
import { Suspense, useEffect, useState, use as usePromise } from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { useSearchParams, useRouter } from "next/navigation";
import { GlassCard } from "@/components/ui/glass-card";
import { Button } from "@/components/ui/button";
import { TagPicker } from "@/components/dashboard/tag-picker";
import { SongSlotField } from "@/components/portal/song-slot-field";
import { PortalFilesList } from "@/components/portal/portal-files-list";
import { ClientEventHeader, ClientJourneyPanel, RequestSummary } from "@/components/portal/client-event-layout";
import { PortalBillingPanel } from "@/components/portal/billing-panel";
import { PortalInvoiceCard } from "@/components/invoices/portal-invoice-card";
import { EventAgreementSection } from "@/components/project/event-agreement-section";
import { HoldToSign } from "@/components/portal/hold-to-sign";
import type { IssuedQuote, LinkedInvoice } from "@/components/project/billing-records";
import type { ConversationState } from "@/lib/conversation-state";
import { GuidedTour } from "@/components/admin/guided-tour";
import { TakeTourButton, TourOffer } from "@/components/portal/portal-tour";
import { Tabs } from "@/components/ui/tabs";
import { ProjectDayCards } from "@/components/project/project-day-cards";
import { clientJourney, portalTab } from "@/lib/portal-journey";
import { eventTypePhoto } from "@/lib/project-photos";
import { EVENT_CATEGORY_LABELS } from "@/lib/event-category";
import { PORTAL_THEMES, backdropSettings, resolvePortalTheme } from "@/lib/portal-themes";
import type { PortalHeroExtras } from "@/components/project/portal-hero-panel"; // type-only — erased at build, no runtime import of the admin panel
import { PortalTopHeader } from "@/components/portal/portal-top-header";
import { DjProfileCard } from "@/components/portal/dj-profile-card";
import { ConversationPanel } from "@/components/portal/conversation-panel";
import { planningItems } from "@/lib/portal-planning";
import { PlanningChecklistCard } from "@/components/portal/planning-checklist-card";
import { UpcomingMeetingCard, type PortalMeeting } from "@/components/portal/upcoming-meeting-card";
import { ChangeOrdersPanel, type ChangeOrderData } from "@/components/project/change-orders-panel";
import { SchoolPackagePicker, type SchoolInfo } from "@/components/portal/school/school-booking";
import { SchoolMusicTab, SchoolPlannerTab } from "@/components/portal/school/school-sections";
import { ArrowLeft, X, FileText, Music2, ChevronRight, MessageCircle, Ban, NotebookPen, Contact, Truck, CalendarClock, Disc3, Users, MapPin, CircleCheck } from "lucide-react";
import { Breadcrumbs, Col, FieldGroup, Grid, INPUT, MetricRow, MetricTile, SectionCard } from "@/components/layout/grid";
import type { HeroSettings } from "@/lib/hero-settings";
import type { EventCategory } from "@/lib/event-category";

interface WeddingMusicPlan {
  processional_song?: string;
  wedding_party_entrance_song?: string;
  bride_entrance_song?: string;
  recessional_song?: string;
  bridal_party_order?: string;
  wedding_party?: { name: string; pronunciation?: string }[];
  mc_announcements?: string;
  grand_march_song?: string;
  first_dance_song?: string;
  father_daughter_song?: string;
  mother_son_song?: string;
  special_dances?: string[];
  special_dance_songs?: string;
  games?: string[];
  spotify_ids?: Record<string, string>;
}

interface TimelineEntry {
  time: string;
  label: string;
  note?: string;
}

interface VendorContact {
  role: string;
  name: string;
  phone?: string;
  email?: string;
}

interface EventDetail {
  id: string;
  event_code: string;
  title: string;
  starts_at: string | null;
  ends_at?: string | null;
  hero_image_url?: string | null;
  venue_id?: string | null;
  package_snapshot?: unknown;
  status: string;
  event_type: string | null;
  event_category: EventCategory | null;
  service_type: string | null;
  expected_guests: number | null;
  must_play: string[] | null;
  do_not_play: string[] | null;
  special_requests: string | null;
  wedding_music_plan: WeddingMusicPlan | null;
  wedding_music_plan_sent_at: string | null;
  vendor_contacts: VendorContact[] | null;
  day_timeline: TimelineEntry[] | null;
  weather_backup_plan: string | null;
  vendor_meal_count: number | null;
  venue_load_in_notes: string | null;
  quoted_amount: number | null;
  final_amount: number | null;
  deposit_amount: number | null;
  contract_status: "none" | "draft" | "sent" | "signed" | "void";
  package_id?: string | null;
  couple_display_name: string | null;
  portal_hero_image_url: string | null;
  is_test?: boolean;
  room?: string | null;
  created_at?: string | null;
  billing_contact?: { name?: string; email?: string; phone?: string } | null;
  po_number?: string | null;
  portal_hero_settings: (Partial<HeroSettings> & PortalHeroExtras & { portalTheme?: string | null; backdrop?: unknown }) | null;
  portal_hero_headline_override: string | null;
  portal_hero_subheading_override: string | null;
  timezone: string | null;
  djs: { display_name: string; photo_url: string | null; bio: string | null; hero_settings: Partial<HeroSettings> | null } | null;
  venues: { name: string } | null;
}

interface Branding {
  /** The office's default photo for project pages. */
  projectCover?: string | null;
  imageUrl: string | null;
  heading: string | null;
  subheading: string | null;
}

const SPECIAL_DANCE_OPTIONS = ["Snowball Dance", "Anniversary Dance", "Surprise Guest First Dance", "None"] as const;
const GAME_OPTIONS = ["Shoe Game", "Table Dash Game"] as const;

const SPECIAL_DANCE_INFO: Record<string, string> = {
  "Snowball Dance":
    "An up-tempo song plays as the wedding party is called to the floor and starts dancing. When the music stops, the bridal party each bring back a guest partner — the fun continues until every able-bodied dancer is on the floor.",
  "Anniversary Dance":
    "Every married couple at the wedding takes the floor. The MC asks anyone married less than 12 hours to sit (that's you two), then 1 year, 5 years, 10 years, and so on until only the longest-married couple remains. The bride and groom usually give them a flower and sometimes dance together to one more song."
};

const GAME_INFO: Record<string, string> = {
  "Shoe Game":
    "A reception favorite that tests how well you know each other — you'll each answer questions (who's the better cook, who's funnier) without seeing the other's answer.",
  "Table Dash Game":
    "The wedding party visits every table for a photo within the length of two songs (three if it's a big guest list)."
};

interface Balance {
  totalDueCents: number;
  paidCents: number;
  balanceCents: number;
}

interface ContractInfo {
  id: string;
  status: "draft" | "sent" | "signed" | "void";
  title: string;
  body: string | null;
  file_url: string | null;
  signed_at: string | null;
  signed_by_name: string | null;
  esign_document_id: string | null;
}

/** Every event's tabs, in the order a client works through them. Old tab names (?tab=contracts…) still land on the right one. */
const TABS = SHARED_PROJECT_TABS; // the same names and order the office and the DJ use

/** A school dance: the same parts, named for school staff. */
const SCHOOL_TABS = [
  { key: "overview", label: "Overview" },
  { key: "planner", label: "Event Planner" },
  { key: "music", label: "Music & Requests" },
  { key: "billing", label: "Booking & Billing" },
  { key: "files", label: "Messages & Files" }
] as const;


export default function PortalEventPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<div className="mx-auto max-w-2xl px-4 py-12 text-sm text-muted">Loading...</div>}>
      <PortalEventPageInner params={params} />
    </Suspense>
  );
}

function PortalEventPageInner({ params }: { params: Promise<{ id: string }> }) {
  const { id } = usePromise(params);
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawTab = searchParams.get("tab");

  const [event, setEvent] = useState<EventDetail | null>(null);
  const [balance, setBalance] = useState<Balance | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [savingPlan, setSavingPlan] = useState(false);
  const [planSaved, setPlanSaved] = useState(false);
  const [firstName, setFirstName] = useState<string | null>(null);
  const [staffPreview, setStaffPreview] = useState(false);
  const [hasInvoice, setHasInvoice] = useState<boolean | null>(null);
  const [branding, setBranding] = useState<Branding | null>(null);
  const [questionnaireCompleted, setQuestionnaireCompleted] = useState(false);
  const [lastMessage, setLastMessage] = useState<{ body: string; created_at: string; direction: "inbound" | "outbound"; from_name: string | null } | null>(null);
  const [portalThemeByCategory, setPortalThemeByCategory] = useState<Record<string, string>>({});

  const [mustPlay, setMustPlay] = useState<string[]>([]);
  const [doNotPlay, setDoNotPlay] = useState<string[]>([]);
  const [specialRequests, setSpecialRequests] = useState("");
  const [newMustPlay, setNewMustPlay] = useState("");
  const [newDoNotPlay, setNewDoNotPlay] = useState("");
  const [weddingPlan, setWeddingPlan] = useState<WeddingMusicPlan>({});
  const [vendorContacts, setVendorContacts] = useState<VendorContact[]>([]);
  const [weatherBackupPlan, setWeatherBackupPlan] = useState("");
  const [vendorMealCount, setVendorMealCount] = useState("");
  const [venueLoadInNotes, setVenueLoadInNotes] = useState("");
  const [dayTimeline, setDayTimeline] = useState<TimelineEntry[]>([]);
  const [savingTimeline, setSavingTimeline] = useState(false);
  const [timelineSaved, setTimelineSaved] = useState(false);
  const [checklistCount, setChecklistCount] = useState<number | null>(null);

  const [school, setSchool] = useState<SchoolInfo | null>(null);
  const [venueMedia, setVenueMedia] = useState<{ coverUrl: string | null; isSchool: boolean } | null>(null);
  const [quotes, setQuotes] = useState<IssuedQuote[]>([]);
  const [invoices, setInvoices] = useState<LinkedInvoice[]>([]);
  const [actingAs, setActingAs] = useState<{ role: "advisor" | "billing"; label: string } | null>(null);
  // The package and price chosen on Plan Your Event (or the package builder): the same reading the office and the DJ see.
  const [packageSummary, setPackageSummary] = useState<ClientPackageSummary | null>(null);
  const [canSignPay, setCanSignPay] = useState(true);
  const [conversation, setConversation] = useState<ConversationState | null>(null);
  const [contract, setContract] = useState<ContractInfo | null>(null);
  const [changeOrders, setChangeOrders] = useState<ChangeOrderData[]>([]);
  const [meetings, setMeetings] = useState<PortalMeeting[]>([]);
  const [signName, setSignName] = useState("");
  const [signing, setSigning] = useState(false);
  const [signError, setSignError] = useState<string | null>(null);

  async function load() {
    try {
      const res = await fetch(`/api/portal/events/${id}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load event");
      setEvent(data.event);
      setBalance(data.balance);
      setPortalThemeByCategory(data.portalThemeByCategory ?? {});
      if (data.staffPreview) {
        setStaffPreview(true);
        setFirstName(data.event.clients?.first_name ?? null);
      }
      setSchool(data.school ?? null);
      setVenueMedia(data.venueMedia ?? null);
      setQuotes(data.quotes ?? []);
      setInvoices(data.invoices ?? []);
      setActingAs(data.actingAs ?? null);
      setCanSignPay(data.canSignPay !== false);
      setConversation(data.conversation ?? null);
      setContract(data.contract ?? null);
      setChangeOrders(data.changeOrders ?? []);
      setMeetings(data.meetings ?? []);
      setMustPlay(data.event.must_play ?? []);
      setDoNotPlay(data.event.do_not_play ?? []);
      setSpecialRequests(data.event.special_requests ?? "");
      setWeddingPlan(data.event.wedding_music_plan ?? {});
      setVendorContacts(data.event.vendor_contacts ?? []);
      setWeatherBackupPlan(data.event.weather_backup_plan ?? "");
      setVendorMealCount(data.event.vendor_meal_count != null ? String(data.event.vendor_meal_count) : "");
      setVenueLoadInNotes(data.event.venue_load_in_notes ?? "");
      setDayTimeline(data.event.day_timeline ?? []);
      fetch(`/api/portal/events/${id}/package-summary`)
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => setPackageSummary(d?.summary ?? null))
        .catch(() => undefined);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    }
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetches for this event, doesn't set state synchronously from a prop
    load();
    fetch("/api/portal/me")
      .then((r) => r.json())
      .then((data) => data.client && setFirstName(data.client.first_name ?? null))
      .catch(() => {});
    fetch("/api/branding")
      .then((r) => r.json())
      .then((data) => setBranding(data.portalHero ?? null))
      .catch(() => {});
    fetch(`/api/portal/events/${id}/questionnaire`)
      .then((r) => r.json())
      .then((data) => setQuestionnaireCompleted(!!data.response?.completed_at))
      .catch(() => {});
    fetch(`/api/portal/events/${id}/messages`)
      .then((r) => r.json())
      .then((data) => setLastMessage(data.messages?.[data.messages.length - 1] ?? null))
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  // Pop-ups render on <body>: give it the same look while this page is open.
  const bodyTheme = event ? resolvePortalTheme(event.event_category, event.portal_hero_settings?.portalTheme, portalThemeByCategory) : null;
  useEffect(() => {
    if (!bodyTheme) return;
    const body = document.body;
    body.dataset.portalTheme = bodyTheme;
    if (PORTAL_THEMES.find((t) => t.id === bodyTheme)?.dark) body.dataset.portalThemeDark = "";
    else delete body.dataset.portalThemeDark;
    return () => {
      delete body.dataset.portalTheme;
      delete body.dataset.portalThemeDark;
    };
  }, [bodyTheme]);


  /** Songs, notes, vendors and day-of logistics: one save (the wedding plan and timeline keep their own). */
  async function handleSaveAll() {
    setSaving(true);
    setSaved(false);
    setError(null);
    try {
      const res = await fetch(`/api/portal/events/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mustPlay,
          doNotPlay,
          specialRequests,
          vendorContacts,
          weatherBackupPlan: weatherBackupPlan || null,
          vendorMealCount: vendorMealCount ? Number(vendorMealCount) : null,
          venueLoadInNotes: venueLoadInNotes || null
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save");
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveMusicPlan() {
    setSavingPlan(true);
    setPlanSaved(false);
    setError(null);
    try {
      const res = await fetch(`/api/portal/events/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ weddingMusicPlan: weddingPlan })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save");
      setPlanSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setSavingPlan(false);
    }
  }


  async function handleSign(): Promise<boolean> {
    if (signName.trim().length < 2) {
      setSignError("Enter your full legal name.");
      return false;
    }
    setSigning(true);
    setSignError(null);
    try {
      const res = await fetch(`/api/portal/events/${id}/sign`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fullName: signName.trim() })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to sign");
      await load();
      return true;
    } catch (err) {
      setSignError(err instanceof Error ? err.message : "Something went wrong.");
      return false;
    } finally {
      setSigning(false);
    }
  }

  if (error && !event) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-12">
        <p className="text-sm text-status-declined">{error}</p>
        <Link href="/portal" className="mt-4 inline-block text-sm text-gold">← Back to your events</Link>
      </div>
    );
  }

  if (!event) {
    return <div className="mx-auto max-w-2xl px-4 py-12 text-sm text-muted">Loading...</div>;
  }

  function updatePlan<K extends keyof WeddingMusicPlan>(key: K, value: WeddingMusicPlan[K]) {
    setWeddingPlan((prev) => ({ ...prev, [key]: value }));
  }

  function updateSong(key: string, text: string, spotifyId?: string) {
    setWeddingPlan((prev) => {
      const ids = { ...(prev.spotify_ids ?? {}) };
      if (spotifyId) ids[key] = spotifyId;
      else delete ids[key];
      return { ...prev, [key]: text, spotify_ids: ids };
    });
  }

  function goTo(tab: string) {
    router.push(`/portal/events/${id}?tab=${tab}`);
  }

  const isWedding = event.event_category === "wedding";
  const isSchool = !!school || event.event_category === "school_dance" || !!venueMedia?.isSchool;
  const activeTab = portalTab(rawTab, !!school);
  // Same banner as Project Detail: the portal's own photo (Customize Portal), else the project's
  // banner, else a photo for the event type.
  const uploadedBanner = event.portal_hero_image_url ?? event.hero_image_url ?? null;
  const heroImage = uploadedBanner ?? eventTypePhoto(event.event_category, "banner", { school: isSchool });
  const heroSettings = event.portal_hero_image_url ? event.portal_hero_settings : null;
  const headline = event.portal_hero_headline_override ?? branding?.heading ?? null;
  const displayName = event.couple_display_name ?? event.title;
  const theme = resolvePortalTheme(event.event_category, event.portal_hero_settings?.portalTheme, portalThemeByCategory);
  const themeDark = PORTAL_THEMES.find((t) => t.id === theme)?.dark ?? false;
  const backdrop = backdropSettings(event.portal_hero_settings?.backdrop);
  const musicPlanOpen = !!event.wedding_music_plan_sent_at;
  const tabHref = (tab: string) => `/portal/events/${id}?tab=${tab}`;
  const journey = clientJourney({
    status: event.status,
    school: !!school,
    packageChosen: !!event.package_id || !!event.package_snapshot || !!packageSummary,
    quoted: event.quoted_amount != null || event.final_amount != null,
    contractStatus: contract?.status ?? event.contract_status,
    totalDueCents: balance?.totalDueCents ?? 0,
    paidCents: balance?.paidCents ?? 0,
    balanceCents: balance?.balanceCents ?? 0,
    cannotSignPay: !!school && !school.canSignPay,
    startsAt: event.starts_at
  });
  // Welcome the client by name; the type of event goes underneath (never an internal title like "Wedding inquiry").
  const welcomeName = (isWedding && event.couple_display_name) || firstName || null;
  const categoryLabel = (event.event_category && EVENT_CATEGORY_LABELS[event.event_category]) || null;
  const eventSubtitle = event.event_type && (!categoryLabel || event.event_type.toLowerCase() !== categoryLabel.toLowerCase()) && !/inquiry/i.test(event.event_type) ? `${event.event_type}${categoryLabel ? ` · ${categoryLabel}` : ""}` : categoryLabel ? `Your ${categoryLabel.toLowerCase()}` : "Your event";
  const planning = planningItems({
    eventId: id,
    school: !!school,
    wedding: isWedding,
    secured: journey.lock.locked,
    qr: !!school?.liveRequests?.included,
    startsAt: event.starts_at,
    done: {
      details: questionnaireCompleted,
      music: !!(event.must_play?.length || (school?.music?.cues?.length ?? 0) > 0),
      first_dance: !!weddingPlan.first_dance_song,
      timeline: dayTimeline.filter((t) => t.label?.trim()).length > 1,
      venue: !!(event.venue_load_in_notes || event.room),
      meeting: meetings.length > 0
    }
  });
  const headerStats = [
    { label: "Package", value: (school?.requested?.name as string | undefined) ?? (event.package_snapshot as { name?: string } | null)?.name ?? packageSummary?.packageName ?? "Not chosen yet" },
    { label: "Guests", value: event.expected_guests != null ? String(event.expected_guests) : "—" },
    { label: "Your DJ", value: event.djs?.display_name ?? "To be assigned" }
  ];

  return (
    <div data-portal-theme={theme} data-portal-theme-dark={themeDark ? "" : undefined} className="relative isolate min-h-dvh">
      {/* The event banner, heavily blurred and desaturated: colour near the header, fading to the workspace behind the tabs and cards. */}
      {heroImage && backdrop.enabled && (
        <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[900px] overflow-hidden">
          <div className="absolute inset-0 scale-125 bg-cover bg-center blur-[64px] saturate-[0.45]" style={{ backgroundImage: `url(${heroImage})`, opacity: backdrop.strength / 100 }} />
          <div className="absolute inset-0 bg-[linear-gradient(to_bottom,transparent_0%,color-mix(in_srgb,var(--background)_55%,transparent)_45%,var(--background)_92%)]" />
        </div>
      )}

      <PortalTopHeader eventId={id} firstName={firstName} exitHref={staffPreview ? `/admin/events/${id}` : null} />
      {staffPreview && (
        <div className="sticky top-0 z-40 border-b border-[#4c86ff]/30 bg-[#eaf1ff] px-4 py-2 text-center text-xs text-[#24418a]" data-tour="portal-preview-banner">
          {event.is_test ? (
            <span className="flex flex-wrap items-center justify-center gap-2">
              <b className="rounded bg-[#b42318] px-1.5 py-0.5 text-[10px] tracking-wide text-white">TEST</b>
              Test project: nothing here emails, texts, charges cards or syncs to Google Calendar.
              <label className="flex items-center gap-1">
                Act as
                <select
                  value={actingAs?.role ?? "view"}
                  onChange={(e) => {
                    const v = e.target.value;
                    document.cookie = v === "view" ? "dcdj_test_role=; path=/; max-age=0" : `dcdj_test_role=${v}; path=/; max-age=28800; samesite=lax`;
                    void load();
                  }}
                  className="rounded border border-[#4c86ff]/40 bg-white px-1.5 py-0.5"
                  data-tour="portal-act-as"
                >
                  <option value="view">Viewing only</option>
                  <option value="advisor">School advisor</option>
                  <option value="billing">Billing contact</option>
                </select>
              </label>
              {actingAs && <span>· acting as {actingAs.label}</span>}
            </span>
          ) : (
            <>Admin preview: you&apos;re seeing exactly what the client sees. Changes and payments here only work from the client&apos;s own login.</>
          )}
          {" "}
          <Link href={`/admin/events/${id}`} onClick={() => { document.cookie = "dcdj_test_role=; path=/; max-age=0"; }} className="ml-1 font-semibold underline underline-offset-2">Back to the project</Link>
        </div>
      )}

      <div className="px-[4%] pb-16 pt-6">
        <div className="mb-4 flex items-center justify-between gap-3">
          <Link href="/portal" className="flex items-center gap-1.5 rounded-[6px] text-sm text-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold">
            <ArrowLeft size={14} /> Your events
          </Link>
          <div className="flex items-center gap-3">
            <TakeTourButton school={!!school} />
          </div>
        </div>

        {/* The tabs come first: the page's menu. They stay in view while scrolling (staff previews have their banner pinned there instead). */}
        <div className={cn("-mx-[4%] mb-6 border-b border-border bg-background px-[4%]", !staffPreview && "sticky top-0 z-30")} data-tour="portal-tabs">
          <Tabs items={school ? SCHOOL_TABS : TABS} active={activeTab} hrefFor={tabHref} emphasis />
        </div>

        <TourOffer school={!!school} name={firstName} />
        <GuidedTour />

        {activeTab === "overview" ? (
          <>
          <ClientEventHeader
            photo={heroImage}
            uploaded={!!event.portal_hero_image_url}
            heroSettings={heroSettings}
            eyebrow={headline ?? ""}
            title={displayName}
            welcomeName={welcomeName}
            subtitle={eventSubtitle}
            startsAt={event.starts_at}
            endsAt={event.ends_at ?? null}
            timezone={event.timezone}
            venueName={event.venues?.name ?? null}
            stats={headerStats}
            messageHref={tabHref("files")}
            dateConfirmed={journey.lock.locked ? true : ["confirmed", "live", "ended"].includes(event.status) ? "held" : false}
          />

          <div className="mt-6">
            <ClientJourneyPanel journey={journey} planning={planning} callHref={event.status === "declined" ? undefined : `/portal/events/${id}/plan?call=1`} actionHref={(a) => (a.path === "package" ? `/portal/events/${id}/package` : a.path === "plan" ? `/portal/events/${id}/plan` : tabHref(a.tab ?? "overview"))} />
          </div>
          </>
        ) : (
          <p className="mb-2 text-sm text-muted" data-testid="portal-tab-context">
            <span className="font-display text-lg text-foreground">{eventSubtitle}</span>
            {event.starts_at ? ` · ${new Date(event.starts_at).toLocaleDateString(undefined, { timeZone: event.timezone ?? undefined, weekday: "short", month: "short", day: "numeric", year: "numeric" })}` : ""}
            {event.venues?.name ? ` · ${event.venues.name}` : ""}
          </p>
        )}

        {activeTab === "overview" && (
          <div className="mt-6 flex flex-col gap-6">
            <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]" data-tour="portal-communications">
              <div className="flex min-w-0 flex-col gap-6">
                <ChangeOrdersPanel
                  changeOrders={changeOrders}
                  role="client"
                  onAcknowledge={async (changeOrderId, fullName) => {
                    const res = await fetch(`/api/portal/events/${id}/change-orders/${changeOrderId}/acknowledge`, {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ fullName })
                    });
                    const data = await res.json();
                    if (!res.ok) throw new Error(data.error || "Failed to acknowledge");
                    setChangeOrders((prev) => prev.map((c) => (c.id === changeOrderId ? data.changeOrder : c)));
                  }}
                />

                {!school && packageSummary && <ClientPackageCard summary={packageSummary} audience="client" eventId={id} />}

                <UpcomingMeetingCard meetings={meetings} />

                {isWedding && journey.lock.locked && <PlanningChecklistCard eventId={id} />}

                <GlassCard className="flex flex-col gap-1">
                  <div className="mb-1 flex items-center justify-between">
                    <p className="text-xs font-semibold uppercase tracking-[2.5px] text-muted">Recent messages</p>
                    <Link href={tabHref("files")} className="rounded-[6px] text-xs font-medium text-gold-dim hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold">
                      View all
                    </Link>
                  </div>
                  {lastMessage ? (
                    <Link href={tabHref("files")} className="flex items-center gap-3 rounded-[10px] px-1 py-2 text-left hover:bg-panel/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-panel text-xs font-semibold text-muted">
                        {(lastMessage.direction === "inbound" ? "You" : (lastMessage.from_name ?? "DJ")).slice(0, 2).toUpperCase()}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm">{lastMessage.body}</span>
                        <span className="text-xs text-muted">{new Date(lastMessage.created_at).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</span>
                      </span>
                      <ChevronRight size={15} className="shrink-0 text-muted" />
                    </Link>
                  ) : (
                    <p className="flex items-center gap-2 px-1 py-2 text-xs text-muted">
                      <MessageCircle size={14} /> No messages yet. Say hello from Messages &amp; Files.
                    </p>
                  )}
                </GlassCard>
                {!["confirmed", "live", "ended"].includes(event.status) && (
                  <div>
                    <RequestSummary
                      submittedAt={event.created_at ?? null}
                      statusLabel={event.status === "declined" ? "Not available" : school?.requested?.name ? `Package requested: ${school.requested.name}` : "Request received; waiting on Digital Crate DJs"}
                      items={[
                        { label: "Event", value: event.event_type },
                        { label: "Date", value: event.starts_at ? new Date(event.starts_at).toLocaleDateString(undefined, { timeZone: event.timezone ?? undefined, weekday: "short", month: "short", day: "numeric", year: "numeric" }) : null },
                        { label: "Time", value: event.starts_at ? `${new Date(event.starts_at).toLocaleTimeString(undefined, { timeZone: event.timezone ?? undefined, hour: "numeric", minute: "2-digit" })}${event.ends_at ? `–${new Date(event.ends_at).toLocaleTimeString(undefined, { timeZone: event.timezone ?? undefined, hour: "numeric", minute: "2-digit" })}` : ""}` : null },
                        { label: "Venue", value: event.venues?.name ?? null },
                        { label: "Room", value: event.room || "Not given yet" },
                        { label: isSchool ? "Students" : "Guests", value: event.expected_guests != null ? String(event.expected_guests) : null },
                        { label: "Package", value: school?.requested?.name ?? (event.package_snapshot as { name?: string } | null)?.name ?? packageSummary?.packageName ?? null }
                      ]}
                    />
                  </div>
                )}
              </div>

              <DjProfileCard
                name={event.djs?.display_name ?? null}
                photoUrl={event.djs?.photo_url ?? null}
                heroSettings={event.djs?.hero_settings ?? null}
                bio={event.djs?.bio ?? null}
                status={event.status}
                onStartConversation={() => goTo("files")}
              />
            </div>

            <ProjectDayCards
              eventId={id}
              isWedding={false}
              venueName={event.venues?.name ?? null}
              venueId={event.venue_id ?? null}
              venuePhotoUrl={venueMedia?.coverUrl ?? null}
              roomName={event.room ?? null}
              isSchool={isSchool}
              category={event.event_category}
              startsAt={event.starts_at}
              endsAt={event.ends_at ?? null}
              timezone={event.timezone}
              serviceType={event.service_type}
              guests={event.expected_guests}
              venueHref={tabHref(school ? "planner" : "music") + (school ? "" : "#music-logistics")}
              eventHref={tabHref(school ? "planner" : "music")}
            />

          </div>
        )}

      {school && activeTab === "planner" && (
        <SchoolPlannerTab eventId={id} initialTimeline={event.day_timeline ?? []} initialLoadIn={event.venue_load_in_notes ?? ""} initialContacts={event.vendor_contacts ?? []} />
      )}

      {school && activeTab === "music" && (
        <SchoolMusicTab eventId={id} info={school} initialMust={event.must_play ?? []} initialSkip={event.do_not_play ?? []} eventCode={event.event_code} title={displayName} />
      )}

      {school && activeTab === "billing" && (
        <div className="mt-6">
          <SchoolPackagePicker eventId={id} info={school} booked={journey.lock.locked} onRequested={() => void load()} />
          <div className="mt-6">
            <PortalBillingPanel
              eventId={id}
              quotes={quotes}
              invoices={invoices}
              canSeeInvoices={canSignPay}
              school
              billingContact={event.billing_contact ?? null}
              poNumber={event.po_number ?? null}
              onSaved={() => void load()}
            />
          </div>
          {!school.canSignPay && (
            <p className="mt-4 rounded-[12px] border border-border bg-panel/60 px-4 py-3 text-sm text-muted">
              You can request a package and plan the dance. Signing the contract and paying are limited to school staff marked as allowed to sign and pay.
            </p>
          )}
        </div>
      )}

      {activeTab === "files" && (
        <div className="mt-6 grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_400px]" data-tour="portal-files">
          <section aria-labelledby="messages-h" className="min-w-0">
            <h2 id="messages-h" className="mb-1 font-display text-[26px] leading-tight">Messages</h2>
            {conversation?.owes && (
              <p className="mb-3 text-sm text-muted" data-tour="portal-reply-owed">
                {conversation.owes === "client" ? "Digital Crate DJs replied. Your turn." : "Sent. Waiting on Digital Crate DJs to reply."}
              </p>
            )}
            <ConversationPanel eventId={id} />
          </section>
          <section aria-labelledby="files-h" className="min-w-0">
            <h2 id="files-h" className="mb-3 font-display text-[26px] leading-tight">Files</h2>
            <PortalFilesList eventId={id} />
          </section>
        </div>
      )}

      {!school && activeTab === "billing" && (quotes.length > 0 || (canSignPay && invoices.length > 0)) && (
        <div className="mt-6">
          <PortalBillingPanel eventId={id} quotes={quotes} invoices={invoices} canSeeInvoices={canSignPay} school={false} billingContact={null} poNumber={null} onSaved={() => void load()} />
        </div>
      )}

      {activeTab === "billing" && (
        <div className="mt-6" data-tour="portal-billing">
          {staffPreview && (
            // Staff looking at this client's portal: make, edit and send the agreement right here. Clients never see this box.
            <section className="mb-8 rounded-[14px] border-2 border-dashed border-gold/60 bg-gold/5 p-4" aria-labelledby="office-agreement-tools" data-tour="portal-office-agreement">
              <h2 id="office-agreement-tools" className="text-sm font-semibold">
                Office tools: agreement &amp; invoice <span className="font-normal text-muted">(only staff see this box)</span>
              </h2>
              <p className="mb-3 text-xs text-muted">Draft the agreement from a template or the standard agreement, edit it, and send it. Below this box is exactly what the client sees.</p>
              <EventAgreementSection eventId={id} onChanged={() => void load()} printHref={`/admin/events/${id}/invoice`} />
            </section>
          )}
          {!school && packageSummary && (
            <section className="mb-8" aria-labelledby="your-package-h">
              <h2 id="your-package-h" className="mb-3 font-display text-[26px] leading-tight">Your package</h2>
              <ClientPackageCard summary={packageSummary} audience="client" eventId={id} className="max-w-xl" />
            </section>
          )}
          <h2 className="mb-3 font-display text-[26px] leading-tight">Contract</h2>
          {contract ? (
            <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
            <GlassCard neon className="flex min-w-0 flex-col gap-3">
              <p className="text-sm font-semibold">{contract.title}</p>

              {contract.file_url && (
                <a href={contract.file_url} target="_blank" rel="noreferrer" className="flex items-center gap-1.5 text-sm text-gold hover:underline">
                  <FileText size={14} /> View contract document
                </a>
              )}
              {contract.body ? (
                <div className="max-h-[32rem] overflow-y-auto whitespace-pre-wrap rounded-[10px] border border-black/10 bg-panel/60 p-4 text-sm leading-relaxed">{contract.body}</div>
              ) : (
                !contract.file_url && <p className="text-sm text-muted">The contract text will appear here.</p>
              )}
            </GlassCard>

            <GlassCard className="flex flex-col gap-3 lg:sticky lg:top-6">
              <p className="text-sm font-semibold">{contract.status === "signed" ? "Signed" : "Sign your contract"}</p>
              {contract.status === "signed" ? (
                <p className="text-sm text-status-approved">
                  Signed {contract.esign_document_id ? "via SignWell" : `by ${contract.signed_by_name}`} on{" "}
                  {contract.signed_at ? new Date(contract.signed_at).toLocaleDateString() : "—"}
                </p>
              ) : school && !school.canSignPay ? (
                <p className="text-sm text-muted">Ready to sign. A school staff member allowed to sign and pay needs to sign it.</p>
              ) : contract.esign_document_id ? (
                <p className="text-sm text-muted">
                  We sent a secure link to sign this contract to your email. Check your inbox (and spam folder) — once you sign there, it&rsquo;ll show as signed here automatically.
                </p>
              ) : (
                <div className="flex flex-col gap-2">
                  <p className="text-xs text-muted">Typing your full legal name below and holding Sign counts as your electronic signature on this contract.</p>
                  <label htmlFor="portal-sign-name" className="text-xs font-semibold">Your full legal name</label>
                  <input
                    id="portal-sign-name"
                    value={signName}
                    onChange={(e) => setSignName(e.target.value)}
                    autoComplete="name"
                    className="rounded-[10px] border border-black/10 bg-panel px-4 py-2.5 text-sm focus:border-gold focus:outline-none"
                  />
                  {signError && <p className="text-xs text-status-declined">{signError}</p>}
                  <HoldToSign onConfirm={handleSign} disabled={signing} label="Hold to sign" />
                </div>
              )}
            </GlassCard>
            </div>
          ) : (
            <GlassCard className="flex max-w-2xl flex-col gap-1">
              <p className="text-sm font-semibold">No contract yet</p>
              <p className="text-sm text-muted">Your contract will show up here once it&rsquo;s sent.</p>
            </GlassCard>
          )}
        </div>
      )}

      {activeTab === "forms" && (
        <div className="mt-6 grid items-start gap-6 md:grid-cols-2">
          <GlassCard neon className="flex flex-col gap-2">
            <p className="text-sm font-semibold">Planning Questionnaire</p>
            <p className="text-sm text-muted">A quick, guided walkthrough to tell us everything about your event — songs, timeline, and all the details your DJ needs.</p>
            <Link href={`/portal/questionnaire/${id}`} className="w-fit">
              <Button variant="cta">{questionnaireCompleted ? "Review Questionnaire →" : "Open Questionnaire →"}</Button>
            </Link>
          </GlassCard>

          {(event.event_type || event.service_type || event.expected_guests) && (
            <GlassCard className="flex flex-col gap-2">
              <p className="text-sm font-semibold">Your booking</p>
              {event.event_type && <Row label="Event type" value={event.event_type} />}
              {event.service_type && <Row label="Service" value={event.service_type} />}
              {event.expected_guests != null && <Row label="Expected guests" value={String(event.expected_guests)} />}
            </GlassCard>
          )}
        </div>
      )}


      {!school && activeTab === "music" && (
        <div className="mt-6 flex flex-col gap-5" data-tour="portal-music-grid">
          {/* Header: where you are, what this is, and the one save for this page. */}
          <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
            <div className="min-w-0 max-w-3xl">
              <Breadcrumbs items={[{ label: "Your events", href: "/portal" }, { label: displayName, href: tabHref("overview") }, { label: "Music" }]} className="mb-1.5" />
              <h2 className="font-display text-[30px] font-light leading-tight sm:text-[34px]">{isWedding ? "Wedding Music Plan" : "Music & Planning"}</h2>
              <p className="mt-1 text-sm text-muted">
                Plan the music, logistics and key details for your {isWedding ? "wedding" : "event"}.
                {isWedding && !musicPlanOpen ? " Your DJ sends the wedding music plan once your deposit is in — check back after your first payment." : ""}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              {saved && !saving && <span role="status" className="text-sm text-status-approved">Saved</span>}
              <Button variant="cta" onClick={handleSaveAll} disabled={saving} className="w-fit" data-tour="portal-music-save">
                {saving ? "Saving..." : "Save changes"}
              </Button>
            </div>
          </div>
          <nav aria-label="On this page" className="-mx-1 overflow-x-auto px-1 pb-1">
            <ul className="flex w-max gap-2 sm:w-auto sm:flex-wrap">
              {[
                { href: "#music-songs", label: "Songs" },
                { href: "#music-notes", label: "Notes" },
                { href: "#music-logistics", label: "Vendors & logistics" },
                ...(isWedding ? [{ href: "#music-plan", label: "Wedding plan" }] : [])
              ].map((l) => (
                <li key={l.href}>
                  <a href={l.href} className="inline-flex h-9 items-center whitespace-nowrap rounded-full border border-border px-4 text-sm hover:border-gold/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold">
                    {l.label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
          {error && <p role="alert" className="text-sm text-status-declined">{error}</p>}

          {/* Summary: only what this event's record has. */}
          <MetricRow>
            {event.djs?.display_name && <MetricTile icon={Disc3} label="Your DJ" value={event.djs.display_name} />}
            {event.expected_guests != null && <MetricTile icon={Users} label="Guest count" value={`${event.expected_guests} guests`} />}
            {event.venues?.name && <MetricTile icon={MapPin} label="Venue" value={event.venues.name} />}
            <MetricTile
              icon={CircleCheck}
              label={isWedding ? "Plan status" : "Song lists"}
              tone="gold"
              value={isWedding ? (musicPlanOpen ? (weddingPlan.first_dance_song ? "Planning in progress" : "Ready to start") : "Not sent yet") : `${mustPlay.length} must-play · ${doNotPlay.length} skip`}
            />
          </MetricRow>

          {!isWedding && (
            <p className="text-sm text-muted">Build your night below — tell your DJ exactly what to play and what to skip.</p>
          )}

          <Grid>
            <Col span={6} id="music-songs" className="scroll-mt-6">
              <SectionCard icon={Music2} title="Must-Play List" description="Songs you definitely want played (first dance, favourites, crowd-pleasers).">
                <SongList items={mustPlay} onRemove={(i) => setMustPlay(mustPlay.filter((_, idx) => idx !== i))} emptyText="No songs added yet." />
                <div className="flex gap-2">
                  <label className="sr-only" htmlFor="must-play-new">Add a must-play song</label>
                  <input
                    id="must-play-new"
                    value={newMustPlay}
                    onChange={(e) => setNewMustPlay(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && newMustPlay.trim()) {
                        e.preventDefault();
                        setMustPlay([...mustPlay, newMustPlay.trim()]);
                        setNewMustPlay("");
                      }
                    }}
                    placeholder="Song title — Artist"
                    className={INPUT}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (newMustPlay.trim()) {
                        setMustPlay([...mustPlay, newMustPlay.trim()]);
                        setNewMustPlay("");
                      }
                    }}
                    className="shrink-0 rounded-[10px] border border-black/10 px-4 text-sm font-medium hover:border-gold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"
                  >
                    Add
                  </button>
                </div>
              </SectionCard>
            </Col>
            <Col span={6}>
              <SectionCard icon={Ban} title="Do-Not-Play List" description="Songs or artists you'd like your DJ to avoid.">
                <SongList items={doNotPlay} onRemove={(i) => setDoNotPlay(doNotPlay.filter((_, idx) => idx !== i))} emptyText="No songs added yet." />
                <div className="flex gap-2">
                  <label className="sr-only" htmlFor="do-not-play-new">Add a song to skip</label>
                  <input
                    id="do-not-play-new"
                    value={newDoNotPlay}
                    onChange={(e) => setNewDoNotPlay(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && newDoNotPlay.trim()) {
                        e.preventDefault();
                        setDoNotPlay([...doNotPlay, newDoNotPlay.trim()]);
                        setNewDoNotPlay("");
                      }
                    }}
                    placeholder="Song title — Artist"
                    className={INPUT}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (newDoNotPlay.trim()) {
                        setDoNotPlay([...doNotPlay, newDoNotPlay.trim()]);
                        setNewDoNotPlay("");
                      }
                    }}
                    className="shrink-0 rounded-[10px] border border-black/10 px-4 text-sm font-medium hover:border-gold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"
                  >
                    Add
                  </button>
                </div>
              </SectionCard>
            </Col>

            <Col span={isWedding && checklistCount !== 0 ? 8 : 12} id="music-notes" className="scroll-mt-6">
              <SectionCard icon={NotebookPen} title="Notes for your DJ" description="Preferred genres, transitions, announcements and anything else your DJ should know.">
                <label className="sr-only" htmlFor="notes-for-dj">Notes for your DJ</label>
                <textarea
                  id="notes-for-dj"
                  value={specialRequests}
                  onChange={(e) => setSpecialRequests(e.target.value)}
                  placeholder="Timeline details, anything else your DJ should know..."
                  className={`${INPUT} min-h-[140px] max-w-[72ch] resize-y px-4 py-2.5`}
                />
              </SectionCard>
            </Col>
            {isWedding && checklistCount !== 0 && (
              <Col span={4}>
                <PlanningChecklistCard eventId={id} onCount={setChecklistCount} className="p-5 sm:p-6" />
              </Col>
            )}

            <Col span={4} id="music-logistics" className="scroll-mt-6" stretch>
              <SectionCard icon={Contact} title="Vendor Contacts" description="Photographer, planner, venue coordinator and anyone else your DJ should know.">
                {vendorContacts.length === 0 && <p className="text-sm text-muted">No vendors added yet.</p>}
                {vendorContacts.map((v, i) => (
                  <fieldset key={i} className="grid grid-cols-2 gap-2 rounded-[12px] border border-border p-2.5">
                    <legend className="sr-only">Vendor {i + 1}</legend>
                    <input aria-label="Role" value={v.role} onChange={(e) => setVendorContacts(vendorContacts.map((x, idx) => (idx === i ? { ...x, role: e.target.value } : x)))} placeholder="Role (e.g. Photographer)" className={INPUT} />
                    <input aria-label="Name" value={v.name} onChange={(e) => setVendorContacts(vendorContacts.map((x, idx) => (idx === i ? { ...x, name: e.target.value } : x)))} placeholder="Name" className={INPUT} />
                    <input aria-label="Phone" type="tel" value={v.phone ?? ""} onChange={(e) => setVendorContacts(vendorContacts.map((x, idx) => (idx === i ? { ...x, phone: e.target.value } : x)))} placeholder="Phone" className={INPUT} />
                    <input aria-label="Email" type="email" value={v.email ?? ""} onChange={(e) => setVendorContacts(vendorContacts.map((x, idx) => (idx === i ? { ...x, email: e.target.value } : x)))} placeholder="Email" className={INPUT} />
                    <button
                      type="button"
                      onClick={() => setVendorContacts(vendorContacts.filter((_, idx) => idx !== i))}
                      className="col-span-2 justify-self-end rounded-[8px] px-2 py-0.5 text-xs text-muted hover:text-status-declined focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"
                    >
                      Remove
                    </button>
                  </fieldset>
                ))}
                <Button variant="secondary" size="sm" className="w-fit" onClick={() => setVendorContacts([...vendorContacts, { role: "", name: "" }])}>
                  + Add vendor
                </Button>
              </SectionCard>
            </Col>
            <Col span={4} stretch>
              <SectionCard icon={Truck} title="Venue & Load-in" description="Venue access, parking and load-in details.">
                <FieldGroup label="Load-in / parking notes" htmlFor="venue-load-in">
                  <textarea id="venue-load-in" value={venueLoadInNotes} onChange={(e) => setVenueLoadInNotes(e.target.value)} placeholder="Loading dock, parking instructions, load-in time..." className={`${INPUT} min-h-[96px] resize-y`} />
                </FieldGroup>
              </SectionCard>
            </Col>
            <Col span={4} stretch>
              <SectionCard icon={CalendarClock} title="Day-of Logistics" description="Final details to help the day run smoothly.">
                <FieldGroup label="Vendor meal count" htmlFor="vendor-meals" size="short">
                  <input id="vendor-meals" type="number" min={0} inputMode="numeric" value={vendorMealCount} onChange={(e) => setVendorMealCount(e.target.value)} placeholder="0" className={INPUT} />
                </FieldGroup>
                <FieldGroup label="Weather backup plan (outdoor ceremony/reception)" htmlFor="weather-plan">
                  <textarea id="weather-plan" value={weatherBackupPlan} onChange={(e) => setWeatherBackupPlan(e.target.value)} placeholder="What happens if it rains — alternate location, tent, timing change..." className={`${INPUT} min-h-[80px] resize-y`} />
                </FieldGroup>
              </SectionCard>
            </Col>
          </Grid>

          <div className="flex flex-wrap items-center gap-3">
            <Button variant="cta" onClick={handleSaveAll} disabled={saving} className="w-fit">
              {saving ? "Saving..." : "Save changes"}
            </Button>
            {saved && !saving && <span role="status" className="text-sm text-status-approved">Saved</span>}
            <span className="text-xs text-muted">Saves your songs, notes, vendors and logistics.</span>
          </div>

          {isWedding && (
            <section id="music-plan" aria-label="Wedding Music Plan" className="glass-card flex scroll-mt-6 flex-col gap-6 p-5 sm:p-6">
          {isWedding ? (
            !event.wedding_music_plan_sent_at ? (
              <div className="flex flex-col gap-1">
                <p className="text-base font-semibold">Wedding Music Plan</p>
                <p className="text-sm text-muted">Your DJ sends this planning form once your deposit is in — check back after your first payment.</p>
              </div>
            ) : (
              <>
                <div>
                  <p className="font-display text-2xl font-light">Wedding Music Plan</p>
                  <p className="mt-1 text-sm text-muted">Type each song yourself, or search Spotify to fill it in for you. Changes save separately from the rest of this page.</p>
                </div>

                <div className="grid gap-6 sm:grid-cols-2">
                  <div>
                    <p className="mb-3 border-b border-border pb-2 text-xs font-semibold uppercase tracking-wide text-gold">Ceremony</p>
                    <div className="flex flex-col gap-3">
                      <SongSlotField label="Processional Song" value={weddingPlan.processional_song ?? ""} onChange={(v, sid) => updateSong("processional_song", v, sid)} />
                      <SongSlotField label="Wedding Party Entrance Song" value={weddingPlan.wedding_party_entrance_song ?? ""} onChange={(v, sid) => updateSong("wedding_party_entrance_song", v, sid)} required />
                      <SongSlotField label="Bride Entrance Song" value={weddingPlan.bride_entrance_song ?? ""} onChange={(v, sid) => updateSong("bride_entrance_song", v, sid)} required />
                      <SongSlotField label="Recessional Song" value={weddingPlan.recessional_song ?? ""} onChange={(v, sid) => updateSong("recessional_song", v, sid)} />
                    </div>
                  </div>

                  <div>
                    <p className="mb-3 border-b border-border pb-2 text-xs font-semibold uppercase tracking-wide text-gold">Reception</p>
                    <div className="flex flex-col gap-3">
                      <div>
                        <span className="mb-1.5 block text-xs uppercase tracking-wide text-muted">Wedding Party Order of Entry (bride &amp; groom last)</span>
                        <div className="flex flex-col gap-2">
                          {(weddingPlan.wedding_party ?? []).map((person, i) => (
                            <div key={i} className="flex gap-2">
                              <input
                                value={person.name}
                                onChange={(e) => {
                                  const next = [...(weddingPlan.wedding_party ?? [])];
                                  next[i] = { ...next[i], name: e.target.value };
                                  updatePlan("wedding_party", next);
                                }}
                                placeholder="Name"
                                className="flex-1 rounded-[10px] border border-black/10 bg-panel px-3 py-2 text-sm focus:border-gold focus:outline-none"
                              />
                              <input
                                value={person.pronunciation ?? ""}
                                onChange={(e) => {
                                  const next = [...(weddingPlan.wedding_party ?? [])];
                                  next[i] = { ...next[i], pronunciation: e.target.value };
                                  updatePlan("wedding_party", next);
                                }}
                                placeholder="Pronunciation (optional)"
                                className="flex-1 rounded-[10px] border border-black/10 bg-panel px-3 py-2 text-sm focus:border-gold focus:outline-none"
                              />
                              <button
                                type="button"
                                onClick={() => updatePlan("wedding_party", (weddingPlan.wedding_party ?? []).filter((_, idx) => idx !== i))}
                                className="shrink-0 rounded-[10px] border border-black/10 px-2.5 text-xs text-muted hover:text-status-declined"
                              >
                                Remove
                              </button>
                            </div>
                          ))}
                          <Button variant="secondary" size="sm" className="w-fit" onClick={() => updatePlan("wedding_party", [...(weddingPlan.wedding_party ?? []), { name: "" }])}>
                            + Add person
                          </Button>
                        </div>
                      </div>
                      <label className="block">
                        <span className="mb-1.5 block text-xs uppercase tracking-wide text-muted">Additional entry notes</span>
                        <textarea
                          value={weddingPlan.bridal_party_order ?? ""}
                          onChange={(e) => updatePlan("bridal_party_order", e.target.value)}
                          placeholder="e.g. groomsmen enter from the left, bridesmaids from the right..."
                          className="min-h-[50px] w-full rounded-[10px] border border-black/10 bg-panel px-4 py-2.5 text-sm focus:border-gold focus:outline-none"
                        />
                      </label>
                      <label className="block">
                        <span className="mb-1.5 block text-xs uppercase tracking-wide text-muted">MC announcements &amp; name pronunciations</span>
                        <textarea
                          value={weddingPlan.mc_announcements ?? ""}
                          onChange={(e) => updatePlan("mc_announcements", e.target.value)}
                          placeholder="Anything specific you want announced, and how to say tricky names..."
                          className="min-h-[70px] w-full rounded-[10px] border border-black/10 bg-panel px-4 py-2.5 text-sm focus:border-gold focus:outline-none"
                        />
                      </label>
                      <SongSlotField label="Grand March Song" value={weddingPlan.grand_march_song ?? ""} onChange={(v, sid) => updateSong("grand_march_song", v, sid)} required />
                      <SongSlotField label="First Dance" value={weddingPlan.first_dance_song ?? ""} onChange={(v, sid) => updateSong("first_dance_song", v, sid)} required />
                      <SongSlotField label="Father/Daughter Dance" value={weddingPlan.father_daughter_song ?? ""} onChange={(v, sid) => updateSong("father_daughter_song", v, sid)} />
                      <SongSlotField label="Mother/Son Dance" value={weddingPlan.mother_son_song ?? ""} onChange={(v, sid) => updateSong("mother_son_song", v, sid)} />
                    </div>
                  </div>
                </div>

                <div className="grid gap-6 sm:grid-cols-2">
                  <div>
                    <p className="mb-3 border-b border-border pb-2 text-xs font-semibold uppercase tracking-wide text-gold">
                      Special Dances <span className="text-muted normal-case">(at most 2 recommended)</span>
                    </p>
                    <TagPicker options={SPECIAL_DANCE_OPTIONS} selected={weddingPlan.special_dances ?? []} onChange={(v) => updatePlan("special_dances", v)} />
                    <div className="mt-2 flex flex-col gap-1.5">
                      {(weddingPlan.special_dances ?? [])
                        .filter((d) => SPECIAL_DANCE_INFO[d])
                        .map((d) => (
                          <p key={d} className="text-xs text-muted">
                            <span className="font-medium text-foreground">{d}:</span> {SPECIAL_DANCE_INFO[d]}
                          </p>
                        ))}
                    </div>
                    {(weddingPlan.special_dances ?? []).some((d) => d !== "None") && (
                      <textarea
                        value={weddingPlan.special_dance_songs ?? ""}
                        onChange={(e) => updatePlan("special_dance_songs", e.target.value)}
                        placeholder="A song for each special dance picked above..."
                        className="mt-2 min-h-[60px] w-full rounded-[10px] border border-black/10 bg-panel px-4 py-2.5 text-sm focus:border-gold focus:outline-none"
                      />
                    )}
                  </div>

                  <div>
                    <p className="mb-3 border-b border-border pb-2 text-xs font-semibold uppercase tracking-wide text-gold">Reception Games</p>
                    <TagPicker options={GAME_OPTIONS} selected={weddingPlan.games ?? []} onChange={(v) => updatePlan("games", v)} />
                    <div className="mt-2 flex flex-col gap-1.5">
                      {(weddingPlan.games ?? [])
                        .filter((g) => GAME_INFO[g])
                        .map((g) => (
                          <p key={g} className="text-xs text-muted">
                            <span className="font-medium text-foreground">{g}:</span> {GAME_INFO[g]}
                          </p>
                        ))}
                    </div>
                  </div>
                </div>

                <div className="border-t border-border pt-4">
                  <p className="mb-1 text-sm font-semibold">Day-Of Timeline</p>
                  <p className="mb-3 text-xs text-muted">Your actual schedule with real clock times — the one sheet your DJ prints for the day. You know it better than we do.</p>
                  <div className="flex flex-col gap-2">
                    {dayTimeline.map((entry, i) => (
                      <div key={i} className="grid gap-2 sm:grid-cols-[110px_1fr_1fr_auto]">
                        <input
                          value={entry.time}
                          onChange={(e) => setDayTimeline(dayTimeline.map((x, idx) => (idx === i ? { ...x, time: e.target.value } : x)))}
                          placeholder="5:00 PM"
                          className="rounded-[10px] border border-black/10 bg-panel px-3 py-2 text-sm focus:border-gold focus:outline-none"
                        />
                        <input
                          value={entry.label}
                          onChange={(e) => setDayTimeline(dayTimeline.map((x, idx) => (idx === i ? { ...x, label: e.target.value } : x)))}
                          placeholder="Ceremony begins"
                          className="rounded-[10px] border border-black/10 bg-panel px-3 py-2 text-sm focus:border-gold focus:outline-none"
                        />
                        <input
                          value={entry.note ?? ""}
                          onChange={(e) => setDayTimeline(dayTimeline.map((x, idx) => (idx === i ? { ...x, note: e.target.value } : x)))}
                          placeholder="Note (optional)"
                          className="rounded-[10px] border border-black/10 bg-panel px-3 py-2 text-sm focus:border-gold focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => setDayTimeline(dayTimeline.filter((_, idx) => idx !== i))}
                          className="shrink-0 rounded-[10px] border border-black/10 px-2.5 text-xs text-muted hover:text-status-declined"
                        >
                          Remove
                        </button>
                      </div>
                    ))}
                    <Button variant="secondary" size="sm" className="w-fit" onClick={() => setDayTimeline([...dayTimeline, { time: "", label: "" }])}>
                      + Add moment
                    </Button>
                  </div>
                  <div className="mt-3 flex items-center gap-3">
                    <Button variant="secondary" size="sm" onClick={async () => {
                      setSavingTimeline(true);
                      setTimelineSaved(false);
                      setError(null);
                      try {
                        const res = await fetch(`/api/portal/events/${id}`, {
                          method: "PATCH",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({ dayTimeline })
                        });
                        const data = await res.json();
                        if (!res.ok) throw new Error(data.error || "Failed to save");
                        setTimelineSaved(true);
                      } catch (err) {
                        setError(err instanceof Error ? err.message : "Something went wrong.");
                      } finally {
                        setSavingTimeline(false);
                      }
                    }} disabled={savingTimeline} className="w-fit">
                      {savingTimeline ? "Saving..." : "Save timeline"}
                    </Button>
                    {timelineSaved && <span className="text-xs text-status-approved">Saved</span>}
                  </div>
                </div>

                {error && <p className="text-sm text-status-declined">{error}</p>}
                {planSaved && <p className="text-sm text-status-approved">Saved.</p>}

                <div className="flex items-center gap-3 border-t border-border pt-4">
                  <Button variant="cta" onClick={handleSaveMusicPlan} disabled={savingPlan} className="w-fit">
                    {savingPlan ? "Saving..." : "Save Music Plan"}
                  </Button>
                </div>
              </>
            )
          ) : null}
            </section>
          )}
        </div>
      )}

      {activeTab === "billing" && (
        <div className="mt-8 max-w-2xl">
          <h2 className="mb-3 font-display text-[26px] leading-tight">Payments</h2>
          {/* The app's invoice is the bill; the plain totals below show only for projects without one. */}
          <PortalInvoiceCard eventId={id} canPay={!staffPreview && (!school || !!school.canSignPay)} staffPreview={staffPreview} onLoaded={setHasInvoice} />
          {hasInvoice !== false ? null : balance && balance.totalDueCents > 0 ? (
            <GlassCard neon className="flex flex-col gap-3">
              <p className="text-sm font-semibold">Payment</p>
              <div className="flex flex-col gap-1 text-sm">
                <Row label="Total" value={`$${(balance.totalDueCents / 100).toFixed(2)}`} />
                <Row label="Paid so far" value={`$${(balance.paidCents / 100).toFixed(2)}`} />
                <Row label="Balance due" value={`$${(balance.balanceCents / 100).toFixed(2)}`} bold />
              </div>
              {balance.balanceCents > 0 && school && !school.canSignPay && (
                <p className="text-sm text-muted">Payments are made by school staff allowed to sign and pay.</p>
              )}
              {balance.balanceCents > 0 && staffPreview && (
                <p className="text-sm text-muted">The client sees Pay buttons here. You&apos;re viewing as staff: to test a payment, open the portal in a private window and sign in with the client&apos;s email.</p>
              )}
              {balance.balanceCents > 0 && !staffPreview && (!school || school.canSignPay) && (
                <div className="flex flex-wrap gap-2">
                  {event.deposit_amount && balance.paidCents === 0 && (
                    <Link href={`/portal/events/${id}/pay?kind=deposit&amount=${Math.min(Math.round(event.deposit_amount * 100), balance.balanceCents)}`}>
                      <Button variant="cta">Pay Deposit (${event.deposit_amount.toFixed(2)})</Button>
                    </Link>
                  )}
                  <Link href={`/portal/events/${id}/pay?kind=balance&amount=${balance.balanceCents}`}>
                    <Button variant="cta">Pay Full Balance (${(balance.balanceCents / 100).toFixed(2)})</Button>
                  </Link>
                </div>
              )}
            </GlassCard>
          ) : (
            <GlassCard className="flex flex-col gap-1">
              <p className="text-sm font-semibold">Nothing due</p>
              <p className="text-sm text-muted">You&rsquo;re all paid up, or a total hasn&rsquo;t been set yet.</p>
            </GlassCard>
          )}
        </div>
      )}
      </div>
    </div>
  );
}


function Row({ label, value, bold = false }: { label: string; value: string; bold?: boolean }) {
  return (
    <div className="flex items-center justify-between">
      <span className={bold ? "" : "text-muted"}>{label}</span>
      <span className={bold ? "font-semibold" : ""}>{value}</span>
    </div>
  );
}

function SongList({ items, onRemove, emptyText = "Nothing added yet." }: { items: string[]; onRemove: (index: number) => void; emptyText?: string }) {
  if (items.length === 0) {
    return <p className="text-sm text-muted">{emptyText}</p>;
  }
  return (
    <ul className="flex flex-wrap gap-2">
      {items.map((item, i) => (
        <li key={`${item}-${i}`} className="flex max-w-full items-center gap-1.5 rounded-[10px] border border-black/10 bg-panel px-3 py-1.5 text-xs">
          <span className="min-w-0 break-words">{item}</span>
          <button type="button" onClick={() => onRemove(i)} aria-label={`Remove ${item}`} className="shrink-0 rounded-[4px] text-muted hover:text-status-declined focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold">
            <X size={12} aria-hidden />
          </button>
        </li>
      ))}
    </ul>
  );
}
