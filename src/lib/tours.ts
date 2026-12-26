import { projectTabFor } from "@/lib/project-tabs";
// Visual walkthroughs for What's New. Each step points at a real element
// (data-tour="...") on a real page. The tour engine (GuidedTour) moves
// between pages on its own when a step's page is fixed, and waits for the
// viewer to click through when the page depends on their data (e.g.
// "open any project").

export interface TourStep {
  /** Page this step lives on. "*" matches one path segment. Query params listed must match. */
  path: string;
  /** CSS selector to spotlight. Omit for a centered card. */
  target?: string;
  title: string;
  body: string;
  /** On Next, follow this link (its href) instead of staying on the page. */
  follow?: string;
  /** Shown while the viewer still needs to open this step's page themselves. */
  waitHint?: string;
}

export const TOURS: Record<string, TourStep[]> = {
  "2026-12-18-smooth-motion": [
    { path: "/admin", target: 'nav.rail-clip', title: "Side menu", body: "Point at it to open it: it glides out, the labels slide in, and each option nudges as you point at it. It scrolls by itself, and a keyboard Tab opens it too." },
    { path: "/admin/events/*", target: '[role="tablist"], [data-tour="project-header"]', title: "Sliding tabs", body: "Pick a tab and the highlight slides over to it. Buttons on the page show a spinner while they save.", waitHint: "Open any project." }
  ],
  "2026-12-25-matching-tabs": [
    { path: "/admin/events/*", target: '[data-tour="project-tabs"]', title: "The client's tab names", body: "Overview, Music & Planning, Contract & Payments, Forms and Messages & Files, in the order the client sees them. Tasks and Office notes come last and are office only.", waitHint: "Open any project." },
    { path: "/admin/events/*", target: '[data-tour="client-package-card"], [data-tour="project-tabs"]', title: "The client's package", body: "The package, lines, total and status the client chose on Plan Your Event, the same card they see on their Overview. Projects without a choice yet say so here.", follow: '[data-tour="project-tabs"] a[href$="?tab=billing"]' },
    { path: "/admin/events/*?tab=billing", target: '[data-tour="agreement-client-view"], [data-tour="project-billing"]', title: "See it as the client does", body: "Every shared tab links to the same tab in the client's portal. Here: the agreement, the invoice and payments, all under Contract & Payments.", follow: '[data-tour="agreement-client-view"]' },
    { path: "/portal/events/*?tab=billing", target: '[data-tour="client-package-card"], [data-tour="portal-billing"]', title: "What the client sees", body: "Their package and price above the contract, with the same status words you see. It's on their Overview too.", waitHint: "Open the client's portal from the project, then Contract & Payments." }
  ],
  "2026-12-25-dj-matching-tabs": [
    { path: "/dj-dashboard/projects/*", target: '[data-tour="dj-project-tabs"]', title: "Your client's tab names", body: "The same tabs, in the same order, as your client's portal, plus Tasks. When a client says \"it's under Contract & Payments\", it's here too.", waitHint: "Open one of your bookings." },
    { path: "/dj-dashboard/projects/*", target: '[data-tour="client-package-card"], [data-tour="dj-project-tabs"]', title: "The client's package", body: "What the client chose, with the lines, total and status they see.", follow: '[data-tour="dj-project-tabs"] a[href$="?tab=billing"]' },
    { path: "/dj-dashboard/projects/*?tab=billing", target: '[data-tour="client-tab-link"], [data-tour="dj-project-agreement"]', title: "Where they see it", body: "Each tab says where the client finds the same thing in their portal." }
  ],
  "2026-12-18-dj-smooth-motion": [
    { path: "/dj-dashboard", target: 'nav.rail-clip', title: "Side menu", body: "Point at it to open it: it glides out and the labels slide in. It scrolls by itself, and a keyboard Tab opens it too." }
  ],
  "2026-12-17-crm-website-look": [
    { path: "/admin", target: '[data-tour="site-theme"]', title: "Theme", body: "The CRM now opens in Digital Crate, the website's look. Pick another here; it's remembered on this computer." },
    { path: "/admin/events/*", target: '[data-tour="event-client-portal"], [data-tour="project-header"]', title: "Clients see it too", body: "Open the client's portal from any project: sign-in, forms and payment now match it.", waitHint: "Open any project." }
  ],
  "2026-12-17-dj-website-look": [
    { path: "/dj-dashboard", target: '[data-tour="site-theme"]', title: "Theme", body: "Your dashboard now opens in Digital Crate, the website's look. Pick another here; it's remembered on this computer." }
  ],
  "2026-12-17-portal-website-look": [
    { path: "/admin/settings", target: '[data-tour="settings-portal-looks"]', title: "Client portal looks", body: "Digital Crate (website) is now the default for every event type: near-black and copper, like digitalcratedjs.com. Change it per category here, or per event in Customize Portal.", waitHint: "Open Settings and scroll to Client portal looks." },
    { path: "/admin/events/*", target: '[data-tour="event-client-portal"], [data-tour="project-header"]', title: "See it as the client does", body: "Open the client's portal from any project: the welcome shows their name in italic copper, and on Contract & Payments they press and hold to sign.", waitHint: "Open any project." }
  ],
  "2026-12-16-agreement-tab": [
    { path: "/admin/events/*", target: '[role="tablist"], [data-tour="project-header"]', title: "Contract & Payments", body: "Every project has a Contract & Payments tab, the same name the client sees, with the agreement and the invoice side by side.", waitHint: "Open any project." },
    { path: "/admin/events/*?tab=billing", target: '[data-tour="contract-start"], [data-tour="contract-panel"]', title: "Start the agreement", body: "Pick one of your Library templates, or Draft the standard agreement: every section, filled in from this project's package, price and due dates. Then check it, edit if needed, and send.", waitHint: "Open the project's Contract & Payments tab." },
    { path: "/admin/events/*?tab=billing", target: '[data-tour="project-invoice"], [data-tour="contract-panel"]', title: "The invoice beside it", body: "Sending the agreement locks this invoice with it." },
    { path: "/admin/events/*?tab=billing", target: '[data-tour="agreement-client-view"], [data-tour="contract-panel"]', title: "From the client's portal too", body: "In the client's portal, Contract & Payments has an Office tools box (only staff see it) with these same controls, above exactly what the client sees." }
  ],
  "2026-12-16-dj-agreement": [
    { path: "/dj-dashboard/projects/*", target: '[data-tour="dj-project-tabs"] a[href$="?tab=billing"], main', title: "Contract & Payments", body: "The agreement and invoice are under Contract & Payments, the same tab name your client sees. Click Next to open it.", follow: '[data-tour="dj-project-tabs"] a[href$="?tab=billing"]', waitHint: "Open one of your bookings." },
    { path: "/dj-dashboard/projects/*?tab=billing", target: '[data-tour="dj-project-agreement"], main', title: "Agreement & invoice", body: "On a booking you're the DJ for: draft the client's agreement from a template or the standard agreement, check it and send it. The client signs in their portal.", waitHint: "Open one of your bookings in My Gigs." },
    { path: "/dj-dashboard/projects/*?tab=billing", target: '[data-tour="invoice-balance-rule"], [data-tour="dj-project-agreement"]', title: "When the balance is due", body: "Agree the due date with the client, then set it here. They see it on their invoice." }
  ],
  "2026-12-15-invoices-and-agreements": [
    { path: "/admin/files", target: '[data-tour="agreement-field-picker"], [data-tour="files-add"], main h1', title: "Agreement templates", body: "Edit a contract template (Contract Templates tab, then Edit). Insert a field puts package, add-ons, price lines, deposit and balance due date into the text. They fill in from the project's invoice.", waitHint: "Open Library, then Contract Templates and Edit on a template." },
    { path: "/admin/settings", target: '[data-tour="settings-balance-due"], [data-tour="online-booking-settings"]', title: "When balances are due", body: "The company default for every invoice: for example 2 weeks before the event, or 1 month after signing. A project can set its own.", waitHint: "Open Settings and find Online booking." },
    { path: "/admin/events/*?tab=billing", target: '[data-tour="project-invoice"], [data-tour="project-header"]', title: "The project's invoice", body: "It appears once the project has a package or price, and follows it while it's a draft. Sending the agreement locks it.", waitHint: "Open a project with a price, then the Contract & Payments tab." },
    { path: "/admin/events/*?tab=billing", target: '[data-tour="invoice-balance-rule"], [data-tour="project-invoice"]', title: "Due date for this project", body: "You or the DJ on the gig can agree a different balance due date with the client here." },
    { path: "/admin/events/*?tab=billing", target: '[data-tour="contract-send"], [data-tour="project-invoice"]', title: "Send locks it in", body: "When you send the agreement, the invoice is issued with it. To change the price after that, void the agreement and send a new one." },
    { path: "/admin/events/*", target: '[data-tour="event-client-portal"], [data-tour="project-header"]', title: "What the client sees", body: "In the client's portal, Payments shows this invoice with Pay deposit and Pay in full buttons, and a printable copy." }
  ],
  "2026-12-15-student-requests-client-switch": [
    { path: "/admin/events/*", target: '[data-tour="project-school-live"], [data-tour="project-school-card"], [data-tour="project-header"]', title: "Live song requests", body: "Turn live requests on here if the package doesn't include them. Once the booking is confirmed, the school controls them from its own portal.", waitHint: "Open a school dance project, then Details." },
    { path: "/admin/events/*", target: '[data-tour="project-school-client-view"], [data-tour="project-school-card"], [data-tour="project-header"]', title: "See the school's view", body: "Open the school's portal, then its Music & Requests tab.", waitHint: "Open a school dance project, then Details." },
    { path: "/portal/events/*?tab=music", target: '[data-tour="school-live-requests"]', title: "Student song requests", body: "The school sees whether requests are on, with the switch to turn them on or off. It's the same pause the DJ uses on the night, so both always see the same state.", waitHint: "Open the school's portal, then Music & Requests." },
    { path: "/portal/events/*?tab=music", target: '[data-tour="school-live-code"], [data-tour="school-live-requests"]', title: "Link and dance code", body: "The dance code students type, the student link and the QR code, each with a copy or download button. They appear once the date is secured with a package that includes requests." },
    { path: "/portal/events/*?tab=music", target: '[data-tour="school-live-preview"], [data-tour="school-live-requests"]', title: "See what students see", body: "Opens the real student page in preview: DJ Picks, Popular, Top 40, TikTok and search. It works even while requests are off, and nothing is sent from it." }
  ],
  "2026-12-12-addon-prices-per-package": [
    { path: "/admin/services", target: '[data-tour="services-packages"], main', title: "Your packages", body: "Edit a package to set what its add-ons cost on it. Clients see packages from lowest to highest price." },
    { path: "/admin/services", target: '[data-tour="package-addon-prices"]', title: "Add-ons on this package", body: "Tick Included if this package already covers an add-on, or set its price on this package (blank = its normal price). The line under each shows the total with it next to the next package up, and flags any that would cost less than that package without including the add-on.", waitHint: "Click Edit on a package, then scroll to Add-ons on this package." }
  ],
  "2026-12-12-plan-your-event": [
    { path: "/admin/settings", target: '[data-tour="online-booking-settings"]', title: "Online booking", body: "What clients get when they reserve their date online (Choose your package): the deposit due today, how many days a saved quote holds its prices, and the agreement template they sign. Without a template, you'll send the agreement by hand when someone reserves." },
    { path: "/admin/settings", target: '[data-tour="online-booking-settings"]', title: "Deposits go through QuickBooks", body: "When a client signs, you get an alert to create the deposit invoice in QuickBooks and link it on the project as the retainer, with its pay link. Record it paid there and the booking confirms itself. Nothing is confirmed before the agreement is signed and the deposit is recorded." },
    { path: "/admin/events/*", target: '[data-tour="event-client-portal"], [data-tour="project-header"]', title: "See what the client sees", body: "Open the client portal (or go to /portal for a list of every client's portal and their next step), then Choose your package: package questions, comparison, add-ons, the quote with Reserve My Date and Schedule a Planning Call. Planning calls land in this project's meetings with the quote and the client's questions in the notes.", waitHint: "Open any project." }
  ],
  "2026-12-11-portal-steps-need-records": [
    { path: "/admin/events/*", target: '[data-tour="project-header"]', title: "Confirmed isn't paid", body: "Setting a project to Confirmed means the date is available. The client's portal now ticks Package, Contract and Payment only when there's a package or quote, a signed contract and money received." },
    { path: "/admin/events/*", target: '[data-tour="project-tabs"]', title: "Send the pricing", body: "Until then the client sees Choose your package (and \"Date available · not locked in yet\" by the date), so they can choose a package and see prices. Add a quote and send the contract from this project as usual." },
    { path: "/admin/events/*", target: '[data-tour="event-client-portal"], [data-tour="project-portal-chip"]', title: "See what the client sees", body: "Open the client portal to check: \"Your date is locked in\" and the green Confirmed badge appear only after the contract is signed and the deposit is in." }
  ],
  "2026-12-11-radar-open-in-pool": [
    { path: "/dj-dashboard/drive-radar", target: '[data-tour="radar-open-pool"], [data-tour="radar-rows"]', title: "Open the song in your pool", body: "This button opens the song in your preferred pool: the exact track page once you've recorded one, otherwise a search for it." },
    { path: "/dj-dashboard/drive-radar", target: '[data-tour="radar-tab-queue"]', title: "From your queue too", body: "Every song waiting in your download queue has the same button. Open the queue tab to see it." },
    { path: "/dj-dashboard/drive-radar", target: '[data-tour="radar-tab-connections"]', title: "Land right on the results", body: "In My Connections, choose Open straight to results under a pool: search that pool once for the word radartest and paste the address. After that, songs open its search results instead of its home page." },
    { path: "/dj-dashboard/drive-radar", target: '[data-tour="radar-pool-search"], [data-tour="radar-pools"]', title: "Your pools", body: "You start with Heavy Hits and ZIPDJ. The first one is your preferred pool. You sign in on the pool's own site.", waitHint: "Open the My Connections tab." }
  ],
  "2026-12-11-radar-my-connections": [
    { path: "/dj-dashboard/drive-radar", target: '[data-tour="radar-tab-connections"], [data-tour="radar-tabs"]', title: "My Connections", body: "Your own record pools, library import and drive setup now live here, inside Drive Radar. Open My Connections." },
    { path: "/dj-dashboard/drive-radar", target: '[data-tour="radar-pools"]', title: "Your pools, in your order", body: "Add Heavy Hits, ZIPDJ or another pool, move them up or down, open a pool's site or remove it. Your first pool is your preferred pool. Pools show Added: you sign in on the pool's own site. Connected only appears after a supported account sign-in succeeds.", waitHint: "Open the My Connections tab." },
    { path: "/dj-dashboard/drive-radar", target: '[data-tour="radar-shared"]', title: "Shared chart feeds", body: "Chart feeds the office sets up once for everyone, like Apple Music Charts, with how fresh each one is. If one says Needs setup, ask the office.", waitHint: "Open the My Connections tab." },
    { path: "/dj-dashboard/drive-radar", target: '[data-tour="radar-scan"], [data-tour="radar-csv"], [data-tour="radar-connections"]', title: "Library and drive", body: "Import a library CSV or scan your music folder (read-only) here. Your library and matches are yours alone.", waitHint: "Open the My Connections tab." },
    { path: "/dj-dashboard/drive-radar", target: '[data-tour="radar-open-pool"], [data-tour="radar-rows"], [data-tour="radar-tab-downloads"]', title: "Opens your preferred pool", body: "Each song's button opens your preferred pool with the search copied, or the exact track page once you've recorded one. Your download queue is grouped in your pool order too.", waitHint: "Open This Week's Downloads." }
  ],
  "2026-12-11-shared-integrations": [
    { path: "/admin/settings", target: '[data-tour="integrations-link"]', title: "Integrations, in one place", body: "Every app-wide connection is now on one page under Company Settings: chart feeds for Drive Radar, Crate Request, Google Calendar, email and texts, and the services set in Vercel." },
    { path: "/admin/settings/integrations", target: '[data-tour="integrations-charts"]', title: "Chart feeds for Drive Radar", body: "Set these up once and every DJ's Drive Radar reads them automatically, with source and freshness shown.", waitHint: "Open Company Settings → Integrations." },
    { path: "/admin/settings/integrations", target: '[data-tour="integration-apple_music"]', title: "Apple Music Charts", body: "Apple's public Top 100, no account needed. Sync now pulls it; Radar also refreshes it twice a day. Chartmetric and Soundcharts take an API key, stored encrypted on the server: save it, then Test connection.", waitHint: "Open Company Settings → Integrations." },
    { path: "/admin/settings/integrations", target: '[data-tour="integrations-services"], [data-tour="integrations-page"]', title: "Everything else app-wide", body: "Google Calendar, email and text alerts, and whether each service key in Vercel is set (never its value).", waitHint: "Open Company Settings → Integrations." },
    { path: "/admin/drive-radar", target: '[data-tour="radar-shared"], [data-tour="radar-tabs"]', title: "What DJs see", body: "In Drive Radar each DJ sees the shared sources and how fresh they are. As an admin you also get Manage in Integrations links straight to each provider. DJs' own pools stay in their My Connections.", waitHint: "Open Admin → Resources → Drive Radar." }
  ],
  "2026-12-11-drive-radar-admin": [
    { path: "/admin/drive-radar", target: '[data-tour="radar-dj-picker"], [data-tour="radar-tabs"]', title: "Pick a DJ", body: "Open your own Drive Radar or any DJ's. Changes save to the DJ you picked, and a note reminds you when it isn't you." },
    { path: "/admin/drive-radar", target: '[data-tour="radar-tabs"]', title: "App settings", body: "Admins only: let DJs use Drive Radar or not, pick the default chart, set default scoring (and lock it), and import office charts that every DJ gets." }
  ],
  "2026-12-11-dj-drive-radar": [
    { path: "/dj-dashboard/drive-radar", target: '[data-tour="radar-tabs"]', title: "DJ Drive Radar", body: "Your private download planner. Start in My Connections (add your pools, then import a CSV or scan your music folder, read-only), then Charts & requests (import a chart snapshot). Nothing on your drive is changed." },
    { path: "/dj-dashboard/drive-radar", target: '[data-tour="radar-view"], [data-tour="radar-tabs"]', title: "Pick the gig", body: "School Clean wants a Clean Intro first, then a Clean Radio Edit. Bar / Open Format wants an Intro or Extended edit, with Remixes as options." },
    { path: "/dj-dashboard/drive-radar", target: '[data-tour="radar-queues"], [data-tour="radar-tabs"]', title: "Three queues", body: "Top 40 I'm Missing (songs or edits missing from your drive), Gaining Motion (rising, on several charts, or requested more at your events) and Need a Better Edit (you own it, but not the version this gig needs)." },
    { path: "/dj-dashboard/drive-radar", target: '[data-tour="radar-filters"], [data-tour="radar-tabs"]', title: "Filters", body: "Top-chart gaps, rising tracks, missing clean edits and your watchlist." },
    { path: "/dj-dashboard/drive-radar", target: '[data-tour="radar-rows"], [data-tour="radar-sample"], [data-tour="radar-tabs"]', title: "Each song", body: "Chart rank and movement, why it's recommended, what you own and what you need, and where it's been found. Open a row to check Heavy Hits or ZIPDJ (your search is copied for you) and record what you found." },
    { path: "/dj-dashboard/drive-radar", target: '[data-tour="radar-tabs"]', title: "Download queue", body: "Queued songs grouped by pool. Download on the pool's own site, mark them Downloaded, then rescan: Drive Radar shows what actually landed on your drive." }
  ],
  "2026-12-10-student-spotify-requests": [
    { path: "/admin/events/*", target: '[data-tour="project-school-live"], [data-tour="project-school-card"], [data-tour="project-header"]', title: "Live song requests", body: "With live requests on and the booking confirmed, students can request songs for this dance. The DJ reviews every one.", waitHint: "Open a school dance project, then Details." },
    { path: "/admin/events/*", target: '[data-tour="project-school-student-view"], [data-tour="project-school-card"], [data-tour="project-header"]', title: "See the student page", body: "Opens what students see: enter the dance code, search Spotify by song or artist, and tap Request. No Spotify account needed, and \"Add a song manually\" is always there.", waitHint: "Open a school dance project, then Details." }
  ],
  "2026-12-10-admin-send-from-office": [
    { path: "/admin/events/*", target: '[data-tour="email-send-as"], [data-tour="email-compose"], [data-tour="project-header"]', title: "Pick who it's from", body: "Send from the office or from your own mailbox. The preview and signature follow your pick. If your mailbox login ever fails, Preview & Send offers to send it from the office instead.", waitHint: "Open one of your own projects, then Email client." }
  ],
  "2026-12-10-alert-card": [
    { path: "/admin/notifications", target: '[data-tour="alert-preview"], main', title: "Preview the alert card", body: "Click Preview alert to see a sample alert in the corner. It's a preview only: nothing is sent or recorded." },
    { path: "/admin/notifications", target: '[data-tour="alert-toast"]', title: "The alert card", body: "What happened, the email subject and the project, with View activity to jump to that project's Messages & Files tab. Close it with the × or Escape.", waitHint: "Click Preview alert first." }
  ],
  "2026-12-10-email-theme": [
    { path: "/admin/communications?tab=settings", target: '[data-tour="comm-email-theme"], [data-tour="comm-email-look"], main', title: "Emails in each project's colors", body: "With this on, an email about a project uses the colors of that client's page. Tap a theme under \"Preview as\" to see the sample email in it. The colors below are for emails not tied to a project." },
    { path: "/admin/events/*", target: '[data-tour="email-compose"], [data-tour="project-header"]', title: "Check it on a real project", body: "Email client → Preview & Send shows the email in this project's page colors before it goes out.", waitHint: "Open any project, then Email client." }
  ],
  "2026-12-10-email-look": [
    { path: "/admin/communications?tab=settings", target: '[data-tour="comm-email-look"], main', title: "Your email look", body: "Pick a logo or upload one, set the colors, and choose whether links show as buttons. The preview on the right is what clients receive. Save when it looks right." },
    { path: "/admin/events/*", target: '[data-tour="email-compose"], [data-tour="project-header"]', title: "Preview before sending", body: "Email client → Preview & Send shows the email exactly as it arrives, in your email look, with Send always at the bottom.", waitHint: "Open any project, then Email client." }
  ],
  "2026-12-10-named-links-everywhere": [
    { path: "/admin/events/*", target: '[data-tour="email-compose-preview"], [data-tour="email-compose"], [data-tour="project-header"]', title: "See it as the client will", body: "Write or pick a template with a link: the preview under the message shows it the way the client sees it, with named links.", waitHint: "Open any project, then Email client." }
  ],
  "2026-12-10-school-booking-flow": [
    { path: "/admin/events", target: '[data-tour="projects-test-school"], main', title: "Test school booking", body: "Sets up a fictional school, advisor and DJ marked TEST and opens the school's portal, where you request the date as its advisor. Nothing on a test project emails, texts, charges, syncs or counts in reports." },
    { path: "/admin/events/*", target: '[data-tour="project-reply-owed"], [data-tour="project-header"]', title: "Who owes the next reply", body: "Reply owed means the client wrote last and is waiting on you; it clears when you answer.", waitHint: "Open any project." },
    { path: "/admin/events/*", target: '[data-tour="project-billing-records"], [data-tour="project-header"]', title: "Quotes and QuickBooks invoices", body: "Every issued quote keeps its own terms, with the current one marked. Link a QuickBooks invoice by number; enter the same number again to update what's been paid." },
    { path: "/admin/events/*", target: '[data-tour="event-client-portal"], [data-tour="project-header"]', title: "What the school sees", body: "View client portal: the date shows Requested until it's confirmed, What you asked for, Booking & Billing with quotes and View & Pay in QuickBooks (billing staff only). On a TEST project, Act as the advisor or billing contact from the blue bar." }
  ],
  "2026-12-10-named-email-links": [
    {
      path: "/admin/events/*",
      target: '[data-tour="email-compose"], [data-tour="project-header"]',
      title: "Named links",
      body: "When you email a client, links show as names in the email. Write [Your portal](link), or Open your portal: link. An address on its own gets a name like Your event portal.",
      waitHint: "Open any project, then Email client."
    }
  ],
  "2026-12-10-dj-email-templates": [
    {
      path: "/admin/communications?tab=templates",
      target: '[data-tour="comm-dj-can-use"], [data-tour="comm-template"]',
      title: "Choose what DJs can send",
      body: "Client and Personal templates show in every project's Use a template… for you. Tick DJs can use in project emails to let DJs pick it from their projects too."
    },
    {
      path: "/admin/files?category=email_template",
      target: '[data-tour="library-dj-can-use"], main',
      title: "Library templates too",
      body: "Library email templates have the same switch. They start on, so DJs keep the templates they already had; untick any that should stay office-only."
    },
    {
      path: "/admin/events/*",
      target: '[data-tour="email-compose"], [data-tour="project-header"]',
      title: "Pick one when you email a client",
      body: "On a project, Email client → Use a template… lists Ready-made, Communications and Library templates, filled in for this project. Read it over, then Send.",
      waitHint: "Open any project from All Projects, then Email client."
    }
  ],
  "2026-12-10-portal-invite-email": [
    {
      path: "/admin/events/*",
      target: '[data-tour="project-email-client"], [data-tour="project-header"]',
      title: "Invite the client to their portal",
      body: "Email client opens the compose box. Tap Portal access or Portal invite + packages (Quick, above the subject); the portal, package and sign-up links fill in for this project. Read it over, then Send.",
      waitHint: "Open an inquiry from All Projects."
    },
    {
      path: "/admin/events/*",
      target: '[data-tour="project-portal-chip"], [data-tour="project-header"]',
      title: "Then see if they opened it",
      body: "Once they sign in, this shows that the portal was opened and when."
    }
  ],
  "2026-12-10-portal-visits-tour": [
    {
      path: "/admin/events/*",
      target: '[data-tour="project-portal-chip"], [data-tour="project-header"]',
      title: "Has the client opened their portal?",
      body: "This shows whether the client has signed in to their portal for this event, how many visits, and when they last looked. Visits also show under Messages & Files.",
      waitHint: "Open any project from All Projects."
    },
    {
      path: "/admin/events/*",
      target: '[data-tour="project-portal-opened"], [data-tour="event-client-portal"]',
      title: "Client portal box",
      body: "The same, with who opened it last (useful for schools with several staff logins). The first open also sends you a bell alert."
    },
    {
      path: "/admin/events/*",
      target: '[data-tour="event-client-portal"], [data-tour="project-header"]',
      title: "What the client sees",
      body: "View client portal shows their page: their next step, \"Reserve your date\" with each step, and Take the tour at the top right, which walks them through the booking steps and every tab."
    }
  ],
  // Client walkthroughs: started by the client from their event page ("Take the tour"), not from What's New.
  "client-portal": [
    { path: "/portal/events/*", target: '[data-tour="portal-header"]', title: "Your event at a glance", body: "Your date, time, venue, guest count and your DJ, all in one place. Message your DJ any time from here." },
    { path: "/portal/events/*", target: '[data-tour="portal-journey"]', title: "Your next step", body: "This is always the one thing to do next, with the button that does it. Want to talk first? Schedule a planning call right under it." },
    { path: "/portal/events/*", target: '[data-tour="portal-date-lock"], [data-tour="portal-journey"]', title: "Reserve your date", body: "Three steps make the date yours: choose your package, sign your agreement, and secure your date with your deposit. The next one is highlighted; tap it to go there." },
    { path: "/portal/events/*", target: '[data-tour="portal-planning"], [data-tour="portal-journey"]', title: "Plan your event", body: "Your music, timeline, venue details and planning meeting. These open as soon as your date is secured, and tick off as you go." },
    { path: "/portal/events/*", target: '[data-tour="portal-tabs"]', title: "Everything else", body: "These tabs hold the rest: music and planning, your contract and payments, forms, and messages and files.", follow: 'a[role="tab"][href$="tab=billing"]' },
    { path: "/portal/events/*?tab=billing", target: '[data-tour="portal-billing"], [data-tour="portal-tabs"]', title: "Contract & Payments", body: "Read and sign your contract, see what's paid and what's due, and pay securely by card.", follow: 'a[role="tab"][href$="tab=music"]' },
    { path: "/portal/events/*?tab=music", target: '[data-tour="portal-music-grid"], [data-tour="portal-tabs"]', title: "Music & Planning", body: "Tell your DJ what to play and what to skip, and add the timeline and vendor details. Press Save changes when you're done.", follow: 'a[role="tab"][href$="tab=files"]' },
    { path: "/portal/events/*?tab=files", target: '[data-tour="portal-files"], [data-tour="portal-tabs"]', title: "Messages & Files", body: "Message your DJ and the office here; replies show up in the same place. Files they share with you are on the right.", follow: 'a[role="tab"][href$="tab=overview"]' },
    { path: "/portal/events/*", target: '[data-tour="portal-tour-button"], [data-tour="portal-header"]', title: "That's it", body: "You can take this tour again any time from Take the tour." }
  ],
  "client-portal-school": [
    { path: "/portal/events/*", target: '[data-tour="portal-header"]', title: "Your dance at a glance", body: "The date, time, venue, expected students and your DJ, all in one place. Message your DJ any time from here." },
    { path: "/portal/events/*", target: '[data-tour="portal-journey"]', title: "Your next step", body: "This is always the one thing to do next, with the button that does it. Want to talk first? Schedule a planning call right under it." },
    { path: "/portal/events/*", target: '[data-tour="portal-date-lock"], [data-tour="portal-journey"]', title: "Reserve your date", body: "Three steps make the date yours: choose your package, sign your agreement, and secure your date with your deposit. Signing and paying are done by staff your school has allowed to sign and pay." },
    { path: "/portal/events/*", target: '[data-tour="portal-planning"], [data-tour="portal-journey"]', title: "Plan your dance", body: "Music and clean-edit rules, student song requests, the timeline, load-in and your planning meeting. These open as soon as the date is secured." },
    { path: "/portal/events/*", target: '[data-tour="portal-tabs"]', title: "Everything else", body: "These tabs hold the rest: the event planner, music and requests, booking and billing, and messages and files.", follow: 'a[role="tab"][href$="tab=billing"]' },
    { path: "/portal/events/*?tab=billing", target: '[data-tour="school-packages"], [data-tour="portal-billing"], [data-tour="portal-tabs"]', title: "Booking & Billing", body: "Pick a package and tap Request this package. Your contract and payments are below it.", follow: 'a[role="tab"][href$="tab=planner"]' },
    { path: "/portal/events/*?tab=planner", target: '[data-tour="school-planner"], [data-tour="portal-tabs"]', title: "Event Planner", body: "Add the times for the night, how your DJ gets in, and who to find on the day.", follow: 'a[role="tab"][href$="tab=music"]' },
    { path: "/portal/events/*?tab=music", target: '[data-tour="school-music"], [data-tour="portal-tabs"]', title: "Music & Requests", body: "Must-play and do-not-play songs, clean edits and announcements. When your package includes live requests, the QR code for students is here.", follow: 'a[role="tab"][href$="tab=files"]' },
    { path: "/portal/events/*?tab=files", target: '[data-tour="portal-files"], [data-tour="portal-tabs"]', title: "Messages & Files", body: "Message your DJ and the office here; files they share with you are on the right.", follow: 'a[role="tab"][href$="tab=overview"]' },
    { path: "/portal/events/*", target: '[data-tour="portal-tour-button"], [data-tour="portal-header"]', title: "That's it", body: "You can take this tour again any time from Take the tour." }
  ],
  "2026-12-09-client-portal-layout": [
    {
      path: "/admin/events/*",
      target: '[data-tour="project-header"]',
      title: "Same layout for the client",
      body: "The client's event page now mirrors this header: banner, date, time, venue, event type, guests and their DJ.",
      waitHint: "Open any project from All Projects."
    },
    {
      path: "/admin/events/*",
      target: '[data-tour="project-timeline"], [data-tour="project-header"]',
      title: "Their next step",
      body: "Where you see Booking, the client sees Your booking: Package, Contract, Payment, Planning, Event day, worked out from this project, with one button for their next step."
    },
    {
      path: "/admin/events/*",
      target: '[data-tour="event-client-portal"], [data-tour="project-header"]',
      title: "See the client's page",
      body: "View client portal opens their page: five tabs (Overview, Music & Planning, Contract & Payments, Forms, Messages & Files; school dances get school names), with the Venue and Event cards on the Overview."
    }
  ],
  "2026-12-09-project-photos": [
    {
      path: "/admin/events/*",
      target: '[data-tour="project-banner"], [data-tour="project-header"]',
      title: "Banner photo",
      body: "Without an uploaded banner, the project shows a photo for its event type. Use the camera button to upload your own; that one also becomes the Crate Request page's hero image.",
      waitHint: "Open any project from All Projects."
    },
    {
      path: "/admin/events/*",
      target: '[data-tour="project-day-cards"]',
      title: "Venue and Event cards",
      body: "The Venue card shows the linked venue's own photo (a school entrance for schools without one) and opens the venue. The Event card shows the venue and time and opens the project's Details."
    }
  ],
  "2026-12-09-school-events-portal": [
    {
      path: "/admin/services",
      target: '[data-tour="services-packages"], main',
      title: "School packages",
      body: "School Essentials, School Plus and School Signature live under School Events here. Edit names, prices, hours and features as for any package; what a school sees on its event page comes from here."
    },
    {
      path: "/admin/venues/*",
      target: '[data-tour="venue-school-colors"], [data-tour="venue-school"], [data-tour="venue-type"]',
      title: "School colors",
      body: "Pick a preset pair, or Suggest from logo to read the colors from the school's logo. Press Save at the bottom.",
      waitHint: "Open a school from the venue list."
    },
    {
      path: "/admin/venues/*",
      target: '[data-tour="venue-can-sign-pay"], [data-tour="venue-managers"]',
      title: "Who can sign and pay",
      body: "Turn on Can sign & pay for the staff allowed to sign contracts, pay and approve changes (usually the principal or business office). Others can still request packages and plan the dance."
    },
    {
      path: "/admin/events/*",
      target: '[data-tour="project-school-card"], [data-tour="event-details"]',
      title: "A school dance's project",
      body: "On a school dance (Overview tab), this card shows the package the school asked for. The request also appears under Asked about.",
      waitHint: "Open a school dance from All Projects, then the Overview tab."
    },
    {
      path: "/admin/events/*",
      target: '[data-tour="project-school-live"], [data-tour="project-school-card"], [data-tour="event-details"]',
      title: "Live QR requests",
      body: "On when the package includes them (School Plus and Signature); students can request once the dance is confirmed. Switch it to include or remove them for this dance."
    },
    {
      path: "/admin/events/*",
      target: '[data-tour="project-school-duplicate"], [data-tour="project-school-card"], [data-tour="event-details"]',
      title: "Duplicate for next year",
      body: "Makes a draft for next year with the same school, venue, load-in, music rules and timeline. You confirm the date and tick that contacts, package and price will be confirmed again."
    },
    {
      path: "/admin/events/*",
      target: '[data-tour="project-school-client-view"], [data-tour="project-school-card"], [data-tour="event-details"]',
      title: "What the school sees",
      body: "This opens the school's event page: Overview with the next step, Event Planner, Music & Requests, Booking & Billing (pick a package, contract, payments) and Files & Messages."
    }
  ],
  "2026-12-09-school-portal": [
    {
      path: "/admin/venues",
      target: '[data-tour="venues-type-filter"], [data-tour="venues-table"]',
      title: "Venue types",
      body: "Every venue is now a Bar, School, Wedding & event venue, or Corporate / Church / Other. Filter by type here; check that your venues were sorted right."
    },
    {
      path: "/admin/venues",
      target: '[data-tour="venues-type"], [data-tour="venues-add"]',
      title: "Adding a venue",
      body: "Choose its type when you add it. Schools get the School portal; bars get the bar portal."
    },
    {
      path: "/admin/venues/*",
      target: '[data-tour="venue-type"]',
      title: "Set the type",
      body: "On a venue's page, choose its type. Pick School to set up a School portal.",
      waitHint: "Open a school from the venue list."
    },
    {
      path: "/admin/venues/*",
      target: '[data-tour="venue-school"], [data-tour="venue-type"]',
      title: "School colors and music rules",
      body: "The School portal uses these colors and the logo from Branding. Music rules (clean versions only, artists and songs not allowed) apply to every student request and show to the DJ. Press Save at the bottom."
    },
    {
      path: "/admin/venues/*",
      target: '[data-tour="venue-access"]',
      title: "Turn it on",
      body: "Switch Portal on, then add the school's staff under Venue managers (activities director, principal, business office). Each gets their own login."
    },
    {
      path: "/admin/venues/*",
      target: '[data-tour="venue-managers"], [data-tour="venue-access"]',
      title: "School staff logins",
      body: "Invite each staff member here. They sign in at cratesdjs.com/venue."
    },
    {
      path: "/admin/venues/*",
      target: '[data-tour="venue-preview"], [data-tour="venue-access"]',
      title: "See what the school sees",
      body: "Preview as venue opens the School portal: their dances with contract and balance, Contract & pay, the student request link and QR code, music rules, and Request a date."
    }
  ],
  "2026-12-09-add-venue": [
    {
      path: "/admin/events",
      target: '[data-tour="new-project-venue"], main',
      title: "New Project",
      body: "When creating a project, the Venue list starts with + Add a new venue…: type the name and, if you have it, the address."
    },
    {
      path: "/admin/events/*",
      target: '[data-tour="project-venue-select"], [data-tour="client-received"]',
      title: "On an existing project",
      body: "On the Overview tab press Edit, open the Venue list and choose + Add a new venue…. It's added to your venue list when you press Save. If the client typed a venue, Edit offers to add it for you.",
      waitHint: "Open any project, then its Overview tab."
    }
  ],
  "2026-12-07-photos-on-faces": [
    {
      path: "/admin/djs",
      target: '[data-tour="dj-center-faces"]',
      title: "Center photos on faces",
      body: "Press this once to center every DJ photo already uploaded on the face: avatars, roster cards, portal cards, venue tiles and event banners. New uploads are centered automatically."
    },
    {
      path: "/admin/djs",
      target: '[data-tour="dj-roster-toolbar"], main',
      title: "Set a face by hand",
      body: "If a photo is still off, open the DJ: under Face, tap the DJ's face in the photo (or press Find face), then Save. Every crop of the photo centers on that spot."
    }
  ],
  "2026-12-07-phone-required": [
    {
      path: "/admin/clients",
      target: '[data-tour="contacts-missing-phone"], main',
      title: "Contacts missing a phone",
      body: "This says how many contacts have no phone number. Sort by the Phone column to bring them to the top; each one says Missing."
    },
    {
      path: "/admin/clients",
      target: '[data-tour="contact-no-phone"], main',
      title: "Add it",
      body: "Open the contact and press Edit contact. Phone is required there now, and on every new contact and booking form."
    }
  ],
  "2026-12-07-client-details": [
    {
      path: "/admin/events",
      target: "main",
      title: "Open any project",
      body: "The client's details live on each project's Overview tab."
    },
    {
      path: "/admin/events/*",
      target: '[data-tour="client-contact"], [data-tour="client-received"]',
      title: "Client contact",
      body: "Name, email, phone and how they found you. Tap the email or phone to write or call. Edit contact changes them.",
      waitHint: "Open a project, then its Overview tab."
    },
    {
      path: "/admin/events/*",
      target: '[data-tour="client-received-form"], [data-tour="client-received"]',
      title: "What they sent",
      body: "Everything the client typed into the booking form, exactly as received, with when they sent it. Projects you created by hand say so here instead."
    }
  ],
  "2026-12-07-email-client": [
    {
      path: "/admin/clients",
      target: "main",
      title: "Start from a contact",
      body: "Open any client from Contacts to write them a new email."
    },
    {
      path: "/admin/clients/*",
      target: '[data-tour="email-client"]',
      title: "Email client",
      body: "Press this to write a new email. Pick which of their projects it's about, then the subject and message. It shows who it sends from before you press Send, and their reply comes back to that project.",
      waitHint: "Open any contact to continue."
    },
    {
      path: "/admin/events/*",
      target: '[data-tour="project-email-client"], [data-tour="project-header"]',
      title: "From a project",
      body: "On a project, Email client under the title takes you straight to the email box under Messages & Files, where you can also start from a template.",
      waitHint: "Open any project to continue."
    },
    {
      path: "/admin/communications",
      target: '[data-tour="comm-new"]',
      title: "Many clients at once",
      body: "For a designed email to lots of clients, like a newsletter or a holiday announcement, use New email here: design it, pick who gets it, then send."
    }
  ],
  "2026-12-04-automation-emails": [
    {
      path: "/admin/automations",
      target: '[data-tour="email-timeline"]',
      title: "What the client gets, in order",
      body: "Every automatic email a client receives during a booking, from the website form to after the event. Built-in emails are marked, the rest come from your automations below."
    },
    {
      path: "/admin/automations",
      target: '[data-tour="email-timeline-list"]',
      title: "Check the order and the warnings",
      body: "Each email shows when it goes out and which automation sends it. Yellow notes flag two emails going out at the same moment or a missing template. To change one, edit its automation below."
    },
    {
      path: "/admin/automations",
      target: '[data-tour="page-header"]',
      title: "They always send now",
      body: "If the project's DJ has a mailbox connected, the email goes from them; otherwise from the office. Every one is saved in the project's email thread, and if one can't send you get a bell alert."
    }
  ],
  "2026-12-04-messaging-fixes": [
    {
      path: "/admin/events",
      target: '[data-tour="project-link"], main',
      title: "Open a project",
      body: "Email with a client lives on each project's Messages & Files tab. Open any project to continue."
    },
    {
      path: "/admin/events/*",
      target: '[data-tour="project-email"]',
      title: "Email the client",
      body: "Write here and press Preview & Send. The preview shows exactly what they get, who it's from, and any problem if it doesn't send.",
      waitHint: "Open a project, then its Messages & Files tab."
    },
    {
      path: "/admin/events/*",
      target: '[data-tour="email-send-as"], [data-tour="project-email"]',
      title: "Who it sends as",
      body: "The project's DJ sends from their own mailbox. Everyone else in the office sends as Digital Crate DJs, with the client's portal link; replies go to the office inbox or show up here from the portal."
    },
    {
      path: "/admin/events/*",
      target: '[data-tour="email-check"]',
      title: "Replies come in when you look",
      body: "Opening the thread checks the DJ's mailbox for replies straight away; Check for replies does it again. A DJ's answers sent from their normal email app are picked up too."
    },
    {
      path: "/admin/events/*",
      target: '[data-tour="event-client-portal"], [data-tour="project-email"]',
      title: "In the client's portal",
      body: "Clients use Conversations in their portal. Their message goes to the DJ's mailbox, or to the office until a DJ is assigned or has connected a mailbox, and it only shows as sent once it really went out."
    }
  ],
  "2026-12-02-dj-walkthroughs": [
    {
      path: "/admin/walkthroughs",
      target: '[data-tour="wt-list"]',
      title: "Every DJ walkthrough",
      body: "Each walkthrough made for DJs, newest first, starting with the full Tour of the DJ portal. New DJ features add theirs here."
    },
    {
      path: "/admin/walkthroughs",
      target: '[data-tour="wt-actions"]',
      title: "Preview, then Send",
      body: "Preview runs it for you without counting it. Send gives it to all DJs or the ones you tick. Stop takes it back."
    },
    {
      path: "/admin/walkthroughs",
      target: '[data-tour="wt-progress"], [data-tour="wt-list"]',
      title: "Who has finished",
      body: "Once it's sent, a bar shows how many DJs finished. Click it to see each DJ: Done, Started or Not yet."
    },
    {
      path: "/dj-dashboard/walkthroughs",
      target: '[data-tour="page-header"]',
      title: "What DJs see",
      body: "A notification and a card in their portal (Start or Later) that keeps coming back until they finish. Everything they were sent stays on this Walkthroughs page to replay."
    }
  ],
  "dj-portal-tour": [
    {
      path: "/dj-dashboard",
      target: '[data-tour="dash-metrics"]',
      title: "Your home",
      body: "Gigs coming up, open leads and pay pending, at a glance."
    },
    {
      path: "/dj-dashboard",
      target: '[data-tour="dash-actions"]',
      title: "What needs doing",
      body: "Bookings and recurring gigs to confirm, recaps due, tasks and leads. Each one opens the right page."
    },
    {
      path: "/dj-dashboard",
      target: '[data-tour="dash-mygigs"]',
      title: "Your dates",
      body: "Your bookings, plus every date on the shared Digital Crate DJs calendar with your name on it."
    },
    {
      path: "/dj-dashboard",
      target: '[data-tour="update-availability"]',
      title: "Update Availability",
      body: "Opens the Availability tab in the members area (digitalcratedjs.com), where you mark the days you can play each month."
    },
    {
      path: "/dj-dashboard/bookings",
      target: '[data-tour="page-header"]',
      title: "My Gigs",
      body: "Your bookings, recurring bar and club nights, and leads, in three tabs. Open a booking for its details, planning and files."
    },
    {
      path: "/dj-dashboard/leads",
      target: '[data-tour="dj-add-lead"]',
      title: "Add a lead",
      body: "Found a client yourself? Add them here. It goes to the office as an inquiry assigned to you."
    },
    {
      path: "/dj-dashboard/offers",
      target: '[data-tour="page-header"]',
      title: "Gig Offers",
      body: "Your payout and what's expected, before you say yes. Accepting saves the payout as agreed."
    },
    {
      path: "/dj-dashboard/calendar",
      target: '[data-tour="dj-calendar-month"]',
      title: "Calendar & Availability",
      body: "Your bookings and every date on the shared calendar with your name on it, month by month."
    },
    {
      path: "/dj-dashboard/tasks",
      target: '[data-tour="page-header"]',
      title: "Tasks & Planning",
      body: "What's left to do for each booking, and its planning brief."
    },
    {
      path: "/dj-dashboard/messages",
      target: '[data-tour="page-header"]',
      title: "Messages",
      body: "Email with your clients, by booking. Replies go out from your own mailbox."
    },
    {
      path: "/dj-dashboard/meetings",
      target: '[data-tour="page-header"]',
      title: "Meetings",
      body: "Client meetings on your bookings. The office schedules them from each booking."
    },
    {
      path: "/dj-dashboard/library",
      target: '[data-tour="page-header"]',
      title: "Music & Crates",
      body: "The Crate Builder: sort your music into crates, clean up duplicates and file names, and build smart crates by genre and more."
    },
    {
      path: "/dj-dashboard/drive-radar",
      target: '[data-tour="radar-tabs"], [data-tour="page-header"]',
      title: "Drive Radar",
      body: "What to download this week: chart gaps, rising songs and what your crowds request, with the exact edit you still need and where Heavy Hits or ZIPDJ has it."
    },
    {
      path: "/dj-dashboard/flyers",
      target: '[data-tour="flyer-new"]',
      title: "Flyer Creator",
      body: "Pick a template; your photo and name fill in, then make it yours. Animate turns a flyer into a looping video."
    },
    {
      path: "/dj-dashboard/documents",
      target: '[data-tour="page-header"]',
      title: "Documents & Library",
      body: "Files on your bookings, in one place, plus your own uploads."
    },
    {
      path: "/dj-dashboard/payouts",
      target: '[data-tour="page-header"]',
      title: "My Earnings",
      body: "Your agreed pay for each gig: what's still to come and what's been paid."
    },
    {
      path: "/dj-dashboard/profile",
      target: '[data-tour="page-header"]',
      title: "My Profile",
      body: "Your photo, your mailbox for client email, your signature, and how your hero appears on event pages."
    },
    {
      path: "/dj-dashboard/services",
      target: '[data-tour="page-header"]',
      title: "Services & Pricing",
      body: "Your own pricing and availability for each shared service type."
    },
    {
      path: "/dj-dashboard/walkthroughs",
      target: '[data-tour="page-header"]',
      title: "Walkthroughs",
      body: "New walkthroughs from the office show up here and as a notification. Replay any of them whenever you like."
    }
  ],
  "2026-12-02-work-access": [
    {
      path: "/admin/djs",
      target: '[data-tour="dj-roster-grid"]',
      title: "Open the DJ",
      body: "Open DJ Grand Master O (or any DJ who helps run projects) from the roster."
    },
    {
      path: "/admin/djs/*",
      target: '[data-tour="dj-work-access"]',
      title: "Work access",
      body: "On their Overview: All Projects, Leads & Inquiries, Contacts and Venue Portals with full editing, using their usual DJ login. No money, no deleting, and the rest of Admin stays closed.",
      waitHint: "Open a DJ's page to continue."
    },
    {
      path: "/admin/djs/*",
      target: '[data-tour="dj-work-access-switch"], [data-tour="dj-work-access"]',
      title: "Turn it on",
      body: "Tick it to give access, untick to take it away. It applies the next time they open a page. Only owners and admins can change it."
    },
    {
      path: "/admin/events",
      target: "main",
      title: "What they see",
      body: "Their Admin menu has just these four tabs. Projects show no amounts, payments, invoices, package prices or DJ pay offers, and there are no Delete buttons. Their DJ portal also gets a Work section linking here."
    }
  ],
  "2026-11-29-legal-pages": [
    {
      path: "/admin/security",
      target: '[data-tour="sec-legal"]',
      title: "Legal pages",
      body: "Your Privacy Policy, Terms and Accessibility statement. They're linked from every public page, and the booking and sign-up forms say people agree to them. Have a lawyer read them over."
    },
    {
      path: "/admin/security",
      target: '[data-tour="sec-legal-links"]',
      title: "See what clients see",
      body: "Open any of these to see the client view. To change the business details (contact email, dates), edit src/lib/legal.ts or ask Claude."
    }
  ],
  "2026-11-28-echo-colour": [
    {
      path: "/dj-dashboard/flyers",
      target: '[data-tour="flyer-design-link"]',
      title: "Open a flyer",
      body: "Click Next to open your first flyer, or click any flyer with a DJ photo.",
      follow: '[data-tour="flyer-design-link"]'
    },
    {
      path: "/dj-dashboard/flyers/*",
      target: '[data-tour="flyer-tab-effects"]',
      title: "Effects → Echo",
      body: "Open Effects, click the DJ photo, then Add an effect and the Echo tab.",
      waitHint: "Open any flyer to continue."
    },
    {
      path: "/dj-dashboard/flyers/*",
      target: '[data-tour="fx-echo-presets"]',
      title: "Pick an echo",
      body: "Pick any echo card; its settings open underneath.",
      waitHint: "Open Effects → Add an effect → Echo to continue."
    },
    {
      path: "/dj-dashboard/flyers/*",
      target: '[data-tour="fx-echo-fill"]',
      title: "Colour it",
      body: "Copies are: Solid colour makes coloured shapes, The photo coloured keeps the detail. Tick Colour gradient across copies for a two-colour fade, raise Glow, and set Blend to Screen or Add to make them glow on a dark flyer. Apply keeps it.",
      waitHint: "Pick an echo card to continue."
    }
  ],
  "2026-11-27-photo-echo": [
    {
      path: "/dj-dashboard/flyers",
      target: '[data-tour="flyer-design-link"]',
      title: "Open a flyer",
      body: "Echo is in the flyer editor. Click Next to open your first flyer, or click any flyer with a DJ photo.",
      follow: '[data-tour="flyer-design-link"]'
    },
    {
      path: "/dj-dashboard/flyers/*",
      target: '[data-tour="flyer-tab-effects"]',
      title: "Effects tab",
      body: "Open Effects, then click the DJ photo on the flyer (or tick it in the list) and click Add an effect.",
      waitHint: "Open any flyer to continue."
    },
    {
      path: "/dj-dashboard/flyers/*",
      target: '[data-tour="fx-echo-tab"]',
      title: "Echo",
      body: "Picture layers have two kinds of effect: Looks (colour grades, prints) and Echo. Click Echo.",
      waitHint: "Open Effects, pick a photo and click Add an effect to continue."
    },
    {
      path: "/dj-dashboard/flyers/*",
      target: '[data-tour="fx-echo-presets"]',
      title: "Pick an echo",
      body: "Every card is the same sample DJ, so you can compare them. Click one to see it on your photo; its settings open underneath. Silhouette Trail and Outline Echo need a cut-out photo or a mask. Apply keeps it; Cancel puts it back.",
      waitHint: "Click Echo to continue."
    },
    {
      path: "/dj-dashboard/flyers/*",
      target: '[data-tour="flyer-animate"]',
      title: "Make it move",
      body: "In Animate, the Echo tab has the same eight. Pick your photo and an echo: it starts from the one you set here, and Strength sets how much it moves."
    }
  ],
  "2026-11-27-animate-image-effects": [
    {
      path: "/dj-dashboard/flyers",
      target: '[data-tour="flyer-design-link"]',
      title: "Open a flyer",
      body: "Click Next to open your first flyer, or click any flyer.",
      follow: '[data-tour="flyer-design-link"]'
    },
    {
      path: "/dj-dashboard/flyers/*",
      target: '[data-tour="flyer-animate"]',
      title: "Open the Flyer Animator",
      body: "Click Animate.",
      waitHint: "Open any flyer to continue."
    },
    {
      path: "/dj-dashboard/flyers/*",
      target: '[data-tour="animate-library"]',
      title: "Photo effect cards",
      body: "Pick your DJ photo, then the Photos, Overlays or Glitch tab. Every card shows the real effect on the same sample DJ. Point to one to play it; click it to see Original / Effect on your own photo, then Apply. Cards like Double Exposure and Occlusion Reveal say when they need a cutout."
    },
    {
      path: "/dj-dashboard/flyers/*",
      target: '[data-tour="animate-beats"]',
      title: "Beat markers and BPM",
      body: "Marker drops a marker at the playhead (or press M while it plays). Type a BPM or Tap it, and Grid shows the beats. In an effect's controls, \"When it plays\" can fire it on markers or every few beats."
    },
    {
      path: "/dj-dashboard/flyers/*",
      target: '[data-tour="animate-timeline"]',
      title: "Speed ramps and motion blur",
      body: "Pick a layer with motion and look under its effects for Layer timing: Freeze here, Slow-mo here and Speed up here work at the playhead, and Motion blur smooths fast moves. The export plays exactly what you scrub."
    }
  ],
  "2026-11-24-animate-templates": [
    {
      path: "/admin/flyers",
      target: '[data-tour="flyer-tpl-edit"]',
      title: "Open a template",
      body: "Templates are the master layouts DJs make flyers from. Click Next to open the first one, or click Edit on any template.",
      follow: '[data-tour="flyer-tpl-edit"]'
    },
    {
      path: "/admin/flyers/templates/*",
      target: '[data-tour="flyer-animate"]',
      title: "Animate this size",
      body: "Animate opens the Flyer Animator for the size you're editing (story, portrait or square). Motion is saved with the template's draft.",
      waitHint: "Open any template to continue."
    },
    {
      path: "/admin/flyers/templates/*",
      target: '[data-tour="animate-mode"]',
      title: "Same tools as flyers",
      body: "Styles, effects, keyframes and the timeline work just like on a flyer. You see sample wording here; your placeholders stay in the template."
    },
    {
      path: "/admin/flyers/templates/*",
      target: '[data-tour="animate-export"]',
      title: "Publish to share the motion",
      body: "Back in the template, Publish sends this motion out: every new flyer made from the template starts with it, and DJs can change their own copy."
    }
  ],
  "2026-11-23-flyer-animator": [
    {
      path: "/dj-dashboard/flyers",
      target: '[data-tour="flyer-design-link"]',
      title: "Open a flyer",
      body: "Click Next to open your first flyer, or click any flyer.",
      follow: '[data-tour="flyer-design-link"]'
    },
    {
      path: "/dj-dashboard/flyers/*",
      target: '[data-tour="flyer-animate"]',
      title: "Open the Flyer Animator",
      body: "Click Animate.",
      waitHint: "Open any flyer to continue."
    },
    {
      path: "/dj-dashboard/flyers/*",
      target: '[data-tour="animate-layers"]',
      title: "Layers",
      body: "Every layer of your flyer. Pick one here or on the flyer, drag ⠿ to reorder, double-click to rename, and the eye hides it in the video."
    },
    {
      path: "/dj-dashboard/flyers/*",
      target: '[data-tour="animate-library"]',
      title: "Motion Library",
      body: "Styles has the ready-made looks. Text, Photos, Backgrounds, Overlays and Glitch show the effects that suit the layer you picked: point to preview, click to add."
    },
    {
      path: "/dj-dashboard/flyers/*",
      target: '[data-tour="animate-preview"]',
      title: "The flyer",
      body: "Drag, resize or turn layers right here. Play, step frame by frame, or scrub. The sparkle button has preview quality and reduced motion."
    },
    {
      path: "/dj-dashboard/flyers/*",
      target: '[data-tour="animate-timeline"]',
      title: "Timeline",
      body: "One bar per layer: drag its ends to choose when it's on screen. Double-click a bar to add a keyframe, drag diamonds to move them. Undo and zoom are in this bar."
    },
    {
      path: "/dj-dashboard/flyers/*",
      target: '[data-tour="animate-check-loop"]',
      title: "Loop enabled",
      body: "Every video loops. Click to play it three times and compare the last and first frames."
    },
    {
      path: "/dj-dashboard/flyers/*",
      target: '[data-tour="animate-export"]',
      title: "Export video",
      body: "Pick Story, Portrait and Square (fill or fit, never stretched), then export. Each one is made on this device and kept for 30 days; you can cancel, retry or download them all."
    }
  ],
  "2026-11-23-animate-layers-undo": [
    {
      path: "/dj-dashboard/flyers",
      target: '[data-tour="flyer-design-link"]',
      title: "Open a flyer",
      body: "Click Next to open your first flyer, or click any flyer.",
      follow: '[data-tour="flyer-design-link"]'
    },
    {
      path: "/dj-dashboard/flyers/*",
      target: '[data-tour="flyer-animate"]',
      title: "Open Animate",
      body: "Click Animate.",
      waitHint: "Open any flyer to continue."
    },
    {
      path: "/dj-dashboard/flyers/*",
      target: '[data-tour="animate-preview"]',
      title: "Move any layer",
      body: "Click a layer on the flyer to select it, then drag it, use the handles to resize or turn it, or nudge it with the arrow keys. Click one now, then Next."
    },
    {
      path: "/dj-dashboard/flyers/*",
      target: '[data-tour="animate-layers"]',
      title: "Rename and re-stack",
      body: "In Layers, double-click a name to rename it, and drag ⠿ to change what sits in front (top is front). + adds a text layer; the other buttons duplicate or delete the selected one."
    },
    {
      path: "/dj-dashboard/flyers/*",
      target: '[data-tour="animate-summary"], [data-tour="animate-styles"]',
      title: "Change or remove motion",
      body: "Everything moving on the flyer is listed here. Remove one effect with ×, a whole style with Remove on its card, or everything with Remove all motion. Click a layer name to change its effects."
    },
    {
      path: "/dj-dashboard/flyers/*",
      target: '[data-tour="animate-undo"]',
      title: "Undo says what it undoes",
      body: "Undo (in the Timeline bar) steps back through every change, motion and layout alike, and tells you which one is next. Ctrl/⌘ Z works too."
    },
    {
      path: "/dj-dashboard/flyers/*",
      target: '[data-tour="animate-mode"]',
      title: "See effects on your text",
      body: "Select a layer and point at any effect in the Motion Library: it plays on that layer right away. Click to add it, then tune it in Effect Controls."
    }
  ],
  "2026-11-23-flyer-animate": [
    {
      path: "/dj-dashboard/flyers",
      target: '[data-tour="flyer-design-link"]',
      title: "Open a flyer",
      body: "Animate is in the flyer editor. Click Next to open your first flyer, or click any flyer.",
      follow: '[data-tour="flyer-design-link"]'
    },
    {
      path: "/dj-dashboard/flyers/*",
      target: '[data-tour="flyer-animate"]',
      title: "Animate",
      body: "Click Animate to add motion. Your design stays as it is; motion is added on top and saved with the flyer.",
      waitHint: "Open any flyer to continue."
    },
    {
      path: "/dj-dashboard/flyers/*",
      target: '[data-tour="animate-styles"]',
      title: "Pick a motion style",
      body: "Preview plays a style without changing anything. Apply uses it (you can undo). If layers already have motion, you're asked before it's replaced."
    },
    {
      path: "/dj-dashboard/flyers/*",
      target: '[data-tour="animate-intensity"]',
      title: "How much movement",
      body: "Subtle, Balanced or High Energy scales every effect within safe limits. Keep event details readable holds the venue, date, time and address steady."
    },
    {
      path: "/dj-dashboard/flyers/*",
      target: '[data-tour="animate-preview"]',
      title: "Play and scrub",
      body: "Press Play (or the space bar) to watch the loop; drag the slider to any frame. Reduced motion preview shows a gentler version."
    },
    {
      path: "/dj-dashboard/flyers/*",
      target: '[data-tour="animate-mode"]',
      title: "Advanced",
      body: "Advanced shows every layer, the motion library and the timeline. Select a layer, add up to 4 effects, tune them, copy them to another layer or save them as your own preset."
    },
    {
      path: "/dj-dashboard/flyers/*",
      target: '[data-tour="animate-check-loop"]',
      title: "Check loop",
      body: "Plays the video 3 times and puts the last and first frame side by side, so you can see the loop has no jump."
    },
    {
      path: "/dj-dashboard/flyers/*",
      target: '[data-tour="animate-export"]',
      title: "Export MP4",
      body: "Makes the video on your device, frame by frame: 30 fps, no sound, at the flyer's size. Keep the tab open until Download appears."
    }
  ],
  "2026-11-23-north48-template": [
    {
      path: "/admin/flyers",
      target: '[data-tour="flyer-tpl-edit"], main',
      title: "North 48 – Blackout",
      body: "The new template is in your list. Edit opens it: NORTH 48 sits on an arch, linked to the venue name, and every word is its own layer."
    },
    {
      path: "/admin/flyers",
      target: '[data-tour="flyer-tpl-share"], main',
      title: "Choose who gets it",
      body: "It starts out shared with all DJs. Use this button to limit it to chosen DJs or keep it office-only."
    },
    {
      path: "/dj-dashboard/flyers",
      target: '[data-tour="flyer-office-templates"], main',
      title: "DJs start from it here",
      body: "DJs find it under Templates from the office. Their booking's venue, date, time, DJs and specials fill in, and the Curve setting under Text bends any line."
    }
  ],
  "2026-11-23-flyer-template-sharing": [
    {
      path: "/admin/flyers",
      target: '[data-tour="flyer-tpl-share"], main',
      title: "Who gets this template",
      body: "This button shows who sees the template in their portal. Click it to pick All DJs, Chosen DJs (tick who), or Office only."
    },
    {
      path: "/dj-dashboard/flyers",
      target: '[data-tour="flyer-office-templates"], main',
      title: "What DJs see",
      body: "Templates shared with a DJ show here on their Flyers page, newest marked New. Picking one opens New flyer with it selected."
    }
  ],
  "2026-11-23-questionnaire-recommended-pricing": [
    {
      path: "/admin/services?cat=bars-nightlife",
      target: '[data-tour="services-packages"], main',
      title: "Bars & Nightlife packages",
      body: "Bar Night – House Sound at $500 with a $275 flat payout, and Bar Residency priced by quote. Edit them like any other package."
    },
    {
      path: "/admin/events",
      target: "table, main",
      title: "Recommended package on each project",
      body: "Open a project and go to Details. Recommended package shows the best fit from your Services catalog, the add-ons their answers call for and an estimated total, with the DJ payout estimate."
    },
    {
      path: "/admin/events",
      target: "table, main",
      title: "Send Event Basics",
      body: "For parties, school, corporate and bar events, Create link on that card copies an Event Basics link to text or email. Weddings keep using Wedding Basics. Use this package sets the package for the DJ offer."
    },
    {
      path: "/dj-dashboard/bookings",
      target: "main",
      title: "DJs see it too",
      body: "On their project page a DJ sees the same recommendation and can send the questionnaire link. They don't see payouts or the company share, and clients never see the recommendation.",
      waitHint: "Switch to DJ View (or open the DJ portal) to continue."
    }
  ],
  "2026-11-23-services-catalog-dj-offers": [
    {
      path: "/admin/services",
      target: '[data-tour="services-packages"], main',
      title: "Packages by event category",
      body: "Pick a tab to see its packages. Edit opens the package; the arrows change its order; Deactivate hides it from clients and new inquiries without touching existing bookings."
    },
    {
      path: "/admin/services",
      target: '[data-tour="services-categories"], main',
      title: "Your categories",
      body: "Add, rename, reorder or turn off the event categories. A package can sit in more than one: tick them in Edit Package."
    },
    {
      path: "/admin/services",
      target: '[data-tour="services-addons"], main',
      title: "Add-ons",
      body: "Set each add-on's price and where it's offered. Packages that include one show it as Included, with no extra charge."
    },
    {
      path: "/admin/services",
      target: '[data-tour="services-packages"], main',
      title: "DJ Payout on each package",
      body: "In Edit Package, the DJ Payout section (admins only) sets a percentage or flat amount, the DJ service amount for bundles, and shows the client price, estimated DJ payout and DCDJs share."
    },
    {
      path: "/admin/events",
      target: "table, main",
      title: "Send a DJ an offer",
      body: "Open a project and go to Details → DJ offer. The package's rule suggests the payout; change it if you need to, then send. The DJ accepts it under Gig Offers in their portal."
    },
    {
      path: "/admin/settings",
      target: '[data-tour="default-project-cover"], main',
      title: "Default project photo",
      body: "Pick the banner clients see on their project page when it has no photo of its own. Any project can pick a different one under Customize Portal."
    },
    {
      path: "/admin/services",
      target: '[data-tour="services-client-link"], main',
      title: "What clients see",
      body: "This opens the client Services page: the same packages by category, with Request this package, and none of the payout details."
    }
  ],
  "2026-11-23-edit-everything": [
    {
      path: "/admin/equipment",
      target: '[data-tour="equipment-new-item"], main',
      title: "Add gear under your own name",
      body: "Click New Item, type the name you use (like Rev 7 controller), and pick a category or type a new one. Click any row in the list to edit it."
    },
    {
      path: "/admin/events",
      target: 'table, main',
      title: "Rename a project",
      body: "Each project's ⋯ menu has Rename…. Open a project and click Edit on Project Details to change its name, event type and guest count too."
    },
    {
      path: "/admin/clients",
      target: 'main',
      title: "Edit a contact",
      body: "Open a contact and click Edit contact to change their name, email, phone, partner details or address. On a project, the Edit beside the client does the same."
    },
    {
      path: "/admin/finance",
      target: '[data-tour="finance-totals"], main',
      title: "Fix a payout or expense",
      body: "The pencil beside each payout or expense lets you correct the amount, note, category or date."
    }
  ],
  "2026-11-23-projects-bulk-equipment-finance": [
    {
      path: "/admin/events",
      target: 'table input[type="checkbox"], main',
      title: "Pick several projects",
      body: "Tick projects, or the box in the header for every project matching your search. A bar appears with Move to stage and Delete. Each row's ⋯ menu has Open and Delete too."
    },
    {
      path: "/admin/equipment",
      target: '[data-tour="equipment-setup-rules"], main',
      title: "Setup rules, one space at a time",
      body: "Pick a space to see its rules as short cards. Edit opens a rule in a side panel."
    },
    {
      path: "/admin/finance",
      target: '[data-tour="finance-totals"], main',
      title: "Finance at a glance",
      body: "Your totals on top, then what's still owed, with DJ payouts and expenses side by side."
    }
  ],
  "2026-11-22-manage-djs-cards": [
    {
      path: "/admin/djs",
      target: '[data-tour="dj-roster-counts"], main',
      title: "Your roster at a glance",
      body: "How many DJs you have, how many can sign in to the DJ portal, and how many have no login yet."
    },
    {
      path: "/admin/djs",
      target: '[data-tour="dj-roster-toolbar"], main',
      title: "Find a DJ",
      body: "Search by name, filter by portal access, and sort A–Z, Z–A or by access."
    },
    {
      path: "/admin/djs",
      target: '[data-dj-card], main',
      title: "Each DJ's card",
      body: "Manage profile opens their full page. The camera button changes their photo and its framing. The ⋯ menu has Quick edit, View as, Copy setup link (while they have no login) and Remove from roster."
    },
    {
      path: "/admin/djs",
      target: '[data-tour="dj-add"], main',
      title: "Add a DJ",
      body: "Type their name and they're on the roster. Add a photo and send a setup link from their card."
    }
  ],
  "2026-11-22-portal-grid-and-menus": [
    {
      path: "/admin",
      target: '.admin-rail, [data-tour="mobile-more"]',
      title: "The admin menu",
      body: "Grouped as Work, Team, Business, Communication, Resources, Intake and System. DCDJs Academy and the DJ members area open in a new tab."
    },
    {
      path: "/admin",
      target: '[data-tour="view-switch"], .admin-rail',
      title: "Admin View and DJ View",
      body: "If your login is linked to your own DJ profile, DJ View shows the DJ portal with your own gigs, calendar and pay. Admin View brings you back."
    },
    {
      path: "/admin/notifications",
      target: '[data-tour="inbox-tabs"], main',
      title: "What's New lives here now",
      body: "Notifications and What's New are tabs of one page. The latest updates also show beside your notifications."
    },
    {
      path: "/dj-dashboard",
      target: '[data-tour="update-availability"], [data-tour="mobile-more"]',
      title: "Update Availability",
      body: "Opens the members-area Availability tab in a new tab, where DJs send their monthly availability.",
      waitHint: "Switch to DJ View (or open the DJ portal) to continue."
    },
    {
      path: "/dj-dashboard/tasks",
      target: '[data-tour="dj-tasks-detail"], main',
      title: "Tasks & Planning",
      body: "Every booking's open tasks, with its planning brief one click away. Messages, Meetings and Documents work the same way."
    },
    {
      path: "/admin/events/*",
      target: '[data-tour="event-client-portal"], main',
      title: "The client planning page",
      body: "Clients plan on their portal's Music tab: song lists side by side, notes beside the checklist, vendors and logistics together, one Save changes. Press View client portal, then Music, to see it.",
      waitHint: "Open any wedding project to continue."
    }
  ],
  "2026-11-22-event-calendar-redesign": [
    {
      path: "/admin",
      target: '[data-tour="dash-calendar"], main',
      title: "The event calendar",
      body: "The month on the left, the day you pick on the right. Each day lists up to two events and then +N more. Lime is booked, an amber ring is an inquiry, grey is away."
    },
    {
      path: "/admin",
      target: '[data-tour="cal-controls"], [data-tour="dash-calendar"]',
      title: "Change month or view",
      body: "Go back or forward a month, or jump to Today. Agenda lists the month's events in order. Full calendar opens the full calendar page."
    },
    {
      path: "/admin",
      target: '[data-tour="cal-day"], [data-tour="dash-calendar"]',
      title: "The day you picked",
      body: "Every event that day, earliest first, with its time, DJ and venue. View event opens the project."
    }
  ],
  "2026-11-21-dj-calendar-dates": [
    {
      path: "/admin/settings",
      target: '[data-tour="calendar-schedule-pick"], main',
      title: "Pick the DJ schedule calendar",
      body: "Choose the calendar your DJs write their gigs on (the DCDJ Calender) and press Use this calendar. Each DJ then sees every entry with their name, like \"Young Wedding - Penny\"."
    },
    {
      path: "/admin/settings",
      target: '[data-tour="calendar-full-pull"], main',
      title: "Pull it again any time",
      body: "If a DJ says a date is missing, press this to re-read everything from a year ago onward. The regular sync keeps it current otherwise."
    },
    {
      path: "/admin/djs",
      target: "main",
      title: "See a DJ's calendar",
      body: "Open a DJ, click View as, then open Calendar in their menu. The walkthrough carries on there."
    },
    {
      path: "/dj-dashboard/calendar",
      target: '[data-tour="dj-calendar-month"], main',
      title: "Every date with their name",
      body: "Each month loads as the DJ pages to it: their bookings plus every entry on the DCDJ calendar that names them.",
      waitHint: "Open a DJ's Calendar page (View as) to continue."
    }
  ],
  "2026-11-21-office-email-copies": [
    {
      path: "/admin/settings",
      target: '[data-tour="office-copy"], main',
      title: "Where office copies go",
      body: "Put one office address here. When a DJ emails a Digital Crate DJs client, a hidden copy comes to this address. Clients the DJ added through their own Leads get no copy."
    },
    {
      path: "/admin/djs",
      target: "main",
      title: "What DJs see",
      body: "Open a DJ, click View as, then open one of their bookings. The email box under Messages & Files says when a copy goes to the office."
    },
    {
      path: "/dj-dashboard/projects/*?tab=files",
      target: '[data-tour="office-copy-note"], [data-tour="project-email"], main',
      title: "The DJ's email box",
      body: "DJs write to clients from their own mailbox here. For Digital Crate DJs clients, a line under the box says a hidden copy goes to the office.",
      waitHint: "Open a booking while viewing as a DJ to continue."
    }
  ],
  "2026-11-21-dj-portal": [
    {
      path: "/admin/djs",
      target: "main",
      title: "See a DJ's new portal",
      body: "Open any DJ from this list, then click View as on their page. You'll see their portal exactly as they do (read-only)."
    },
    {
      path: "/admin/djs/*",
      target: '[data-tour="dj-view-as"], main',
      title: "View as",
      body: "Click View as to open this DJ's portal. The walkthrough carries on there.",
      waitHint: "Open a DJ's page to continue."
    },
    {
      path: "/dj-dashboard",
      target: '[data-tour="dash-metrics"], main',
      title: "The DJ's home",
      body: "Gigs coming up, open leads and pay pending, then what needs doing, earnings and My gigs (including the shared Google Calendar). Same layouts and themes as yours."
    },
    {
      path: "/dj-dashboard",
      target: '[data-tour="dash-actions"], main',
      title: "What needs doing",
      body: "Bookings and recurring gigs to confirm, recaps due, tasks and leads, each opening the right page."
    },
    {
      path: "/dj-dashboard/leads",
      target: '[data-tour="dj-add-lead"], main',
      title: "DJs add leads",
      body: "A DJ adds a client they found. It reaches you as an inquiry assigned to that DJ, with a notification. Click Exit on the green banner when you're done looking."
    }
  ],
  "2026-11-21-view-as-dj": [
    {
      path: "/admin/djs",
      target: 'main',
      title: "Open a DJ",
      body: "Pick any DJ from this list. Their page has View as and, if they don't have a login yet, Send setup link."
    },
    {
      path: "/admin/djs/*",
      target: '[data-tour="dj-view-as"], main',
      title: "View as DJ",
      body: "Opens the DJ dashboard exactly as this DJ sees it. It's read-only; the green banner at the top has Exit."
    },
    {
      path: "/admin/djs/*",
      target: '[data-tour="dj-setup-link"], [data-tour="dj-view-as"], main',
      title: "Send setup link",
      body: "For a DJ with No Login: makes a one-time link that creates their account inside this profile. Copy it, or Email or Text it from your phone or computer."
    }
  ],
  "2026-11-21-my-gigs-invites": [
    {
      path: "/admin/djs",
      target: '[data-tour="dj-link-me"], main',
      title: "This DJ is me",
      body: "Open your own DJ profile from this list. Next to its name, click This DJ is me to link your admin login to it. Then your dashboard shows My gigs."
    },
    {
      path: "/admin",
      target: '[data-tour="dash-mygigs"], [data-tour="dash-actions"]',
      title: "My gigs",
      body: "Your projects and your Google Calendar entries for the next four months, in date order. It appears once your login is linked to your DJ profile."
    },
    {
      path: "/admin/invite-codes",
      target: '[data-tour="invite-send"], main',
      title: "Send an invite code",
      body: "Generate Code, then Copy, Email or Text on its row. The DJ gets a sign-up link with the code already filled in. Each code works once."
    }
  ],
  "2026-11-21-dashboard-layouts": [
    {
      path: "/admin",
      target: '[data-tour="dash-layout"]',
      title: "Two layouts",
      body: "Modern Studio or Midnight Command: same numbers, arranged differently. Colors follow your site theme. Your pick is saved in this browser."
    },
    {
      path: "/admin",
      target: '[data-tour="dash-metrics"]',
      title: "Live numbers",
      body: "New leads, pending contracts, events this week and the value booked this year (collected and still owed listed separately). Click any of them to open the list behind it."
    },
    {
      path: "/admin",
      target: '[data-tour="dash-actions"]',
      title: "Action hub",
      body: "What needs you, by workflow, with a count and the next step. Each opens Projects filtered to exactly those events. One event can be in more than one group."
    },
    {
      path: "/admin",
      target: '[data-tour="dash-revenue"]',
      title: "Revenue",
      body: "Booked versus collected per month for the period you pick. Booked follows Reports (event value by event month); Collected is payments received."
    },
    {
      path: "/admin",
      target: '[data-tour="dash-upcoming"]',
      title: "Upcoming events",
      body: "The next six events with their DJ, or Unassigned. The calendar beside it shows dots on event days; click a day for its events."
    },
    {
      path: "/admin/settings",
      target: '[data-tour="dash-club-photo"]',
      title: "Banner photos",
      body: "The Admin Dashboard hero photo is the Weddings banner. Add a Club & Bar Nights photo here and drag the position sliders to set the crop. Then Save Settings."
    }
  ],
  "2026-11-21-site-themes": [
    {
      path: "/admin/settings",
      target: '[data-tour="site-theme-settings"]',
      title: "Site theme",
      body: "Pick a look for the whole admin area: the sidebar, every page and pop-ups. It's saved in this browser. Classic Cream is the original look."
    },
    {
      path: "/admin/settings",
      target: '[data-tour="site-theme"], [data-tour="mobile-more"], [data-tour="site-theme-settings"]',
      title: "Switch any time",
      body: "Theme in the sidebar (above Sign Out) changes it from any page; on a phone it's at the bottom of More. Project pages still open in their event type's look."
    }
  ],
  "2026-11-21-flyer-mask": [
    {
      path: "/dj-dashboard/flyers",
      target: '[data-tour="flyer-design-link"]',
      title: "Open a flyer",
      body: "The Mask tool is in the flyer editor. Click Next to open your first flyer, or click any flyer with a photo.",
      follow: '[data-tour="flyer-design-link"]'
    },
    {
      path: "/dj-dashboard/flyers/*",
      target: '[data-tour="mask-open"], [data-tour="flyer-layers"]',
      title: "Mask",
      body: "Select a photo or PNG layer (on the flyer or in Layers). Mask is next to Photo effects in its settings. Click it to start.",
      waitHint: "Open any flyer to continue."
    },
    {
      path: "/dj-dashboard/flyers/*",
      target: '[data-tour="mask-tools"], [data-tour="mask-open"], [data-tour="flyer-layers"]',
      title: "Hide, Restore, Fade",
      body: "Hide paints parts away, Restore paints them back (only what's in the photo). Fade: drag across the picture, then move the solid dot (shown) and hollow dot (hidden). Ctrl/⌘ Z steps back one stroke."
    },
    {
      path: "/dj-dashboard/flyers/*",
      target: '[data-tour="mask-overlay"], [data-tour="mask-more"], [data-tour="mask-open"], [data-tour="flyer-layers"]',
      title: "See what's hidden",
      body: "Show hidden tints the hidden parts; hold Hold: original to compare with the full photo. Edge feather softens every edge. On a phone these are under More."
    },
    {
      path: "/dj-dashboard/flyers/*",
      target: '[data-tour="mask-apply"], [data-tour="mask-open"], [data-tour="flyer-layers"]',
      title: "Apply or Cancel",
      body: "Apply keeps the mask as one undo step; Cancel goes back to how it was. The mask follows the layer when you move, turn, flip, crop or duplicate it, and exports match the editor."
    }
  ],
  "2026-11-20-dj-night-template": [
    {
      path: "/dj-dashboard/flyers",
      target: '[data-tour="flyer-new"]',
      title: "New flyer",
      body: "Click New flyer and pick DJ Night Party from the templates (portrait or story)."
    },
    {
      path: "/dj-dashboard/flyers",
      title: "It fills itself in",
      body: "Choose the event and the venue, date, year, start time and DJ lineup fill in. Replace the concert photo with Replace image; the soft fade stays."
    }
  ],
  "2026-11-20-effects-any-layers": [
    {
      path: "/dj-dashboard/flyers",
      target: '[data-tour="flyer-design-link"]',
      title: "Open a flyer",
      body: "Effects are in the flyer editor. Click Next to open your first flyer, or click any flyer.",
      follow: '[data-tour="flyer-design-link"]'
    },
    {
      path: "/dj-dashboard/flyers/*",
      target: '[data-tour="flyer-tab-effects"]',
      title: "Effects tab",
      body: "Open Effects to choose a look.",
      waitHint: "Open any flyer to continue."
    },
    {
      path: "/dj-dashboard/flyers/*",
      target: '[data-tour="fx-layers"], [data-tour="flyer-tab-effects"]',
      title: "Apply to",
      body: "Tick the layers that get the look (photos, text, shapes, logos, the background), or Include all layers. Then Add an effect, adjust it and Apply: it goes on every ticked layer as one undo step."
    }
  ],
  "2026-11-20-flyer-photo-effects": [
    {
      path: "/dj-dashboard/flyers",
      target: '[data-tour="flyer-design-link"]',
      title: "Open a flyer",
      body: "Photo Effects are in the flyer editor. Click Next to open your first flyer, or click any flyer with a DJ photo.",
      follow: '[data-tour="flyer-design-link"]'
    },
    {
      path: "/dj-dashboard/flyers/*",
      target: '[data-tour="flyer-tab-effects"]',
      title: "Effects tab",
      body: "Open Effects, then click the DJ photo on the flyer (or pick it from the list). Click Add an effect.",
      waitHint: "Open any flyer to continue."
    },
    {
      path: "/dj-dashboard/flyers/*",
      target: '[data-tour="fx-presets"], [data-tour="fx-tab"], [data-tour="flyer-tab-effects"]',
      title: "Pick a look",
      body: "The thumbnails are made from your photo. Strength sets how much of the look you get, and each look shows only the controls that apply to it."
    },
    {
      path: "/dj-dashboard/flyers/*",
      target: '[data-tour="fx-original"], [data-tour="fx-tab"], [data-tour="flyer-tab-effects"]',
      title: "Compare, save, apply",
      body: "Hold View original to see the photo without the effect. Save as preset keeps a look for other flyers. Apply keeps it (one undo step); Cancel puts it back. The photo itself is never changed, and exports match what you see."
    }
  ],
  "2026-11-20-recurring-bar-nights": [
    {
      path: "/admin/events",
      target: '[data-tour="project-link"]',
      title: "Open a Bar / Club project",
      body: "A one-off project shows Make it recurring; a recurring one opens in the new layout."
    },
    {
      path: "/admin/events/*",
      target: '[data-tour="make-recurring"], [data-tour="residency-header"]',
      title: "Recurring nights",
      body: "On a one-off Bar / Club project, Make it recurring sets the schedule: weekly, some weeks of the month (like 1st & 3rd Saturday), or dates you pick. Weddings and one-off bookings keep the usual layout.",
      waitHint: "Open a Bar / Club project to continue."
    },
    {
      path: "/admin/events/*",
      target: '[data-tour="next-gig"]',
      title: "Next gig",
      body: "The earliest upcoming date that isn't canceled, its hours and DJ coverage. The button changes: Assign DJ, View assignment, or Open gig."
    },
    {
      path: "/admin/events/*",
      target: '[data-tour="upcoming-gigs"]',
      title: "Upcoming gigs",
      body: "Date, set time, DJ and status; the next gig is highlighted. Click a row to assign a DJ, change the hours, add notes for that night, cancel it or mark it played. Each change asks: This gig only, or This and future gigs."
    },
    {
      path: "/admin/events/*",
      target: '[data-tour="edit-schedule"]',
      title: "Edit the schedule",
      body: "Changes apply from a date you choose. Past gigs, one-night swaps and dates a DJ confirmed are kept; saving again never adds duplicate dates."
    },
    {
      path: "/admin/events/*",
      target: '[data-tour="residency-tabs"]',
      title: "Brief, recaps, money",
      body: "Venue Brief holds load-in, house gear, music direction and expectations on the venue record. Recaps lists every DJ recap (pin advice to the brief from any of them). Financials shows the month for staff with finance access."
    },
    {
      path: "/admin/events/*",
      target: '[data-tour="residency-more"]',
      title: "Project records",
      body: "Overview, Music & Planning, Contract & Payments, Forms, Messages & Files, Tasks and Office notes are all still here."
    },
    {
      path: "/admin/events/*",
      title: "What the DJ sees",
      body: "The assigned DJ confirms or declines each date in My Bookings → Venue nights, opens the venue brief with that night's notes, and gets three recap questions after the gig. Nothing about rates shows to the DJ, the venue or the client."
    }
  ],
  "2026-11-20-remove-payments": [
    {
      path: "/admin/events",
      target: '[data-tour="project-link"]',
      title: "Open a project",
      body: "Click the project with the payment to remove."
    },
    {
      path: "/admin/events/*",
      target: 'a[href$="?tab=billing"]',
      title: "Contract & Payments tab",
      body: "Click Next to open it.",
      follow: 'a[href$="?tab=billing"]',
      waitHint: "Open any project to continue."
    },
    {
      path: "/admin/events/*?tab=billing",
      target: '[data-tour="remove-payment"]',
      title: "Remove",
      body: "On any payment you recorded by hand. You'll be asked to confirm; it's permanent, and the activity log keeps a record. Card payments are refunded in Stripe instead.",
      waitHint: "Only payments recorded by hand have Remove. Record one first, or open a project that has one."
    },
    {
      path: "/admin/events/*?tab=billing",
      title: "What the client sees",
      body: "Their portal balance updates as soon as the payment is removed."
    }
  ],
  "2026-11-19-record-payments": [
    {
      path: "/admin/events",
      target: '[data-tour="project-link"]',
      title: "Open a project",
      body: "Click the project the client paid for."
    },
    {
      path: "/admin/events/*",
      target: 'a[href$="?tab=billing"]',
      title: "Contract & Payments tab",
      body: "Payments live here. Click Next to open it.",
      follow: 'a[href$="?tab=billing"]',
      waitHint: "Open any project to continue."
    },
    {
      path: "/admin/events/*?tab=billing",
      target: '[data-tour="record-payment"]',
      title: "Record a payment",
      body: "For cash, check, Zelle, Venmo and the like: amount, date paid, deposit or balance, how they paid, and an optional check # or note. It counts toward the balance right away."
    },
    {
      path: "/admin/events/*?tab=billing",
      target: '[data-tour="payment-ledger"]',
      title: "Payment history",
      body: "Every payment, with how it was paid. A hand-entered payment that was a mistake can be voided with a reason; it stays listed but stops counting."
    },
    {
      path: "/admin/events/*?tab=billing",
      title: "What the client sees",
      body: "The client portal's Payments tab and Overview show the new Paid so far and Balance due. Your notes and voided entries aren't shown to them. Use View client portal at the top to check."
    }
  ],
  "2026-11-19-wedding-playbook": [
    {
      path: "/admin/events",
      target: '[data-tour="project-link"]',
      title: "Open a wedding",
      body: "Click any wedding project to see its playbook."
    },
    {
      path: "/admin/events/*",
      target: 'a[href$="?tab=tasks"]',
      title: "Tasks tab",
      body: "The playbook lives here. Click Next to open it.",
      follow: 'a[href$="?tab=tasks"]',
      waitHint: "Open any wedding project to continue."
    },
    {
      path: "/admin/events/*?tab=tasks",
      target: '[data-tour="playbook-next-up"]',
      title: "Next up",
      body: "The one task to do now, who owns it and when it's due. The button opens the right record."
    },
    {
      path: "/admin/events/*?tab=tasks",
      target: '[data-tour="playbook"] [data-task]',
      title: "Coached tasks",
      body: "Tasks are grouped by stage; finished stages fold away. Open one for Your next move, a Coach's tip, the Ready when checklist, and Mark waiting / Mark ready. Record-based tasks finish themselves."
    },
    {
      path: "/admin/events/*?tab=tasks",
      target: '[data-tour="playbook-request"]',
      title: "Requests",
      body: "Add your own task, or log a request for extra coverage, overtime or a package change. Requests go to the booking lead, who handles pricing."
    },
    {
      path: "/admin/settings",
      target: '[data-tour="playbook-timing"]',
      title: "Timing",
      body: "When each task is due, in days from the booking or the wedding date. Open tasks follow changes; dates set by hand on a task stay put."
    },
    {
      path: "/admin/settings",
      title: "What the DJ and couple see",
      body: "The assigned DJ sees their tasks on their project page, with a Day-before brief for their phone. Couples see their own steps as a planning checklist on the portal Overview."
    }
  ],
  "2026-11-19-details-equipment-plan": [
    {
      path: "/admin/events",
      target: '[data-tour="project-link"]',
      title: "Open a project",
      body: "Click any project to see the Overview tab."
    },
    {
      path: "/admin/events/*",
      target: 'a[href$="?tab=overview"]',
      title: "Overview tab",
      body: "Click Next to open it.",
      follow: 'a[href$="?tab=overview"]',
      waitHint: "Open any project to continue."
    },
    {
      path: "/admin/events/*?tab=overview",
      target: '[data-tour="event-details"]',
      title: "Event Details",
      body: "Event type, date, venue, guests, service and DJ at a glance; Edit works as before. Final amount is the agreed total from an approved proposal or signed contract, or “Not finalized”.",
      waitHint: "Open the Overview tab to continue."
    },
    {
      path: "/admin/events/*?tab=overview",
      target: '[data-tour="equipment-plan"]',
      title: "Equipment, recommended",
      body: "What the proposal is based on, the setup per space (open a row for why each item and how many are free that date), anything missing, and what's actually assigned. Manual assigning is still at the bottom."
    },
    {
      path: "/admin/events/*?tab=overview",
      target: '[data-tour="equipment-review"]',
      title: "Review recommendations",
      body: "Adjust items and quantities, then confirm. Nothing is assigned until you do; confirming again updates the same assignments. If guests, venue, timing or setup change later, the card asks for a review and keeps your assignments."
    },
    {
      path: "/admin/equipment",
      target: '[data-tour="equipment-setup-rules"]',
      title: "Setup rules",
      body: "The rules behind the recommendations, per space: which gear (an item, or any in a category), how many, when it applies (guest count, indoors/outdoors, ceremony or cocktail space, microphones), and the reason staff see."
    }
  ],
  "2026-11-19-portal-tab-grids": [
    {
      path: "/admin/events",
      target: '[data-tour="project-link"]',
      title: "Open a project",
      body: "The tidier layout is in the client's portal. Click any project to continue."
    },
    {
      path: "/admin/events/*",
      target: 'a[href$="?tab=overview"]',
      title: "Overview tab",
      body: "Click Next to open the Overview tab, where Customize Portal lives.",
      follow: 'a[href$="?tab=overview"]',
      waitHint: "Open any project to continue."
    },
    {
      path: "/admin/events/*?tab=overview",
      target: '[data-tour="portal-view-link"]',
      title: "See it as the client does",
      body: "View Client Portal opens their portal. Music now shows songs and notes beside vendors and logistics, Contracts puts signing beside the contract, Forms and Documents sit in a grid, and Payments keeps a readable width. On phones it all stacks.",
      waitHint: "Open the Overview tab to continue."
    }
  ],
  "2026-11-18-client-portal-redesign": [
    {
      path: "/admin/settings",
      target: '[data-tour="settings-portal-looks"]',
      title: "A look for each event type",
      body: "Pick the client-portal palette for each event type: Ink & Brass, Indigo & Apricot, Pine & Copper, Slate & Electric Lime or Plum & Champagne, then Save looks. Every client portal for that type uses it unless the event picks its own."
    },
    {
      path: "/admin/events",
      target: '[data-tour="project-link"]',
      title: "Open a project",
      body: "One event can have its own look. Click any project to continue."
    },
    {
      path: "/admin/events/*",
      target: 'a[href$="?tab=overview"]',
      title: "Overview tab",
      body: "Customize Portal is on the Overview tab. Click Next to open it.",
      follow: 'a[href$="?tab=overview"]',
      waitHint: "Open any project to continue."
    },
    {
      path: "/admin/events/*?tab=overview",
      target: '[data-tour="portal-look"]',
      title: "Portal look for this event",
      body: "Choose a palette for just this client, or the event type's default. Below it: turn the blurred banner backdrop on or off and set its strength. Click Save to apply.",
      waitHint: "Open the Overview tab to continue."
    },
    {
      path: "/admin/events/*?tab=overview",
      title: "What the client sees",
      body: "A split header with their banner photo and a countdown, photo tabs, Contract / Balance / Music plan tiles, their next step as one big button, recent messages, and their DJ. Use View Client Portal at the top of Customize Portal to see it as they do."
    }
  ],
  "2026-11-18-project-page-themes": [
    {
      path: "/admin/events",
      target: '[data-tour="project-link"]',
      title: "Open a project",
      body: "Click any project to see the new layout."
    },
    {
      path: "/admin/events/*",
      target: '[data-tour="project-header"]',
      title: "Split header",
      body: "The banner photo beside the title, date, time, venue, event type, guests and service. Use the buttons on the photo to change or remove it.",
      waitHint: "Open any project to continue."
    },
    {
      path: "/admin/events/*",
      target: '[data-tour="project-timeline"]',
      title: "Booking panel",
      body: "The nine-stage rail (click a stage to move there), then the current stage, where things stand, what's next, and one button for the next step, like Collect retainer or Start planning."
    },
    {
      path: "/admin/events/*",
      target: '[data-tour="project-tabs"]',
      title: "Tabs",
      body: "Overview, Music & Planning, Contract & Payments, Forms and Messages & Files (the same tabs the client sees), then the office-only Tasks and Office notes."
    },
    {
      path: "/admin/events/*",
      target: '[data-tour="project-day-cards"]',
      title: "The day at a glance",
      body: "Venue, Ceremony and Reception for weddings (Venue and Event for everything else), filled from the event and Wedding Basics. Click a card for its details."
    },
    {
      path: "/admin/events/*",
      target: '[data-tour="project-theme"]',
      title: "Theme",
      body: "Switch how this project page looks to you: Charcoal & Brass, Nightclub, School Dance, Ink & Brass Gala, Plum & Champagne or Classic Cream. It only changes your view in this browser; the client's colours are set in Customize Portal."
    }
  ],
  "2026-11-18-wedding-basics-packages": [
    {
      path: "/admin/events",
      target: '[data-tour="project-link"]',
      title: "Open a wedding project",
      body: "Click the name of any wedding to continue. The best one to try is a couple who has submitted Wedding Basics."
    },
    {
      path: "/admin/events/*",
      target: 'a[href$="?tab=music"]',
      title: "Music & Planning tab",
      body: "Wedding Basics is on the Music & Planning tab. Click Next to open it.",
      follow: 'a[href$="?tab=music"]',
      waitHint: "Open any wedding project to continue."
    },
    {
      path: "/admin/events/*?tab=music",
      target: '[data-tour="wb-recommend"]',
      title: "Recommended for this couple",
      body: "Up to three published wedding packages, best fit first, priced with the extras their day needs. Each one says why it fits and what to watch. Send to client portal puts it in their portal as a draft.",
      waitHint: "Open the Music & Planning tab to continue."
    },
    {
      path: "/admin/events/*?tab=music",
      target: '[data-tour="wb-panel"]',
      title: "What their day needs, and their details",
      body: "Below the packages: the reason for each extra, what was filled into the client and event, and “Use their answer” wherever their answer differs from the CRM. The DJ sees this same card on their project page."
    },
    {
      path: "/admin/events/*?tab=music",
      target: '[data-tour="wb-send"]',
      title: "Links with their name",
      body: "New links read like cratesdjs.com/w/caroline-catlin-7k2pxq9mab, and texts show them as a tappable Wedding Basics card."
    }
  ],
  "2026-11-15-wedding-basics-link": [
    {
      path: "/admin/events",
      target: '[data-tour="project-link"]',
      title: "Open a wedding project",
      body: "Wedding Basics lives on each wedding's project page. Click the name of any wedding to continue."
    },
    {
      path: "/admin/events/*",
      target: 'a[href$="?tab=music"]',
      title: "Music & Planning tab",
      body: "Wedding Basics is on the project's Music & Planning tab. Click Next to open it.",
      follow: 'a[href$="?tab=music"]',
      waitHint: "Open any wedding project to continue."
    },
    {
      path: "/admin/events/*?tab=music",
      target: '[data-tour="wb-panel"]',
      title: "Wedding Basics questionnaire",
      body: "For couples you can't email yet: a private link, no login, with the must-know questions one at a time, just like the planning questionnaire. Every question is required. Preview questions opens the exact screens they'll see, without saving anything.",
      waitHint: "Open the Music & Planning tab to continue."
    },
    {
      path: "/admin/events/*?tab=music",
      target: '[data-tour="wb-send"]',
      title: "Create it, then text it",
      body: "Create link to send makes the private link. Text it opens Messages with the link and a short note filled in; Copy message pastes into any app. New link retires the old one and keeps their answers."
    },
    {
      path: "/admin/events/*?tab=music",
      target: '[data-tour="wb-panel"]',
      title: "Locked in when they submit",
      body: "Watch it go from Not opened to In progress to Submitted. Submitted answers lock (Let them edit unlocks them), empty event and client fields fill in, any differences are listed, and the best way and time to reach them shows at the top."
    },
    {
      path: "/admin/questionnaires",
      title: "Change the questions",
      body: "Admin → Questionnaires → Wedding Basics: reword, reorder or add questions. Links you've already sent show the changes the next time they're opened."
    }
  ],
  "2026-11-15-flyer-date-badges": [
    {
      path: "/dj-dashboard/flyers",
      target: '[data-tour="flyer-design-link"]',
      title: "Open a flyer",
      body: "Date badges are in the flyer editor. Click Next to open your first flyer, or click any flyer. No flyers yet? Make one with New flyer.",
      follow: '[data-tour="flyer-design-link"]'
    },
    {
      path: "/dj-dashboard/flyers/*",
      target: '[data-tour="flyer-tab-badges"]',
      title: "Badges tab",
      body: "Five styles: Orange Ticket, Luxury Gold, Torn Paper, Neon Panel and Bold Editorial. Click one to add it. The weekday, date and time are live text that fill from the flyer's event.",
      waitHint: "Open any flyer to continue."
    },
    {
      path: "/dj-dashboard/flyers/*",
      target: '[data-tour="flyer-layers"]',
      title: "A badge moves as one",
      body: "Drag, resize, rotate or lock the whole badge. Click a piece a second time, or pick it here in Layers, to move or restyle just that piece. Replace the artwork like any picture."
    },
    {
      path: "/dj-dashboard/flyers/*",
      target: '[data-tour="flyer-tab-event"]',
      title: "Dates come from the event",
      body: "Pick the event here and the badge fills in. Time shows the event's start–end; choose Start – CLOSE under Time shows on the time text if you want CLOSE. Typing over a piece overrides it, with Reset to event data to undo."
    },
    {
      path: "/dj-dashboard/flyers/*",
      target: '[data-tour="flyer-png2x"]',
      title: "High-resolution export",
      body: "PNG 2× saves the flyer at double size for print or big screens. If any text doesn't fit its box, you'll get a warning first; warnings never appear in the image."
    }
  ],
  "2026-11-15-flyer-shapes": [
    {
      path: "/dj-dashboard/flyers",
      target: '[data-tour="flyer-design-link"]',
      title: "Open a flyer",
      body: "Shapes are in the flyer editor. Click Next to open your first flyer, or click any flyer. No flyers yet? Make one with New flyer.",
      follow: '[data-tour="flyer-design-link"]'
    },
    {
      path: "/dj-dashboard/flyers/*",
      target: '[data-tour="flyer-tab-shapes"]',
      title: "Shapes tab",
      body: "Add a box, rectangle, oval or circle as its own layer. A see-through box behind text makes a panel; an outline circle frames a DJ photo.",
      waitHint: "Open any flyer to continue."
    },
    {
      path: "/dj-dashboard/flyers/*",
      target: '[data-tour="flyer-layers"]',
      title: "Style and arrange it",
      body: "Select the shape to set fill or outline only, outline color and thickness, rounded corners, shadow, opacity and blend. Box and circle keep their proportions; switch that off to stretch. Move it up or down in Layers."
    }
  ],
  "2026-11-15-flyers-calendar-and-venue-portal": [
    {
      path: "/dj-dashboard/flyers",
      target: '[data-tour="flyer-new"]',
      title: "Start from a venue night",
      body: "New flyer now lists Venue nights (Google Calendar) as well as bookings, with the DJ named on the calendar and the venue's usual hours. Weddings are left out."
    },
    {
      path: "/admin/flyers",
      target: '[data-tour="flyer-tpl-edit"]',
      title: "Preview a template with real data",
      body: "Click Next to open the first template, or click Edit on any template.",
      follow: '[data-tour="flyer-tpl-edit"]'
    },
    {
      path: "/admin/flyers/templates/*",
      target: '[data-tour="flyer-preview-with"]',
      title: "Preview with",
      body: "Pick any venue, booking or calendar night, then DJ 1 and DJ 2, to see their cutouts and name logos in place (or their name when there's no logo). Preview only: nothing is saved into the template.",
      waitHint: "Open any template to continue."
    },
    {
      path: "/dj-dashboard/flyers",
      target: '[data-tour="flyer-design-link"]',
      title: "Open a flyer",
      body: "Next, sending a flyer to a venue. Click Next to open your first flyer, or click any flyer. No flyers yet? Make one with New flyer.",
      follow: '[data-tour="flyer-design-link"]'
    },
    {
      path: "/dj-dashboard/flyers/*",
      target: '[data-tour="flyer-send-venue"]',
      title: "Send to venue",
      body: "On a flyer for a venue, Send to venue puts the finished flyer (the same as the PNG) in that venue's portal, with an optional note. Send again to update it, or remove it from the portal.",
      waitHint: "Open any flyer to continue."
    },
    {
      path: "/dj-dashboard/flyers/*",
      title: "What the venue sees",
      body: "A Flyers section in their venue portal, where they view and download each flyer as PNG or JPEG. The flyer stays editable here; later edits don't change their copy until you send again."
    }
  ],
  "2026-11-15-flyers-linked-to-events": [
    {
      path: "/admin/flyers",
      target: '[data-tour="flyer-tpl-activate"]',
      title: "Activate a template",
      body: "Make a published template the starting point for everyone, one venue, or one event. New flyers start from it; drafts change only if you choose, and exported flyers never do."
    },
    {
      path: "/admin/flyers",
      target: '[data-tour="flyer-art-library"]',
      title: "DJ cutouts and name logos",
      body: "Each DJ's cutouts and name logos live in the Art library. Next opens it."
    },
    {
      path: "/admin/flyers/assets",
      target: '[data-tour="flyer-lib-dj"]',
      title: "Choose a DJ's library",
      body: "Pick a DJ to see their images. Approve cutouts and name logos and choose the preferred one, which fills their slot on flyers."
    },
    {
      path: "/admin/flyers/assets",
      target: '[data-tour="flyer-reuse"]',
      title: "Add from existing images",
      body: "Copy template art or another DJ's images into this DJ's library as a cutout, name logo or photo, with no re-uploading. This button shows once you've picked a DJ."
    },
    {
      path: "/dj-dashboard/flyers",
      target: '[data-tour="flyer-design-link"]',
      title: "Open a flyer",
      body: "Now the flyer editor. Click Next to open your first flyer, or click any flyer. No flyers yet? Make one with New flyer.",
      follow: '[data-tour="flyer-design-link"]'
    },
    {
      path: "/dj-dashboard/flyers/*",
      target: '[data-tour="flyer-tab-event"]',
      title: "Event tab",
      body: "Choose the event (filter by venue), which DJ fills each photo and name-logo slot, and switch template. Linked layers say “Linked to the event”; change one by hand and it says “Overridden”, with Reset to event data. Nothing here changes the event or a DJ's profile.",
      waitHint: "Open any flyer to continue."
    },
    {
      path: "/admin/events",
      target: '[data-tour="project-link"]',
      title: "From the event page",
      body: "Every non-wedding project has a Flyer card. Click any project that isn't a wedding to continue."
    },
    {
      path: "/admin/events/*",
      target: 'a[href$="?tab=overview"]',
      title: "Overview tab",
      body: "The Flyer card is on the project's Overview tab. Click Next to open it.",
      follow: 'a[href$="?tab=overview"]',
      waitHint: "Open any project that isn't a wedding to continue."
    },
    {
      path: "/admin/events/*?tab=overview",
      target: '[data-tour="event-flyer"]',
      title: "Flyer card",
      body: "Set this night's drink specials (or use the venue default), pick a template just for this event, and start a flyer that's already linked to it.",
      waitHint: "Open the Overview tab to continue."
    }
  ],
  "2026-11-11-inquiry-security": [
    {
      path: "/admin/security",
      title: "Inquiry Security",
      body: "Website booking requests now wait for the client to confirm their email before they become a lead. This page shows what's waiting, what was caught as spam, and every decision your team made."
    },
    {
      path: "/admin/security",
      target: '[data-tour="sec-stats"]',
      title: "The numbers at a glance",
      body: "Needs review is the one to watch: requests that looked unusual and are waiting on a person. Pending verification means the client hasn't clicked their confirmation email yet."
    },
    {
      path: "/admin/security",
      target: '[data-tour="sec-tabs"]',
      title: "Sort requests by where they are",
      body: "Switch between Needs review, Pending verification, Spam, Verified and Archived. The number beside each tab is how many are in it."
    },
    {
      path: "/admin/security",
      target: '[data-tour="sec-list"]',
      title: "Each request",
      body: "Name, email, event type and date, plus plain-English reasons when a request was flagged, such as the same message sent from several addresses."
    },
    {
      path: "/admin/security",
      target: '[data-tour="sec-actions"]',
      title: "What you can do",
      body: "Approve turns it into a lead now (if the client never confirmed, that's recorded with your name). Spam hides it, Restore brings it back, Resend emails a new confirmation link, and Block pauses that email or visitor for 1 hour to 30 days."
    },
    {
      path: "/admin/security",
      target: '[data-tour="sec-blocks"]',
      title: "Blocked activity and temporary blocks",
      body: "See how many attempts were stopped by the spam check or the rate limits, and lift any temporary block early with Unblock."
    },
    {
      path: "/admin/security",
      target: '[data-tour="sec-staff"]',
      title: "Who has office access",
      body: "Every owner, admin and manager, and whether they've set up two-factor. Roles are now set only in Supabase, so nobody can give themselves access."
    },
    {
      path: "/admin/security",
      target: '[data-tour="sec-history"]',
      title: "Security history",
      body: "Every approval, spam mark, block and override, with who did it and when."
    },
    {
      path: "/admin/security",
      target: '[data-tour="sec-2fa"]',
      title: "Turn on two-factor",
      body: "Protect your login with a 6-digit code from an authenticator app. Click Next to open the setup page.",
      follow: '[data-tour="sec-2fa"]'
    },
    {
      path: "/admin/security/two-factor",
      target: '[data-tour="sec-2fa-setup"]',
      title: "Set it up in a minute",
      body: "Scan the QR code with Google Authenticator, 1Password or Authy and enter the code. Add a second device as a backup so you can't get locked out."
    }
  ],
  "2026-11-09-template-library": [
    {
      path: "/admin/communications?tab=templates",
      target: '[data-tour="comm-filter"]',
      title: "Four kinds of templates",
      body: "Filter by Clients, DJ team, Venue partners or Personal. The numbers show how many of each you have."
    },
    {
      path: "/admin/communications?tab=templates",
      target: '[data-tour="comm-template"]',
      title: "Start from a template",
      body: "Every template is fully editable. Duplicate one first if you want to keep the original. Click Next to open this one.",
      follow: '[data-tour="comm-template"] a'
    },
    {
      path: "/admin/communications/studio/*",
      target: '[data-tour="studio-audience"]',
      title: "Who it's for decides who you can pick",
      body: "Clients pick from client records, DJ team from your DJs, Venue partners from venue managers. Personal only sends to addresses you type, never linked to CRM records.",
      waitHint: "Open any template to continue."
    },
    {
      path: "/admin/communications/studio/*",
      target: '[data-tour="studio-blocks"]',
      title: "Replace the [FILL-INS]",
      body: "Words in square brackets like [DATE] or [DJ NAME] are yours to fill in. Words in double braces like {{first_name}} fill in automatically for each person."
    },
    {
      path: "/admin/communications/studio/*",
      target: '[data-tour="studio-send"]',
      title: "Safety check before sending",
      body: "Review & send checks for missing details and any [FILL-INS] you forgot, and shows them before anything goes out."
    }
  ],
  "2026-11-06-venue-portal-a": [
    {
      path: "/admin/venues",
      target: '[data-tour="venues-add"]',
      title: "Add your venues",
      body: "Type the venue name and city, then Add Venue. Start with Casey Keys, then North 48 and Lake County."
    },
    {
      path: "/admin/venues",
      target: '[data-tour="venues-table"]',
      title: "Your venue list",
      body: "Portal shows whether the venue can sign in (On/Off). Managers shows how many people have a login."
    },
    {
      path: "/admin/venues",
      target: '[data-tour="venue-manage"]',
      title: "Manage a venue",
      body: "Manage opens everything for one venue. Click Next to open the first one, or click Manage on any venue.",
      follow: '[data-tour="venue-manage"]'
    },
    {
      path: "/admin/venues/*",
      target: '[data-tour="venue-access"]',
      title: "Turn the portal on",
      body: "Venue active and Portal on must both be on before a manager can sign in. Turning either off blocks access right away.",
      waitHint: "Click Manage on a venue to continue."
    },
    {
      path: "/admin/venues/*",
      target: '[data-tour="venue-branding"]',
      title: "Cover photo and logo",
      body: "Upload a wide photo (1600 × 400 is ideal) and the logo. Click the part of the photo you want centered; the desktop and phone crops are set separately."
    },
    {
      path: "/admin/venues/*",
      target: '[data-tour="venue-nights"]',
      title: "Regular entertainment nights",
      body: "Add their weekly DJ nights (for example Friday 9 PM–1:30 AM). They show on the venue's dashboard and calendar."
    },
    {
      path: "/admin/venues/*",
      target: '[data-tour="venue-calendar-names"]',
      title: "Names on the DCDJ calendar",
      body: "How this venue is written in the shared Google Calendar. This is internal only and lets the next phase show the venue its bar nights."
    },
    {
      path: "/admin/venues/*",
      target: '[data-tour="venue-managers"]',
      title: "Add the manager",
      body: "Enter their name and email, then Add manager. You get a one-time setup link to text or email them. Nothing sends automatically."
    },
    {
      path: "/admin/venues/*",
      target: '[data-tour="venue-preview"]',
      title: "See what they see",
      body: "Preview as venue opens their dashboard read-only. Save changes with the bar that appears at the bottom whenever you edit."
    }
  ],
  "2026-11-06-client-portal-preview": [
    {
      path: "/admin/events",
      target: '[data-tour="project-link"]',
      title: "Open any project",
      body: "Click Next to open the first project, or click any project name.",
      follow: '[data-tour="project-link"]'
    },
    {
      path: "/admin/events/*",
      target: '[data-tour="event-client-portal"]',
      title: "View client portal",
      body: "Opens this client's portal in a new tab exactly as they see it, with a blue Admin preview bar. Signing and paying only work from the client's own login.",
      waitHint: "Open any project to continue."
    }
  ],
  "2026-11-04-comm-center": [
    {
      path: "/admin/communications?tab=overview",
      target: '[data-tour="comm-tabs"]',
      title: "Four tabs",
      body: "Overview for the big picture, Templates for your designs, Sent for delivery tracking, Settings for the sender and do-not-email list."
    },
    {
      path: "/admin/communications?tab=overview",
      target: '[data-tour="comm-stats"]',
      title: "Last 30 days at a glance",
      body: "Sent, delivered, opened, clicked and bounced. Delivered/opened/clicked fill in once the Resend webhook is connected."
    },
    {
      path: "/admin/communications?tab=overview",
      target: '[data-tour="comm-new"]',
      title: "Start a new email",
      body: "Opens a blank design in the Email Studio. Most of the time it's faster to start from a template."
    },
    {
      path: "/admin/communications?tab=templates",
      target: '[data-tour="comm-template"]',
      title: "Templates",
      body: "Edit opens the Studio. The copy icon duplicates a template so you can keep the original. Click Next to open this one.",
      follow: '[data-tour="comm-template"] a'
    },
    {
      path: "/admin/communications/studio/*",
      target: '[data-tour="studio-blocks"]',
      title: "Build with blocks",
      body: "Logo, heading, text, image, button, divider and more. Change the words, move blocks up or down, and watch the live preview.",
      waitHint: "Open any template to continue."
    },
    {
      path: "/admin/communications/studio/*",
      target: '[data-tour="studio-test"]',
      title: "Always send a test first",
      body: "Send test emails only you, with sample names filled in, so you can check it on your phone."
    },
    {
      path: "/admin/communications/studio/*",
      target: '[data-tour="studio-send"]',
      title: "Send for real",
      body: "Pick clients (or type addresses), review the check, then confirm. Each person gets their own personalized copy."
    },
    {
      path: "/admin/communications?tab=settings",
      target: '[data-tour="comm-settings"]',
      title: "Settings",
      body: "Shows which address emails come from and the do-not-email list. Bounced and spam-flagged addresses are added automatically."
    }
  ],
  "2026-11-04-dj-templates": [
    {
      path: "/admin/communications?tab=templates",
      target: '[data-tour="comm-filter"]',
      title: "Filter to the DJ team",
      body: "Click DJ team to see the team emails: availability request, gig reminders, Academy, meetings and more."
    },
    {
      path: "/admin/communications?tab=templates",
      target: '[data-tour="comm-template"]',
      title: "Open a DJ template",
      body: "Click Edit on any DJ team template to continue.",
      waitHint: "Open a DJ team template to continue."
    },
    {
      path: "/admin/communications/studio/*",
      target: '[data-tour="studio-audience"]',
      title: "Who it's for",
      body: "DJ team templates send to your DJs. Clients templates send to clients. Switch it here any time.",
      waitHint: "Open a DJ team template to continue."
    },
    {
      path: "/admin/communications/studio/*",
      target: '[data-tour="studio-send"]',
      title: "Send to DJs",
      body: "For DJ team emails the Send window lists your DJs. Each one gets their own name and their next gig filled in."
    }
  ],
  "2026-11-04-dj-register-template": [
    {
      path: "/admin/communications?tab=templates",
      target: '[data-tour="comm-filter"]',
      title: "Find the template",
      body: "Click DJ team, then open DJ: Create your members account."
    },
    {
      path: "/admin/communications/studio/*",
      target: '[data-tour="studio-blocks"]',
      title: "Add the invite code",
      body: "In the text block, replace [INVITE CODE] with that DJ's one-time code from WordPress → Users → DJ Invite Codes.",
      waitHint: "Open DJ: Create your members account to continue."
    },
    {
      path: "/admin/communications/studio/*",
      target: '[data-tour="studio-send"]',
      title: "Send to one DJ",
      body: "Each code works once, so send to one DJ at a time. Type their email at the bottom of the Send window if they aren't in the CRM."
    }
  ]
};

