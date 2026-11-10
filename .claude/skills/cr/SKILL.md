---
name: cr
description: "Code review for overlap, the way a teammate who knows the project would do it. Reviews a branch, a pull request or work in progress along three separate axes: Standards (CLAUDE.md rules and repo conventions), Spec (the design doc milestone and the decisions it builds on) and Correctness (bugs). Use for /cr, 'review this branch', 'review PR 12', 'CR this'."
argument-hint: "[PR number | git ref] [--comment]"
---

# /cr: code review for overlap

Three reviewers read the same change, each along one axis, each in a fresh sub-agent so they don't colour each other:

- **Standards:** does the change follow this repo's documented rules?
- **Spec:** does it build what the design doc and decisions asked for, and only that?
- **Correctness:** does it work?

You (the main session) only prepare the inputs and assemble the report. Don't review the diff yourself.

## 1. Pin the change

Arguments: `$ARGUMENTS`

| Target | Diff | Commits |
| --- | --- | --- |
| none | `git diff $(git merge-base main HEAD)` (includes uncommitted work) | `git log main..HEAD --oneline` |
| a number, e.g. `12` | `gh pr diff 12` | `gh pr view 12 --json number,title,body,labels,headRefName,headRefOid,baseRefName,commits` |
| a git ref, e.g. `HEAD~3` | `git diff <ref>...HEAD` | `git log <ref>..HEAD --oneline` |

- Check the target resolves and the diff isn't empty. If either fails, stop and say so.
- With no target, `git diff` doesn't show new files that were never added. List them with `git status --short` (the `??` lines) and tell the reviewers to read those files as part of the change.
- Leave lockfiles out: add `-- . ':!pnpm-lock.yaml' ':!**/package-lock.json'` to a `git diff`; for `gh pr diff`, tell the reviewers to skip those files.
- For a PR whose `headRefOid` isn't the local `HEAD`, tell the reviewers to read files with `git show <headRefOid>:<path>` (run `git fetch origin` first if the commit is missing), not from the working tree.
- Note the **branch name** (`git branch --show-current`, or `headRefName`). The next step needs it.
- `--comment` only applies to a PR number. With any other target, ignore it and say so.

## 2. Work out what is being built

This is the spec. Find it in this order and stop at the first that fits:

1. **A milestone branch, `mN/...`** (for example `m2/workflows`): find the design doc in `docs/design/` whose milestone table has a `| MN |` row. The spec is that row (what it builds, and its "Done when"), plus the sections of that doc the row's work lives in. If two design docs match, use the one the commits or PR body name.
2. **A docs branch, `decisions/`, `design/`, `research/`, `incidents/` or `docs/`,** or a diff that touches only `.md` files: the spec is the format in `docs/decisions/0012-how-we-track-work.md` and the "Tracking work" section of `CLAUDE.md` (required sections, a row in the index, evidence labels, status "Proposed" until the owner accepts). This is a **docs-only** review: skip the Correctness reviewer.
3. **Numbers in the commits, PR body or diff** (`decision 0020`, `design 0001`, `#14`): those files, or the issue via `gh issue view`.
4. **Nothing found:** ask the owner where the spec is. If there isn't one, or this is running in CI where nobody can answer, skip the Spec reviewer and say "no spec found" in the report.

Then, whatever the spec is:

- List every decision the change builds on (the ones the design doc section links, plus any cited in the diff or commits) and look up each one's **Status** in the table in `docs/decisions/README.md`.
- List the files in `docs/incidents/` other than `README.md` (there may be none).

## 3. Collect the standards

Always: `CLAUDE.md` at the repo root. The parts that bind code are the ten **Rules**, the **Workflow** section, **Tracking work**, and the workspace rules under **Commands** (workflow code stays deterministic, side effects go in activities, every text carries an idempotency key, rules and time maths are pure functions with "now" passed in, tool versions live in the `catalog:`, `shared` imports nothing from other packages, `agent` and `workers` import only `shared`).

Add when the diff touches them:

- `packages/app/**`: `packages/app/AGENTS.md`.
- Package layout or imports across packages: `docs/decisions/0011-repo-layout.md`, `docs/decisions/0016-packages-split.md`.
- `packages/shared/db/migrations/**`: `docs/decisions/0017-migrations-dbmate.md`.
- `.github/workflows/**` or `infra/**`: `docs/decisions/0013-ci-cd-workflows.md`.
- Any `CONTRIBUTING.md` or `CODING_STANDARDS.md`, if one appears later.

Biome (`biome.json`) and `tsc` are tooling. Nobody reports what they already enforce.

## 4. Start the reviewers

