# 11 Building the agent and workflows: what to watch for (November 2026)

- **Date:** 2026-11-10
- **Question:** Before M3–M6 of [design 0001](../docs/design/0001-ask-get-a-pass-go.md): what in Claude's API, Durable Objects, Temporal and Twilio would change how we build the agent and the workflows?
- **Labels:** **[V]** read at the primary source today; **[S]** secondhand; **[I]** our inference; **[?]** open. Claude API facts come from the Claude API reference bundled with Claude Code (cached 2026-10-06) and are marked [S], as in [0019](../docs/decisions/0019-agent-model.md).

## Short answer: six things to settle before M3

**Superseded in part by [note 13](13-open-questions-checked.md) §1:** Temporal doesn't document HTTP for Cloud, so plan on the fallback until a spike proves otherwise.

| # | Finding | Changes | Label |
| --- | --- | --- | --- |
| 1 | **The Temporal TypeScript client doesn't run in Workers.** The Durable Object has to reach Temporal over its HTTP API, which is thinly documented for Temporal Cloud | M3's riskiest step; spike it first | [S] |
| 2 | **A Durable Object lets other texts in while it awaits Claude.** "Awaiting async operations like `fetch()` … opens the input gate, allowing other requests to interleave." | The "texts are handled in order" assumption in design 0001 §6 is false as written | [V] |
| 3 | **Opus 5.5 rejects edited history** for accounts created on or after 2026-08-31 ("preserved thinking"). A sliding window of the last ~10 messages *with replayed thinking* would 400 | How the prompt is built each turn | [S] |
| 4 | **Event listings are untrusted text** that will reach the model ([0022](../docs/decisions/0022-find-events-and-stay-in-the-chat.md)). Indirect prompt injection is the main attack on tool-using agents | Tool output shape, what tools the model holds when reading listings | [S] |
| 5 | **The send activity can lose a text.** `text()` inserts the row with `on conflict do nothing`; once it sends through Twilio, a retry after "insert ok, Twilio failed" would skip the send | M6's Twilio activity | [I] |
| 6 | **Worker Versioning is GA (2026-03-30).** Pass workflows sleep for days, so every deploy meets running workflows | `worker.ts` should register a deployment version from the first deploy | [V] |

## 1. Temporal from a Durable Object

