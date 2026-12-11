# overlap: project memory for Claude Code

overlap is an AI social agent you text (decision 0035): text it what you feel like doing, and it finds the thing. A member signs up once and says what they're into in their own words. It also reaches out when a plan genuinely fits, with a pass that says why; they reply IN or tap I'm in, and after a yes it can offer someone to walk in with. The day after, it asks how it went.

Status: building v1 (Canada, starting in Vancouver; Cloudflare + Temporal + AWS). Slice 1 (design 0001) runs in production and texts only the owner's phone. Slice 2 (design 0004: REPORT and BLOCK, the owner's inbox, sign-up, introductions) shipped as v0.2.0. Slice 3 (design 0005: finding, with sources, a daily import, answers at once, standing asks and the forwarded link) shipped as v0.3.0. Hosting (design 0006, decision 0037) is next, as a proposed build plan. The Vercel MVP (`overlap-ebon.vercel.app`) stays up as a reference; no new features go into it. No users yet.

@packages/app/AGENTS.md

## Repo layout

```
packages/app/   the Next.js MVP (its code, package.json, configs, vercel.json, .env.example)
packages/       shared/, agent/, workers/, web/: the new stack (pnpm workspace)
docs/           architecture.md, decisions/, design/, incidents/
infra/          Terraform (applied by a person), deploy-runbook.md, terminal.sh, prod-sql.sh; SETUP.md (MVP on Vercel)
research/       research log (README.md) and backlog.md
.github/        CI and the deploy workflows
```

## Read before working

| File | What it is |
| --- | --- |
| `docs/architecture.md` | The system at a glance: purpose, product, target architecture. Links to decisions. |
| `docs/decisions/README.md` | Index of numbered decisions, earlier MVP decisions, and open questions. |
| `docs/decisions/NNNN-*.md` | One decision each: status, options, evidence, consequences. |
| `docs/design/NNNN-*.md` | Build plans. `0000-mvp.md` describes the MVP as built. |
| `docs/incidents/` | Post-mortems, one dated file each. |
| `research/README.md` | Research log ("Fed into" which decision) and what still needs researching. |
| `infra/deploy-runbook.md` | Every manual production step and who does it: the terminal, Terraform, secrets, the first deploy, and what to do when one fails. |
| `infra/SETUP.md` | Connecting the MVP's database, Claude and Twilio, the end-to-end test, and pilot metrics. |

When documents disagree: a decision file wins, then `docs/architecture.md`, then design docs. Research is background, never the source of truth.

## Tracking work (decision 0012)

- **Decisions:** a non-trivial product or technical choice gets a new `docs/decisions/NNNN-slug.md` (Status, Date, Decision, Why it matters, Options considered, Evidence, Consequences) and a row in the index. It stays **Proposed** until the owner accepts it. **Build only what an Accepted decision covers.** A replaced decision is marked "Superseded by NNNN" and keeps its history.
- **Evidence labels:** [V] verified at the source, [S] secondhand, [I] inferred, [?] unverified. Don't present [S] or [?] as fact.
- **Before building a slice,** write `docs/design/NNNN-slug.md` (status "Proposed build plan").
- **Incidents:** start `docs/incidents/YYYY-MM-DD-slug.md` as soon as something goes wrong in production.
- **Research:** add notes to `research/` and a row in its index, saying which decision each fed into. Park ideas in `research/backlog.md`.
- **Changelog = git history plus Releases.** Keep commits small, each prefixed by area: `app:` (the MVP), `web:`, `agent:`, `workers:`, `shared:`, `infra:`, `ci:`, `chore:` (repo setup and tooling), `docs:`, `decisions:`, `design:`, `incidents:`, `research:`.
- **Tags:** semver, annotated, with a GitHub Release. Tag when a design doc's slice is merged and works end to end (minor bump: `v0.1.0`, `v0.2.0`); a fix to a shipped slice is a patch. `v1.0.0` = the first real member. Don't tag docs-only merges or work in progress. Each design doc ends with "Ships as v0.N.0".
- **Labels:** every PR gets an area label (same names as the commit prefixes) and a type (`feature`, `bug`, `chore`, `incident`). `needs-decision` means it builds on a decision that isn't Accepted yet, so it can't merge.
- Update `docs/architecture.md` (and its date) when an Accepted decision changes the system.
- **scribe** (`.claude/agents/scribe.md`) drafts commit and PR text in these conventions and never runs a write. `git config core.hooksPath .githooks` (once per clone) makes a plain `git commit` and a `git push` call it; each hook prints the tokens and cost of its run. When scribe runs inside a session, end the hand-over with the token count from its usage block; the session doesn't report a price, so don't estimate one. Asked to check first, scribe runs `/drift-check` and `/cr` (never `--comment`; /cr may need scribe as the main agent, see `docs/scribe.md`) and puts their findings in the PR text; the hooks never do.

