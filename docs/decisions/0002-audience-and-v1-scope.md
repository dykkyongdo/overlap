# 0002 Audience and what v1 matches people to

- **Status:** Accepted
- **Date:** 2026-11-09
- **Decision:** overlap is for anyone 18+ who wants new people and new experiences. v1 matches members to **events**, **a friend to go with**, **communities**, **plans members host**, **friend groups** and **1:1 friends**. **Dating** is out of v1; if it comes later, it's opt-in only.

## Why it matters

The audience decides the matching, the copy and the safety work. The MVP only offered events, with pairing for newcomers. Adding introductions between people (friend groups and 1:1) makes overlap a people product, not only an events product.

## Options considered

Audience:

- **Anyone who wants to connect and try new things** (chosen). Newcomers to a city are the clearest case, not the only one.
- **Only people new to a city.** A clearer message, but a smaller market.
- **Activity seekers.** Closer to an events app, with friendship as a side effect.

v1 scope:

- **Events and a friend to go with** (already built).
- **Communities.** Recurring groups, which drive the came-back number.
- **Member hosting.** Fills the calendar without outside hosts.
- **Friend groups and 1:1 friends.** The most valuable kind, and the one that needs the most safety work.
- **Dating.** Excluded from v1: highest risk, and not the main goal.

## Evidence

- The user's choices on 2026-11-09.

## Consequences

- Because 1:1 introductions put strangers in touch with no public event around them, REPORT and BLOCK are effectively required before launch (open in the [index](README.md#open)).
- The data model has to represent communities and introductions as well as plans ([0006](0006-one-pass-for-everything.md)).
- "Fit, not facts" still holds: an introduction shares a first name, the reason it fits and a meeting point, never a profile or a number.
