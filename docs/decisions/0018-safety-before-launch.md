# 0018 Safety before the first member

- **Status:** Accepted
- **Date:** 2026-11-09
- **Decision:** Three things ship before anyone signs up:
  1. **18+ confirmation** at sign-up, stored with the consent wording and time.
  2. **REPORT and BLOCK by text.**
     - REPORT pauses the reported person's passes and introductions until a person has looked. *Replaced on 2026-11-10 by [0024](0024-introductions-both-say-yes.md): a report separates the two people at once, and any pause is a person's decision.*
     - BLOCK means the two people are never introduced to each other again or matched to the same small plan.
  3. **First meetings in public.** An introduction always suggests a public place and time, such as a café or an event, and never a private address.

  Phone or ID verification isn't in v1.

## Why it matters

v1 puts strangers in touch one-to-one ([0002](0002-audience-and-v1-scope.md)), with no public event around them. Members need a way to stop contact and flag someone, and the agent must never set up a private first meeting.

## Options considered

- **18+ check, REPORT and BLOCK, public first meetings** (chosen).
- **Add phone or ID verification** (a selfie and ID check through a vendor) before 1:1 introductions. The strongest protection, but more friction and cost per member. Revisit if reports show it's needed, or before dating ([backlog](../../research/backlog.md)).

## Evidence

- Researched on 2026-11-10, after this was accepted ([research 08](../../research/08-friend-apps-and-safety.md)); the additions it led to are in [0024](0024-introductions-both-say-yes.md).
- Timeleft meets in groups of about six, exchanges no contact details beforehand, and after a report "you'll never be placed with them again". [V], as Timeleft describes itself.
- Bumble For Friends does one-to-one and verifies every match by selfie; 222 uses small groups with no in-app messaging. [S]
- These are the companies' own claims; that the measures reduce harm isn't shown. [?]

## Consequences

- New tables, `blocks` and `reports`, in Postgres ([0006](0006-one-pass-for-everything.md)). Matching and introductions check blocks in SQL, never only in the prompt ([0007](0007-agent-claude-with-tools.md)).
- REPORT and BLOCK are fast-path words: they never go through the model, and they work even when the agent is down.
- Every report lands in the admin inbox at the top, and gets an answer from a person.
- "Public place" is a server rule on the `propose_intro` tool's input, not just a prompt instruction.
- The sign-up page and terms gain the 18+ line; the How it works page says how REPORT and BLOCK work. *Added 2026-12-01: the explanation lives on its own page, `/safety`, and the How it works page will link to it when it is built.*