## Commands

The new stack is a pnpm workspace (`shared`, `agent`, `workers`, `web`; `packages/app` is excluded). Run from the repo root:

```
pnpm install         # install
pnpm lint            # Biome (code and JSON only; docs aren't formatted)
pnpm typecheck       # tsc in every package
pnpm test            # Vitest in every package
pnpm format          # fix formatting
docker compose up -d # local Postgres 17 on port 5433 (matches RDS)
pnpm db:up           # apply migrations (dbmate; packages/shared/db/migrations)
pnpm db:rollback     # undo the last migration
temporal server start-dev --http-port 7243  # local Temporal on :7233, its HTTP API on :7243 (the agent uses it), UI on http://localhost:8233 (brew install temporal)
pnpm worker          # the Temporal worker (packages/workers), against the dev server and local Postgres; it doesn't reload, so restart it after changing workers or shared
pnpm --filter @overlap/agent exec wrangler dev  # the agent Worker and its Durable Objects on :8787 (local state in .wrangler/, secrets in .dev.vars)
pnpm --filter @overlap/web preview  # the web Worker (Next.js through OpenNext) on :8788, built as in production; its AGENT binding connects to the agent's `wrangler dev`, so start that first. The login is ADMIN_TOKEN in packages/web/.dev.vars, the same as the agent's; log in with Chrome or Firefox, as Safari may drop its Secure cookie on http://localhost. Sign-up is at /signup; it needs TURNSTILE_SECRET (Cloudflare's test secret, in the runbook) in packages/agent/.dev.vars
pnpm --filter @overlap/agent fake-inbound "yep" --from +16045550100  # plays Twilio: one signed inbound text to wrangler dev (steps in design 0001, section 6)
pnpm --filter @overlap/agent dev:story  # wrangler dev for pnpm story: its Temporal calls go to the script on :7244, and it never sends a real text (SEND_MODE is forced to dry_run)
pnpm story           # Sam's story end to end (design 0001, M5), the two-member story (design 0004, section 1: an introduction, then a REPORT that separates them) and a standing ask found by the import (design 0005, section 7, against a feed the script serves): four days on Temporal's time-skipping test server, real Worker, Claude and Postgres; four Claude turns, a few cents. Needs Postgres, ADMIN_TOKEN in packages/agent/.dev.vars and `dev:story` running in another terminal; no Temporal dev server or pnpm worker
pnpm --filter @overlap/agent golden  # the golden set (decision 0026) against the real Claude, about US$1 a run; --only <name>, --list (no Claude). Before changing the prompt, the tools or the effort level
```

`pnpm test` in `packages/workers` runs the workflows on Temporal's time-skipping test server (days pass in milliseconds) and, when `DATABASE_URL` is set, the activities' SQL against a migrated Postgres. `packages/agent` tests its queries the same way.

Rules, words and time maths live in `packages/shared/src` as pure functions with "now" passed in, so they also run inside Temporal workflows. Workflow code (`packages/workers/src/workflows.ts`) must stay deterministic: no I/O, no `Math.random`; side effects go in activities, and every text carries an idempotency key.

Tool versions live once in the `catalog:` of `pnpm-workspace.yaml`. `shared` imports nothing from the other packages; `agent` and `workers` import only `shared`. `web` imports nothing from them: it reaches the agent only over its AGENT service binding (design 0004).

The MVP still uses npm. Run from `packages/app/`.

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

