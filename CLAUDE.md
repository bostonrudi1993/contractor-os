# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm run dev       # Start Vite dev server at http://localhost:5173
npm run build     # Production build → dist/
npm run preview   # Preview production build locally
npm run spanish   # List words on the screens that have no Spanish yet
```

No test suite is configured.

## User's Local Project Path

The user's local project on their Windows machine is at:
```
C:\Users\andre\Downloads\contractor-os-project\cos-project
```

To open a terminal there:
```
cd C:\Users\andre\Downloads\contractor-os-project\cos-project
```

## Deployment Workflow

All changes commit and push directly to `main`. Vercel auto-deploys from main.

Every session:
1. Make code changes and commit directly to `main`
2. Push to `main` with `git push origin main`
3. Vercel auto-deploys within ~60 seconds

When sending files to the user, always include the exact local path where each file goes,
and remind them to run from their project root:
```
git add .
git commit -m "update"
git push origin main
```

Always end every coding session by:
- Running `npm run build` to verify no build errors
- Committing and pushing to `main`
- Sending changed files via SendUserFile so the user has local copies
- Always explain changes from an engineering standpoint — what was changed, why, and how it works

Never tell the user to run `npm run build` or `vercel --prod` themselves.

## Environment Variables

```
VITE_CLERK_PUBLISHABLE_KEY    # Clerk authentication (use production key for contractoroshub.com)
VITE_SUPABASE_URL             # Cloud database
VITE_SUPABASE_ANON_KEY        # Supabase anonymous access
VITE_FMCSA_API_KEY            # FMCSA carrier lookup (optional)
ANTHROPIC_API_KEY             # Claude API — server-side only, used by api/claude.js (NO VITE_ prefix)
RESEND_API_KEY                # Email service (Vercel functions only)
RESEND_FROM_EMAIL             # Sender address (Vercel functions only)
```

## Architecture

**ContractorOS** is a fleet management SPA for contract carriers (FedEx ISPs, Amazon DSPs, OTR, last-mile, USPS HCR operators). It runs on React 18 + Vite, deployed to Vercel at contractoroshub.com.

### Source layout

```
src/
  App.jsx                    # Root auth gate + main app (~1500 lines)
  main.jsx                   # React + Clerk provider bootstrap
  freePaySheet.js            # Free pay calculator at /paysheet (page: paysheet.html, no login, no server)
  supabase.js                # Cloud storage helper
  spanish/                   # Shows the app in Spanish (words.js is the word list)
  config/
    keys.js                  # Storage keys + localStorage helper
    segments.js              # Segment definitions
    styles.js                # Shared style factory
  hooks/
    useSupabase.js           # useDataLoader + useDataSaver
    useOnboarding.js         # Onboarding email triggers
  components/
    shared/                  # Nav, TopBar, EditModal, StatCard, etc.
    screens/                 # One file per screen (Analyze, Compliance, Fleet, etc.)
api/
  claude.js                  # Vercel serverless — proxies all Anthropic API calls
  createcheckoutsession.js   # Stripe checkout session creation
  stripewebhook.js           # Stripe webhook handler
  onboardingemail.js         # Resend welcome email
  sendreminder.js            # Scheduled compliance reminders
public/
  landing.html               # Marketing landing page (served at /)
  sw.js                      # Service worker v2 (network-first API, cache-first static)
  manifest.json              # PWA manifest
