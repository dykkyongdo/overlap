# 0023 Texting in Canada: a toll-free number, and CASL on every pass

- **Status:** Accepted
- **Date:** 2026-11-10
- **Amended:** 2026-11-13: the review time, and a local number for testing only (Consequences).
- **Decision:** Four things, all before the first real text:
  1. **A verified toll-free number** for the pilot, not a local one. A short code waits for volume.
  2. **Every pass says who it's from and how to stop.** Each pass ends with a short line such as `overlap. STOP to stop texts`, and its pass page shows overlap's name, mailing address, a contact and an unsubscribe button. **Replies in a conversation the member started carry no such line**, so most texts stay clean. A reply that offers plans links to a page with the same details and button.
  3. **STOP and ARRET both work.** Texts go through a Twilio Messaging Service with Advanced Opt-Out, with ARRET added and a French reply. START and UNSTOP resubscribe.
  4. **Consent is recorded** at sign-up: the page's wording and the time, kept with the member.

  This replaces the line in [design 0001](../design/0001-ask-get-a-pass-go.md) §6 that how to stop is said once, in the welcome text.

## Why it matters

A pass encourages someone to take part in a plan, and some plans cost money, so it is probably a commercial message under Canada's anti-spam law. That law sets what each message must carry, and puts the burden of proving consent on the sender. Separately, Canadian carriers filter app-sent texts on ordinary local numbers, so the number type decides whether passes arrive at all.

## Options considered

**The number:**

- **Verified toll-free** (chosen). Free to verify, about 2–3 weeks, US$2.15 a month.
- **Local long code.** Looks friendlier, but carriers filter it.
- **Short code.** Best delivery, but 12–16 weeks and about US$1,000 a quarter.

**The unsubscribe:**

- **A short line in every pass, plus the pass page; nothing on replies** (chosen). About 25 characters, on at most two texts a week per member. The line and the page meet both readings of the rules for passes. Leaving it off replies is the owner's call for how the texts read; a reply that offers plans leans on its linked page (regulations s. 2(2)).
- **A short line in every text, replies included.** The safest reading, since the exemptions for requested messages lift the consent rule only. Not chosen: every text in a conversation would end with it.
- **The pass page only.** The regulations allow the details and the unsubscribe on a linked page when the message has no room. Shorter, but it leans on "not practicable", which a text with room to spare may not meet.
- **Once, in the welcome text** (design 0001 today). Likely not enough.

## Evidence

- "Canadian mobile carriers enforce strict filtering on A2P messages"; Twilio recommends a short code or a verified toll-free number ([research 06](../../research/06-sms-in-canada.md)). [V]
- Toll-free verification takes about 2–3 weeks. [S]
- A commercial electronic message is one that "has as its purpose, or one of its purposes, to encourage participation in a commercial activity" (Act s. 1(2)); each needs consent, identification, a contact and an unsubscribe (s. 6) ([research 13](../../research/13-open-questions-checked.md)). [V]
- Identification includes "the mailing address", and the details and unsubscribe may sit on a linked web page "If it is not practicable to include" them (regulations s. 2). [V]
- The unsubscribe is honoured within 10 business days and stays valid for 60 days (s. 11); the sender "has the onus of proving" consent (s. 13). [V]
- That a pass counts as a commercial message is our reading, not a ruling. [I]
- Twilio's default opt-out words don't include ARRET; Advanced Opt-Out takes extra keywords and French replies. [V]
- Whether STOP on a Canadian toll-free number blocks at the carrier, as on US ones: [?]
- CRTC bulletin 2012-548 couldn't be read at the source. [S]
- A text costs about 1.5–1.7 cents a segment either way. [V]
- Instinct and Ditto state the STOP opt-out once, in their terms, and promise no line in each message. Both are US companies, mostly on iMessage, and neither publishes its number type, so they aren't a guide for Canadian SMS ([research 14](../../research/14-instinct-and-ditto.md)). [V] for their terms, [I] for the conclusion.

## Consequences

- **Start the toll-free verification early.** Twilio says it reviews "within three business days" [V] ([research 17](../../research/17-deploying-slice-1.md), section 4), not the 2–3 weeks above [S]; applied for in M6.
- **Added 2026-11-13: a local number for testing only.** Until the toll-free number is verified, M6 uses a local number that can text only the owner's phone (an allow-list in the code). No member is ever texted from it; members only get the toll-free number.
- **overlap needs a mailing address** before the first text. Which address is the owner's call.
- **Added 2026-11-11:** overlap runs as a sole proprietorship for the pilot (the owner's choice). Since 2026-02-17 Twilio asks for a business registration number on new toll-free submissions, except from sole proprietorships [S] ([research 15](../../research/15-product-review.md)); read the form in the console before submitting. Revisit the legal form before charging money.
- `packages/shared/src/copy.ts` gains the closing line on every pass; the tests check that every pass still fits in two segments.
- The pass page gains the identification block and an unsubscribe button.
- `people` gains the consent wording and time, by migration ([0017](0017-migrations-dbmate.md)).
- The inbound webhook reads Twilio's `OptOutType` and sets `people.status`; the agent's own "stop texting me" path stays as the second route ([0020](0020-reply-handling.md)).
- Replies inside a conversation the member started carry no closing line. A reply that offers plans always includes a link whose page has the identification block and the unsubscribe button; a reply that only sorts out logistics ("2:30 it is") has neither. Whether that satisfies the law for replies is our reading [I]: confirm it with a lawyer before launch, and if the answer is no, the line goes on those replies too (one change in `copy.ts`).
- RCS stays in the [backlog](../../research/backlog.md#more-channels).
- Closes the open question "A local Canadian number or a verified toll-free number?".
