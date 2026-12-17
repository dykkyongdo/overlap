# 0006 design: overlap runs the plan, and a member greets

- **Status:** Proposed build plan. Nothing here is built.
- **Date:** 2026-12-07
- **Builds on:** Accepted decisions [0037](../decisions/0037-hosting-overlap-runs-the-plan.md) (all seven items), [0029](../decisions/0029-weekly-rhythm-and-plan-approval.md) (a person approves every unasked pass; Tuesdays), [0031](../decisions/0031-pass-rules-tap-ignored-counts-english.md) (a count at 3 or more; "can't make it" is owed), [0035](../decisions/0035-an-ai-social-agent-asking-first.md) (the forwarded link), [0036](../decisions/0036-approve-a-source-for-asked-answers.md) (an approved plan answers at once), [0030](../decisions/0030-sensitive-words-and-hard-limits.md), [0018](../decisions/0018-safety-before-launch.md) and [0024](../decisions/0024-introductions-both-say-yes.md) (blocks; first names only), [0026](../decisions/0026-evals-and-cost-cap.md), [0017](../decisions/0017-migrations-dbmate.md), [0009](../decisions/0009-temporal-cloud-and-fargate.md).
- **Follows:** [design 0005](0005-finding.md), shipped as v0.3.0. It is round 6 of [design 0003](0003-member-journey.md).
- **Evidence:** [research 19](../../research/19-meta-irl-and-hosting-models.md).
- **Who builds it:** as in designs 0001, 0004 and 0005. One iteration is one pull request; the owner runs git, applies Terraform, sets secrets and runs anything that spends Claude money.
- **Labels:** **[V]** verified at the source, **[S]** secondhand, **[I]** our inference, **[?]** unverified.

## 1. The slice in one story

> The owner adds a series in the inbox: *Thursday run + coffee, 6:30pm, Kits Beach, meet at the pool steps, 8 people.* Each night's import makes the next session, up to a week ahead.
> Tuesday morning the inbox lists the members the session fits, with Sam and Ana first: they came last week and said it went well. The owner approves six. That evening each gets a pass: *"…People from last time are invited."* Five say yes.
> Wednesday at 10am Sam gets: *"Would you get to the run 10 minutes early tomorrow and say hi as people arrive? I'll tell you who's coming. YES or NO"*. Sam: *"yes"*. *"Thanks, Sam. Coming so far: Ana, Bo, Cy, Di."*
> Thursday at 9am all five get *"Still in for the run today at 6:30pm? YES or NO"*. Di: *"can't make it"*. At noon Sam gets *"4 still in: Ana, Bo, Cy. Meet at the pool steps."*
> Saturday, Ana texts: *"I want to host a hike sunday morning"*. overlap asks where and when, reads it back, and Ana says yes. The owner approves it in the inbox; Ana gets her link to share, and is asked to greet the day before.
> A run club organiser fills in the form at overlap…/host. The owner approves it; members it fits get passes, and the organiser gets the link.

The words are drafts; the texts are settled in H2 to H5.

## 2. In and out of scope

