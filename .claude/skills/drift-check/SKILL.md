---
name: drift-check
description: "Finds where overlap's docs, decisions, research, CLAUDE.md and code disagree with each other, and lists each disagreement with both lines quoted. Read-only: it edits nothing. Use for /drift-check, 'check the docs for drift', 'are the docs still right', or at the end of a branch before opening a pull request."
argument-hint: "[all]"
---

# /drift-check: where the docs and the code disagree

overlap's docs are kept by hand, so they drift as the build moves. This check lists the disagreements. The owner decides what to fix.

**Read-only.** Don't edit any file. Don't run a git or `gh` command that changes anything. Don't look anything up on the web: you compare what the repo says with what the repo says.

## 1. Pick the scope

Arguments: `$ARGUMENTS`

| Argument | Scope |
| --- | --- |
| none | The change on this branch. First run `git merge-base main HEAD` on its own (if there's no local `main`, use `origin/main`), then `git diff --name-only <that sha>`, plus untracked files from `git status --short`. If neither base resolves, stop and say so rather than check nothing. Check those files, every doc that links to or names them, and the three indexes. |
| `all` | Every file under `docs/` and `research/`, `CLAUDE.md`, and the code those docs describe. |

The three indexes are always in scope: `docs/decisions/README.md`, `research/README.md` and the tables in `CLAUDE.md`.

Skip `packages/app/` (the MVP is frozen) unless the diff touches it. Skip lockfiles.

## 2. Run the checks

Read files with line numbers, because every finding needs them.

1. **Indexes.**
   - Every `docs/decisions/NNNN-*.md` has a row in `docs/decisions/README.md`, and the row's status and date match the file's **Status** and **Date** lines.
   - Every `research/NN-*.md`, tracked or not, has a row in `research/README.md` with a "Fed into" entry, and each thing it fed into exists.
   - Report gaps in either numbering.
2. **Accepted only.** Each design doc's "Builds on" line names only decisions whose status in the index is Accepted. Code in the diff that rests on a Proposed decision is a finding; put `needs-decision` in its Fix.
3. **Newer finding, older claim.** For each research note in scope, open every doc in its "Fed into" section. If the note found that something a decision or design states is wrong or unverified, check whether that doc still states it.
4. **CLAUDE.md.**
   - Each command under "Commands" exists: a `pnpm <name>` in the root `package.json` scripts, an `npm run <name>` in `packages/app/package.json`.
   - Each path under "Repo layout", "Read before working" and "Where things live" exists.
   - Each skill, hook and workflow file that "Workflow" names exists.
   - The "Updated" date in `docs/architecture.md` is not older than the newest Accepted decision that changes the system.
5. **Code against design.** Only for code files in scope: find the design doc that covers them (a milestone branch `mN/...` points at the `| MN |` row), and check its "Settled while building" bullets and the milestone's "Done when" against the code as it is now.
6. **Labels.** A claim marked [S] or [?] in one doc must not appear as plain fact in another. A claim marked [?] that a later note marks [V] should be updated where it first appeared.

## 3. Keep only what you can prove

- **Two quotes or no finding.** A finding needs the exact text of both sides, each with `file:line`. For something missing (a row, a file, a script), the second quote is the place it should be: the last row of the index, or the `scripts` block. If you can't quote both, drop it.
- **Re-read both lines before reporting.** Open each file again at the line and confirm the quote is there, word for word.
- **No style, no opinions.** Wording you'd improve isn't drift. Two docs that say the same thing differently aren't drift.
- **Lagging on purpose isn't drift.** A design doc marked "Nothing here is built" describing code that doesn't exist yet is fine.

## 4. Say which side wins

Use the repo's rule: a decision file wins, then `docs/architecture.md`, then design docs. Research is background and never wins by itself. When a research note contradicts a decision or a design, the fix is to bring that doc up to date (or open a new Proposed decision), not to treat the note as the new truth. Code against a design doc: say which you think is stale and why, and leave the call to the owner.

## 5. Report

One table, at most 15 rows, most important first: a contradiction that would mislead the next build step, then a broken rule (a design on a Proposed decision), then a missing index row, then a stale date or path.

```
# Drift check: <branch>, <scope>

| # | Where | It says | Conflicts with | Wins | Fix |
| --- | --- | --- | --- | --- | --- |
| 1 | `docs/design/0001-ask-get-a-pass-go.md:158` | "a Durable Object handles one event at a time" | `research/11-building-the-agent.md:12` "A Durable Object lets other texts in while it awaits Claude" | Neither yet: the design must be updated to the finding | Rewrite the Ordering bullet to the inbox-and-alarm pattern |

Checked: <what you read>. Skipped: <what you didn't, and why>.
```

- Keep quotes short: the few words that carry the conflict.
- "Fix" is one line and names the file to change. Don't make the change.
- If there are more than 15, say how many were left out and of what kind.
- If you find nothing, say "No drift found" and still print the Checked and Skipped line.

## Tokens and cost

You can't measure your own usage from inside a session, so don't estimate it. `.claude/skills/drift-check/run.sh [all]` runs this check as one headless job and prints the tokens per model and the cost at list price after the report. In an interactive session, end with one line pointing the owner at that script, unless you were started by `run.sh` or loaded by scribe.