```

### Segment system

The app has five customer segments, each with different nav items and feature flags:

```javascript
const SEGMENTS = { otr, fedex, amazon, lastmile, usps }
```

Every segment object has a `features` map (e.g., `loadAnalysis`, `routeProfit`, `brokerScorecard`) that gates which screens appear. A single Clerk organization picks one segment via Settings.

### Spanish

Each person picks English or Español (`LanguageSwitch.jsx`: on the sign-in page, on top of More, and on the driver page). It is saved on the device and on the login (`unsafeMetadata.lang`). Without a choice, a phone set to Spanish starts in Spanish.

- Write pages in plain English and keep them that way. `vite.config.js` sends every piece of a page through `src/spanish/jsx-runtime.js`, which looks the words up in `src/spanish/words.js` just before they are shown. `index.js` there explains it.
- After you add or change words on a page, run `npm run spanish` and add what it lists to `words.js`. A missing sentence shows in English. Wrap text in `alert()` or `confirm()` with `tr()`.
- Only what is shown changes. Saved data, exports, printed reports, emails and the bill to a broker stay in English. Never save text read back from the page. An `<option>` without a `value` gets its English words as the value.
- `<pre>`, `<textarea>` and anything with `translate="no"` are left alone. A file that starts with `/** @jsxImportSource react */` stays in English (the loan report and Observability).

### Simple pages (every type)

Every segment gets the same menu: Today, People, Trucks, Money, More, plus one Add button. Owner-operators (`otr`) have Loads in place of People, which is under More. The pages live in `src/components/simple/`. `App.jsx` picks them with the `simple` flag; `Nav` and `TopBar` only show for a type without them. Older screens still open from More. `SIMPLE_PAGES` maps each new page to the older screen whose role and plan rules it follows.

- `src/crew.js` holds the rules. A crew is one `cos_dispatches` row per person per day (`crew-<date>-<driverId>`). Marking a truck Done adds that day to the pay sheet for people paid by the day. Undoing it removes only unpaid days it added itself. If a day was changed by hand, `keptPay` finds it and the page asks whether to keep or remove it.
- `PhoneTour.jsx` is the walkthrough of the bottom menu. It opens by itself once per person, on a phone, and again from "Show me around" under More. That it was seen is saved on the login (Clerk `unsafeMetadata.phoneTourSeen`), which people can edit themselves, so never use it for access. If you add or rename a menu button, change `tourSteps` too.
- `setupSteps.js` lists what each type needs before Today shows anything. Today shows them as "Fill in Today" until the required ones are done, and the walkthrough ends by starting the first one. A step is done when its data exists, so no progress is saved; hiding the leftover optional steps sets `settings.onboardingDone` for the company.
- `Dash.jsx` has the pieces of the bold look: `Hero` (the block of color on top of each page), `Bars`, `Truck`, `Fleet` and `Tiles`. `src/week.js` has the sums. The dashboard on top of Today is `Top` and `Numbers` in `SimplePages.jsx`; each type adds its own tiles. Hide a number when its page is `locked`, so a manager or a smaller plan never sees more than before. The dashboard shows from the first login, with $0 until there is data; the setup steps sit under it. The walkthrough lights the dashboard with `data-tour="dash"`.
- On a phone, the older pages under More get the same font and larger text from the `.sx-old` rules at the end of `simple.css`. Their layout is unchanged.
- `simple.css` is the one exception to inline styles. Every rule is scoped under an `sx` class so it can't affect other screens.
- FedEx and Amazon have routes instead of crews. `RoutePages.jsx` has their Today, Week, pay check and scorecard pages, and `src/routeDay.js` their rules. The pay check multiplies the owner's own contract rates (`settings.fedexRates` or `amazonRates`) by the week's routes, stops, packages and miles, and compares that with the deposit. A week with a deposit keeps the rates it had (`cos_settlement_log`, id `week-<start>`).
- Amazon routes are new every day, so they are rows in `cos_dispatches` (`route-<date>-<name>`) and not in `cos_routes`. An empty `driverId` means the route needs a driver. `help` lists who took some of its stops; `withHelp` moves those stops to that person for pay.
- USPS has timed trips. `TripPages.jsx` has its Today and Late trips pages, and `src/tripDay.js` their rules. Usual trips are in `cos_routes`; a trip on a day is a `cos_dispatches` row (`trip-<date>-<name>`) with when it left and arrived. An extra trip is only a row with `extra`, its price. The USPS pay check runs by the month (`settings.uspsRates`, id `month-<yyyy-mm>`).
- Owner-operators have loads. `LoadPages.jsx` has their pages (Loads, Check a load, broker pay check), and `src/loads.js` their rules. A load is a `cos_dispatches` row (`load-<number>`), its bill a `cos_invoices` row (`invoiceId` on the load), and each payment a `cos_revenue` row with that `invoiceId`. Billed and Paid are read from the bill, never saved on the load. The owner's cost per mile and usual waiting terms are in `settings.loadRules`; waiting terms are copied to each load when it is booked.
- Drivers must not see what a broker pays, so `api/_lib/driverView.js` strips the money fields from runs. Add new money fields there too.

### Crew pay

`planOf(driver, byStops)` in `src/paySheet.js` says how someone is paid: by the day, by the stop, or a day rate plus extra for each stop over a number. The last two are hidden for `lastmile` (`paysByStop`). Pay sheet day rows keep the rate they were worked out with, so changing a person's rate never changes a past day.

### Data layer

The browser never talks to Supabase directly. `makeDb(orgId, authedFetch)` in `src/supabase.js` calls `/api/data`, which checks the Clerk login and company membership, then uses the service-role key. Reads throw when they fail; never replace that with a blank fallback, because the blank would be saved over real data. The Supabase table is `cos_data` with columns `user_id` (actually org ID), `data_key`, `data_value`. The `KEYS` object in `src/config/keys.js` lists every valid key. `supabase/lock-down.sql` blocks the public key from these tables.

Every save says which version it started from. If someone else saved first, the server answers 409 and `src/supabase.js` combines both with `src/merge.js`. To add a new kind of data, add it to `KEYS`, the loader in `useSupabase.js`, and `savedState` and `savedSetters` in `App.jsx`; saving, backup and restore then include it. Uploaded files are stored one per row under `cos_file_<id>`, never inside `cos_documents`.

### Authentication

Clerk handles sign-in/sign-up and multi-org. Every user must belong to a Clerk organization. Roles: owner (org:admin), manager (membership `publicMetadata.role === "manager"`), and driver (everyone else, so a new invite starts with the least access). The owner sets roles in Users, through `api/team.js`. `LoginCard.jsx`, on a person's page in People, invites a driver through the same file: the invite carries `role` and `driverId`, and Clerk copies them to the membership when it is accepted. The server enforces them (`accessFor` in `api/_lib/clerkAuth.js`); keep the copy in `App.jsx` in step. Drivers only get `DriverHome.jsx`, and only the data `api/_lib/driverView.js` lets through.

### AI features

All Claude API calls go through `/api/claude` (server-side proxy). Never call Anthropic directly from the browser. The proxy uses `process.env.ANTHROPIC_API_KEY` (no VITE_ prefix).

Prompts defined in App.jsx:
- `ANALYZE_PROMPT` — OTR load rate analysis
- `PARSE_PROMPT` — extract load details from pasted text
- `COMPLIANCE_PROMPT` — DOT/FMCSA Q&A
- `ROUTE_AI_PROMPT` — route profitability scoring

### App.jsx patterns

- `AuthGate` is the exported root component — handles loading, sign-in, sign-up, org setup, then renders `ContractorOS`
- Screen components live in `src/components/screens/` as separate files
- Use `src/dates.js` for days (`isoDate()` for today, `daysUntil`, `daysSince`). `toISOString()` gives the London date, which is tomorrow in a US evening
- All styles are inline (`style={{...}}`), except `src/components/simple/simple.css`
- `callAI(system, content, json)` throws on error — all callers use try/catch
- Vercel cron triggers `api/sendreminder.js` for scheduled compliance email alerts
