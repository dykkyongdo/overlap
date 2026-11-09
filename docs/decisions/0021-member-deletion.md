# 0021 Deleting a member: delete the profile, keep texts unlinked

- **Status:** Accepted
- **Date:** 2026-11-09
- **Decision:** When a member is deleted, delete their Durable Object (conversation, agent memory, their own words), their `people` row, and their passes and introductions. Their texts stay in `messages`, unlinked from any person, as in the MVP.

## Why it matters

Members trust overlap with what they write. Deletion has to remove what's personal, while the admin keeps a record of what was sent.

## Options considered

- **Delete the profile, keep texts unlinked** (chosen). Keeps a history of what overlap sent and received.
- **Delete everything, keep only anonymous counts.** The cleanest privacy story.

## Evidence

- PIPEDA expects organisations to keep personal information only as long as needed for its purpose. [S] Not re-checked.

## Consequences

- **Watch out:** a kept text still has the member's phone number in its `phone` column, and their words in its body, so "unlinked" isn't anonymous. The privacy page must describe this honestly. Open: whether to blank the phone number on deletion, and how long kept texts are retained.
- Metrics (the came-back number) are counted before the passes are deleted, or are kept as anonymous totals.
- One deletion covers both stores: the Durable Object ([0010](0010-storage-hybrid.md)) and the Postgres rows.