Send all the Agent calls in **one message**, each with `run_in_background: false` and `subagent_type: general-purpose`. Wait for every report before step 5: never write the report, post a review or end the turn while a reviewer is still running. Each prompt is self-contained: the sub-agent has seen none of this. Every prompt gets the **common block**, then its own brief.

**Common block**

```
You are one of three code reviewers for the repo "overlap". You review one axis only: <AXIS>.
Read-only: don't edit files, don't run anything that changes git or GitHub.

The change:
  diff:    <the exact diff command from step 1>
  commits: <the commit list>
  branch:  <branch name>   <PR title and body, if a PR>
<the note on lockfiles, and on `git show <sha>:<path>` if it applies>

Read the diff first, then open the surrounding code where you need it to be sure.

Report format. One entry per finding, most severe first:
  **<blocker | should fix | nit>** `path/to/file.ts:LINE` (the line in the new file)
  > the quoted line or hunk
  Breaks: <the rule or spec line you're citing, with its file>
  Why it matters: <one plain sentence a new engineer would learn from>
  Fix: <one line>

blocker = must not merge. should fix = merge only with a reason. nit = taste.
Report only what you can point to in the diff. No praise, no summary of what the change does.
If you find nothing, say "No findings" and list in one line what you checked. Under 500 words.
```

**Standards brief**

```
Sources: <the files from step 3>

(a) Every place the diff breaks a documented rule. Cite the file and the rule. These can be blockers.
(b) Change hygiene, from CLAUDE.md: each commit message starts with an area prefix (app:, web:,
    agent:, workers:, shared:, infra:, ci:, chore:, docs:, decisions:, design:, incidents:,
    research:); the branch holds one change; docs/architecture.md and its date are updated when
    an Accepted decision changes the system; a slice has a design doc before it is built.
    <PR only: the PR has one area label and one type label (feature, bug, chore, incident).
    Its labels are: ...>
(c) A secret, key or token anywhere in the diff is a blocker. Report it as
    "KEY EXPOSED: <which key>, <where>" and never repeat the value.
(d) The smell baseline below. These are always judgement calls ("possible Feature Envy"), never
    above "should fix", and a documented repo rule that endorses the pattern wins.

Skip anything Biome or tsc enforces.

Smell baseline (what it is -> how to fix):
- Mysterious Name: a function, variable or type whose name doesn't reveal what it does or holds. -> rename it; if no honest name comes, the design's murky.
- Duplicated Code: the same logic shape appears in more than one hunk or file in the change. -> extract the shared shape, call it from both.
- Feature Envy: a method that reaches into another object's data more than its own. -> move the method onto the data it envies.
- Data Clumps: the same few fields or params keep travelling together. -> bundle them into one type, pass that.
- Primitive Obsession: a primitive or string standing in for a domain concept that deserves its own type. -> give the concept its own small type.
- Repeated Switches: the same switch or if-cascade on the same type recurs across the change. -> replace with polymorphism, or one map both sites share.
- Shotgun Surgery: one logical change forces scattered edits across many files. -> gather what changes together into one module.
- Divergent Change: one file or module is edited for several unrelated reasons. -> split so each module changes for one reason.
- Speculative Generality: abstraction, parameters or hooks added for needs the spec doesn't have. -> delete it; inline back until a real need shows.
- Message Chains: long a.b().c().d() navigation the caller shouldn't depend on. -> hide the walk behind one method on the first object.
- Middle Man: a class or function that mostly just delegates onward. -> cut it, call the real target direct.
- Refused Bequest: a subclass or implementer that ignores or overrides most of what it inherits. -> drop the inheritance, use composition.
```

**Spec brief**

```
The spec: <path and the section or milestone row; paste the row itself>
Decisions this change builds on, with their Status: <the list from step 2>

(a) Requirements the spec asks for that are missing or partial. For a milestone, check each
    clause of its "Done when".
(b) Behaviour in the diff the spec didn't ask for (scope creep), including work that belongs to
    a later milestone.
(c) Requirements that look implemented but where the implementation doesn't match the spec.
(d) Anything built on a decision whose Status is not "Accepted" is a blocker. Tag it
    `needs-decision` and name the decision.

Quote the spec line for every finding.
When documents disagree: a decision file wins, then docs/architecture.md, then design docs.
Files under research/ are background. Never cite one as a requirement.
<docs-only review: instead of (a) to (c), check the changed docs against the format in
 docs/decisions/0012-how-we-track-work.md: required sections present, a row in the right index,
 evidence labels [V] [S] [I] [?] on claims with nothing [S] or [?] stated as fact, a new decision
 has status Proposed, a design doc ends with "Ships as v0.N.0".>
```

**Correctness brief** (skip on a docs-only review)