1. **Fit, not facts.** Never show a member's number, profile or words to another member or a host. Pairing shares a first name and a meeting point only. A pass reason uses only that member's own words and facts about the plan. A text never names anything sensitive a member said; the full reason is on the pass page (decision 0030). A pass may show how many members are in, at 3 or more, never who (decision 0031). An offer of a plan's next session may say people from last time are invited, never who said yes (decision 0037).
2. **A person approves every unasked pass and every introduction during the pilot.** Options that answer a member's own question or standing ask go out at once only when a person already approved the plan (decision 0029) or its source, a named feed or calendar approved once, with a person reading what went out once a day (decision 0036). Don't add other automatic sending without an Accepted decision in `docs/decisions/`.
3. **One place for behaviour.** Pages, the text webhook and the daily job all call `src/lib/flows.ts`, so a pass accepted by text and on the web go through the same code.
4. **One place for words.** Every text a member receives is in `src/lib/copy.ts`. Keep SMS to plain characters; `smsSafe()` cleans curly quotes and dashes, which would otherwise triple the cost of a text. When iMessage is built (decision 0032), the words stay in one place in two forms.
5. **Admin actions check the login themselves.** Every admin server action starts with `requireAdmin()`, because server actions can be called directly.
6. **Database changes.** In the new stack every change is a numbered dbmate migration that works with the running code (decision 0017). In `packages/app` (the MVP) they stay additive: `create table if not exists` and `alter table ... add column if not exists` in `src/lib/db.ts`. Plan versioned migrations before the first change that renames or removes anything.
7. **Calm, not compulsive.** At most `MAX_PASSES_PER_WEEK` unasked passes (2) per person per 7 days, sent on Tuesdays at about 6 pm (decision 0029); three ignored in a row pauses them (decision 0031). No feeds, likes, streaks or badges. Texts only between 9 am and 9 pm in the plan's time zone.
8. **Motion** lives behind `prefers-reduced-motion: no-preference`, and every element's resting state is its finished state.
9. **No secrets in code.** `.env*` is git-ignored; `.env.example` lists names only. Keys live in Vercel's environment variables.
10. **Next.js 16** differs from older versions: read the guide in `node_modules/next/dist/docs/` before relying on memory (see `AGENTS.md`).

## Workflow

CI/CD follows decision 0013 (`ci.yml` checks the MVP and the workspace on every pull request; Vercel deploys the MVP):

- Only `deploy.yml` (the worker image, the migrations, then Cloudflare) and `workers-deploy.yml` (after it: the Temporal worker on Fargate, and the build's promotion) deploy production. A push to `main` that isn't only docs, research, Markdown or `packages/app` runs them. Never deploy from a laptop or a branch.
- Pushing `main` deploys production, so ask first. Pushing `preview/*` is fine; delete a preview branch after it merges.
- AWS access only through GitHub OIDC, with a role scoped to this repo on `main`. No AWS keys in GitHub.
- Terraform is never applied from CI: `infra-plan.yml` posts a plan on PRs, and a person applies.
- Secrets live in AWS Secrets Manager or Cloudflare secrets and are masked in logs. Never echo, log or commit one. If a key shows up anywhere it shouldn't, stop and report "KEY EXPOSED: <which key>, <where>" so it gets rotated.
- Every workflow opens with a comment saying what it deploys and why, and writes a run summary.
- Manual steps (bootstrap, Terraform apply, first secrets) live in `infra/deploy-runbook.md`, each saying who does it. `source infra/terminal.sh` sets up a terminal for them; `infra/prod-sql.sh` runs one SQL statement against the private database (never select a text's body or a phone number).


- One change per branch, opened as a pull request into `main`. The CI checks (lint, build, type check) must pass.
- Code review: `/cr` (`.claude/skills/cr/SKILL.md`) reviews a branch or a pull request for standards, spec and correctness. `/cr 12 --comment` posts it on the PR; without the flag nothing is written to GitHub. `/drift-check` (`.claude/skills/drift-check/SKILL.md`) lists where docs, decisions and code disagree; run it before opening a pull request.
- Once Vercel is connected to this repository, every push to `main` deploys to production and every pull request gets a preview link.
- Ask before product decisions: give the options and a recommendation.