| In | Out (later) |
| --- | --- |
| Series: overlap's weekly plans, entered once in the inbox; the import makes each session | Venues paying for the people overlap brings (backlog, Pricing) |
| A greeter asked each time; first names of who is coming | Host checks for outside organisers ([index](../decisions/README.md#open)): until then each of their plans is a group plan in a public place, approved by a person |
| "Still in?" the morning of; called off under 3 | Organiser accounts, dashboards or logins (0037, item 6) |
| "Can't make it" on any pass (0031) | Tuesday matching for plans overlap doesn't run (0029's workflow for every plan) |
| Tuesday matching for hosted plans, approved in the inbox; last time's people first | Paying hosts, or hosts paying (0037, item 7) |
| A member starts a plan by text; a person approves it | A member's plan in a home or anywhere not public |
| Outside organisers on a public form; a person approves it | The relayed thread and booking ([design 0002](0002-find-coordinate-book.md)) |
| A link to share for every hosted plan | Real members: `SEND_ONLY_TO` still holds only the owner's numbers |

## 3. The parts

```mermaid
flowchart LR
  inbox["Inbox (packages/web)<br/>series, plans to approve, suggestions"]
  form["/host form<br/>outside organisers"]
  imp["ImportWorkflow<br/>daily: next sessions"]
  match["MatchWorkflow<br/>Tuesdays: suggestions"]
  sess["SessionWorkflow<br/>greeter, still in?, call"]
  pass["PassWorkflow<br/>+ can't make it"]
  mdo["Member agent<br/>host by text, answers"]
  pg[("Postgres")]
  inbox --> pg
  form --> pg
  imp --> pg
  match --> pg
  mdo --> pg
  sess -->|texts| pg
  sess -. cancelled plan ends .-> pass
```

Three rules shape the build:

1. **A hosted plan is a plan.** It is found, offered, accepted, reminded and followed up by the code that runs today. Hosting adds one workflow per session for what only a hosted plan has: the greeter, "still in?" and the call.
2. **First names go only to the greeter and only about the same session** (0037, item 2; rule 1). Nobody else learns who is going; a pass may say "people from last time are invited", never who said yes.
3. **Nothing new goes out unasked without a person.** Suggestions wait in the inbox (rule 2). The greeter ask, "still in?", the headcount and "it's off" are about a plan the member said yes to, so they go without one.

## 4. Data (migrations, each working with the running code)

- **`series`** (new): title, description, tags, city and time zone, venue, meeting point, weekday, local start time, length, group size, status (`active`, `paused`, `ended`), created by whom.
- **`plans`** gains:
  - `series_id`, unique with `starts_at`, so a session is made once;
  - `hosted`: overlap runs it (series sessions, member plans). Only these get the greeter, "still in?" and the call;
  - `host_id`: the member who started it, asked first to greet;
  - `organiser_name` and `organiser_contact`, from the form; never shown to a member;
  - `share_token`, as passes have, for the host's and organiser's link;
  - status `proposed`: waiting for a person, never found or offered.
- **`passes`** gains `greeter` (`asked`, `yes`, `no`) and when it was asked, `still_in` (true, false or unanswered) and when it was asked, and status `cant_make_it`.
- **`capacity`** (already on plans) is enforced: `plans_for` hides a plan whose accepted passes reach it, and a yes after it fills gets "it's full" instead of "You're in".

## 5. Series and sessions (H1)

- **The owner adds a series** in the inbox's new Series page, and can pause or end one. A paused series makes no new sessions; the ones already made go ahead.
- **The import makes the sessions.** As a last step before standing asks, each active series gets its next session, up to a week ahead (the first after now, so a series added on a Monday has its Thursday that week), if it hasn't one to come: approved (it's overlap's own), hosted, and offerable at once. The local time is kept across a clock change. Made in the import, so no new Schedule.
- **Each session starts a `SessionWorkflow`** (id `session-<planId>`), which sleeps until the day before.

## 6. Greeter, "still in?" and the call (H2)

- **The greeter** (0037, item 2). At 10am the day before, the first member with a yes is asked: the member host if there is one, then anyone who greeted this series before, then the earliest yes. No answer in 2 hours, or a no, asks the next, until 6pm. A yes gets the first names of everyone with a yes; nobody saying yes changes nothing.
- **"Still in?"** At 9am on the day, everyone with a yes. A no is "can't make it".
- **The call.** At noon on the day: fewer than 3 still in (a yes, or no answer yet) and the plan is called off. Everyone with a yes gets "it's off" with one offerable plan in the next 7 days that `plans_for` finds for the session's words, or an invitation to text what they feel like. Otherwise the greeter gets the count and the first names of those still in.
- **A session starting before 3pm** has "still in?" at 6pm and the call at 8:30pm the day before, so each is inside texting hours with time to answer (the owner's choice, 2026-12-17). The greeter's hours end at 6pm, as an ask must start before it, so the two never land together. The hours are `SESSION` in `packages/shared/src/rules.ts`.
- **Calling off** sets the plan `cancelled`, which already ends each pass's reminder and follow-up quietly.
- **"Can't make it"** works on any accepted pass, hosted or not: a tool, `cant_make_it`, and a signal that ends the pass's workflow before its reminder. A greeter who can't make it means the next member is asked, if it is still before 6pm the day before.
- **Answers.** A lone "yes" or "no" answers the greeter ask or "still in?" on the fast path when it is the only open question, as offers and introductions are answered today ([design 0004](0004-safety.md)). Otherwise the model answers with two tools, `answer_greeter` and `answer_still_in`.

## 7. Reaching members (H3)

- **`MatchWorkflow`**, Tuesdays at 9am on a Schedule the worker makes. For each hosted session in the next 8 days that isn't full, it writes suggested passes for members it fits: `plans_for` with the member's own words from sign-up (`people.about`), so blocks, limits and plans they've had are left out. The reason is their own words (`You said …`), checked for sensitive words (0030).
- **Last time's people first.** Members who came to the series' last session and answered "loved" or "fine" are suggested for the next one whatever their words, and listed first. A report the owner resolved is a block, so `plans_for` already leaves them out of a session with the other person (0024).
- **The inbox** groups suggestions by session, marks "came last time", and has "approve all" beside each session. Approved passes go out within texting hours; the weekly limit (2) still applies. `// ponytail: sent on approval, not held to 6pm.`
- **The pass text** for a session that had one before adds "People from last time are invited." (rule 1, decision 0037).

## 8. A member starts a plan (H4)

- The agent gets `propose_plan(title, starts_at, venue, meet_point, size?)`. It asks only for what is missing, then the server reads the plan back in words from `copy.ts`; a yes calls `confirm_plan`, which writes it `proposed`, hosted, with the member as host. The server refuses a plan with no public place, one in the past, or one more than 30 days out.
- **The inbox's "Plans to approve"** lists proposed plans from members and the form. Approving makes it live, gives the host an accepted pass (so they get the reminder, the follow-up and the link to share), and starts its `SessionWorkflow`. Rejecting tells the member it can't go ahead, with no reason. `// ponytail: the owner edits the plan in SQL before approving if it needs a change.`
- Group plans in public places only during the pilot (0037, item 5); the agent says so if asked for anything else.

## 9. Outside organisers and promotion (H5)

- **`/host`**, a public page on the web Worker with Turnstile, as sign-up has: the plan's fields, the organiser's name and an email or phone for the owner. It writes a `proposed` plan, not hosted (overlap doesn't run it), with no member host.
- **The listing.** The member's path is written with the agent (section 8). The form's fields are the listing; the owner reads and approves it. `// ponytail: no Claude call on the form; the owner tidies it.`
- **Promotion** (0037, item 6) is the one way overlap promotes anything: an approved organiser plan answers questions and standing asks at once, and the owner can suggest it to members by hand from the inbox. Tuesday matching stays for hosted plans.
- **The link to share.** Every approved plan from a host or organiser has a `share_token`; `/p/<token>` serves it as it serves a pass's, with the plan's facts only. The host gets it by text; the owner copies the organiser's from the inbox and sends it. overlap texts no organiser.
- **The terms** say what the form keeps and that a person reads it.

## 10. Milestones

One iteration is one pull request. 22 iterations after this document.

### H1. Series and sessions

| # | Build | Check |
| --- | --- | --- |
| 1.1 | Migration: `series`, and `plans.series_id` and `hosted` | up, rollback, up; existing tests pass |
| 1.2 | The next session's time as a pure rule, across a clock change; the import's step that makes sessions | Rule tests in March and November; a second import makes no second session |
| 1.3 | Admin routes: series (list, add, pause, end) | No token is refused; a paused series makes nothing |
| 1.4 | The inbox's Series page | Locally a series is added and its session appears after an import |

**Done when:** in production, a series makes its session, and "anything thursday?" offers it at once.

### H2. Greeter, "still in?" and the call

| # | Build | Check |
| --- | --- | --- |
| 2.1 | Migration: the `passes` columns and `cant_make_it`; the greeter order and the call time as pure rules | Rule tests |
| 2.2 | "Can't make it": the tool, the signal, `PassWorkflow` behind `patched` | Time-skipping: no reminder after it; a running pass replays |
| 2.3 | `SessionWorkflow`: the greeter asks and the first names | Time-skipping: no answer moves on after 2 hours; nobody by 6pm changes nothing |
| 2.4 | "Still in?", the headcount and the call; "it's off" with another plan | Two still in calls it off, and the passes end quietly; three goes ahead |
| 2.5 | The answers: fast path and the two tools; the texts in `copy.ts` | A lone yes with two open questions goes to the model; first names reach only the greeter |
| 2.6 | Golden cases: a greeter's yes, "still in?" no, "can't make it" said in other words | The owner runs the set (about US$1) |

**Done when:** from the owner's two phones, a session asks one to greet, asks both "still in?", and is called off when one says no.

### H3. Reaching members

| # | Build | Check |
| --- | --- | --- |
| 3.1 | Capacity: `plans_for` hides a full plan; a yes after it fills gets "it's full" | Tests on Postgres: the 9th yes for 8 places |
| 3.2 | `MatchWorkflow` and its Schedule; last time's people first | Time-skipping and SQL tests: a blocked member is left out; "came last time" is listed first |
| 3.3 | The inbox's suggestions by session, with "approve all" | Locally: six approved, six passes go out |
| 3.4 | "People from last time are invited." on a next session's pass | A unit test; the text names nobody |

**Done when:** a Tuesday's suggestions are approved in production and the passes reach the owner's phones.

### H4. A member starts a plan

| # | Build | Check |
| --- | --- | --- |
| 4.1 | Migration: `host_id`, status `proposed`; `plans_for` never finds a proposed plan | Tests |
| 4.2 | `propose_plan` and `confirm_plan`, the read-back text | Unit tests: no place refused; a retried confirm writes once |
| 4.3 | "Plans to approve" in the inbox: approve and reject | Approving gives the host an accepted pass and starts the session |
| 4.4 | Golden cases: hosting by text with a missing time, a plan at someone's home refused | The owner runs the set |

### H5. Outside organisers and promotion

| # | Build | Check |
| --- | --- | --- |
| 5.1 | Migration: `organiser_name`, `organiser_contact`, `plans.share_token`; `/p/<token>` serves a plan's token | Tests: no names, no count, "over" after the plan |
| 5.2 | `/host`, with Turnstile, writing a proposed plan | An action without Turnstile is refused; locally the plan appears to approve |
| 5.3 | The host's link by text; the organiser's link in the inbox; suggesting an organiser plan by hand | Locally |
| 5.4 | The terms: the form | Read by the owner |

### H6. Production, the docs and the tag

| # | Build | Check |
| --- | --- | --- |
| 6.1 | `pnpm story` grows a session: a greeter, "still in?", a call; the runbook's done-when run; this document's "Settled while building"; architecture; `CLAUDE.md` | `/drift-check` |

**The done-when run,** from the owner's two phones: add a series; approve Tuesday's suggestions; greet, answer "still in?", see a session called off; start a plan by text and approve it; send in the form and approve it; open the shared link.

**The three numbers** (0037), from the first session, as `infra/prod-sql.sh` counts with no names or bodies: how often a member agrees to greet, the share of yeses who come, and 0025's number.

**Ships as v0.4.0** once H1 to H6 work end to end.

**What it costs.** Nothing new each month: two short workflows a week per session and one on Tuesdays, on the worker already running. [I] The owner's runs: the golden set about US$1 a time (twice, H2 and H4), `pnpm story` a few cents.

## 11. Decided (2026-12-07)

With the owner, before this document was written:

1. **All of 0037 in one slice:** overlap's plans, the greeter, "still in?", the same people again, member-started plans and outside organisers.
2. **A series in the inbox,** entered once; the import makes each session.
3. **Tuesday matching for hosted plans only,** as suggestions a person approves, last time's people first.
4. **The times:** the greeter ask at 10am the day before, the next member after 2 hours, until 6pm; "still in?" at 9am on the day and the call at noon; for a session starting before 3pm, both the day before, at 6pm and 8:30pm (changed 2026-12-17, from the call 3 hours before an earlier start, which could fall before 9am).

Chosen in this document, and the owner's to change before H2:

- **No answer to "still in?" counts as in** for the call, since they said yes once; the greeter hears the count of those still in.
- **Outside organisers use the form,** not texts. Texting overlap is for members; an organiser who is also a member can host by text.
- **The form's fields are the listing.** The agent's help writing a listing is the member's path; the owner tidies a form's plan.
- **Matching uses the member's sign-up words,** as `plans_for` matches today, not a model. Measured in the first sessions before anything is changed.
- **Capacity is enforced** for every plan that has one, not only hosted ones.
- **The greeter order:** the member host, then someone who greeted this series before, then the earliest yes.

## 12. Risks to check early

- **Too few members for 3.** With the owner's phones only, every session is called off unless the test uses three. The story and the done-when run use three numbers. [I]
- **A greeter learns first names of strangers.** That is 0037's choice, inside 0018 since every greeter is a member. A block between the greeter and another member already hides the session from one of them.
- **Two open questions at once.** A member with a pass offer and "still in?" open sends "yes": the model reads it, as an ambiguous yes does today.
- **A series nobody comes to** keeps making sessions. The owner pauses it; the inbox shows each session's yeses.
- **Word matching is thin** for sign-up words (design 0005, section 11). With last time's people first, a series can grow from its first members while it is improved.
- **The form is public.** Turnstile and a person's approval are its only controls; nothing from it reaches a member before the owner approves it.
