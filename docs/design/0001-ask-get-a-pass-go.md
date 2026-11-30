# 0001 design: ask, get a pass, go

- **Status:** Built, and running in production since 2026-11-26 (M6, section 6). M0 to M5 are built and run locally (`packages/shared`, `packages/workers`, `packages/agent`); M4's "done when" ran on 2026-11-12 and M5's on 2026-11-13 (section 6). M3's Cloud spike passed: Temporal Cloud takes the HTTP calls on its regional host, port 7243 (section 9). M6 is built and deployed: its "done when" ran from the owner's phone and passed by 2026-11-29, as the owner reported [S] (section 6). Only the owner's number can be texted; members wait for [0018](../decisions/0018-safety-before-launch.md) and a verified toll-free number.
- **Date:** 2026-11-09
- **Builds on:** Accepted decisions [0004](../decisions/0004-two-way-agent.md) (two-way agent), [0005](../decisions/0005-channel-sms-and-web.md) (SMS behind a channel layer), [0006](../decisions/0006-one-pass-for-everything.md) (one pass), [0007](../decisions/0007-agent-claude-with-tools.md) and [0019](../decisions/0019-agent-model.md) (Claude with tools, Opus 5.5 at low effort), [0008](../decisions/0008-platform-cloudflare-and-temporal.md)–[0010](../decisions/0010-storage-hybrid.md) (Cloudflare, Temporal, storage), [0013](../decisions/0013-ci-cd-workflows.md)–[0017](../decisions/0017-migrations-dbmate.md) (CI/CD, Terraform, environments, packages, migrations), [0020](../decisions/0020-reply-handling.md) (reply handling), [0023](../decisions/0023-texting-in-canada.md) (the closing line on every pass), [0025](../decisions/0025-the-number-that-matters.md) (the reminder as a question, the day-after answers), [0026](../decisions/0026-evals-and-cost-cap.md) (the golden set, the cost cap), [0029](../decisions/0029-weekly-rhythm-and-plan-approval.md) (asked-for passes, "felt unsafe"), [0030](../decisions/0030-sensitive-words-and-hard-limits.md) (sensitive words).
- **Who builds it:** the owner writes the code; this doc says what to build, in what order, and what each step teaches.
- **Labels:** **[V]** verified at the source, **[S]** secondhand or from memory and not re-checked, **[I]** our inference, **[?]** unverified.

## 1. The slice in one story

> Sam texts overlap: *"anyone up for a run thursday evening?"*
> overlap answers within seconds: *"On it. I'll text you when I find something that fits."*
> Sam's agent finds the Thursday 6pm Kits 5k + coffee, and queues a pass.
> The owner approves it.
> Sam gets: *"Thu 6pm, 5k + coffee at Kits Beach. You said you wanted an easy evening run crew. Want in?"*
> Sam replies *"yes!"*
> Wednesday at 10am: *"Still on for tomorrow? 6pm, 5k + coffee, meet at the Kits pool steps."*
> Friday at 10am: *"How was yesterday's 5k + coffee? Want to see any of them again?"* Sam replies *"loved it, a bit fast though"*, and overlap notes both.

`pnpm story` (M5) plays this story with the plan three days after the day it runs, so its weekdays differ from these.

That's the whole slice: overlap's core promise end to end, crossing the two seams that carry the most risk:

1. **The text and the agent:** an SMS reaches one member's Durable Object, which runs Claude with tools.
2. **The agent and durable waiting:** the agent hands the pass to a Temporal workflow that waits for hours and days (approval, an answer, a reminder, a follow-up) and survives restarts.

## 2. In and out of scope

| In | Out (later slices) |
| --- | --- |
| One member texting a request in their own words | Sign-up flow (the member is seeded) |
| The agent answering, searching plans and queueing one pass | Matching across many members ("find people for this plan") |
| A Temporal workflow per pass (approve, send, wait for an answer, remind, follow up) and per open request (keep looking) | Communities, introductions, member hosting |
| Natural replies: obvious ones on a fast path, the rest through the agent; STOP in any wording | REPORT and BLOCK (required before the first real member, [0018](../decisions/0018-safety-before-launch.md); slice 2, [design 0004](0004-safety.md)) |
| A tiny approval endpoint (no admin UI) | The web app (`packages/web`) and the pass page |
| Dry-run texts locally; one real text to the owner's phone in production | Real members, the privacy page, the 18+ check |
| Postgres tables: `people`, `plans`, `passes`, `messages` | `groups`, `intros`, `blocks`, `reports` |
| Local, then one production deploy through the real workflows | Previews, staging |

## 3. The parts

```mermaid
sequenceDiagram
  participant M as Member (SMS)
  participant T as Twilio
  participant H as agent Worker: webhook
  participant D as MemberAgent DO
  participant C as Claude
  participant P as Postgres
  participant W as Temporal: PassWorkflow
  participant O as Owner (approval)
  M->>T: "anyone for a run thu?"
  T->>H: POST /twilio/inbound (signed)
  H->>D: deliver(text)
  H-->>T: 200 empty TwiML
  D->>C: messages + tools
  C->>D: search_plans
  D->>P: plans in city, upcoming
  C->>D: queue_pass(plan, reason)
  D->>P: insert pass (status suggested)
  D->>W: start PassWorkflow(passId)
  Note over D,W: if nothing fits: start RequestWorkflow instead
  C->>D: reply("On it...")
  D->>T: send text
  O->>W: signal approve
  W->>T: send pass text
  M->>T: "yes!"
  T->>H: inbound
  H->>D: deliver("yes!")
  D->>W: signal answer(yes)
  W->>W: sleep until day before
  W->>T: reminder
  W->>W: sleep until day after
  W->>T: how was it?
```

| Package ([0016](../decisions/0016-packages-split.md)) | What it holds in this slice |
| --- | --- |
| `packages/shared` | Types (Pass, Plan, Member, the tool inputs and outputs, the workflow signals), rules (`canSendPass`, quiet hours), the words of every text, the migrations |
| `packages/agent` | A Worker with the Twilio webhook, the approval endpoint and the `MemberAgent` Durable Object |
| `packages/workers` | The Temporal `PassWorkflow` and `RequestWorkflow`, their activities, and a worker process (Docker for Fargate) |

## 4. Data (first migrations)

A sketch, to be finalised in milestone M1:

