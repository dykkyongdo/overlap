# 0011 Repo layout

- **Status:** Accepted
- **Date:** 2026-11-09
- **Decision:** The repo has four top-level folders:

  ```
  packages/   code (today packages/app, the Next.js MVP)
  docs/       architecture, decisions, design, incidents
  infra/      setup, deploys and (later) infrastructure as code
  research/   notes behind decisions, plus the backlog
  ```

  `CLAUDE.md`, `README.md` and `.github/` stay at the root.

## Why it matters

Code, writing and research change at different speeds and for different reasons. Separating them keeps each easy to find, and leaves room for more packages: the web app, Temporal workers, shared types and rules.

## Options considered

- **Four folders, with the app in `packages/app`** (chosen).
- **App at the root, with an empty `packages/`.** Less churn now, and a messier root later.

## Evidence

- A common monorepo layout (`apps/` or `packages/`, `docs/`, `infra/`, `research/`). [I]

## Consequences

- CI runs from `packages/app`. On Vercel, the Root Directory has to be `packages/app`.
- How `packages/` splits into web, workers and shared code is open (the infra round).
