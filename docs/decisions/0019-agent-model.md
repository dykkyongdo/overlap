# 0019 The agent's model: Claude Opus 5.5 at low effort

- **Status:** Accepted
- **Date:** 2026-11-09
- **Decision:** Each member's tool loop ([0007](0007-agent-claude-with-tools.md)) runs on **Claude Opus 5.5** (`claude-opus-5-5`) at **low effort**, with prompt caching on the system prompt and tools. Fast-path words (IN, PASS, STOP, REPORT, BLOCK, 1/2/3) skip the model entirely.

## Why it matters

The agent writes to members about other people and decides what to act on. A mistake there costs trust. Per-turn cost and latency matter too, because every text can be a model call.

## Options considered

- **Opus 5.5 at low effort** (chosen). The most capable model, kept cheap through low effort and caching. One model is simpler to evaluate and cache.
- **Sonnet 5.5.** About half the cost per turn, and strong at tool use.
- **Opus 5.5 with Haiku 5.5 triage.** Cheaper at volume, but two models to evaluate, and caches don't carry across models.

## Evidence

- Prices: Opus 5.5 is $4 / $20 per million input / output tokens, with cached input at $0.20; Sonnet 5.5 is $2 / $10; Haiku 5.5 is $0.10 / $0.50. From the Claude API reference cached on 2026-10-06. [S]
- Rough cost per turn [I]: about 6k cached prompt tokens, 1k new tokens and 300 output tokens comes to about 1¢ on Opus 5.5, against about 1.6¢ for the text itself ([research 02](../../research/02-costs.md)).
- On Opus 5.5, thinking can't be turned off (effort is the only control), and its default effort is `medium`, so `low` has to be set explicitly. Forced `tool_choice` isn't allowed: use `auto` with `strict: true` tools. [S]

## Consequences

- Set `output_config.effort: "low"` explicitly, and turn on server-side refusal fallbacks.
- Tools use `strict: true` schemas, and the server still checks every call ([0007](0007-agent-claude-with-tools.md)).
- Keep the system prompt and tool list stable and first in the request, so caching works. Member context goes after them.
- Before launch: an eval set of real-style texts, and traces of every agent turn ([0026](0026-evals-and-cost-cap.md)). Raise effort only where the eval shows it helps.
- A monthly cost cap per member: US$5, decided in [0026](0026-evals-and-cost-cap.md).