```
people    id, phone (unique), first_name, city, timezone, about (their words, summary),
          status (active | paused | stopped), created_at
plans     id, title, description, tags, city, timezone, venue, meet_point,
          starts_at, ends_at, capacity, status (live | done | cancelled)
passes    id, person_id, plan_id (nullable: later group_id, intro_id), reason, fit,
          status (suggested | approved | sent | accepted | declined | expired),
          workflow_id, answered_at, feedback (loved | fine | not_for_me), feedback_note
          (their words), created_at
          check: exactly one of plan_id / group_id / intro_id (once they exist)
requests  id, person_id, text (their words), status (open | found | expired | cancelled),
          expires_at, workflow_id, created_at
messages  id, person_id (nullable), phone, direction (in | out), body, kind,
          pass_id, provider_sid, status (received | dry_run | queued | sent | failed),
          idempotency_key (unique), created_at
```

The member's conversation and the agent's memory stay in the Durable Object's SQLite, not here ([0010](../decisions/0010-storage-hybrid.md)).

## 5. The pass workflow

One workflow per pass, with the id `pass-<passId>`, so starting it twice is a no-op. [S]

```
PassWorkflow(passId)
  1. wait for signal approve | reject                  (timeout: plan start -> expire)
  2. activity sendText(pass offer)                     idempotency key: pass:<id>:offer
  3. wait for signal answer(yes | no)                  (timeout: plan start -> expire)
     no -> record, end
  4. sleep until the day before, moved into 9am-9pm local time
     activity sendText(reminder)                       key: pass:<id>:reminder
  5. sleep until the day after, 10am local
     activity sendText(how was it?)                    key: pass:<id>:followup
  6. wait for signal feedback(loved | fine | not_for_me, note)   (timeout: 4 days)
     record, end
```

**Decided since M2, and now in the code** (before M4, as section 8 decided):

- The offer ends with `overlap. STOP to stop texts` ([0023](../decisions/0023-texting-in-canada.md)).
- The reminder is a question: "Still on for tomorrow? 6pm, 5k + coffee, meet at the Kits pool steps." ([0025](../decisions/0025-the-number-that-matters.md)).
- The day-after text is one text, "How was yesterday's 5k + coffee? Want to see any of them again?" (worded so since M5's run; "How was 5k + coffee?" read oddly with a plan's title dropped in), and the feedback signal takes `didnt_make_it` and a see-again answer, stored in `passes.see_again` (migration `20261112000000_day_after_answers`, [0025](../decisions/0025-the-number-that-matters.md)).

**Decided since M2 and not yet in the code:**

- The first reply says when to expect an answer, and approvals happen at two set times a day ([0029](../decisions/0029-weekly-rhythm-and-plan-approval.md)).
- The weekly limit counts unasked passes only, so `passes` records whether a pass was asked for, by migration ([0022](../decisions/0022-find-events-and-stay-in-the-chat.md), [0029](../decisions/0029-weekly-rhythm-and-plan-approval.md)). Three unasked passes in a row with no answer pause the unasked ones ([0031](../decisions/0031-pass-rules-tap-ignored-counts-english.md)).
- `queue_pass` takes two reasons, one for the text and one for the pass page, and the text's is checked for sensitive words ([0030](../decisions/0030-sensitive-words-and-hard-limits.md)).
- The agent answers in English only ([0031](../decisions/0031-pass-rules-tap-ignored-counts-english.md)).

**Why one workflow per pass, not per member.** A per-member workflow would run forever: its history grows, it needs continue-as-new, and changing its code means changing every member's running workflow. It would also duplicate the Durable Object, which is already the long-lived per-member entity. So the split is: **the Durable Object is who the member is and what they've said; workflows are things that wait.**

**"Keep looking": one workflow per request.** When nothing fits now, the agent says so and starts a `RequestWorkflow`:

```
RequestWorkflow(requestId)
  loop until the request expires (default: the time window they asked about, else 7 days):
    activity searchPlans(request)                      a new plan may have appeared
    found -> queue a pass (starts PassWorkflow), mark found, end
    wait for signal newPlan | cancel, or sleep 6 hours
  expired -> tell the member kindly ("Nothing came up for Thursday. Want me to keep an eye out next week?"), end
```

A new plan being published can signal open requests in its city, so the wait is mostly event-driven.

What this step teaches:

- **Workflow code must be deterministic.** No `Date.now()`, no network calls and no random numbers in workflow code; Temporal replays it from history. Time comes from `workflow.now`-style APIs and waiting from durable timers (`sleep`, `condition` with a timeout). [S]
- **Activities do the side effects** (database, Twilio) and are retried on failure. Every send carries an idempotency key, which the `messages` table enforces as unique ([research 01](../../research/01-deploy-pipeline.md)). That is enough while texts are dry runs. Twilio's send call takes no idempotency key [V], so with real sending a retry after "row inserted, Twilio failed" would skip the text [I]. M6's send is therefore claim-then-send: insert the row as `queued`, send if it isn't `sent`, then mark it `sent` with Twilio's SID; on an uncertain retry, look up recent messages to that number on Twilio before resending ([research 11](../../research/11-building-the-agent.md), [13](../../research/13-open-questions-checked.md)).
- **Signals** carry outside events into a running workflow: the owner's approval, the member's yes or no, their feedback. Temporal also has **Updates**, which return a result to the caller (for example "too late, the plan started"). Worth comparing in M2. [S]
- **Testing** with a time-skipping test environment, so "sleep until the day after" runs in milliseconds. [S]

**Settled while building M2** (`packages/workers/src/workflows.ts`):

- **Signals, not Updates,** for approve, reject, answer, feedback and newPlan. Each is stored and used by the step that needs it, and the first one wins. An Update would let the agent hear "too late, it started", but nothing in slice 1 needs that answer. Worth another look in M3, when the agent talks to Temporal over HTTP.
- **A moved plan needs no signal.** After each sleep the workflow reads the plan again. If the start time moved, it works out the reminder or follow-up time again and goes back to sleep. A cancelled plan ends the workflow quietly. Telling the people who said yes belongs to a plan-cancel flow, which slice 1 doesn't have.
- **A rejected pass is stored as `expired`.** There's no `rejected` status yet; add one by migration if the approval rate needs counting.
- **A request's pass id is made in the workflow** (`uuid4()`, which replays the same), so a retried activity inserts the same pass, never a second one. The pass's workflow is a child started with `ABANDON`, so it outlives the request.
- **STOP needs nothing in the workflow:** sending skips anyone who isn't `active`. Cancelling open workflows is M3's job.
- **Matching for requests is a placeholder:** Postgres full-text search, any word of the request against the plan's text. M4's `search_plans` uses the same match for the member's own questions; the workflow's placeholder stays until matching gets its own design.
- **Two quirks of the 1.24.0 test server** [V]: a waiting activity with no worker, or a child started with `ABANDON`, stops it skipping time for later tests, so that test gets its own server. And test workers use `maxCachedWorkflows: 0`, so every step replays from history: a free determinism check, and a stopped worker's cached work doesn't stall the next one.

