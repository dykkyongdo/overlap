# scribe: the agent that writes commit and PR text

scribe reads what you changed and writes the words for it: commit messages, pull request titles, bodies and labels, and tag commands. It follows this repo's conventions and prints the exact commands. You run them.

It is read-only. It has no tools for editing files, and its instructions forbid every git or GitHub command that changes something. It never commits, pushes, tags, or opens a PR.

## What it gives you

- **Commit messages** in the `area: what changed` style, split into several small commits when the work spans areas.
- **A PR title, body and labels.** The body has What, Why, How to check, and Open for the owner when there are questions for you.
- **Tag commands** when a branch finishes a design doc's slice.
- **The commands to run**, in order, each with one line saying what it does.
- **A "Not sure" list** for anything it guessed.
- **Warnings** at the top when it sees a secret in the diff (`KEY EXPOSED`), uncommitted work on `main`, or a change that breaks a rule in `CLAUDE.md`.

## Three ways to use it

### 1. Ask in a session

In a Claude Code session in this repo, say "use scribe" or "scribe, write up this branch". It looks at staged, unstaged and untracked files, the branch's commits, and any open PR, then hands back the commands. This is the fullest mode: it reads files and checks decisions' statuses itself.

Claude Code loads agents when a session starts. If you have just pulled the agent file, start a new session; `/agents` lists it once it has loaded.

#### Checks first

Say "scribe, check and write up this branch" (or "check first", "full pass"). scribe runs `/drift-check` on the branch, then `/cr` with no target, prints both reports, and puts every blocker and drift row under "Open for the owner" in the PR text. It never passes `--comment`, so nothing is posted. It costs far more than a plain write-up, mostly for /cr's reviewers: on its first CI run (2026-11-10, a small chore branch) two reviewers used 63,842 tokens, and a code change with all three costs more.

/cr starts its own sub-agents, which a sub-agent may not be allowed to do. If scribe says "/cr skipped", run the full chain with scribe as the main agent: `claude --agent scribe`, then ask the same thing.

### 2. On `git commit`

With the hooks turned on, a plain `git commit` drafts the message from your staged diff and opens it in your editor. Save to accept, edit it first, or delete every line to cancel.

If the staged changes should have been more than one commit, the draft carries a `# scribe:` note saying how it would split them. Git drops lines starting with `#`, so the note never reaches the history.

The hook stays out of the way for `git commit -m "..."`, `--amend`, merges and squashes.

### 3. On `git push`

With the hooks turned on, a push from any branch except `main` prints a ready-to-paste `gh pr create` command, or `gh pr edit` if the branch already has a PR. If the open PR already describes the branch, it says so in one line. The push itself is never blocked or delayed beyond the time the draft takes.

## Turning the hooks on

Once per clone:

```
git config core.hooksPath .githooks
```

This tells git to use the hooks in `.githooks/` instead of its default folder. To turn them off again: `git config --unset core.hooksPath`.

The hooks need the `claude` CLI and `jq` on your PATH. If either is missing, or the agent fails, they do nothing and git behaves as usual.

To skip the hook for one command:

```
SCRIBE=0 git commit
SCRIBE=0 git push
```

## What a run costs

Each hook run ends with a line like:

```
scribe: 15394 tokens in, 296 out, $0.046 at API list prices
```

- "Tokens in" includes cached tokens.
- The price is what the API would charge at list prices. On a subscription you are not billed that amount; the run comes out of your usage.
- On commit, the line also appears as a `#` comment under the draft.
- In a session, only the token count is available. The session reports it after scribe hands back.

From the first runs on 2026-11-10: a commit draft took about 7 seconds and $0.04 to $0.05; a PR draft took about 15 seconds and $0.09; a full write-up in a session used about 42,000 tokens. Bigger diffs cost more.

## What the hooks send

The commit hook sends your staged diff to Claude. The push hook sends the branch's commits, its diff against `main`, and the open PR. A secret in a staged file would be sent before you see the draft, so check `git status` before committing, as `CLAUDE.md` already asks.

## If something goes wrong

| What you see | What to do |
| --- | --- |
| `error: there was a problem with the editor 'vi'` | The draft is saved. Run `git commit -F .git/COMMIT_EDITMSG --cleanup=strip`. To stop it happening, set an editor: `git config --global core.editor /usr/bin/vim`. |
| No draft appears on `git commit` | Check `git config --get core.hooksPath` prints `.githooks`, and that `claude` and `jq` are installed. |
| "use scribe" isn't recognised | Start a new session. |
| The draft is wrong | Edit it. To change how scribe writes from then on, edit `.claude/agents/scribe.md`. |

## Files

| File | What it is |
| --- | --- |
| `.claude/agents/scribe.md` | The agent: its rules, the conventions, and the output format. Change conventions here. |
| `.githooks/prepare-commit-msg` | The commit hook. |
| `.githooks/pre-push` | The push hook. |

The conventions themselves live in `CLAUDE.md` under "Tracking work". If they change there, change the agent file to match.
