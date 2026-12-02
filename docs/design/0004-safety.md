# 0004 design: safe before the first member

- **Status:** S0 to S4 are built and deployed (section 9). S5's runbook is written; the owner's done-when run with two phones (`infra/deploy-runbook.md`) and the `v0.2.0` tag are still to do.
- **Date:** 2026-11-29
- **Builds on:** Accepted decisions [0018](../decisions/0018-safety-before-launch.md) (18+, REPORT and BLOCK, public first meetings), [0024](../decisions/0024-introductions-both-say-yes.md) (both say yes, a report also blocks, categories, a person decides any penalty), [0020](../decisions/0020-reply-handling.md) (held replies and every report wait for a person), [0029](../decisions/0029-weekly-rhythm-and-plan-approval.md) (the instant "felt unsafe" reply), [0030](../decisions/0030-sensitive-words-and-hard-limits.md) (hard limits held by the server), [0023](../decisions/0023-texting-in-canada.md) (consent recorded at sign-up), [0016](../decisions/0016-packages-split.md) (`packages/web`), [0013](../decisions/0013-ci-cd-workflows.md), [0015](../decisions/0015-environments.md) and [0017](../decisions/0017-migrations-dbmate.md). The sign-up page follows [design 0003](0003-member-journey.md), round 2, whose look rests on [0027](../decisions/0027-visual-direction.md), accepted on 2026-11-30 (section 9).
- **Follows:** [design 0001](0001-ask-get-a-pass-go.md), shipped as v0.1.0. The order is the owner's, from 2026-11-11: slice 1, safety, then [design 0002](0002-find-coordinate-book.md).
- **Who builds it:** as in design 0001. One iteration is one pull request; the owner runs git, applies Terraform, sets secrets and runs anything that spends Claude money.
- **Labels:** **[V]** verified at the source, **[S]** secondhand, **[I]** our inference, **[?]** unverified.

## 1. The slice in one story

> Priya signs up on the web: what she's into, when she's free, "I'm 18 or older" and the consent to be texted, both ticked by her. overlap texts: *"Reply YES to confirm this is your number."* She does.
> Sam and Priya each ask about Thursday's run. Sam asks for someone to go with. The owner approves the introduction in the inbox.
> Each gets a pass with no name in it. Both say yes. Only now: *"You're in. Priya's going too. Meet at the Kits pool steps."*
> Afterwards Priya texts *"REPORT"*. overlap: *"What happened? 1 made me uncomfortable, 2 harassment, 3 didn't show, 4 felt unsafe, 5 something else."* She replies *"1"*, then says who.
> From that moment Sam and Priya are never offered the same plan again. Sam is told nothing. The report is at the top of the owner's inbox, and a person answers Priya.

The words above are drafts; the final ones are written in S1 and S4 and live in `packages/shared/src/copy.ts`.

What this slice adds to overlap: a second member, the first web pages, and the first time one member's action changes what another member is offered.

## 2. In and out of scope

| In | Out (later slices) |
| --- | --- |
| REPORT and BLOCK as fast-path words, with the category asked by text | The relayed thread, where REPORT removes someone at once ([design 0002](0002-find-coordinate-book.md), M4) |
| `blocks`, checked in SQL wherever a pass or an introduction is queued | Automatic penalties: a warning, a pause or a removal is a person's decision (0024) |
| A text to the owner's phone for "felt unsafe" | Alarms and on-call beyond that one text |
| `packages/web`: the owner's inbox, sign-up, and the terms, privacy and how-it-works pages | The landing page, the pass page, hosting (design 0003's other rounds) |
| Sign-up with the 18+ box, the consent wording and time, the number confirmed by YES | Real members: `SEND_ONLY_TO` still holds only the owner's numbers |
| Introductions to a plan: two passes, both say yes, names released then | One-to-one meetings at a café overlap picks; event import; booking |
| The "who I'll be paired with" limit, checked in SQL | The other hard limits (distance, drinks, cost): sign-up records them, [design 0002](0002-find-coordinate-book.md) reads them, since plans don't carry that data yet |
| | Deletion ([0021](../decisions/0021-member-deletion.md)), host checks, phone or ID verification |