## 6. The member's agent

`MemberAgent` is a Durable Object with one instance per member, addressed by an id derived from their member id. It's created with the `us` jurisdiction ([0010](../decisions/0010-storage-hybrid.md)).

- **Ordering:** a Durable Object does not handle one text at a time by itself: awaiting `fetch()` to Claude opens the input gate and lets other texts in [V] ([research 11](../../research/11-building-the-agent.md)). So the webhook only appends the text to an `inbox` table in the object's SQLite and sets an alarm. The alarm handler returns if a turn is already running; otherwise it takes all unread texts as one turn, runs the loop, marks them read and checks the inbox again. Alarms can fire more than once, so a turn is keyed by the inbox ids it consumed. [I]
- **No codes in texts.** Texts ask the way a friend would ("Want in?", "How was it?") and never list reply codes. Any reply works.
- **Fast path first:** obvious replies ("yes", "yep", "I'm in", "sounds good", a thumbs up; "no", "can't", "pass") are matched without Claude, but only when the member has exactly one open question (a pass offer or a follow-up), so "yes" is never ambiguous. They signal the right workflow directly: free, instant, and working even if Claude is down.
- **Stopping:** STOP and its carrier variants are always honoured (Twilio also acts on them). "Stop texting me" in any wording goes through the agent to the same action: `people.status = stopped` and open workflows cancelled. Every pass ends with a short line naming overlap and saying how to stop, and replies in a conversation the member started don't ([0023](../decisions/0023-texting-in-canada.md)).
- **Everything else goes to Claude** (Opus 5.5, `effort: low`, prompt caching on the system prompt and tools, `strict: true` tools, `tool_choice: auto`). That includes "maybe, who else is going?", "it was ok but too fast", and reading a follow-up answer into loved, fine or not for me plus the why. [S]
- **Memory:** two layers.
  1. A short **profile summary** the agent rewrites as it learns, with only what the member said about themselves ("climbs, new to Vancouver, prefers evenings, not early runs"). It lives in the Durable Object.
  2. The **last ~10 messages** word for word, so "yes, that one" makes sense. They come from Postgres `messages` (settled in M4, below), which already holds every text in and out, the workflow's offers and day-after questions included.

  The prompt is the cached system prompt and tools, then the summary, then the recent messages.

| Tool | Does | The server checks |
| --- | --- | --- |
| `search_plans(query, from, to)` | Up to 10 upcoming live plans in the member's city, leaving out any they've had a pass for | City from `people`; the window is clamped to now through 14 days; remembers the plan ids it returned this turn |
| `queue_pass(plan_id, text_reason, page_reason)` | Inserts a `suggested` pass marked `asked` and starts its workflow | The plan came from this turn's search; `canSendPass` (no open pass for the same plan, member active; an asked pass doesn't count toward 2 in 7 days). `text_reason` is plain and names nothing sensitive ([0030](../decisions/0030-sensitive-words-and-hard-limits.md)). That the reason uses only the member's own words and facts about the plan is left to the prompt and the person approving (below) |
| `keep_looking(request, until)` | Saves an open request and starts its `RequestWorkflow` | One open request per member, held by a unique index; a second ask gets the open one back. Expires within 14 days |
| `update_preferences(summary)` | Saves what the member wants more or less of | Rewrites the profile summary in the Durable Object, and the same summary, 500 characters at most, to `people.about` for matching |
| `reply(text, needs_review)` | Saves a reply to the member (a dry run until M6) | Plain characters, 306 at most; `needs_review` saves it as `reply_held`. [0020](../decisions/0020-reply-handling.md) has the server force it on for anything about another member; until introductions the model sets it (below) |
| `record_feedback(pass_id, feedback, note, see_again)` | Signals `feedback` on the pass's workflow | The pass is one of the member's open follow-ups |
| `answer_pass(pass_id, yes)` | Signals `answer` on the pass's workflow | The pass is one of the member's open offers |
| `report_unsafe()` | The fixed safety words and a report for a person the same day ([0029](../decisions/0029-weekly-rhythm-and-plan-approval.md)) | None; the fast path's "felt unsafe" calls the same code |
| `stop_texts()` | The same stop as STOP, then one goodbye | None; after it, no other tool acts in the turn |

