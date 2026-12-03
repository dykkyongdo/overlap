# 0005 Channel: SMS and web, behind one messaging layer

- **Status:** Accepted
- **Date:** 2026-11-09
- **Added to:** 2026-12-02, by [0032](0032-imessage-first.md): iMessage becomes the first channel behind the messaging layer, with SMS as the fallback.
- **Decision:** In v1, members reach overlap by SMS plus web pages (sign-up, the pass page, hosting), with nothing to install. All sending and receiving goes through one messaging layer, so iMessage, WhatsApp or a native app can be added later without changing product logic.

## Why it matters

The channel shapes cost, reach and what a message can look like. Designing the layer now avoids a rewrite when a second channel comes.

## Options considered

- **SMS and web, with a channel layer for later** (chosen).
- **SMS and web only.** The same for v1, without planning for other channels.
- **Native app.** Rich screens and push notifications, but it contradicts "nothing to install".

## Evidence

- An outbound Canadian SMS costs about 1.5 to 1.7¢ a segment: $0.0083 plus a carrier fee of $0.0064 to $0.0087 ([research 13](../../research/13-open-questions-checked.md), from Twilio's pricing page). [V]

## Consequences

- Product code talks to a channel interface (send, receive, delivery status), never to Twilio directly. Twilio is the only implementation in v1.
- Every text a member receives still comes from one place for words, and `smsSafe()` stays.
- Member identity is a phone number in v1. A separate member id is needed before a second channel arrives.