/**
 * Walkthroughs that run in the DJ members area (digitalcratedjs.com), not the
 * CRM. Start walkthrough opens the members page with ?dctour=<key>; the
 * members area runs the steps itself (theme file inc/member-tours.php). Keep
 * these step titles in sync with that file. Admin-only steps are marked.
 */
export interface MemberTour {
  url: string;
  steps: { title: string; body: string; adminOnly?: boolean }[];
}

const MEMBERS = "https://digitalcratedjs.com/members/";

export const MEMBER_TOURS: Record<string, MemberTour> = {
  "2026-12-02-availability-admin": {
    url: `${MEMBERS}?dctour=availability-admin`,
    steps: [
      { title: "Gigs this month", body: "Every gig on the shared DCDJ Google Calendar. Admins and Availability Hub admins (DJ Grand Master O) can confirm, swap and cancel DJs and change dates." },
      { title: "Pick a day", body: "In Calendar view, click a day to see its gigs, who's DJing and who's free." },
      { title: "Change the date", body: "Pick the new date and start time and press Change date: it moves on the shared calendar, Confirmed Events, the DJ's calendar and the CRM." },
      { title: "Change the DJ", body: "Confirm or Swap in from a photo. The Google event title shows the new DJ, a note is added, and the gig moves to the new DJ's calendar." },
      { title: "You choose who gets an email", body: "A box says what will change and asks whether to email the DJs. Untick it to change things quietly." },
      { title: "Or use the List", body: "The List view has the same controls, with a Change date row under every gig." },
      { title: "Availability Hub admins", body: "Calendar settings → Availability Hub admins gives a DJ every Availability power and nothing else. DJ Grand Master O is ticked already.", adminOnly: true }
    ]
  },
  "2026-11-11-social-presence": {
    url: `${MEMBERS}?dctour=social-presence`,
    steps: [
      { title: "It starts on your Dashboard", body: "The Social Presence slide shows your track, this week's progress and points, with Walkthrough and Open buttons." },
      { title: "Find it in the Academy", body: "Social Presence sits next to Training and Assignments in the DCDJs Academy." },
      { title: "Your course at a glance", body: "Track, points to spend, lifetime points and weekly streak." },
      { title: "Everything in one place", body: "My Week, Lessons, Tips & Tricks, Draft Helper, Submissions, Progress and Rewards." },
      { title: "Pick a track, then plan your week", body: "Stay Connected, Build Your Presence or Stay in the Spotlight; the first scored week starts the next Monday." },
      { title: "Each assignment", body: "Due time, points, status, checklist, caption template, an equal-value swap, and Submit proof." },
      { title: "Your gigs and your settings", body: "Public bookings become invite, day-of and recap tasks that replace planned posts. Set your days, posting window and reminders." },
      { title: "Short lessons", body: "Six shared lessons, then four for your track, each with a one-question check." },
      { title: "My Social Coach", body: "Caption options, draft check, shot list and no-gig ideas. Template coach, not live AI." },
      { title: "Points and badges", body: "Badges at 50, 150 and 300 lifetime points and after four complete weeks." },
      { title: "Review queue", body: "Approve, send back with exactly what to fix, or excuse. Points are added once on approval.", adminOnly: true },
      { title: "Admin setup", body: "wp-admin → DCDJs Academy → Social Presence: public bookings, venue tags, company tag, lessons, targets, rewards, pauses.", adminOnly: true }
    ]
  },
  "2026-11-10-crate-challenge": {
    url: `${MEMBERS}?dctour=crate-challenge`,
    steps: [
      { title: "It starts on your Dashboard", body: "The Crate Challenge banner on the members Dashboard shows crates open and the next drop, with Walkthrough and Open buttons." },
      { title: "Find it in Venue Curator", body: "The Crate Challenge is the second section of Venue Curator, next to Venue Collections." },
      { title: "The challenge", body: "40 themed crates that unlock a few at a time. DJs fill each crate to 25 songs, up to 10 songs per DJ per crate." },
      { title: "Launch and settings", body: "Launch opens the first crates and can post the promo on the members Dashboard. DJs can't see the challenge until you launch it.", adminOnly: true },
      { title: "Progress and the next drop", body: "Crates open and complete, songs added by everyone, and the next Monday drop." },
      { title: "Top crate diggers", body: "The leaderboard ranks DJs by songs added across all crates." },
      { title: "Filter the crates", body: "All 40, open, needs songs, complete, or locked." },
      { title: "Open and locked crates", body: "Open crates show progress; locked ones show their unlock date. Next opens a crate." },
      { title: "Add your songs", body: "Upload songs opens a Music Pool-style drop zone (files or a whole folder), or pick from the Music Pool. Play all plays the crate." },
      { title: "Your songs left here", body: "Up to 10 songs per DJ per crate, by upload or from the Music Pool. DJs can remove only their own songs." },
      { title: "The songs in this crate", body: "Laid out like the Music Pool: play, title and artist, who added it, BPM and key." },
      { title: "Top diggers in this crate", body: "Who added the most. Fill it to 25 for a Complete ribbon." }
    ]
  },
  "2026-11-11-crate-upload": {
    url: `${MEMBERS}?dctour=crate-challenge`,
    steps: [
      { title: "Open any crate", body: "Members → Venue Curator → Crate Challenge, then click an open crate." },
      { title: "Add your songs", body: "Upload songs opens a drop zone just like the Music Pool: drag in audio files or a whole folder, or browse. Each file is analyzed for BPM, key and energy, saved to the Music Pool and added to the crate under your name." },
      { title: "Your songs left here", body: "Up to 10 songs per DJ per crate. Dropping files anywhere on an open crate's page works too." },
      { title: "The songs in this crate", body: "Play button, title and artist, who added it, BPM and Camelot key, laid out like the Music Pool. Play all plays the whole crate." }
    ]
  },
  "2026-11-10-venue-curator-library": {
    url: `${MEMBERS}?dctour=venue-curator#curator`,
    steps: [
      { title: "DCDJs Music Collections", body: "Every venue playlist is a collection with its own cover, shown as a grid." },
      { title: "Create a collection", body: "Name, venue, category, genres and a cropped cover photo.", adminOnly: true },
      { title: "Search and sort", body: "Search by name, filter to one venue, or change the order." },
      { title: "Browse by category", body: "All Collections, By Venue, or one category at a time." },
      { title: "Open a collection", body: "Each card shows venue, category, track count and last update. Next opens one." },
      { title: "Work on the list", body: "Add tracks, build from recommendations, or download the list as a spreadsheet." },
      { title: "The track list", body: "Search, filter clean or dirty and by genre; the ⋯ button moves, copies or removes a track." },
      { title: "Top rated", body: "The songs DJs rated highest for this venue." },
      { title: "Curated Tracks Archive", body: "Each quarter every venue's list is saved automatically; download any of them." }
    ]
  }
};

