# Decision log

One file per decision. The owner decides one at a time. A decision is **Proposed** until they accept it; then its status becomes **Accepted** with the date. If a later decision replaces it, it's marked **Superseded by NNNN**, and its history stays in the file. A proposal the owner turns down is marked **Rejected** with the date, and kept. Build only what an Accepted decision covers. [`../architecture.md`](../architecture.md) summarises what's decided.

Each file has: Status, Date, Decision, Why it matters, Options considered, Evidence and Consequences. Evidence labels: **[V]** verified at the source, **[S]** secondhand or not re-checked, **[I]** our inference, **[?]** unverified. How all of this works is decided in [0012](0012-how-we-track-work.md).

| # | Title | Status | Date |
| --- | --- | --- | --- |
| [0001](0001-build-it-right.md) | Build it right, ship later | Accepted | 2026-11-09 |
| [0002](0002-audience-and-v1-scope.md) | Audience and what v1 matches people to | Accepted | 2026-11-09 |
| [0003](0003-canada-first.md) | Canada first, one city, built for many | Accepted; region amended by 0034 | 2026-11-09 |
| [0004](0004-two-way-agent.md) | A two-way agent | Accepted | 2026-11-09 |
| [0005](0005-channel-sms-and-web.md) | Channel: SMS and web, behind one messaging layer | Accepted; iMessage first added by 0032 | 2026-11-09 |
| [0006](0006-one-pass-for-everything.md) | One pass for everything | Accepted | 2026-11-09 |
| [0007](0007-agent-claude-with-tools.md) | The agent: Claude with tools, the server checks every call | Accepted | 2026-11-09 |
| [0008](0008-platform-cloudflare-and-temporal.md) | Platform: Cloudflare and Temporal | Accepted | 2026-11-09 |
| [0009](0009-temporal-cloud-and-fargate.md) | Temporal Cloud, with workers on ECS Fargate | Accepted; region amended by 0034 | 2026-11-09 |
| [0010](0010-storage-hybrid.md) | Storage: Durable Object SQLite per member, plus Postgres on RDS | Accepted; region amended by 0034 | 2026-11-09 |
| [0011](0011-repo-layout.md) | Repo layout | Accepted | 2026-11-09 |
| [0012](0012-how-we-track-work.md) | How decisions, designs, incidents, research and changes are tracked | Accepted | 2026-11-09 |
| [0013](0013-ci-cd-workflows.md) | CI/CD: GitHub Actions workflows | Accepted; region amended by 0034; previews amended (2026-11-29) | 2026-11-09 |
| [0014](0014-terraform.md) | Infrastructure as code: Terraform | Accepted; region amended by 0034; Hyperdrive by wrangler (2026-11-23) | 2026-11-09 |
| [0015](0015-environments.md) | Environments: local, previews and prod | Accepted; region amended by 0034; previews amended (2026-11-29) | 2026-11-09 |
| [0016](0016-packages-split.md) | Packages: web, agent, workers, shared | Accepted | 2026-11-09 |
| [0017](0017-migrations-dbmate.md) | Migrations: plain SQL with dbmate, run as a one-off ECS task | Accepted | 2026-11-09 |
| [0018](0018-safety-before-launch.md) | Safety before the first member | Accepted | 2026-11-09 |
| [0019](0019-agent-model.md) | The agent's model: Claude Opus 5.5 at low effort | Accepted | 2026-11-09 |
| [0020](0020-reply-handling.md) | Replies: apply the clear ones, review the rest | Accepted | 2026-11-09 |
| [0021](0021-member-deletion.md) | Deleting a member: delete the profile, keep texts unlinked | Accepted | 2026-11-09 |
| [0022](0022-find-events-and-stay-in-the-chat.md) | overlap finds events, and stays in the chat after it connects people | Accepted | 2026-11-10 |
| [0023](0023-texting-in-canada.md) | Texting in Canada: a toll-free number, and CASL on every pass | Accepted | 2026-11-10 |
| [0024](0024-introductions-both-say-yes.md) | Introductions: both say yes, and a report also blocks | Accepted; who a report is about amended (2026-11-29) | 2026-11-10 |
| [0025](0025-the-number-that-matters.md) | The number that matters: a second plan with someone from the first | Accepted | 2026-11-10 |
| [0026](0026-evals-and-cost-cap.md) | Checking the agent: rule tests, a golden set, and a cost cap per member | Accepted | 2026-11-10 |
| [0027](0027-visual-direction.md) | The look: the ticket, with City signal's structure | Accepted | 2026-11-10 |
| [0028](0028-pilot-gate-and-order-of-v1.md) | The pilot gate, and the order v1 is built in | Rejected (2026-11-11) | 2026-11-11 |
| [0029](0029-weekly-rhythm-and-plan-approval.md) | A weekly rhythm, and approving plans instead of each asked-for option | Accepted; item 2 amended by 0036 | 2026-11-11 |
| [0030](0030-sensitive-words-and-hard-limits.md) | Sensitive words stay off the text, and hard limits are server rules | Accepted | 2026-11-11 |
| [0031](0031-pass-rules-tap-ignored-counts-english.md) | Passes: a tap counts, three ignored passes pause, a count may be shown, and v1 is English only | Accepted | 2026-11-11 |
| [0032](0032-imessage-first.md) | iMessage first, the member texts first, SMS as the fallback | Accepted (2026-12-02); the vendor is open | 2026-11-12 |
| [0033](0033-texts-live-in-postgres.md) | Texts in and out live in Postgres; the member's Durable Object keeps the agent's own state (amends 0010) | Accepted; region amended by 0034 | 2026-11-13 |
| [0034](0034-aws-region-us-west-2.md) | AWS and Temporal Cloud in us-west-2 (Oregon), not Canada (amends 0003, 0009, 0010, 0013, 0014, 0015, 0033) | Accepted | 2026-11-19 |
| [0035](0035-an-ai-social-agent-asking-first.md) | overlap is an AI social agent, and asking comes first | Accepted (2026-12-02) | 2026-12-01 |
| [0036](0036-approve-a-source-for-asked-answers.md) | A person approves a source once, for answers a member asked for (amends 0029) | Accepted (2026-12-02) | 2026-12-01 |
| [0037](0037-hosting-overlap-runs-the-plan.md) | Hosting: overlap runs the plan, and a member greets | Accepted (2026-12-02) | 2026-12-01 |

