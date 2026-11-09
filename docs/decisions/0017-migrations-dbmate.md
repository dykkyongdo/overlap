# 0017 Migrations: plain SQL with dbmate, run as a one-off ECS task

- **Status:** Accepted
- **Date:** 2026-11-09
- **Decision:** Database changes are numbered plain SQL files (`packages/shared/db/migrations/`, with up and down sections) applied by **dbmate**. In production, `deploy.yml` runs them as a one-off ECS task inside the VPC before the new code rolls out ([0013](0013-ci-cd-workflows.md)).

## Why it matters

The MVP creates its schema at startup and can only add things. [0006](0006-one-pass-for-everything.md) renames tables (`events` to `plans`, `invites` to `passes`), which needs versioned migrations. RDS is in a private subnet, so GitHub runners can't reach it directly.

## Options considered

- **Plain SQL with dbmate** (chosen). A single small binary that matches the MVP's raw-SQL style and runs easily in a container.
- **Drizzle.** A typed schema and generated migrations, but an ORM-style rewrite of the MVP's queries.
- **node-pg-migrate.** Migrations in JS or TS. Flexible, but more code than plain SQL.

How migrations reach RDS: a **one-off ECS task** (chosen). Running them at worker startup lets several tasks race, and a bastion is one more thing to secure.

## Evidence

- dbmate's features (plain SQL, up and down, a schema dump) are from memory. [S]
- That runners can't reach a private RDS is our inference. [I]

## Consequences

- The MVP rule "database changes are additive" is replaced for the new stack: every change is a migration file, reviewed in a PR.
- Migrations must work with the code that's already running (expand, then contract), because migrations run before the rollout.
- The migration task uses the worker image (or a small image of its own) and reads the database URL from Secrets Manager.
- `packages/app` keeps its startup schema until it's retired.
