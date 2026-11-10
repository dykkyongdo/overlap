#!/bin/sh
# Runs /drift-check as one headless Claude Code job and prints its findings, then what the job
# used: tokens per model and the cost at list price (on a subscription that's an estimate, not a bill).
# Usage: .claude/skills/drift-check/run.sh [all]
set -eu
cd "$(git rev-parse --show-toplevel)"

claude -p "/drift-check $*" --output-format json \
  --allowedTools "Read,Grep,Glob,Bash(git diff:*),Bash(git status:*),Bash(git merge-base:*),Bash(git log:*),Bash(git branch:*),Bash(git show:*),Bash(git rev-parse:*),Bash(ls:*)" |
  jq -r '
    .result, "",
    (.modelUsage | to_entries[] |
      "\(.key): \(.value.inputTokens) in, \(.value.cacheCreationInputTokens) cache write, \(.value.cacheReadInputTokens) cache read, \(.value.outputTokens) out = $\(.value.costUSD * 100 | round / 100)"),
    "Total: $\(.total_cost_usd * 100 | round / 100) at list price, \(.num_turns) turns, \(.duration_ms / 1000 | round)s",
    (if (.permission_denials | length) > 0
     then "Tool calls denied (the findings may be incomplete): \([.permission_denials[] | .tool_input.command // .tool_name] | join("; "))"
     else empty end)'