## Earlier decisions (MVP)

Made for the Vercel MVP before decisions had their own files. The reasoning is in [design 0000](../design/0000-mvp.md), "Decisions and trade-offs". The rules marked **(holds)** carry into v1. The rest describe the MVP, and v1 replaces them where a numbered decision says so.

| Date | Decision | Why |
| --- | --- | --- |
| 2026-11-09 | The code lives in a private GitHub repository, with docs and `CLAUDE.md` in the repo | One place to work from, with history and CI |
| 2026-10-14 | "Where this is going" section on How it works, labelled as coming next | Shows the vision without claiming it's built |
| 2026-10-14 | Sign-up is a short conversation ("Meet your agent") with the agent's notes filling in beside it | The old form felt like a form |
| 2026-10-14 | Keep the original visual design and add motion behind reduced-motion settings | The redesigns were less liked |
| 2026-10-13 | Texts and a web pass page, no app **(holds, see 0005)** | Nothing to install, and people read texts |
| 2026-10-13 | A person approves every pass during the pilot **(holds)** | Quality and safety while the product is learning |
| 2026-10-13 | One Claude call per plan with every candidate, a fixed output schema and a keyword fallback | Better reasons, no passes to people the model made up |
| 2026-10-13 | Answer Twilio first, then do the work (replaced by 0008) | Twilio wants a fast answer |
| 2026-10-13 | One daily job at 17:00 UTC, texting only 9 am to 9 pm in the plan's time zone (the job is replaced by 0008; the 9-to-9 rule **holds**) | Simple and free on Vercel's plan |
| 2026-10-13 | Schema in code, created at startup, no migrations yet | Enough for the MVP |
| 2026-10-13 | One admin password with a signed cookie | Only one operator for now |
| 2026-10-13 | Fit, not facts: no browsable profiles, numbers never shared **(holds)** | Members trust it with what they wrote |
| 2026-10-13 | At most 2 passes per person per 7 days **(holds)** | Calm, not compulsive |

## Open

- How many relayed texts a plan's thread may send ([0022](0022-find-events-and-stay-in-the-chat.md)).
- Do replies that offer plans need the stop line too? A lawyer's read before launch ([0023](0023-texting-in-canada.md)).
- Deletion: a lawyer's confirmation that kept texts may stay for 12 months ([0021](0021-member-deletion.md)).
- The words of the instant "felt unsafe" reply: a lawyer's read ([0029](0029-weekly-rhythm-and-plan-approval.md)).
- What share counts as working for the number that matters ([0025](0025-the-number-that-matters.md)).
- The look ([0027](0027-visual-direction.md)) was accepted on 2026-11-30 before anyone in the audience had seen the mockup; 3 to 5 of them still should.
- Host checks for outside hosts' plans ([0018](0018-safety-before-launch.md) covers members).
- BC PIPA: is storing member Durable Object data in the US acceptable? The Act has no rule against it and expects notice and reasonable security ([0010](0010-storage-hybrid.md), [research 13](../../research/13-open-questions-checked.md)). Open only for a lawyer's read before launch.
- Which mailing address overlap gives in its texts' identification ([0023](0023-texting-in-canada.md)).
- Which iMessage vendor (Photon, Sendblue or Linq), after a trial on a real iPhone ([0032](0032-imessage-first.md)).
- Does Ticketmaster, or a live web search limited to named sites, count as one source a person can approve ([0036](0036-approve-a-source-for-asked-answers.md))?
- Luma's calendar feeds: its terms were read by keyword and the feeds aren't a documented API; a lawyer's read before the first member ([research 20](../../research/20-reading-listing-platforms.md)).
- Which price to test first (a fee per yes or a membership), and when do payments come in?