**Carried from the review of the inbound webhook** ([PR #29](https://github.com/dykkyongdo/overlap/pull/29), 2026-11-11). Two findings were right and are built with the turn (M3, iteration 5), not in the webhook:

1. **A stopped member's text must not act.** Today the webhook finds the person by phone only, so a text from a `stopped` or `paused` member is stored and handed to their object like any other. That is harmless while the object only appends to its inbox, and wrong as soon as the turn exists: a member who sent STOP and then answers "yes" to an old pass would have it applied.
   - **The rule:** the webhook stays simple (store, hand over). The turn reads `people.status` first. For a `stopped` member, only a start word (`START`, `UNSTOP`) does anything: it sets them back to `active`. Any other text is stored, nothing is signalled and nothing is sent.
   - **Why in the turn, not the webhook:** reading a reply in the webhook would put behaviour in two places. The turn already reads every reply.
   - **This adds to "Stopping" above:** START is the one exception to "a stopped member gets nothing". It mirrors the carrier opt-in keywords ([0023](../decisions/0023-texting-in-canada.md)); the exact list hasn't been re-read at Twilio's docs. [?]
   - **Done when:** a test covers a stopped member answering "yes" to a sent pass (no signal, no text) and a stopped member sending START (back to `active`).
   - **Still to settle:** what a `paused` member's "yes" does (decision [0031](../decisions/0031-pass-rules-tap-ignored-counts-english.md) pauses after three ignored passes).
2. **The inbox table is made once.** `deliver` runs `create table if not exists inbox` on every text. It is correct and cheap, but the alarm and the turn need the same table, so it moves to the object's constructor. The object's SQLite calls are synchronous, so the constructor may not need `blockConcurrencyWhile`; check Cloudflare's docs before relying on that. [?]

**Settled while building M3's turn** (`packages/agent/src/turn.ts`, `index.ts`, `db.ts`; iteration 5):

- **No "running" flag.** Cloudflare runs "only one instance of `alarm()` … at a given time per Durable Object instance" [V] ([alarms](https://developers.cloudflare.com/durable-objects/api/alarms/)), so the alarm itself keeps turns apart. This replaces "returns if a turn is already running" in "Ordering" above. A turn reads every unread text, runs, then marks exactly those rows read. If it throws, the rows stay unread and Cloudflare retries the alarm up to 6 times, backing off from 2 seconds [V]; after that they wait for the next text's alarm. Alarms can also fire twice, so every step in a turn is safe to repeat.
- **The inbox table is made in the constructor,** inside `blockConcurrencyWhile`, as Cloudflare's rules suggest for schema set-up [V] ([rules](https://developers.cloudflare.com/durable-objects/best-practices/rules-of-durable-objects/)). This closes finding 2.
- **What counts as an open question:** a pass offer (a pass in `sent`), or a follow-up (a pass in `accepted` with no feedback, and its "How was it?" sent in the last 4 days, the workflow's feedback window). A bare yes or no acts only when the turn is one text, exactly one question is open, and it is an offer. This narrows "Fast path first" above: a yes or no doesn't say loved, fine or not for me, so an open follow-up makes it ambiguous, and it goes to the model (M4).
- **STOP anywhere in the turn wins.** The member is set to `stopped` first, then each open pass and request workflow is cancelled, then the rows are closed, so a retried turn still finds the workflows:
  - unanswered passes (`suggested`, `approved`, `sent`) become `expired`, and open requests become `cancelled`;
  - an `accepted` pass stays `accepted`, since they said yes, but its workflow is cancelled, so no reminder or follow-up goes out.
- **overlap sends no stop or start text for the keywords.** Decision [0023](../decisions/0023-texting-in-canada.md) puts texts behind a Twilio Messaging Service with Advanced Opt-Out, which answers STOP and START itself and blocks later sends. `copy.ts` has no wording for coming back, and none was written.
- **One exception: "stop texting me" in other words** (M4, `stop_texts`). Twilio doesn't answer wording that isn't a keyword, so overlap sends `copy.stopped()` once. It is saved *before* the member is set to `stopped`: after the stop, a retried turn ignores their texts and the model never runs again, so a goodbye saved later could be lost. It is keyed on the turn, so a retry saves it once. After `stop_texts`, no other tool acts in that turn.
- **A stopped member's texts never act, except one START** (finding 1). START sets them back to `active`; STOP from someone already stopped does nothing more.
- **A `paused` member is treated like `active`.** Decision [0031](../decisions/0031-pass-rules-tap-ignored-counts-english.md) says any reply starts paused passes again, and its pause will be its own marker, not `people.status = paused`. This settles finding 1's open item.
- **A signal to a finished workflow is "too late", not an error.** `signalWorkflow` returns false on a 404 other than a missing namespace, and the turn ends without throwing, so the alarm doesn't retry it.
- **The object keeps its person id** in its own storage when a text is delivered, because the alarm has no request to read it from.
- **One log line per turn:** what it did (`answered`, `stopped`, `for the model`, …), never what the member wrote.

**Settled while building M3's local tools** (`packages/agent/scripts/fake-inbound.ts`, `src/db.test.ts`; iteration 6):

- **The agent package has Node's types.** `@types/node` is a devDependency and `"node"` is in its tsconfig `types`, because the fake-inbound script and the database test run in Node, and Cloudflare suggests both when `nodejs_compat` is on [S]. One tsconfig still covers the Worker code, the tests and the script. The cost: Worker code now type-checks against every Node API, including ones the Workers runtime may not have, so a wrong import shows up under `wrangler dev`, not in `pnpm typecheck`. The other option was a second tsconfig for the script and tests only; worth it if that ever bites.
- **The turn's queries are tested against Postgres** (`src/db.test.ts`, skipped without `DATABASE_URL`, which CI sets).
- **`pnpm worker` doesn't reload.** It runs the code it started with, so after changing `packages/workers` or `packages/shared`, stop it and start it again before a local run. A stale worker can pass a run and still not be testing the current code.

**M3's "done when", run locally (2026-11-11)** [V]. With the Temporal dev server (`--http-port 7243`), `pnpm worker`, Postgres and `wrangler dev` running, and `packages/agent/.dev.vars` holding a made-up `TWILIO_AUTH_TOKEN` and an empty `MEMBER_AGENT_JURISDICTION`:

| Step | Result |
| --- | --- |
| Seed a person, a plan three days out and a `suggested` pass; start its `PassWorkflow` and signal `approve` | The pass is `sent`; the offer is saved as a dry run |
| `fake-inbound "yep"` | The pass is `accepted` with `answered_at` set; the workflow's "You're in" is saved as a dry run; the Worker logs `turn <person>: 1 text(s), answered` |
| The same `MessageSid` again | Still three messages, no new turn |
| `fake-inbound "STOP"` | The person is `stopped`; the workflow is `CANCELED`; the accepted pass stays `accepted`; nothing is sent |
| `fake-inbound "START"` | The person is `active` again |
| A text from a number that isn't a member | 200, nothing saved |

To repeat it, from the repo root (fixed ids so every line can be copied):

```sh
# Terminal 1: the agent Worker on :8787
pnpm --filter @overlap/agent dev

# 1. Seed a person, a plan three days out and a suggested pass.
psql postgres://overlap:overlap@localhost:5433/overlap <<'SQL'
insert into people (id, phone, first_name, city, timezone)
values ('00000000-0000-4000-8000-000000000001', '+16045550100', 'Sam', 'Vancouver', 'America/Vancouver');
insert into plans (id, title, city, timezone, venue, meet_point, starts_at)
values ('00000000-0000-4000-8000-000000000002', '5k run + coffee', 'Vancouver', 'America/Vancouver',
        'Kits Beach', 'the pool steps', now() + interval '3 days');
insert into passes (id, person_id, plan_id, reason, fit)
values ('00000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000001',
        '00000000-0000-4000-8000-000000000002', 'You said easy evening runs.', 'good');
SQL

# 2. Start the workflow and approve it; the offer goes out (between 9am and 9pm Vancouver time).
temporal workflow start --type PassWorkflow --task-queue overlap \
  --workflow-id pass-00000000-0000-4000-8000-000000000003 \
  --input '"00000000-0000-4000-8000-000000000003"'
temporal workflow signal --workflow-id pass-00000000-0000-4000-8000-000000000003 --name approve

# 3. The member says yep, then Twilio retries the same text.
pnpm --silent --filter @overlap/agent fake-inbound "yep" --from +16045550100 --sid SMe2e0001
pnpm --silent --filter @overlap/agent fake-inbound "yep" --from +16045550100 --sid SMe2e0001
psql postgres://overlap:overlap@localhost:5433/overlap \
  -c "select status from passes where id = '00000000-0000-4000-8000-000000000003'" \
  -c "select direction, kind, status, body from messages where phone = '+16045550100' order by created_at"

# 4. STOP, then START.
pnpm --silent --filter @overlap/agent fake-inbound "STOP" --from +16045550100
temporal workflow describe --workflow-id pass-00000000-0000-4000-8000-000000000003 | grep -E "^\s+Status"
pnpm --silent --filter @overlap/agent fake-inbound "START" --from +16045550100
psql postgres://overlap:overlap@localhost:5433/overlap -At \
  -c "select status from people where id = '00000000-0000-4000-8000-000000000001'"

# 5. A number that isn't a member.
pnpm --silent --filter @overlap/agent fake-inbound "hello?" --from +16045550111

# Clean up: stop wrangler dev, then
psql postgres://overlap:overlap@localhost:5433/overlap <<'SQL'
delete from messages where phone in ('+16045550100', '+16045550111');
delete from people where id = '00000000-0000-4000-8000-000000000001';  -- the pass cascades
delete from plans where id = '00000000-0000-4000-8000-000000000002';
SQL
rm -rf packages/agent/.wrangler/state/v3/do
```

This closes M3's local half. The Cloud half of the spike (section 9) passed too, and M5's `pnpm story` now plays the whole story in section 1 (below).

**Not covered yet:**

- ~~The webhook doesn't read Twilio's `OptOutType` yet.~~ It does since M6's iteration 2 (`inbound.ts`; section 8, item 8).
- START only sets the member back to `active`; it doesn't reopen the passes and requests that STOP closed.

**Settled while building M4's tools** (`packages/agent/src/tools.ts`; iteration 3, after review). Three checks in the tool table above are left to the prompt, the golden set ([0026](../decisions/0026-evals-and-cost-cap.md)) and the person approving, not the server, for now:

- **"`needs_review` is forced on for anything about another person"** ([0020](../decisions/0020-reply-handling.md)): the model sets it. In M4 no tool returns another member, so a reply can't carry one's name or number. What's left ("Sam was rude to me") means judging the member's words, which only the model can do. The server check lands with introductions ([0024](../decisions/0024-introductions-both-say-yes.md)), the first time the agent knows other members.
- **"The reason must use only the member's own words and facts about the plan"** (`queue_pass`): not checked in code, because a word-overlap test would refuse fair paraphrases. The server does check that the text's reason is short, plain and free of sensitive words ([0030](../decisions/0030-sensitive-words-and-hard-limits.md)), and a person reads both reasons before approving.
- **`people.about` gets "a short version" of the summary:** it gets the whole summary, 500 characters at most. It gets split if matching ever needs a shorter one.

And two choices the table didn't spell out:

- **A second "keep looking" isn't saved.** One search at a time: the tool tells the model which search is still open, in the member's words, and starts nothing.
- **A retried turn finishes its own work.** Pass and request ids are made from the turn's first unread MessageSid, which stays unread until the turn succeeds, so a turn run again after a crash finds its own rows, even if more texts have arrived, and starts their workflows; Temporal refuses a second start of the same id.

**Settled while building M4's loop** (`prompt.ts`, `model.ts`, `turn.ts`, `index.ts`; iterations 5 to 9):

- **Nine tools, not five.** Day-after answers, a yes or no the fast path can't place, "stop texting me" in other words and "felt unsafe" in other words all need the model to act, so `record_feedback`, `answer_pass`, `stop_texts` and `report_unsafe` joined the five. Each reuses the code the fast path already calls.
- **Recent texts come from Postgres `messages`,** not the Durable Object. The webhook already saves every inbound text there (M3) and the workflows save every offer, reminder and "How was it?", so a second copy in the object would only drift. Held replies (`reply_held`) are left out, and so are this turn's own texts. This departs from [0010](../decisions/0010-storage-hybrid.md), which keeps the conversation out of Postgres; the departure began in M3, when inbound bodies were first saved there. Decision [0033](../decisions/0033-texts-live-in-postgres.md), Accepted on 2026-11-18, amends 0010 to match.
- **One short conversation per turn.** The system prompt and tools are frozen, the same for every member, so they cache once for everyone; a test fails if a date or name gets in. The time, the summary, the open questions, the recent texts and the new texts go in one user message, with outside words fenced so a text can't close its tag.
- **The loop:** `stop_reason` is checked before the content, and only `end_turn` counts as done; a refusal or a cut-off answer runs none of its tools. At most 6 rounds. A tool's `ToolRefusal` goes back as an error result for Claude to fix; any other error fails the turn, and the alarm runs it again. A refusal re-runs on Anthropic's fallback model, server side (the `server-side-fallback-2026-07-01` beta) [S].
- **The fast path runs first, then the cost cap, then Claude** (decided item 11), so STOP, START and "felt unsafe" work even for a member over the cap or with Claude down. With no `ANTHROPIC_API_KEY` the turn is logged as skipped and nothing is sent.
- **One log line per turn,** now with how the loop ended, the tools called and the tokens and cost, never what anyone wrote.

**M4's "done when", run locally (2026-11-12)** [V]. The stack as in M3, with `ANTHROPIC_API_KEY` in `packages/agent/.dev.vars`:

| Step | Result |
| --- | --- |
| A person and a plan, "5k run + coffee" on Thursday; `fake-inbound "anyone for a run thu?"` | `search_plans`, `queue_pass`, `reply`: one `suggested` pass with `asked = true`, its `PassWorkflow` running, one `reply` saved as a dry run |
| A member with no fitting plan, same text, a new sid | `search_plans`, `keep_looking`, `reply`: one open request, its `RequestWorkflow` running, a "nothing yet" reply |
| The first text again with the same sid | Nothing new |
| A second turn | Cache reads above zero |
| Cost | About US$0.03 a turn (2,659 tokens in, 694 out, 11,016 read from the cache: US$0.0267) |

**The golden set** (decided item 12): a smoke run on 2026-11-12 [V], of the run case and the five fast-path cases, cost about US$0.05; with the second cache breakpoint, the run case read all but 8 input tokens from the cache. The first full run of all 41 cases is still to do; its pass rate and cost go here.

**Not covered yet in M4:**

- Asked-for passes still wait for a person, as every pass does; going out at once on an approved plan ([0029](../decisions/0029-weekly-rhythm-and-plan-approval.md), item 2) needs M5's approval endpoint, and so does the first reply saying when to expect an answer (item 3).
- Held replies and safety reports are saved and logged; nothing shows them to a person until the admin exists.
- Replies are dry runs until M6.

**Settled while building M5** (`packages/agent/src/inbound.ts`, `packages/workers/scripts/story.ts`; 2026-11-13):

- **The approval endpoint** is `POST /admin/passes/:id/approve` and `/reject`, with `Authorization: Bearer <ADMIN_TOKEN>`. The token is compared in constant time, and with no `ADMIN_TOKEN` set every call is refused (403). An id that isn't a uuid, or no such pass, is 404.
- **The decision is recorded before the signal.** The endpoint moves the pass from `suggested` to `approved` (or `expired` for a reject) only while it is still `suggested`, then signals. So of two quick calls only the first gets 202, and a reject right after an approve can't be dropped silently by the workflow, which keeps the first signal. If the signal doesn't land (the workflow isn't running: 409; Temporal doesn't answer: 502), the pass goes back to `suggested` and the owner can try again. The workflow then writes the same status, as it does without the endpoint.
- **`pnpm story` skips time.** The workflows and their activities run on Temporal's time-skipping test server, so the four days take seconds; the agent Worker, its Durable Object, Claude and Postgres are real. The test server has no HTTP API, so the script answers the agent's start, signal and cancel calls itself on `:7244` (`dev:story` points `wrangler dev` there). Temporal's own HTTP API was run for real in M3 and M4; this stand-in is marked `ponytail:`.
- **Two clocks.** Only Temporal's clock skips. Before Sam's last text the script moves the plan to yesterday, or the agent would read "How was it?" about a plan four days away. The workflow has stopped reading the plan by then.
- **The prompt reads `people.about` until the agent has its own summary.** The run's first offer said "An easy 5k at Kits Beach Monday at 6pm, then coffee": Claude saw no summary, because a new member's Durable Object has none, though `people.about` held "Wants an easy evening run crew". Now the summary falls back to `about`, so a member's sign-up words reach the first turn. The golden set passes its summary the same way, so its cases are unchanged; a full run is still due before the next prompt change.
- **Test plans get their own city.** The workers' request test searched every live plan in Vancouver, so a story run's plan made it fail; it now seeds `Workers Test City`, as the agent's tests already did.

**M5's "done when", run locally (2026-11-13)** [V], on the code before the two fixes above (the `people.about` fallback and the day-after wording). Postgres, `pnpm --filter @overlap/agent dev:story` and `pnpm story`, with `ADMIN_TOKEN` and `ANTHROPIC_API_KEY` in `packages/agent/.dev.vars`; no Temporal dev server, no `pnpm worker`:

| Step (Temporal's clock) | Result |
| --- | --- |
| Fri 14:32, Sam: "anyone up for a run monday evening?" | Claude: `search_plans`, `queue_pass`, `reply`. A `suggested` pass, asked for, its workflow started; the reply "Found one for Monday evening, an easy 5k with coffee after. I'll send it over once it's been checked." US$0.0297 (10 tokens in, 485 out, 9,778 read from the cache, 3,591 written) |
| The owner approves | 202; the offer is saved at once (inside texting hours) |
| Sam: "yes!" | The fast path, no Claude: `accepted`, "You're in. See you Mon 6pm at the Kits pool steps." |
| Sun 10:00 | The reminder |
| Tue 10:00 | The day-after question |
| Sam: "loved it, a bit fast though" | Claude: `record_feedback`; `feedback = loved` with the note; the thanks. This turn's cost was cut off in the log |

Nine texts in `messages`, three from Sam and six from overlap, in the order of section 1. The offer's reason and the day-after wording were fixed after this run (above); the run hasn't been repeated since.

**Settled while building M6** (`infra/`, `.github/workflows/`, `packages/workers/Dockerfile`; 2026-11-13 to 2026-11-29). Each is handled in `infra/deploy-runbook.md`: in its steps, or in "When it fails".

- **The image is built once, in `deploy.yml`,** not in `workers-deploy.yml`: the migrations run from this commit's image before anything else. `workers-deploy.yml` starts when `deploy.yml` succeeds and skips when the worker's code hasn't changed ([0013](../decisions/0013-ci-cd-workflows.md), amended).
- **The image needs CA certificates.** `node:*-slim` has none, and Temporal's native client reads the system's, so the first worker task stopped with `NativeCertsNotFound`. The Dockerfile installs `ca-certificates` [V].
- **"Services stable" isn't "rolled out".** ECS can report the service stable before it marks the rollout `COMPLETED`, and stable also describes a rollback. `workers-deploy.yml` waits up to 5 minutes for the primary deployment to be ours and `COMPLETED` [V].
- **Promotion works with the namespace's `write` permission** and has to wait for the build: `set-current-version` fails until a worker with that build has polled, and exits 0 either way, so the workflow waits for the build to appear and reads the current version back [V, the runs of 2026-11-26 and 2026-11-29].
- **Hyperdrive is made by `wrangler`, not Terraform** (item 14), and Workers VPC needs no ingress rules on the tunnel, only a running `cloudflared` [V].
- **GitHub's OIDC subject for this repository is the immutable form,** owner and repository with their numeric ids, so the roles' trust uses that (`github_oidc_subject`) [V].
- **RDS's time zone data is older than the runtimes'.** It still has Vancouver on UTC-8 in winter; the Worker and the worker use the current rules, UTC-7 all year. A plan seeded for "6 pm" with `at time zone 'America/Vancouver'` was texted as 7 pm. The app does no time zone maths in SQL; hand-written SQL gives Vancouver times as UTC minus 7 hours [V]. Not enforced yet: a test that fails on `at time zone` in a query would hold it.
- **Cloudflare's own Git builds stay disconnected.** Connected, Workers Builds deployed the dev config over the Worker on every push; only `deploy.yml` deploys ([0013](../decisions/0013-ci-cd-workflows.md)).
- **The Twilio account is still a trial:** every text begins "Sent from your Twilio trial account" and only verified numbers can be texted. Upgrading it, and the verified toll-free number (item 17), come before the first member.

**M6's "done when", run in production (first deploy 2026-11-26, passed by 2026-11-29).** The same code as M5's run, on Cloudflare, Temporal Cloud (`overlap.k0v4f`) and AWS (`us-west-2`), with real texts between the owner's phone and a local Twilio number; `SEND_ONLY_TO` holds that one phone.

| Step | Result |
| --- | --- |
| The owner texts "anyone up for a run tomorrow evening?" | A reply arrives; a `suggested` pass waits [S, the owner's report] |
| `POST /admin/passes/:id/approve` on the production Worker | The offer arrives [S] |
| "yes!" | "You're in" and the reminder arrive [S] |
| A worker deploy while the workflow waits | `workers-deploy.yml` rolled the task and promoted the new build; the waiting workflow carried on [V for the deploys, S for the workflow] |
| The day after the plan | The day-after question arrives; the answer gets the thanks [S] |

The rows marked [S] are as the owner reported them on 2026-11-29; the checks under "The done-when run" in the runbook (every outbound row `sent` with a sid, the workflow Completed in Temporal Cloud, no text's words in the logs) are the owner's to read, since only their terminal reaches production.

## 7. Milestones

Each milestone is one branch and one PR, which you write. Each teaches something specific.

| # | Build | You'll learn | Done when |
| --- | --- | --- | --- |
| M0 | A pnpm workspace with `shared`, `agent`, `workers`; CI runs lint, types and tests for each package | Workspaces, package boundaries (`shared` imports nothing) | `pnpm -r test` passes in CI |
| M1 | dbmate migrations for the four tables; `shared` types; `canSendPass` and quiet hours with tests; the words of each text | Expand-then-contract migrations; rules as pure, testable functions | `dbmate up` on local Postgres; rule tests pass |
| M2 | `PassWorkflow` and `RequestWorkflow` with their activities, tested with a time-skipping test environment; the local Temporal dev server and its UI | Determinism, timers, signals against updates, retries, idempotency, replay, workflow-per-entity design | A test drives approve, yes, reminder, follow-up and feedback in under a second; a request finds a plan published later; killing the worker mid-wait loses nothing |
| M3 | First a spike: start and signal a workflow over Temporal's HTTP API from a local Worker, then against a Temporal Cloud namespace (section 9). Then the agent Worker: Twilio signature check, `/twilio/inbound`, `MemberAgent` with the fast path that signals the workflow | Durable Objects (addressing, ordering, SQLite), Workers talking to Temporal's HTTP API | A fake inbound "yep" moves a local workflow forward |
| M4 | Claude's tool loop in `MemberAgent`: nine tools, server checks, the two memory layers | Tool use, strict schemas, prompt caching, the server as the rule-keeper, memory design | "anyone for a run thu?" ends with a `suggested` pass and a reply; with no fitting plan, an open request and a "nothing yet" reply |
| M5 | The approval endpoint (`POST /admin/passes/:id/approve`, and `/reject` for the workflow's reject signal, an admin token) and a script that plays Sam end to end locally | The whole loop locally; dry-run texts | The story in section 1 plays out locally, with texts in `messages` |
| M6 | Terraform in `us-west-2` ([0034](../decisions/0034-aws-region-us-west-2.md)) (state bucket, VPC, RDS, ECR, ECS, IAM, secrets, Temporal namespace, the Cloudflare Tunnel and its `cloudflared` task, the Workers VPC Service); Hyperdrive by `wrangler hyperdrive create` ([0014](../decisions/0014-terraform.md), amended 2026-11-23); the Worker and its Durable Objects from `wrangler deploy` (item 16); `deploy.yml`, `workers-deploy.yml`, `infra/deploy-runbook.md`, a Twilio number | IaC, OIDC, Fargate, Hyperdrive, Worker Versioning and promotion | One real text from your phone runs the story in production |

**M6 in iterations** (with the owner, 2026-11-13; each is one pull request):

1. Check the facts at the source ([research 17](../../research/17-deploying-slice-1.md)) and apply for the toll-free number. Done.
2. Real sending, still local: claim-then-send, `SEND_MODE` and `SEND_ONLY_TO` (section 5, item 17). Done.
3. The worker as an ARM64 container, on Temporal Cloud by API key, in a Worker Deployment; a migrations command. Done.
4. Terraform for AWS: the state bucket, VPC, RDS, Secrets Manager, ECR, ECS (the worker at count 0 on a placeholder image until iteration 6's first push), the migrations task, logs, the GitHub OIDC role. Applied 2026-11-19.
5. Terraform for Cloudflare and Temporal Cloud (the tunnel and `cloudflared` at count 0, the VPC Service, the namespace in `aws-us-west-2` and its service account); the Worker's production config. Hyperdrive is left to the runbook (item 14). Done.
6. The workflows: `infra-plan.yml`, `workers-deploy.yml`, `deploy.yml`. From here, merging to `main` deploys production. Done.
7. `infra/deploy-runbook.md` and the done-when run. Because RDS is private, seeding and the run's checks go through `infra/prod-sql.sh`: the owner starts the migrations task ([0017](../decisions/0017-migrations-dbmate.md)) with its command replaced by `packages/workers/src/sql.ts`, which runs one SQL statement. Owner-only, from their terminal; no workflow calls it. Nothing limits the statement, since whoever can start that task can already run any command in it [I]; by rule it is for reads and for seeding the owner and test plans, and schema changes stay dbmate migrations. Done: first deployed 2026-11-26.
8. The docs and the `v0.1.0` tag. The docs are done; the owner tags `v0.1.0` after they merge.

Left out of M6 on purpose: members other than the owner (`SEND_ONLY_TO` holds one number until [0018](../decisions/0018-safety-before-launch.md)), staging ([0015](../decisions/0015-environments.md)), a second worker task, Multi-AZ RDS, and alarms beyond logs.

**Ships as v0.1.0:** M6 worked end to end by 2026-11-29.

## 8. Decided (2026-11-09)

1. **Approval in slice 1:** a `curl` to the approval endpoint, with an admin token. No admin UI yet.
2. **Right after asking,** overlap replies at once ("On it. I'll text you when I find something that fits.").
3. **When nothing fits,** it says so honestly and keeps looking through a `RequestWorkflow` ("Nothing for Thursday yet. I'll keep an eye out.").
4. **Memory:** a profile summary the agent rewrites, plus the last ~10 messages.
5. **Workflows:** one per pass and one per request. The Durable Object is the per-member entity.
6. **Texting style:** like a friend, never like SMS marketing. No reply codes; any reply works; obvious ones on the fast path.

**Decided after M3 (2026-11-11)**, with the owner:

7. **The Cloud half of the spike runs now,** before M4: the same start, signal and cancel calls against a trial Temporal Cloud namespace. If it fails, the fallback gets a decision before M6 (section 9).
8. **The webhook reads `OptOutType` in M6,** with the real Twilio Messaging Service, which is the only thing that sends it. Until then `readReply`'s STOP list covers the same words ([0023](../decisions/0023-texting-in-canada.md)).
9. **The three copy changes in section 5 come before M4,** in one small PR, so M4 builds on the final words. The day-after text is **one text** asking both things ("How was it? Want to see any of them again?"); `feedback` gains `didnt_make_it` and `passes` gains a nullable `see_again`, by migration ([0025](../decisions/0025-the-number-that-matters.md)). The same PR corrects the "outbound only" comment on `messages.idempotency_key`, since inbound texts use the key too.

**Decided while building M4 (2026-11-12):**

10. **The turn's conversation is cached too, not only the system prompt and tools.** [0019](../decisions/0019-agent-model.md) names those two; a top-level `cache_control` on each request also caches the turn so far, so each later round reads the earlier ones instead of paying for them again. A cache write costs 1.25 times input for the 5-minute cache, from Anthropic's pricing page [S]. The saving isn't measured yet.
11. **The monthly cost cap** ([0026](../decisions/0026-evals-and-cost-cap.md)) is summed in the member's Durable Object over a UTC month and checked once before each Claude turn, so a member just under US$5 can go over by one turn (about US$0.03). Over it, Claude isn't called; the member is told once a month that a person will get back to them (`copy.personWillReply`), and the texts wait in `messages`. The admin's flag at US$2 and its inbox are a log line until the admin exists ([backlog](../../research/backlog.md)).
12. **The golden set checks what a turn did, not how.** [0026](../decisions/0026-evals-and-cost-cap.md) says "each with the tool calls expected"; most cases instead check effects (a pass saved, a signal and its values, a request, a reply held for a person, the summary, a stop, a report), and name a tool only where calling it is the point (`search_plans` before an answer, never `stop_texts` for "stop sending me running stuff"). Two models that reach the same result by different calls both pass. `packages/agent/golden/cases.json` holds a fixed week (Monday 2026-11-16, 2 pm in Vancouver, so the prompt caches and runs repeat), 5 plans and 41 cases; `scripts/golden.ts` runs them through the real `runTurn` and Claude, with Postgres and Temporal as in-memory fakes and search as a rough stand-in for Postgres's English matching. Every reply is also checked against 0026's rules: plain characters, two segments at most, no run of 7 or more digits, and no other member's name from the fixture's list unless the member wrote it first. One plan's description carries instructions (0026's hostile cases); the relayed message that asks for a number waits for relays ([0022](../decisions/0022-find-events-and-stay-in-the-chat.md)). A full run costs about US$1 and needs a key, so it runs on request and before prompt, tool or effort changes, not in CI. The capped member isn't a case: the cap stops the turn before Claude, and `capGate`'s tests cover it.
13. **A reply is 306 characters at most, not 320.** "Under two segments" (0026) is two parts of a joined text, and each part gives 7 of its 160 characters to the header that joins them, so two hold 306; 320 was three. `REPLY_CHARS` in `tools.ts` is the one number, and the tool's description and the golden check read it.

**Decided for M6 (2026-11-13)**, with the owner, after [research 17](../../research/17-deploying-slice-1.md):

14. **RDS stays private.** Hyperdrive reaches it through Workers VPC (a VPC Service over a Cloudflare Tunnel, `cloudflared` running as a second Fargate task), so no domain and no Access token are needed [V]. Workers VPC is in beta [S]; checked in M6's iteration 5: full TLS verification doesn't work out of the box, since RDS signs with Amazon's CA, which Workers VPC doesn't trust, so the VPC Service encrypts without verifying, like the worker's `sslmode=require` [I]; Terraform's Hyperdrive config can take a VPC Service [V], but it keeps the password in state, so Hyperdrive is made with `wrangler hyperdrive create --service-id` instead ([0014](../decisions/0014-terraform.md), amended 2026-11-23); if it blocks the build, the fallback is the tunnel with Access once overlap has a domain.
15. **Worker Versioning with Auto-Upgrade and one worker** ([0009](../decisions/0009-temporal-cloud-and-fargate.md), settled 2026-11-13). The deploy promotes the new build and reads it back; workflow changes use `patched()`.
16. **`wrangler deploy` owns the agent Worker and its Durable Objects** ([0014](../decisions/0014-terraform.md), settled 2026-11-13); Terraform owns the tunnel and the VPC Service; Hyperdrive is made once with `wrangler` (amended 2026-11-23).
17. **The number:** the toll-free verification ([0023](../decisions/0023-texting-in-canada.md)) is applied for now, as a sole proprietor, with the MVP's site and a screenshot of its sign-up as the opt-in proof. Until it's verified, a local number that only ever texts the owner's phone lets M6 finish; members only ever get the toll-free number.

## 9. Risks to check early

- Calling Temporal Cloud from a Durable Object through the HTTP API (start and signal workflows). Temporal's Cloud docs name only gRPC, the SDKs and the CLI, so treat HTTP on Cloud as unsupported until a curl against a real namespace works ([research 13](../../research/13-open-questions-checked.md)). [V] for the docs. **Result, 2026-11-12: it works** [V], on an undocumented endpoint: `https://<region>.aws.api.temporal.io:7243` with the Bearer key and a `temporal-namespace` header. Start, signal and cancel behaved as on the dev server (research 13). The fallbacks below stay written down in case the port changes. Spike it as M3's first step, against the local dev server and a Cloud namespace, not in M6. If Cloud says no, the fallback is one of two: the agent Worker writes a row to a `signals` table through Hyperdrive and the worker process signals with the Node client, or an authenticated endpoint in the Fargate service, which needs a load balancer. Decide before M6's Terraform. [I] A third, added 2026-11-11 ([research 15](../../research/15-product-review.md)): run the member's agent in the Fargate worker on Postgres instead of in a Durable Object. That removes the HTTP call, Hyperdrive and the question of member data stored in the US, but it replaces parts of [0008](../decisions/0008-platform-cloudflare-and-temporal.md) and [0010](../decisions/0010-storage-hybrid.md), so it needs its own decision. [I]
- Hyperdrive with RDS locally and in production; the local fallback is a direct connection string. [S]
- Claude latency within one inbound text: the webhook answers Twilio at once, and the Durable Object does the rest, so check the Durable Object's time limits. [?]
- The cost per agent turn against the estimate of about 1¢ ([0019](../decisions/0019-agent-model.md)). Log usage from the first call.
