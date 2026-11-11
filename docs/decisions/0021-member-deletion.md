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

- **Watch out:** a kept text still has the member's phone number in its `phone` column, and their words in its body, so "unlinked" isn't anonymous. The privacy page must describe this honestly.
- **Decided 2026-11-11:** on deletion the phone number in kept texts is replaced by a hash, a hash-only stop list makes sure a deleted member is never texted again, and kept texts are deleted after 12 months. The hash needs a secret key: a plain hash of a phone number can be undone by trying every number. [I] The 12 months is the owner's choice, to be confirmed by a lawyer before launch. [?] The member's words stay in the body of kept texts until then, so the privacy page still has to say so.
- Metrics (the came-back number) are counted before the passes are deleted, or are kept as anonymous totals.
- One deletion covers both stores: the Durable Object ([0010](0010-storage-hybrid.md)) and the Postgres rows.
