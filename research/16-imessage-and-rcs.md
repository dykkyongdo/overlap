# 16 iMessage or RCS as the main channel (November 2026)

- **Date:** 2026-11-12
- **Question:** Should overlap's passes go out by iMessage first, by RCS first, or stay on SMS? What do the iMessage vendors cost, how likely is a ban, and is business RCS ready for iPhones in Canada?
- **Fed into:** a proposed change to [0005](../docs/decisions/0005-channel-sms-and-web.md) (not written yet). Builds on [note 06](06-sms-in-canada.md) (RCS on Canadian carriers) and [note 13](13-open-questions-checked.md) §6 (RCS prices).

## In short

- **About 65% of Canadian phones are iPhones:** 64.74% iOS and 35.26% Android in October 2026 [V] ([StatCounter](https://gs.statcounter.com/os-market-share/mobile/canada)). With iMessage first, about one member in three would get the SMS fallback. That's a national figure, not one for newcomers or 18–35s [?].
- **Apple has no official way for a business to send iMessage first.** Every iMessage API runs real Macs and Apple IDs on Apple's private frameworks, so Apple can block it at any time [S].
- **Apple bans accounts for the pattern overlap sends in.** Lindy's account was banned for good, with no appeal, "for sending 10K messages in 12 hours". It blamed "a new account, high volume, low recipient diversity, and a lopsided send-to-receive ratio" [V] ([Lindy, 2026-03-16](https://lindy.ai/blog/imessage-api-three-rewrites-one-apple-ban-and-what-actually-works)). overlap's Tuesday 6 pm passes are outbound, unasked, and go to many people at once ([0029](../docs/decisions/0029-weekly-rhythm-and-plan-approval.md)).
- **Business RCS is official and covers Canada's major carriers through Twilio**, with SMS fallback on the same sender pool ([note 06](06-sms-in-canada.md)) [V]. Twilio is already overlap's provider. Business RCS on iPhones in Canada is claimed by TELUS [S], and its links may not open on iPhone [S]. That matters, because the pass is a link.
- **Before choosing a primary channel,** send one test pass from a Twilio RCS test sender to an iPhone on each of Bell, Rogers and TELUS (see "Still open").

## iMessage

### How the vendors work

There is no public iMessage API. Vendors run Mac minis, and sometimes paired iPhones, signed in to Apple IDs, and send through undocumented frameworks [S] ([Sendblue](https://www.sendblue.com/blog/imessage-api-without-mac), [Lindy engineering](https://www.lindy.ai/engineering/imessage-api)). In 2024 Apple blocked the Macs Beeper used for iMessage, and Beeper dropped the feature [S] ([9to5Google](https://9to5google.com/2024/01/26/beeper-imessage-disabled-apple-ban/)).

### Vendors

| Vendor | Price | Outbound (business texts first) | SMS fallback | Canada | Label |
| --- | --- | --- | --- | --- | --- |
| Sendblue | Sandbox free. "AI Agent" $100/month a line, "inbound-first". Enterprise custom | Only Enterprise lists "full outbound messaging" | "$0 SMS fallback fees"; each line sends iMessage, SMS and RCS | Not mentioned; the FAQ says number prices vary by country | [V] [pricing](https://sendblue.com/pricing) |
| Linq | Not published; custom quote after a 7-day trial | Not stated | "RCS and SMS fallback for Android users" | Not stated | [S] [Linq](https://linqapp.com/imessage-api) |
| LoopMessage | Reported $59.99 or $99.99/month, plus $15/month each for a number, SMS fallback and RCS | Not stated | Paid add-on | Not stated | [S] from a competitor, [Blooio](https://blooio.com/compare/blooio-vs-loopmessage) |

The price the pilot needs, outbound to Canadian numbers, isn't published by any of them [?]. A third-party blog reports outbound quotes from "$50 to $1,000+ per line" [S, anecdotal] ([getkanal](https://getkanal.com/blog/sendblue-pricing)).

### What keeps a number alive

After its ban, Lindy moved to Linq and changed how it sends [V] ([Lindy engineering](https://www.lindy.ai/engineering/imessage-api)):

- "users text the system first (so Apple sees reciprocal conversations, not one-way blasts)"
- eight numbers, each with "a daily message cap per number"
- it watches the send-to-receive ratio, with a rough limit of "ten outbound messages per inbound message" (Lindy's estimate, not Apple's figure)

What this means for overlap [I]:

- Sign-up would have to end with the member texting us first, the way Ditto's join code works ([note 14](14-instinct-and-ditto.md)).
- The Tuesday sends would be spread over several numbers or a longer window, which conflicts with "about 6 pm".
- Ignored passes lower the ratio. The rule that pauses after three ignored passes ([0031](../docs/decisions/0031-pass-rules-tap-ignored-counts-english.md)) helps.
- If a number is banned, members lose the thread they know and hear from a new number. The SMS fallback stops the product going silent but doesn't stop that.

### Apple Messages for Business

This is the official route, but the customer starts the conversation, from a Message button, a registered phone number or a Messages link [S] ([Sendblue](https://www.sendblue.com/blog/apple-messages-for-business-vs-imessage-api), [Linq docs](https://docs.linqapp.com/channel/amb/)). Sources disagree on how far the "Business Updates" exception goes: an invitation sent to a number the customer gave [S] ([Quiq](https://knowledge.quiq.com/docs/platform-specific-outbound-capibilities)), or only transactional messages inside an existing conversation [S] (Sendblue). It needs an Apple Business Register account, and Apple reviews applications [S]. Unasked passes probably don't qualify [I]. Apple's own documentation wasn't read [?].

## RCS

Additions to [note 06](06-sms-in-canada.md):

- Twilio added RCS to Canadian numbers on 2026-02-26 and Rogers on 2026-10-08. "Twilio cannot provide an SLA or guarantee Sender approval by carriers." [V] ([changelog](https://www.twilio.com/en-us/changelog/introducing-rcs-messaging-to-canada))
- Twilio's fallback: with an approved RCS sender and an SMS number in one sender pool, Twilio tries RCS first and sends SMS when RCS isn't available [V] ([docs](https://www.twilio.com/docs/bulk-messaging/channel-fallback)). Above the RCS sender's rate limit, texts to RCS phones "may begin to fallback to SMS/MMS without an attempt made on the RCS channel" [V] ([Twilio FAQ](https://www.twilio.com/en-us/blog/insights/best-practices/frequently-asked-rcs-questions)). The toll-free number from [0023](../docs/decisions/0023-texting-in-canada.md) would be that SMS sender.
- iPhones: iOS 26.5 brought encrypted RCS on Bell, Rogers, TELUS and their brands [S] ([MobileSyrup](https://mobilesyrup.com/2026/05/11/canadian-carriers-now-support-encrypted-rcs-ios-26/)); that covers person-to-person chats. TELUS says it was the first Canadian carrier with RCS for Business "on compatible Android and Apple devices" (May 2025) [S, page blocked to our fetcher]. Vendors say verified business RCS on iPhone is "rolling out by carrier and market" [S], and that links in RCS business messages may not be clickable on iPhone [S] ([Infobip](https://www.infobip.com/blog/apple-rcs)).
- Price: RCS Basic is about the same as an SMS segment and has no 160-character segments ([note 13](13-open-questions-checked.md) §6) [V]. How a fallback SMS is billed is still unstated [?]. AWS bills only the message that arrives [V] ([AWS](https://docs.aws.amazon.com/sms-voice/latest/userguide/rcs-billing.html)), but Twilio may not.

## Side by side for overlap

| | iMessage first (vendor), SMS fallback | RCS first (Twilio), SMS fallback | SMS only (today) |
| --- | --- | --- | --- |
| Reaches | iPhones by iMessage (about 65%), the rest by SMS | Android and, if confirmed, iPhone by RCS; the rest by SMS | Everyone |
| Looks like | Blue bubble, link preview card, typing dots, tapbacks | Verified name and logo, rich card, tap buttons | Number, plain text, raw link |
| Official | No: Apple can ban the number | Yes: carriers approve the sender | Yes |
| Unasked Tuesday passes | Ban risk; needs the member to text first, caps, spreading over several numbers | Fine within the sender's rate limit | Fine on a verified toll-free number |
| Cost | $100+/month a line; outbound priced by quote [?] | About an SMS segment a message [V] | 1.5–1.7¢ a segment [V] |
| New vendor | Yes, and it would take over SMS too or run beside Twilio | No | No |
| Setup time | Days (vendor onboarding) [S] | Carrier approval, no SLA [V] | Toll-free verification, 2–3 weeks [S] |

## What this suggests [I]

- **RCS first through Twilio is the low-risk way to get most of the iMessage look:** a rich pass card, tap-to-reply, a verified name, no new vendor, no ban risk, and SMS fallback on the number already planned. Two things decide it, and both need a real phone test: business RCS showing on Canadian iPhones, and the pass link opening there.
- **iMessage first is the best-looking option for about two members in three,** but only if sign-up ends with the member texting us first and the Tuesday sends are spread out. Choose it knowing a ban means a new number, not just slower texts.
- **Either way,** the messaging layer and a member id separate from the phone number ([0005](../docs/decisions/0005-channel-sms-and-web.md)) come first, and the words stay in one place with a plainer SMS version.

## Still open

- **Phone test:** a Twilio RCS test sender, one pass to an iPhone (iOS 26.5+) and an Android phone on each of Bell, Rogers and TELUS. Does it arrive as RCS with the logo, and does the pass link open?
- **Vendor quotes:** outbound iMessage to Canadian numbers from Sendblue and Linq, for about 50 members and 2 passes a week each.
- **Apple's Business Register and Messages for Business documentation,** read at the source: can an invitation start a conversation with a number the member gave us?
- **iPhone share among newcomers and 18–35s in Vancouver,** rather than the national figure.
- How Twilio bills an RCS message that falls back to SMS (already in the README's list).