## 3. The parts

```
member's phone ──SMS──▶ agent Worker ──▶ MemberAgent (fast path: STOP, felt unsafe, REPORT, BLOCK, YES)
                          ▲    │
   service binding, admin │    └──▶ Postgres (reports, blocks, intros, people) ◀── worker (IntroWorkflow)
        bearer token      │
owner's browser ──▶ packages/web (Next.js on Workers): inbox, sign-up, words pages
```

- **`packages/web` holds no behaviour.** Every page action calls the agent Worker's admin routes over a service binding. A pass approved on the page and by `curl` run the same code (`decide` in `packages/agent/src/inbound.ts`). This is rule 3 of `CLAUDE.md`, carried to the new stack.
- **The fast path grows.** REPORT and BLOCK never reach Claude and work when Claude is down (0018). The conversation's state is a row in Postgres, read in `runTurn` before the model step.
- **Every check that protects a member is SQL or a server rule,** never only the prompt ([0007](../decisions/0007-agent-claude-with-tools.md)).

## 4. Data (migrations, each working with the running code)

| Table | Change | Why |
| --- | --- | --- |
| `reports` | `kind` becomes the category: `uncomfortable`, `harassment`, `no_show`, `felt_unsafe`, `other`, `block`. The column keeps its name, so the running code's insert still works while the migration is ahead of the deploy ([0017](../decisions/0017-migrations-dbmate.md)). One open conversation per member, by a unique index. New: `step` (which question is open, null when done), `plan_id`, `about_person_id` (null until known), `details_sid` (the text that says who), `last_sid` (the last text the conversation applied, written with the step, so a retried turn applies no text twice), `asked_at` (when the open question was asked; it lapses an hour later) | 0024, rule 3. The member's words stay in `messages`, found by sid, as today |
| `blocks` | New. Two people stored in a fixed order so a pair has one row, the report it came from, when. Kept when a report is handled | 0018; "a report also blocks" (0024). One row covers both directions: neither is offered the other |
| `people` | `status` gains `pending`. New: the consent wording and its time, the 18+ confirmation time, when they're free, whether they want people as well as plans, the limits | 0018, 0023, 0030; design 0003, round 2 |
| `intros` | New. The two members, the plan, each one's yes, status. Their passes to the plan stay in `passes`, found by member and plan (settled in S4.1) | 0024, rule 1 |

One SQL function answers "may this person be offered this plan?" (no one across a block from them holds an open or accepted pass to it). The agent's `searchPlans` and the worker's `queuePassForRequest` both call it, which also retires the duplicated match that `db.ts` flags.

## 5. REPORT and BLOCK by text

| The member texts | overlap does | Replies |
| --- | --- | --- |
| `REPORT` | Opens a report at step "category" | The five categories, numbered |
| `1` to `5` | Saves the category. 4 is "felt unsafe": the fixed reply with the emergency number (0029) and the owner's alert | "Which plan was it, and who? A name or what they looked like is fine." |
| Anything else while "category" is open | Taken as their own account: filed as `other` with this text as the details, and the conversation ends. No question is asked twice (changed in S1.2: asking again needed a counter, and most people answer "what happened?" in words) | The thanks |
| Their answer to "who" | Saves the text's sid and closes the conversation. If overlap introduced them to exactly the people named below, see "Who it is about" | "Thanks. A person at overlap will read this and text you back." |
| `BLOCK` | Opens a report with category `block` at step "who" | The "who" question |
| `REPORT` or `BLOCK` again while a question is open | Opens a new report; the older one is closed as it stands and still reaches the inbox | The new report's first question |
| Nothing for an hour after a question | The question lapses: their next text is an ordinary one, and the report stays for a person as it stands | Nothing |
| `STOP` or "I feel unsafe" at any point | They win, as today. An open report is closed as it stands and still reaches the inbox | As today |