```
Find bugs. For each one, give the concrete failure: "with <this input or this ordering of
events>, <this wrong thing> happens". If you can't state the failure, don't report it.

Look for:
- Wrong conditions, off-by-one, null or empty cases, errors swallowed or left unhandled.
- Tests that would still pass if the logic they cover were broken, and new branches with no test.
- Temporal: anything non-deterministic in workflow code (clock, randomness, I/O, iteration order);
  an activity that isn't safe to run twice; a text without an idempotency key; two signals
  arriving in either order; a timer or wait that can't be woken; a change that breaks replay
  of runs already in flight.
- Database: a migration that the currently running code can't live with; a query that misses a
  status or a time zone; a read-then-write with no guard against a second writer.
- Time: quiet hours (9 am to 9 pm in the plan's time zone), the 2 passes per 7 days limit,
  daylight saving, "now" read from the clock instead of passed in.
- Privacy: a member's number, profile or words reaching another member or a host; a text sent
  to someone who isn't active.

Past incidents: <the incident files from step 2, or "none yet">. Read each one's "Root cause"
and "Fixes" and check this diff doesn't bring the cause back. Cite the incident if it does.
```

## 5. Report

Print the reports under these headings, as the reviewers wrote them, lightly cleaned. Fix a wrong path or line if you can see it; drop nothing.

```
# CR: <branch or PR title>
Spec: <the doc and milestone used, or "no spec found">
Decisions checked: 0007 Accepted, 0022 Proposed, ...

## Standards
## Spec
## Correctness
```

Don't merge the three lists, and don't rank a finding from one axis against another. A change can do exactly what the spec asked and still break a rule, or follow every rule and build the wrong thing; keeping the axes apart stops one from hiding the other.

After the three sections, add `## Cost`: what each reviewer used. Each Agent result ends with a usage block (`subagent_tokens`, `tool_uses`, `duration_ms`); copy the numbers from it, never estimate them.

```
## Cost
| Reviewer | Tokens | Tool calls | Time |
| --- | --- | --- | --- |
| Standards | 110,506 | 7 | 75 s |
| Spec | 100,374 | 6 | 62 s |
| Correctness | 102,954 | 4 | 99 s |
| **Total** | **313,834** | 17 | |
```

The total covers the reviewers only, not this session's own preparation. Don't state a price: the usage block doesn't split input, output and cached tokens, so any figure would be a guess. Say where the real one is instead: in CI, the workflow adds the run's tokens and price to the run summary and to the PR; on a laptop, `/cost` shows the session's figure.

When two reviewers flag the same line, keep both entries, each with its own severity, and add "(also under Spec)" to each. Two axes agreeing is worth seeing.

End with one line: `Standards: 1 blocker, 2 should fix. Spec: clean. Correctness: 1 should fix.` and the worst finding within each axis. Say plainly if a reviewer was skipped and why.

## 6. `--comment`: post the review on the PR

Only when `--comment` was passed with a PR number. Without it, write nothing to GitHub.

Post **one** review, with event `COMMENT`. Never `APPROVE` or `REQUEST_CHANGES`: the owner decides what merges.

Write the review as JSON to `cr-review.json` in the repo root **with the Write tool**, then post that file. Don't pass the JSON through the shell (a heredoc or `cat >`): a body full of braces and quotes gets blocked there.

```
gh api repos/{owner}/{repo}/pulls/<N>/reviews --method POST --input cr-review.json --jq .html_url
```

`cr-review.json`:

```
{
  "commit_id": "<headRefOid>",
  "event": "COMMENT",
  "body": "<the header, the one-line summary, and every finding that has no line comment, under its axis heading>",
  "comments": [
    { "path": "packages/workers/src/workflows.ts", "line": 42, "side": "RIGHT",
      "body": "**Standards, blocker.** <Breaks / Why it matters / Fix>" }
  ]
}
```

- GitHub rejects the whole review if one comment points outside the diff, so check every comment before posting. In `gh pr diff <N>`, each hunk header `@@ -a,b +c,d @@` covers new-file lines `c` to `c+d-1` of that file. Keep a line comment only when its `path` is in the diff and its `line` falls inside one of that file's hunks. Every other finding (a line outside the hunks, a commit message, a missing file, a deleted line) goes in the body.
- A reviewer sometimes gives "around line 67" or no line. Every finding quotes its line, so find the exact number yourself: search the file for the quoted text. Don't post a line comment on a guessed number.
- Start each line comment with its axis and severity.
- If GitHub still answers 422, read its error, move the comment it names into the body and post again. Only put everything in the body if that fails twice.
- Print the report in the terminal as well, with the review's URL.
- On a laptop, delete `cr-review.json` after posting. It is never committed.
