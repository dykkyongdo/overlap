# overlap: technical design doc

Nov 5, 2026 · Kolya

> Copied from the shared Claude doc. In the repo this file is the reference: update it when the design changes.

overlap is a texting agent: you sign up once and say what you're into in your own words, and it finds plans and groups in your city that fit you. When a plan genuinely fits, you get a text with a pass that says why; you reply IN or tap I'm in, and if you're new you can walk in with someone else who's new. The day after, it asks how it went, and every answer shapes the next match.

The MVP is built and deployed as one Next.js app on Vercel, but it isn't connected to a production database or a texting number yet, and it has no users. This doc covers how it works today, the decisions behind it, what breaks first as it grows, and how agent-started groups and agent-to-agent would fit on top.

## Goals and non-goals

Goals:

- A member describes themselves once, then hears from overlap only when a plan genuinely fits, at most 2 passes in any 7 days.
- Every pass says in one sentence why it fits, using only the member's own words and facts about the plan.
- Saying yes is one reply or one tap: no app, no account, and newcomers can ask to walk in with someone else who's new.
- One number decides whether it works: the share of people who go to a second plan after their first.
- Fit, not facts: no browsable profiles, and no member's number is ever shown to another member or a host.
- A person approves every pass during the pilot.

Non-goals for now:

- A feed, profiles, likes, followers or chat between members.
- A native app.
- Payments.
- Fully automatic sending.
- Texting US numbers, and tools for running more than one city.

## Architecture

```mermaid
flowchart LR
  member["Member<br/>texts and pass page"]
  twilio["Twilio<br/>sends and receives SMS"]
  you["You (admin)"]
  cron["Vercel Cron<br/>daily at 17:00 UTC"]
  subgraph app["overlap app (Next.js on Vercel)"]
    pub["Public pages<br/>sign-up, host form, pass pages"]
    hook["Texting webhook<br/>/api/twilio/inbound"]
    admin["Admin<br/>find people, approve, inbox"]
    job["Daily job<br/>reminders, follow-ups, clean-up"]
  end
  db[("Postgres (Neon)<br/>people, plans, passes, texts")]
  claude["Claude API<br/>ranks people, reads replies"]
  member --> pub
  member <-->|texts| twilio
  twilio <--> hook
  you --> admin
  cron --> job
  app <--> db
  app <--> claude
```

The app sends texts through Twilio's API and receives replies at the signed webhook. Everything it knows lives in Postgres, and it calls Claude only to rank people for a plan and to read free-text replies.

## Data model

Four tables hold everything. A pass is a row in `invites`: one person, one plan.

| Table | One row is | Key fields | Notes |
| --- | --- | --- | --- |
| `people` | A member | `phone` (unique), `first_name`, `city`, `neighborhood`, `interests`, `availability`, `formats` (JSON lists), `about` (their own words), `status` (active, paused, stopped), `sms_consent_at`, `consent_text` | Signing up again with the same number updates the row |
| `events` | A plan | `title`, `description`, `tags`, `starts_at`, `ends_at`, `timezone`, `city`, `neighborhood`, `venue_name`, `meet_point`, `newcomer_spots`, `capacity`, `cost`, `who_its_for`, `host_name`, `host_phone`, `status` (pending, live, done, cancelled), `source` | Host-form plans start pending; plans added in the admin start live |
| `invites` | A pass | `token` (unique, the pass link), `reason` (shown to them), `admin_note`, `fit` (strong, good, maybe), `pair_person_id`, `status` (suggested, sent, accepted, declined, expired), `walk_in_together`, `buddy_invite_id`, `attendance`, `feedback`, `wants_again`, `decline_reason`, and a timestamp for each step | Deleting a person or plan deletes its passes |
| `messages` | Every text in or out | `phone`, `direction`, `body`, `kind`, `invite_id`, `provider_sid`, `status` (including `dry_run`), `needs_reply`, `ai_intent`, `ai_summary`, `ai_suggested_reply` | Feeds the inbox and each person's history; kept when a person is deleted, unlinked |

The schema lives in code and is created at startup with `create table if not exists`, under a Postgres advisory lock so two servers starting at once don't collide. Locally the app uses PGlite, an in-process Postgres, and in production it needs `DATABASE_URL` (Neon through Vercel). Indexes cover passes by person and status, passes by plan and status, a person's texts by time, and texts waiting for a reply.

## The life of a pass

```mermaid
stateDiagram-v2
  state "Showed up or no-show" as ShowedUp
  state "Followed up" as FollowedUp
  [*] --> Suggested: Find people
  Suggested --> Sent: you send it
  Sent --> Accepted: IN or I'm in
  Sent --> Declined: PASS or Not this one
  Sent --> Expired: no answer before the plan starts
  Accepted --> Declined: can't make it
  Accepted --> ShowedUp: reminder the day before, then the plan
  ShowedUp --> FollowedUp: How was it? 1, 2 or 3, or AGAIN
```

