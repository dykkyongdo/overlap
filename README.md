# overlap

Your people, for the things you love. Found for you.

People tell their agent what they're into, once. When a plan genuinely fits, they get a text with a
**pass**: one reason why, an *I'm in* button, and the option to walk in with someone else who's new.
Hosts post plans once and get the right people at the door. You run the agent from the admin while it
learns, and the dashboard tracks the number that matters: **do people come back?**

This is the MVP for a concierge pilot: Claude does the matching and reads replies, and you approve
every pass before it goes out.

## Docs

| File | What it's for |
| --- | --- |
| [`CLAUDE.md`](CLAUDE.md) | Project memory for Claude Code: commands, where things live, the rules |
| [`docs/DESIGN.md`](docs/DESIGN.md) | Technical design: architecture, data model, matching, texting, security, scaling |
| [`docs/DECISIONS.md`](docs/DECISIONS.md) | Decisions made and still open |
| [`docs/SETUP.md`](docs/SETUP.md) | Connecting the database, Claude and Twilio, and testing the whole flow |

## What's in it

| Where | What it does |
| --- | --- |
| `/` | Landing page and sign-up ("tell your agent what you're into"), with SMS consent |
| `/how-it-works` | The whole thing explained for members and hosts, with the never-do list and FAQ |
| `/host` | Anyone can post a plan. It waits for your review |
| `/p/<token>` | The pass. I'm in / Not this one / pair me with someone new / add to calendar |
| `/admin` | Dashboard: came back, said yes, showed up, loved it |
| `/admin/events/<id>` | **The core loop**: Find people (Claude) → edit reasons → send passes → pair walk-ins → mark who came |
| `/admin/inbox` | Texts the agent wasn't sure about, with a drafted reply |
| `/admin/people/<id>` | Profile, private notes, the text thread, and "pretend to be them" for testing |
| `/admin/setup` | What's connected, the webhook URL, run jobs now, load sample data (local only) |
| `/api/twilio/inbound` | Twilio calls this for every incoming text |
| `/api/cron/daily` | Day-before reminders, next-day "how was it?", tidy-up. Runs daily via Vercel Cron |

### How a pass travels

1. Someone signs up → welcome text.
2. A host posts a plan → you approve it in the admin.
3. **Find people**: Claude reads every available member's own words and suggests who it genuinely fits,
   with a one-line reason each and pairs of first-timers. People who are paused, opted out, already invited
   or already got 2 passes this week are skipped.
