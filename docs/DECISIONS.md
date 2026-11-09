# Decisions

The newest are at the top of each list. Add a row when a decision is made; move an open question up to "Made" once it's settled. The reasoning for the technical ones is in `docs/DESIGN.md` under "Decisions and trade-offs".

## Made

| Date | Decision | Why |
| --- | --- | --- |
| 2026-11-09 | Repo layout: `packages/app` (the Next.js app), `docs` (decisions, design, incidents), `infra` (setup and deploy), `research` | Keeps code, writing and research apart; room for more packages later |
| 2026-11-09 | The code lives in a private GitHub repository, with docs and `CLAUDE.md` in the repo | One place to work from in Claude Code, with history and CI |
| 2026-10-14 | "Where this is going" section on How it works, clearly labelled as coming next | Shows the vision (agent-started groups, agent-to-agent) without claiming it's built |
| 2026-10-14 | Sign-up is a short conversation ("Meet your agent") with the agent's notes filling in beside it | The old "Tell your agent what you're into" form felt like a form |
| 2026-10-14 | Keep the original visual design and add motion behind reduced-motion settings | The redesigns were less liked than the original |
| 2026-10-13 | Texts and a web pass page, no app | Nothing to install, and people read texts |
| 2026-10-13 | A person approves every pass during the pilot | Quality and safety while the product is learning |
| 2026-10-13 | One Claude call per plan with every candidate, a fixed output schema and a keyword fallback | Better reasons, no passes to people the model made up, still works without a key |
| 2026-10-13 | Answer Twilio first, then do the work | Twilio wants a fast answer; Claude can take seconds |
| 2026-10-13 | One daily job at 17:00 UTC, texting only 9 am to 9 pm in the plan's time zone | Simple and free on Vercel's plan |
| 2026-10-13 | Schema in code, created at startup; no migrations yet | Enough for the MVP |
| 2026-10-13 | One admin password with a signed cookie | Only one operator for now |
| 2026-10-13 | Fit, not facts: no browsable profiles, numbers never shared | Members trust it with what they wrote |
| 2026-10-13 | At most 2 passes per person per 7 days | Calm, not compulsive |

## Open

- Which safety pieces ship before the first pilot member: an 18+ check, REPORT and BLOCK by text, and host checks?
- During the pilot, is Claude's reading of a free-text reply applied automatically, or does it always wait for review?
- A local Canadian number or a verified toll-free number for the pilot?
- Should a forwarded pass link be accepted, or should answering ask for a confirming text?
- Should deleting a member also delete their texts?
- When does the daily job become hourly?
- Which price to test first (a fee per yes or a membership), and when do payments come in?
