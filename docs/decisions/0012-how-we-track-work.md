# 0012 How decisions, designs, incidents, research and changes are tracked

- **Status:** Accepted
- **Date:** 2026-11-09
- **Decision:** Every kind of fact lives in exactly one place, and every file says how sure it is.

| Where | What it holds |
| --- | --- |
| `docs/architecture.md` | The system at a glance, with the date it was last updated. Links to decisions. If it disagrees with a decision, the decision wins |
| `docs/decisions/NNNN-slug.md` | One file per decision: Status, Date, Decision, Why it matters, Options considered, Evidence, Consequences |
| `docs/decisions/README.md` | The index of decisions, earlier MVP decisions, and open questions |
| `docs/design/NNNN-slug.md` | Build plans, written before building a slice, with status ("Proposed build plan" until built) |
| `docs/incidents/YYYY-MM-DD-slug.md` | Post-mortems: Impact, Detected by, Resolved by, What happened, Root cause, Fixes, What we'd see next time |
| `research/` | Notes behind decisions, indexed in `research/README.md` with a "Fed into" column. Background, not the source of truth |
| `research/backlog.md` | Parked ideas, each with "Park until" and the date it was logged |
| Git history | The changelog: small commits, each prefixed with its area |

**Statuses.** A decision is **Proposed** until the owner accepts it. It then becomes **Accepted** with the date. A later change makes it **Superseded by NNNN**, and its history stays in the file. Code is built only on Accepted decisions.

**Evidence labels.** **[V]** verified at the primary source; **[S]** secondhand or not re-checked; **[I]** our inference; **[?]** unverified.

**Commit prefixes.** `app:`, `workers:`, `infra:`, `ci:`, `docs:`, `decisions:`, `design:`, `incidents:`, `research:`. For example: "decisions: accept 0013 Terraform".

## Why it matters

Decisions were rows in one table, which can't hold options, evidence or consequences. The platform choice alone needed a page. Without one place per fact, the docs drift apart and nobody knows which one is current.

## Options considered

- **One file per kind of fact** (chosen): numbered decision files, design docs, dated incidents, a research log, and git history as the changelog.
- **One `DECISIONS.md` table plus `DESIGN.md`** (before). Quick to write, but it loses the reasoning.
- **A `CHANGELOG.md` generated from conventional commits.** Useful once there are releases and users to tell. Not needed yet.

## Evidence

- Architecture decision records (one file per decision, with status) are a widely used practice. [S]

## Consequences

- `docs/DESIGN.md` is split: the target goes to `docs/architecture.md`, and the MVP description to `docs/design/0000-mvp.md`.
- `docs/DECISIONS.md` becomes `docs/decisions/README.md`.
- A real `CHANGELOG.md` comes when there are releases to announce.