4. You edit/untick, then **send**. Each person gets a text with their pass link.
5. They answer on the pass page, or by text: `IN`, `PASS`, `TOGETHER`, or anything in their own words
   (Claude reads it; if it isn't sure, it lands in your inbox with a draft reply).
6. **Pair them up**: newcomers who asked to walk in together get each other's first name and a meeting
   point, 10 minutes early. Numbers are never shared.
7. Day before: reminder. Day after: "How was it? Reply 1, 2, 3. Reply AGAIN for more like it."
   Answering counts as having gone, so the dashboard fills itself in.

### Cities and time zones

overlap isn't tied to one city. People pick their city when they sign up (any city, with suggestions),
and each plan has a city and its own time zone (picked automatically from the host's browser). A plan
only goes to people in the same city ("Vancouver" matches "vancouver, BC"; people in suburbs pick the
nearest big city and add their neighbourhood). Times in texts and on passes are always the plan's local
time. Reminders and follow-ups only go out between 9am and 9pm local time; with the free Vercel plan the
daily job runs at 17:00 UTC, which suits North America and Europe. For cities in Asia or Australia, press
**Run daily jobs now** in the admin during their daytime, or move to an hourly schedule on Vercel Pro.

## Run it on your computer

Needs Node 20+.

```bash
npm install
npm run dev
```

Open http://localhost:3000. The admin is at http://localhost:3000/admin, password `overlap`.
Go to **Setup → Load sample data** for 14 made-up people and 4 events in Vancouver and Toronto, then open an event and press
**Find people**. Texts are not really sent locally: you'll see them on each person's page, and you can
reply as them with **Pretend to be them**.

Locally the database is PGlite (real Postgres, running inside Node) stored in `.data/`. Delete that
folder to start fresh. Add keys to `.env.local` (see `.env.example`) to try Claude or real texts.

## Put it online (Vercel)

1. **Database**: Vercel → your project → Storage → Create Database → **Neon** (free, pick the US West / Oregon region to sit next to the app). It adds
   `DATABASE_URL`. Tables are created automatically on first use.
2. **Environment variables** (Settings → Environment Variables): `ADMIN_PASSWORD`, `SESSION_SECRET`,
   `CRON_SECRET`, `ANTHROPIC_API_KEY`, and the Twilio ones below. Then redeploy.
3. **Twilio**: buy a Canadian local number (604/778/236) and set `TWILIO_ACCOUNT_SID`,
   `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER`. On the number's page, under Messaging → "A message comes
   in", set Webhook, HTTP POST, `https://<your-domain>/api/twilio/inbound`.
4. Check everything at `/admin/setup`.
5. **Deploy from GitHub**: Settings → Git → Connect Git Repository, and pick this repository. Every push to
   `main` then deploys to production, and every pull request gets its own preview link.

### Texting rules worth knowing

- Canadian local numbers can text Canadian numbers without registration, but carriers filter A2P traffic.
  Twilio recommends a **verified toll-free number** for better delivery; verification asks for your opt-in
  flow, privacy policy and terms, which are already at `/`, `/privacy` and `/terms`.
- Texting **US** numbers needs US registration (A2P 10DLC) or a verified toll-free number.
- Twilio handles STOP/START/HELP automatically; the app mirrors STOP so opted-out people are never matched.
  In Twilio's Advanced Opt-Out settings, remove **YES** from the opt-in keywords (people reply YES to passes)
  and write your HELP reply.
- Keep texts in plain characters. One emoji or curly quote makes a text cost ~3× more. The app cleans this
  up automatically (`smsSafe` in `src/lib/copy.ts`).

## Where things live

```
src/lib/flows.ts    the product's behaviour: sign up, find people, send, answer, pair, follow up, read texts
src/lib/ai.ts       the two Claude calls (matching, reading replies) + the no-key fallback
src/lib/copy.ts     every text message overlap sends, in one place
src/lib/repo.ts     all database queries
src/lib/db.ts       Postgres in production, PGlite locally, and the schema
src/lib/sms.ts      Twilio send + webhook signature check (no SDK)
src/app/            pages: landing, host, pass, admin
src/components/     the pass, the hero deck (PassDeck), illustrations and the little loops
```

### Motion

Everything that moves is CSS, in `src/app/globals.css` (search for "Motion"), plus a few small client
components: `PassDeck` (the hero stack of sample passes), `ActivityFeed` (the hosts band), `StepNav` (the
sticky steps on How it works) and `Observe` (marks a block as on screen so its pieces can play in). Springs
are `linear()` easing curves (`--ease-spring`, `--ease-snappy`). Every animation sits behind
`prefers-reduced-motion: no-preference`, and each element's resting state is its finished state, so people
who turn motion off see a still, complete page. Looping pieces pause when they're off screen.

Built with Next.js 16 (App Router, Cache Components), Tailwind 4, the Anthropic TypeScript SDK with
structured outputs, and Postgres. Pages that read data stream in behind `<Suspense>`; admin actions call
`requireAdmin()` themselves because Server Actions can be called from anywhere.

## What to measure in the pilot

- **Came back** (went to a second plan) — aim for 40%+ of people who went once.
- **Said yes** to passes, **showed up** after saying yes, **loved it**.
- Read every "Not this one" reason and every free-text reply: that's where the next version comes from.