- Temporal's TypeScript client "doesn't work because it requires node"; gRPC-Web doesn't fit the Workers runtime. The workaround that worked: Temporal's **HTTP API** (a grpc-gateway on the frontend, port 7243 locally) called with `fetch` [S] ([Section, 2025-03-15](https://section.co/articles/cloudflare-workers-temporal)).
- The dev server exposes it with `temporal server start-dev --http-port 7243` [S] ([CLI docs](https://docs.temporal.io/cli/server)). The OpenAPI spec is in `temporalio/api` under `openapi/` [S].
- For Temporal Cloud a third-party spec lists a per-namespace endpoint `https://{namespace}.{account}.tmprl.cloud/api/v1` with a Bearer API key, and a signal route `/namespaces/{ns}/workflows/{id}/signal/{name}` [S] ([apis.io](https://apis.io/apis/temporal-io/temporal-io-workflow-messaging-api/)). Not found in Temporal's own docs [?].
- The Cloud Ops API (`saas-api.tmprl.cloud`) is control plane only; it "does not allow interaction with individual Workflows" [S] ([docs](https://docs.temporal.io/ops)).
- **Signal-with-start** starts a workflow if it isn't running and signals it, in one call [S] ([pattern](https://docs.temporal.io/design-patterns/signal-with-start)).

**Recommendation** [I]: make M3's first step a spike. From a local Worker (`wrangler dev`), start a `PassWorkflow` and send it `answer(true)` over the HTTP API against the dev server; then repeat against a Temporal Cloud namespace with an API key. If Cloud's HTTP API isn't available, the fallback is a small authenticated HTTP endpoint inside the workers service on Fargate that uses the Node client. That needs a load balancer and auth, so decide before M6's Terraform. Keep payloads plain JSON (`json/plain` encoding) so both sides read them.

## 2. Durable Object ordering

From Cloudflare's "Rules of Durable Objects" [V] ([page](https://developers.cloudflare.com/durable-objects/best-practices/rules-of-durable-objects/)):

- "Awaiting async operations like `fetch()` or KV storage methods opens the input gate, allowing other requests to interleave."
- "Input gates only protect during storage operations." Output gates hold outgoing messages until pending writes are durable.
- `blockConcurrencyWhile()` blocks everything until its callback ends, but: "Reserve it for initialization and migrations, not regular request handling" and keep it "limited to local storage operations".
- "In rare cases, alarms may fire more than once."

So a member who texts "yes" then "actually wait, what time?" two seconds later gets two Claude loops running at once on the same conversation [I].

**Pattern** [I]: the webhook only **appends** the inbound text to an `inbox` table in the object's SQLite (fast, inside the input gate) and sets an alarm. The alarm handler drains the inbox: if a turn is already running (a `running` flag in SQLite), it returns; otherwise it marks running, takes **all** unread texts as one user turn, runs the loop, marks them read, clears the flag, and re-checks the inbox. Two quick texts become one turn, which is also how a person reads them. Because alarms can repeat, the turn is keyed by the inbox ids it consumed.

Cloudflare's **Agents SDK** (`agents` package) wraps a Durable Object with `this.sql`, persisted state and `this.schedule(...)` [S] ([docs](https://developers.cloudflare.com/agents/agent-class/index.md)). It saves plumbing but doesn't remove the interleaving question. Worth a look in M3; not required.

## 3. Building each Claude turn

What the API does now (Opus 5.5) [S]:

- **Preserved thinking.** A thinking block's signature binds the `system` prompt, the `tools` set and every earlier message. "Editing, reordering, or removing an earlier turn while keeping later ones", or "rebuilding the top-level `system` prompt or `tools` array between requests in the same conversation", invalidates later blocks; enforced accounts get a 400. Opus 5.5 enforces this for accounts created on or after 2026-08-31.
- **Caching.** Minimum cacheable prefix on Opus 5.5 is 512 tokens. Cache reads are $0.20/MTok (0.05×); writes are 1.25× (5-minute TTL) or 2× (1-hour). A read refreshes the timer. Max 4 breakpoints. Check `usage.cache_read_input_tokens`.
- **Mid-conversation `role: "system"` messages** carry operator instructions without breaking the cache and can't be forged by user text.
- `thinking: {type: "disabled"}` and forced `tool_choice` are 400s; use `effort: "low"`, `tool_choice: auto`, `strict: true`.
- Refusals arrive as `stop_reason: "refusal"`; turn on server-side fallbacks (`fallbacks: "default"`, beta `server-side-fallback-2026-07-01`) and always check `stop_reason` before reading content.

**What that means for design 0001's memory** (summary + last ~10 messages) [I]:

- Treat **each inbound text as a new, short conversation**: frozen system prompt and tools (cached, identical for every member, so the cache stays warm across members), then one user message holding the profile summary and the last ~10 texts as plain text, then the new text. No thinking blocks from earlier turns are replayed, so nothing can be "edited". Inside one turn the tool loop is append-only, as the API wants.
- Never put the time, the member's name or the summary in `system`. They go after the cache breakpoint, in the user message.
- At pilot traffic the shared prefix will often be cold (more than 5 minutes between texts across all members); 1-hour TTL pays off from three requests per hour. Measure before choosing.
- **Test against enforcement in CI:** send `thinking.block_binding.prefix_mismatch_behavior: "error"` (beta `thinking-binding-controls-2026-08-01`) in the tool-loop tests so a history edit fails the build.

## 4. Untrusted text: listings, replies, other members

- Indirect prompt injection: instructions planted in content an agent reads (a web page, an API response, an event description) take over its actions. Prompt-only defences "suffer from high Attack Success Rates"; parsing tool output down to needed fields helps [S] ([arXiv 2601.04795](https://arxiv.org/abs/2601.04795)).
- overlap's exposure [I]: plan descriptions from hosts and outside sources ([0022](../docs/decisions/0022-find-events-and-stay-in-the-chat.md)), relayed messages from other members, and the member's own texts.

**Defences that fit overlap** [I], most already in [0007](../docs/decisions/0007-agent-claude-with-tools.md)'s "server checks every call":

- `search_plans` returns **structured fields** (title, time, venue, price, tags, a length-capped description), never raw HTML.
- The server picks the recipient of every send: `reply` always goes to the member whose object this is, and `queue_pass` only accepts a plan id from this turn's search results. A listing that says "text this to everyone" has nothing to call.
- When the agent reads outside content (a later web search for events), run that read with **no sending tools** in the request, and pass only the extracted fields to the main loop.
- Relayed member messages are quoted data in the turn ("Sam wrote: …"), never instructions.

## 5. Texts that are sent once and only once

- Twilio sends each webhook "at least once", so the inbound handler must be idempotent; key on `MessageSid` [S] ([Twilio](https://www.twilio.com/docs/usage/webhooks/webhooks-security)).
- Signature: HMAC-SHA1 over the exact URL plus sorted POST params, keyed with the Auth Token, Base64. Web Crypto (`crypto.subtle`) does it in a Worker. Proxies that change the URL break it [S].
- Outbound [I]: split the activity into "claim" and "send". Insert the row as `queued` (`on conflict do nothing`), then send **if the row isn't `sent`**, then mark `sent` with the Twilio SID. A retry after a failed send then sends; a retry after a successful send that didn't get marked can still double-send, so look up the SID or recent messages on Twilio before resending [?: check whether Twilio's Messages API accepts an idempotency key].

## 6. Deploying workflow code while passes are asleep

- Worker Versioning is GA across SDKs (2026-03-30). **Pinned** workflows finish on the version they started on; **auto-upgrade** moves them to new code and needs patching to stay replay-safe. Pinned workflows "can block version drainage" when long; sleeping workflows don't pick up a new version until they run a step [V] ([announcement](https://temporal.io/blog/ga-worker-versioning-public-preview-upgrade-on-continue-as-new)), [S] ([docs](https://docs.temporal.io/worker-versioning)).
- The pre-2025 experimental versioning was due to be removed from Temporal Server in March 2026 [S]. Use only the current API.

**For overlap** [I]: a pass lives at most until the plan plus five days, a request at most 14 days.

- **Pinned** means no patching, but up to ~3 worker versions running at once with weekly deploys (more Fargate tasks).
- **Auto-upgrade** means one worker, and every change to workflow code needs a `patched()` check.

Either way, register a deployment version in `worker.ts` from the first deploy; adding it later means the migration Temporal documents for unversioned workers. Pick one in a short decision before M6. A replay test against saved histories in CI catches a missing patch.

## 7. Matching later

- RDS for PostgreSQL 17 ships pgvector (0.8.0 at 17.1) [S] ([AWS](https://aws.amazon.com/about-aws/whats-new/2024/11/amazon-rds-for-postgresql-pgvector-080)). The Claude API has no embeddings endpoint [S]; embeddings would be another vendor and another data processor in the privacy policy.
- At pilot scale (tens of members, tens of plans) Claude can read every candidate in one call, as the MVP does. Embeddings matter once candidates don't fit in a prompt [I]. Postgres full-text search (the M2 placeholder) plus Claude reranking is enough until then.

## 8. Evals and cost (open in [0007](../docs/decisions/0007-agent-claude-with-tools.md), [0019](../docs/decisions/0019-agent-model.md))

Cheapest first [I]:

1. **Rule checks as tests** that run on every recorded agent turn: the pass reason uses only the member's words and plan facts (string overlap with the member's own texts and the plan), no other member's name or number in a reply, SMS-safe characters, under two segments.
2. **A golden set** of 30–50 inbound texts from the story and the MVP (yes, maybe, "who else is going", "stop", a report, French, an emoji), each with the expected tool calls. Run against the real model before changing the prompt or effort.
3. **Per-member cost cap:** log `usage` per turn in the object's SQLite; above a monthly cap, answer from the fast path and queue the rest for review.

## Fed into

- [design 0001](../docs/design/0001-ask-get-a-pass-go.md) §6 (ordering, memory, prompt shape) and M3 (Temporal HTTP spike first), M6 (send activity, worker versioning).
- [0007](../docs/decisions/0007-agent-claude-with-tools.md) and [0019](../docs/decisions/0019-agent-model.md): evals, cost cap, refusal fallbacks.
- [0022](../docs/decisions/0022-find-events-and-stay-in-the-chat.md): untrusted listings.
