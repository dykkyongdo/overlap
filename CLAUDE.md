# overlap: project memory for Claude Code

overlap is a texting agent that finds people plans and groups in their city that fit them. A member signs up once and says what they're into in their own words. When a plan genuinely fits, they get a text with a pass that says why, they reply IN or tap I'm in, and newcomers can walk in with someone else who's new. The day after, it asks how it went.

Status: MVP built and deployed on Vercel (`overlap-ebon.vercel.app`). Not yet connected to a production database or a texting number, and no users yet. Next step is a Vancouver pilot.

@packages/app/AGENTS.md

## Repo layout

```
packages/app/   the Next.js app (all code, package.json, configs, vercel.json, .env.example)
docs/           DECISIONS.md, DESIGN.md, INCIDENTS.md
infra/          SETUP.md: database, Claude, Twilio and Vercel in production, the end-to-end test
research/       interviews, pilot notes, market research
.github/        CI
```

## Read before working

| File | What it is |
| --- | --- |
| `docs/DESIGN.md` | Technical design: architecture, data model, matching, texting, security, decisions, scaling, what's next. |
| `docs/DECISIONS.md` | Decisions made and still open. Add a row whenever a product or technical decision is made. |
| `docs/INCIDENTS.md` | Log of anything that went wrong in production. Add a row as soon as something is noticed. |
| `infra/SETUP.md` | Connecting the database, Claude and Twilio in production, the end-to-end test, and pilot metrics. |

When documents disagree: `docs/DECISIONS.md` wins, then `docs/DESIGN.md`.

## Commands

Run from `packages/app/`.

```
npm install          # install
npm run dev          # http://localhost:3000. Local Postgres (PGlite) in .data/, admin password "overlap"
npm run lint         # ESLint
npm run build        # production build (also type-checks)
npm run typecheck    # tsc --noEmit (needs next-env.d.ts, made by dev or build)
npm start            # serve the production build
```

Local testing needs no keys: texts are saved as "dry run" and shown on each person's admin page, matching falls back to keywords without `ANTHROPIC_API_KEY`, and `/admin/setup` can load sample data and run the daily job. On a person's page, "Pretend to be them" simulates an incoming text. Copy `.env.example` to `.env.local` to try real keys.

## Where things live

Code paths here and in the rules are relative to `packages/app/`.

```
src/lib/flows.ts    the product's behaviour: sign up, find people, send, answer, pair, follow up, read texts
src/lib/ai.ts       the two Claude calls (matching, reading replies) and the keyword fallback
src/lib/copy.ts     every text message overlap sends
src/lib/repo.ts     all database queries
src/lib/db.ts       the schema, Postgres in production, PGlite locally
src/lib/sms.ts      Twilio sending and the webhook signature check (no SDK)
src/app/            pages: landing and sign-up, how it works, host form, pass, admin, API routes
src/components/     the pass, the hero deck, illustrations, motion helpers
```

## Rules

1. **Fit, not facts.** Never show a member's number, profile or words to another member or a host. Pairing shares a first name and a meeting point only. A pass reason uses only that member's own words and facts about the plan.
2. **A person approves every pass during the pilot.** Don't add automatic sending without a decision recorded in `docs/DECISIONS.md`.
3. **One place for behaviour.** Pages, the text webhook and the daily job all call `src/lib/flows.ts`, so a pass accepted by text and on the web go through the same code.
4. **One place for words.** Every text a member receives is in `src/lib/copy.ts`. Keep SMS to plain characters; `smsSafe()` cleans curly quotes and dashes, which would otherwise triple the cost of a text.
5. **Admin actions check the login themselves.** Every admin server action starts with `requireAdmin()`, because server actions can be called directly.
6. **Database changes are additive** until there are migrations: `create table if not exists` and `alter table ... add column if not exists` in `src/lib/db.ts`. Plan versioned migrations before the first change that renames or removes anything.
7. **Calm, not compulsive.** At most `MAX_PASSES_PER_WEEK` passes (2) per person per 7 days. No feeds, likes, streaks or badges. Texts only between 9 am and 9 pm in the plan's time zone.
8. **Motion** lives behind `prefers-reduced-motion: no-preference`, and every element's resting state is its finished state.
9. **No secrets in code.** `.env*` is git-ignored; `.env.example` lists names only. Keys live in Vercel's environment variables.
10. **Next.js 16** differs from older versions: read the guide in `node_modules/next/dist/docs/` before relying on memory (see `AGENTS.md`).

## Workflow

- One change per branch, opened as a pull request into `main`. The CI checks (lint, build, type check) must pass.
- Once Vercel is connected to this repository, every push to `main` deploys to production and every pull request gets a preview link.
- Record decisions in `docs/DECISIONS.md` and keep `docs/DESIGN.md` in step with the code.
- Ask before product decisions: give the options and a recommendation.
