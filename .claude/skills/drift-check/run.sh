#!/bin/sh
# Runs /drift-check as one headless Claude Code job and prints its findings, then what the job
# used: tokens per model and the cost at list price (on a subscription that's an estimate, not a bill).
# Usage: .claude/skills/drift-check/run.sh [all]
set -eu
cd "$(git rev-parse --show-toplevel)"

# Only read-only git forms are allowed: no bare `git branch` (it can delete) and no bare
# `git diff` (--output writes a file). The skill reads file contents with Read.
out=$(claude -p "/drift-check $*" --output-format json \
  --allowedTools "Read,Grep,Glob,Bash(git diff --name-only:*),Bash(git status:*),Bash(git merge-base:*),Bash(git log:*),Bash(git branch --show-current),Bash(git show:*),Bash(git rev-parse:*),Bash(ls:*)") ||
  { echo "drift-check: the claude run failed, so nothing was checked" >&2; exit 1; }

printf '%s' "$out" | jq -r '
  (.result // "NO RESULT: the run ended with \(.subtype // "an unknown error"), so nothing below is a full check"), "",
  (.modelUsage // {} | to_entries[] |
    "\(.key): \(.value.inputTokens) in, \(.value.cacheCreationInputTokens) cache write, \(.value.cacheReadInputTokens) cache read, \(.value.outputTokens) out = $\(.value.costUSD * 100 | round / 100)"),
  "Total: $\((.total_cost_usd // 0) * 100 | round / 100) at list price, \(.num_turns) turns, \((.duration_ms // 0) / 1000 | round)s",
  (if .is_error then "The run reported an error: treat the findings as incomplete." else empty end),
  (if (.permission_denials // [] | length) > 0
   then "Tool calls denied (the findings may be incomplete): \([.permission_denials[] | .tool_input.command // .tool_name] | join("; "))"
   else empty end)'
