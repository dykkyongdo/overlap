# 0006 One pass for everything

- **Status:** Accepted
- **Date:** 2026-11-09
- **Decision:** A pass is the one way overlap offers a member anything. It points at exactly one of: a **plan**, a **community** (a group) or an **introduction**. A community's sessions are plans that belong to it.

## Why it matters

In the MVP a pass (the `invites` table) means "one person, one event". The reason, fit, IN/PASS, reminders, the weekly limit and the day-after question all hang off it. v1 adds communities and introductions ([0002](0002-audience-and-v1-scope.md)), and those need the same machinery.

## Options considered

- **One pass for everything** (chosen). Send, answer, limit, approve, remind and follow up are written once.
- **A separate flow per kind.** Events keep invites, and communities and intros get their own tables and flows. Each is easier to start, but you end up with three copies of the same logic that drift apart, which breaks "one place for behaviour".

## Evidence

- The MVP's rules ("one place for behaviour" in `CLAUDE.md`, `src/lib/flows.ts` as the single flow). [I]

## Consequences

A sketch of the tables, to be finalised in a design doc:

```
people        member index (searchable summary only)
groups        communities and friend groups (ongoing)
plans         one-off plans, or a group's session (group_id nullable)
intros        person to person, 1:1 or a small group
passes        person -> plan | group | intro (exactly one), reason, fit, status, feedback
messages      every text in or out
blocks, reports
```

- Renaming `invites` to `passes` and `events` to `plans` isn't additive, so versioned migrations are needed first (open).
- The 2-per-week limit counts passes of every kind.