**Who it is about.** Members don't learn each other's names from overlap except through an introduction, so most reports can't name someone the server can look up.

- **Someone overlap introduced them to:** the "who" question lists those first names with the plan's place and time, never its title ("1 Sam (Kits Beach, Thu 6pm)"). Sending the number blocks at once, before anyone reviews it (0024, rule 2); the report still waits in the inbox, marked as resolved. Anything else is their own description, as before. Built in S4.4: the list is the three newest introductions from the 30 days before the report was opened, so a number means the same person when the answer arrives.
- **Anyone else:** the owner reads the report, picks the person from that plan's attendees, and the block starts then. This is the amendment to 0024 of 2026-11-29.

**A report protects at once and punishes nothing** (0024, rule 4). The reported person is told nothing and keeps getting passes. The inbox shows the reporter's own count of reports next to the reports against the other person.

**"Felt unsafe"** keeps its own word list (`feelsUnsafe`) and the model's `report_unsafe` tool. New here: it texts the owner's phone, "overlap: a member says they feel unsafe. A report is waiting for you." Never the member's words, their name or their number. One text per report, keyed like every other send, and sent after the member's own reply. The number is `OWNER_ALERT_TO`, a secret of the agent Worker only: the Fargate worker never takes a report, so it has no such key. Unset, the report is only logged.

## 6. The owner's inbox

One page, newest first within each group, in this order:

1. **Reports,** "felt unsafe" on top. Each opens to the member's texts around it, the plan, that plan's attendees by first name, and both counts. Actions: say who it was about (records the block), mark handled.
2. **Block requests,** the same page with one action.
3. **Introductions** waiting for approval (S4).
4. **Held replies** (0020): the agent's draft with the texts it answers. Send or discard.
5. **Suggested passes:** approve or reject, as the endpoint does today.

The page is drawn from the agent Worker's admin routes, all behind the bearer token (`packages/agent/src/admin.ts`, built in S2.2):

| Route | What it does |
| --- | --- |
| `GET /admin/inbox` | Open reports ("felt unsafe" first), introductions waiting for approval, held replies, suggested passes |
| `GET /admin/reports/:id` | The report; the member's texts from a day either side; how many reports they have made; the plans they said yes to in the last 30 days, each with who else said yes and the reports already about each of them |
| `POST /admin/reports/:id/resolve` | Body `{ aboutPersonId, planId? }`: records who it was about and the block between the two. Safe to repeat with the same person; refused once the report is handled or is already about someone else |
| `POST /admin/reports/:id/handled` | A person has followed up |
| `POST /admin/replies/:id/send`, `/discard` | Sends a held reply as the member's reply, once, or throws it away. Send is refused for a member who has stopped since, and outside 9 am to 9 pm where they are (rule 7); the reply stays in the inbox |
| `POST /admin/passes/:id/approve`, `/reject` | As in design 0001 |
| `POST /admin/intros/:id/approve`, `/reject` | The same for an introduction (S4.4). The approval is recorded as a time (`intros.approved_at`), because the workflow only sets `offered` when the two texts go at the next texting hour; a second decision is refused |

The member names the plan in words, so the report's own `plan_id` is empty until the owner picks one of those plans when resolving.

Login is the admin token once, then a signed cookie; every server action checks it itself (rule 5). What a person does after reading a report (a note, a warning, a pause, a removal, and the appeal) is written in `infra/deploy-runbook.md` as steps, not code (0024).

## 7. Sign-up

Design 0003, round 2, as settled on 2026-11-11: five questions, two boxes that the member ticks, and the number confirmed by replying YES.