export const hasTour = (id: string) => !!TOURS[id] || !!MEMBER_TOURS[id];

/** Names for walkthroughs that aren't What's New entries. */
export const TOUR_TITLES: Record<string, string> = { "client-portal": "Tour of your portal", "client-portal-school": "Tour of your school portal" };

export function pathMatches(pattern: string, pathname: string, search: URLSearchParams): boolean {
  const [p, q] = pattern.split("?");
  const a = p.split("/").filter(Boolean);
  const b = pathname.split("/").filter(Boolean);
  if (a.length !== b.length || !a.every((seg, i) => seg === "*" || seg === b[i])) return false;
  if (!q) return true;
  const want = new URLSearchParams(q);
  // Project pages: old office tab names (Details, Agreement…) count as the matching shared tab.
  const project = /^\/(admin\/events|dj-dashboard\/projects)\/\*/.test(p);
  const norm = (k: string, v: string | null) => (project && k === "tab" && v ? (projectTabFor(v) ?? v) : v);
  for (const [k, raw] of want) {
    const v = norm(k, raw) as string;
    const got = norm(k, search.get(k));
    // A missing ?tab= means the page's default tab ("overview").
    if (got !== v && !(got === null && v === "overview")) return false;
  }
  return true;
}

export const isConcrete = (pattern: string) => !pattern.includes("*");