Every pass starts as a suggestion you can edit, and only you can send it. Who showed up and the day-after answers are what the came-back number is built from.

## Matching

Matching runs when you click **Find people** on a live plan. It is one structured call to Claude per plan, with a keyword fallback, and its output is a list of suggestions you edit before anything is sent.

1. **Candidates (SQL).** Active members who gave text consent, in the plan's city (compared case-insensitively on the part before any comma), not already suggested for this plan, and sent fewer than 2 passes in the last 7 days. Each comes with how many plans they've attended and their last 3 declined passes with reasons.
2. **How many to suggest.** `max(3, min(40, round(spots × 1.5)))`, where spots is the plan's newcomer spots, else its capacity, else 10, because not everyone says yes.
3. **The call.** Up to 300 candidates go to Claude (`claude-sonnet-5-5` unless `ANTHROPIC_MODEL` says otherwise) with short ids (c1, c2 and so on), which keeps the prompt small and stops the model mangling real ids. The output is a fixed schema: for each match a fit (strong, good or maybe), a reason written to the member in under 25 words, and a private note for you; plus optional pairs of first-timers who'd walk in well together.
4. **The rules in the prompt.** Include someone only for something specific they said; respect their free times, the plan's size and distance; skip anyone who recently turned down something similar for a reason that applies; and never mention or hint at anything about other people.
5. **Checking the answer.** Unknown or repeated ids are dropped, fit words are normalised, the list stops at the limit, and a pair is kept only when both people were matched and neither is already paired.
6. **Fallback.** With no key, a refusal or an API error, a keyword score (stemmed words from their interests and own words against the plan's tags and title) picks people with a template reason, and the admin shows a warning saying so.

The suggestions replace any earlier ones for that plan. You can edit each reason, untick people, or add someone by hand with your own reason, then send. **Pairing** happens later: among people who accepted and asked to walk in together, Claude's suggested pairs are used first and the rest are paired in order. Each person then gets the other's first name and the meeting point by text.

## Texting

Every text in or out goes through one module and is saved in `messages`, so the admin shows a full history even before Twilio is connected.

**Sending.** Texts go to Twilio's Messages API from the overlap number or a messaging service. Without Twilio keys the app runs in dry run: nothing is sent, and each text is saved with status `dry_run` so you can read it on the person's page. A pass text carries the one-line reason and a link to `/p/<token>`. That page has I'm in, Not this one, the walk-in-together switch and an add-to-calendar file.

**Receiving.** Twilio posts each incoming text to `/api/twilio/inbound`. The route checks the `X-Twilio-Signature` against both the request URL and `APP_URL`, and in production it refuses every text when no auth token is set. It answers Twilio with empty TwiML straight away and does the work just after, so a slow Claude call never times Twilio out.

**Reading replies,** in order:

1. Carrier keywords are mirrored: STOP and its variants mark the person stopped, START makes them active again, and HELP is left to Twilio's own reply.
2. A number that isn't signed up gets one reply telling them how to join, once, and lands in the inbox.
3. Fast-path words act on the person's open pass, their upcoming accepted plan or their latest follow-up: IN and its variants accept, PASS and its variants decline, TOGETHER asks to walk in with someone, 1, 2 or 3 answers "how was it?", AGAIN marks wanting to go back, and RESUME restarts passes.
4. Anything else goes to Claude with that context. It returns an intent, a short summary and a suggested reply. A clear intent is applied unless Claude says a person should read it; otherwise the text waits in the inbox with the summary and the suggested reply for you to send or edit.

**The daily job.** Vercel Cron calls `/api/cron/daily` at 17:00 UTC, protected by `CRON_SECRET`, and the admin has a button that runs the same job. It sends day-before reminders for accepted plans and a day-after "how was it?" for plans in the last 4 days, at most one per person per day so a reply of 1 is never ambiguous. It only texts between 9 am and 9 pm in each plan's time zone. It also expires passes nobody answered before the plan started and marks plans done a day after they start.

**Limits.** At most 2 passes per person in 7 days. A pass can be answered only while the plan is still ahead and not cancelled.

## Security, privacy and safety

What's in place:

- **Admin.** One password (`ADMIN_PASSWORD`) gives a signed cookie: an expiry and an HMAC-SHA256 signature keyed by `SESSION_SECRET`, valid 14 days and compared in constant time. The proxy checks it on every `/admin` page, and every admin server action checks it again, because server actions can be called directly. With no password set, production admin stays locked.
- **Incoming texts and the daily job.** Incoming texts must carry a valid Twilio signature. The daily job must carry `CRON_SECRET`.
- **Pass links.** Each pass has an unguessable token, and the link works without a login, so it's one tap from a text.
- **Forms.** Sign-up and the host form have a hidden honeypot field that quietly drops bots.
- **Privacy.** Members never see each other's numbers or profiles. Pairing shares a first name and a meeting point only. Reasons use only the member's own words and never mention anyone else. Profiles are sent to Anthropic for matching and texts pass through Twilio, both named on the privacy page.
- **Consent.** Sign-up needs a ticked consent box, and the exact wording is stored with the time. STOP is always honoured.

What's missing, and should come before or during the pilot:

- No age check: add an 18+ confirmation at sign-up.
- No way for members to report or block someone: add REPORT and BLOCK by text, with REPORT pausing the reported person's passes until you've looked.
- No checks on hosts: verify hosts' identity before their plans go live, and keep first meetings to group plans in public places.
- A forwarded pass link lets someone else answer it.
- No rate limit on sign-up beyond the honeypot.
- Deleting a member keeps their texts, unlinked from them. Decide whether deletion should remove those too.

## Decisions and trade-offs

| Decision | Why | Trade-off |
| --- | --- | --- |
| Texts and a web pass page, no app | Nothing to install, and people read texts | A cost per text, carrier filtering, and no rich screens beyond the pass page |
| A person approves every pass | Quality and safety while the product is learning | Doesn't scale past a few hundred members |
| One Claude call per plan, with every candidate | Sees everyone at once and writes better reasons | Prompt size caps it at 300 candidates, and cost grows with the city |
| Fixed output schema, short ids, and checks on the answer | The model can't send a pass to someone it made up | A little more code |
| Keyword fallback | Matching still works with no key or during an outage | Weaker matches and generic reasons |
| Reply to Twilio first, then do the work | Twilio wants a fast answer; Claude can take seconds | If the work fails after the answer, it's logged, not retried |
| One daily job | Free on Vercel's plan and simple | Reminders and follow-ups can arrive up to a day later than ideal |
| Schema in code, created at startup | No migration tool needed for the MVP | No versioned migrations; add them before the first schema change |
| One admin password | No user system needed while you're the only operator | One operator, and no record of who changed what |
| Pass links without a login | One tap from a text | Whoever has the link can answer the pass |
| Fit, not facts | Members trust it with what they wrote | No "who's going" to persuade people to say yes |

## Scaling: what breaks first

The first limit is you, not the servers: reviewing every pass by hand. The rest follow as a city fills up.

| What breaks | When | Plan |
| --- | --- | --- |
| Reviewing every pass | A few hundred passes a week | Send strong matches whose reasons pass the checks automatically; review only maybe matches, first-timers and a 10% sample |
| Invented reasons | At any size | Check that every interest a reason names appears in the member's own words, and rewrite or drop it if not |
| One call with every candidate | More than 300 members in a city (the code stops at 300) | Narrow in SQL by city, free time and tags, then by similarity of their own words, to a shortlist of 30 to 50 that Claude ranks |
| One daily job | As soon as plans are posted for the same day | An hourly job on a paid plan, or a queue |
| Text delivery and cost | Thousands of texts a month | A verified toll-free number, a short-link domain of your own, a contact card in the welcome text, and a registered number before any US members |
| No migrations | The first schema change | Versioned SQL migrations run on deploy |
| A second city | The day it opens | Hosts post on their own, and the agent starts groups (next section) |
| One admin | The second operator | Real accounts with roles and a log of who changed what |

## Next: agent-started groups and agent-to-agent

Neither is built. Both reuse what exists: the same tables, matching, passes and review.

**Agent-started groups.** This is how overlap works without outside hosts.

1. Each night, group active members in each city by shared tags, free time and neighbourhood, using SQL plus similarity of their own words.
2. When a group reaches a threshold, such as 5 people, and no live plan covers it, Claude drafts a plan: a title, a time slot and a kind of public place.
3. You approve it and pick the venue. It's saved as a plan with `source = agent`, hosted by overlap or by a member who says yes to "would you host?".
4. From there it's an ordinary plan: matching, passes, reminders and the came-back number.

**Agent-to-agent.**

- **Each side has an agent that only sees its own side.** The member's agent holds the profile, free times and preferences. The host's agent holds the plan's spots, newcomer capacity and how flexible the time is.
- **They exchange short structured messages through overlap's server:** an offer (the plan, how many newcomers, a fit summary), then a counter or acceptance (time, spots, meeting point), then a confirmation. They never exchange profiles, numbers or free text about people.
- **Version 1 runs inside overlap.** Two Claude calls with different instructions and different data, and the server enforces the message format and the rules and logs every exchange for review.
- **Later, outside agents can join.** An API or MCP server lets other people's personal agents ask, with their person's consent, "which plans fit my person?". overlap answers with plans, never people.

## Open questions

- [ ] Which safety pieces must ship before the first pilot member: the 18+ check, REPORT and BLOCK, and host checks?
- [ ] During the pilot, should Claude's reading of a free-text reply be applied automatically, or always wait for you?
- [ ] For the pilot, a local Canadian number or a verified toll-free number?
- [ ] Should a forwarded pass link be accepted, or should answering ask for a confirming text?
- [ ] Should deleting a member also delete their texts?
- [ ] When does the daily job become hourly?
- [ ] Which price to test first, a fee per yes or a membership, and when do payments come in?