- **Four questions for now, not five.** The limits on distance, drinks and cost (design 0003's question 4) are left off the form until plans have fields to check them against; the owner chose this on 2026-11-30. The pairing limit stays, asked only when pairing is on (0030). The columns exist (S3.1).
- **A row is saved only with both boxes ticked,** holding the exact consent wording shown and the time (0023), and the 18+ time (0018).
- **The member starts `pending`.** One text asks for YES. A pending member's YES makes them `active`; anything else stays pending and never reaches Claude. Pending members get no passes.
- **The confirmation text goes at any hour.** It is the one text outside 9 am to 9 pm (rule 7): it answers something the person did seconds ago and they are waiting for it. A wrong or misused number can therefore get one text at night; Turnstile and the one-a-day limit bound that. The owner chose this on 2026-11-30.
- **Signing up again while pending keeps the latest answers,** and records the consent again. Keeping the first would stop the number's owner correcting an entry someone else made; the text names whoever a YES will activate. The owner chose this on 2026-11-30.
- **This form makes overlap text a stranger,** so it has Turnstile and sends at most one confirmation text per number per day.
- **The words pages:** terms with the 18+ line and overlap's mailing address, privacy, and how REPORT and BLOCK work (0018).

`SEND_ONLY_TO` still decides who is actually texted, so until launch the form only works for the owner's numbers.

## 8. Introductions, and the public-place rule

An introduction is between two members who each hold a pass to the same plan, and it waits for a yes from each (0024, rule 1). The asker needs a pass too: one they were sent or said yes to (settled in S4.1).

- **The public-place rule is the shape of the tool,** not a sentence in the prompt. `propose_intro` takes a `plan_id` and nothing else (settled in S4.3: the server picks the other member, so the model never learns who it is). The plan must be live. There is no field for a place, a time, an address or a person, so the only place an introduction can name is a plan a person already approved.
- **`find_company`** lists the member's coming plans and, for each, whether someone may be introduced there, never who (settled in S4.3). Who may be introduced: no block or report either way, each inside the other's "who I'll be paired with" limit, not stopped or pending, under the weekly limit. One SQL query; the same rules as pure functions in `packages/shared/src/rules.ts` for the workflow.
- **`IntroWorkflow`:** waits for the owner's approval; sends each their own pass with no name in it; releases first name and meeting point only when both said yes; a no ends quietly for both and is never reported to the other; a block arriving while it waits cancels it.

- **Their answers (S4.4):** a bare yes or no answers an introduction when it is the member's only open question; in other words, or beside an open pass offer, the model's `answer_intro` tool does it. Either way the workflow is signalled first. A yes gets one fixed line at once ("Got it. I'll text you as soon as I know."), because the workflow says nothing until both have answered; a no gets the workflow's own words. The answer is then saved on the row, which closes the question for that member only.

This is the introduction half of design 0002's M3, moved here because 0018's third item is a rule on `propose_intro` and can't ship without the tool.

## 9. Milestones

One iteration is one pull request. From S1 on, every merge that isn't docs-only deploys production.

| Step | Build | Iterations | Done when |
| --- | --- | --- | --- |
| S0 | This document; the 0024 amendment | 1 | The owner accepts it |
| S1 | REPORT and BLOCK by text | 5: the migration; the words and steps as pure functions; the fast path; blocks in SQL; the owner's alert | Locally, REPORT, "2" and a description leave one report with a category, and "I feel unsafe" gives the fixed reply, a report and one alert row |
| S2 | The web app and the inbox | 5: a research note (Next.js and OpenNext on Workers, service bindings, previews, Turnstile); the agent's admin routes; the `packages/web` scaffold with CI and a `deploy.yml` job; login and the list; the actions | In production, a REPORT from the owner's phone shows in the inbox, is resolved there, and the next search skips that plan |
| S3 | Sign-up | 4: the migration; the page and its action; the YES confirmation; the words pages | The owner signs up a second number on the production page, confirms by YES, and the row holds the wording, both times and `active` |
| S4 | Introductions | 5: the migration and rules; `IntroWorkflow`; `find_company` and `propose_intro` with golden cases; inbox approval and the instant block; `pnpm story` with two members | `pnpm story` plays section 1 locally, and no text carries an address |
| S5 | Production, the docs, the tag | 1, then the owner's run | Section 1 from the owner's two phones |

**Needed from the owner, and when:**

| What | Before |
| --- | --- |
| The look ([0027](../decisions/0027-visual-direction.md)): accepted on 2026-11-30, so the sign-up page is built in it | S3 |
| overlap's mailing address ([0023](../decisions/0023-texting-in-canada.md)) | S3 ships |
| A second phone number for the run, added to `SEND_ONLY_TO` | S3's done when |

**Settled while building.** Each is written where it applies above; together, what changed from the plan:

- **S1:** an open question lapses after an hour, so a text sent the next day goes to the agent (section 11). A retried turn applies no text twice (`reports.last_sid`).
- **S2:** the web Worker reaches the agent only over a service binding, with the same admin token as its one secret; the inbox's buttons are Server Actions (section 11).
- **S3:** four questions, not five; the confirmation text goes at any hour; signing up again while pending keeps the latest answers (section 7).
- **S4.1:** the asker needs a pass to the plan too, and the two passes stay in `passes` (sections 4 and 8).
- **S4.3:** `propose_intro` takes only a plan and the server picks who, so the model never learns a member's name; `find_company` says whether, never who (section 8).
- **S4.4:** an approval is a time (`intros.approved_at`), not a status (section 6). A yes gets one fixed line at once (section 8). The "who" question lists at most three members overlap introduced them to in the last 30 days, by first name with the plan's place and time; a number from it blocks at once, and anything else is their own description for a person to read (section 5).
- **S4.5:** `pnpm story` seeds the second member with her pass; her sign-up and her own ask aren't played. No table holds a home address, so "no text carries an address" is held by the shape of `propose_intro`; the story checks instead that a first name appears only in the two "introduced" texts.

**Still needed before the first real member,** and not part of this slice: a hand-written text from the owner, a `removed` status, member deletion ([0021](../decisions/0021-member-deletion.md)), overlap's mailing address, and the lawyer's reads (section 11). The runbook's "After a report" lists them.

**Ships as v0.2.0** once S1 to S5 work end to end: the owner's run in `infra/deploy-runbook.md`, "The done-when run (design 0004, S5)".

## 10. Decided (2026-11-29)

With the owner, before this document was written:

1. **Everything in 0018 is in this slice,** including sign-up and the rule on `propose_intro`.
2. **The owner resolves who a report is about** when overlap never introduced the two; the block starts then. Where overlap did introduce them, it starts at once ([0024](../decisions/0024-introductions-both-say-yes.md), amended).
3. **The inbox is a web page,** in `packages/web` ([0016](../decisions/0016-packages-split.md)), not a script.
4. **"Felt unsafe" texts the owner's phone.** Email waits for a domain.

## 11. Risks to check early

- **Next.js on Workers.** Checked at the source in [research 18](../../research/18-web-on-workers.md). A Server Action on OpenNext calling the agent over the service binding worked in S2.3's scaffold, under `opennextjs-cloudflare preview` [V, 2026-11-30], so the inbox's buttons are Server Actions. Cloudflare now recommends vinext (beta); the owner kept OpenNext on 2026-11-29.
- **A wrong block is quiet.** If the owner picks the wrong attendee, two people who did nothing stop being offered the same plans, and nobody is told. The inbox shows who was picked, and undoing it is a runbook step. [I]
- **A fast-path conversation can swallow a text.** While a question is open, a member's unrelated text is read as the answer and filed with the report, and they get the thanks, not a reply to what they asked. It can happen once per report, since every answer ends or advances the conversation. S1.3 lets an unanswered question lapse after an hour, so a text sent the next day goes to the agent. [I]
- **The alert depends on Twilio.** If Twilio is down, the report is still saved and on top of the inbox; the same-day promise then rests on the owner opening it. [I]
- **The lawyer's reads stay open:** the consent wording, the "felt unsafe" reply, and member data in the US (the index's "Open"). Before the first member, not before this build.
