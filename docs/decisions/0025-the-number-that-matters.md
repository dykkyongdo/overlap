# 0025 The number that matters: a second plan with someone from the first

- **Status:** Accepted
- **Date:** 2026-11-10
- **Decision:**
  1. The number overlap is judged by becomes **the share of members whose second plan includes someone from their first.** The current one, a second plan after the first, is kept as the step before it.
  2. The day-after text asks two things: how it went, with "didn't make it" as an easy answer, and **"want to see any of them again?"** When two people both say yes, overlap offers them their next plan together.
  3. The day-before reminder becomes a question: "Still on for tomorrow?"
  4. For a new member, matching favours **recurring plans** over one-offs.

  **How it's counted (added 2026-11-11):** of the members who went to a first plan at least 30 days ago, the share who went to a second plan with someone from the first within those 30 days. A member who doesn't answer "how was it?" counts as unknown and is reported separately. What share counts as working isn't set yet.

## Why it matters

[Architecture](../architecture.md) says one number decides whether overlap works: the share of people who go to a second plan. Research on how friendships form says one plan doesn't make a friend; the same people meeting again does. A member can go to five plans with five sets of strangers and count as a success today while making no friends.

## Options considered

- **A second plan with someone from the first** (chosen). Measures the thing overlap is for. It needs enough plans that two people can meet twice, so it will read low at first.
- **A second plan after the first** (today). Easy to count, and reachable early, but it measures activity.
- **Self-reported friends** ("did you make a friend?"). Direct, but slow and vague.

## Evidence

- About 50 hours together to go from acquaintance to casual friend, and "Hours spent working together just don't count as much" (Hall, 2018) ([research 10](../../research/10-friendship-loneliness-and-landscape.md)). [V]
- People moving up a stage often double or triple their time together within three weeks. [V]
- Repeated exposure raises liking, most strongly early on. [S]
- A median 20% of people who say yes don't show, about 28% at free events ([research 12](../../research/12-product-mechanics.md)). [S], mostly from vendors.
- That a reminder phrased as a question lowers no-shows, and that someone waiting for you does: [I], not measured.
- Ditto collects feedback after every date and uses it for the next match ([research 14](../../research/14-instinct-and-ditto.md)). [V] from TechCrunch.

## Consequences

- The "see them again?" answer is private. Nothing is said unless both say yes, and then only first names are shared, as in any pairing (fit, not facts; [0024](0024-introductions-both-say-yes.md)).
- The feedback signal in `PassWorkflow` gains a "didn't make it" value and the see-again answer; the texts change in `packages/shared/src/copy.ts`.
- "Didn't make it" is data, not a strike. Nothing punishes it.
- A drop-out before the plan tells a "walk in together" partner at once.
- Everything is counted from `passes` and `messages`: approved to sent, sent to yes, yes to showed, showed to a second plan, a second plan with someone from the first, time to first pass, and stops. No new tables.
- The weekly cap of 2 stays ([0006](0006-one-pass-for-everything.md)); a first-week member is the case for using both.
- [Architecture](../architecture.md)'s goals were updated on acceptance. The pilot metrics in `infra/SETUP.md` describe the MVP and still use the earlier number.
