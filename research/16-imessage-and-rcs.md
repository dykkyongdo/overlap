# 16 iMessage or RCS as the main channel (November 2026)

- **Date:** 2026-11-12
- **Question:** Should overlap's passes go out by iMessage first, by RCS first, or stay on SMS? What do the iMessage vendors cost, how likely is a ban, and is business RCS ready for iPhones in Canada?
- **Fed into:** [0032](../docs/decisions/0032-imessage-first.md) (Accepted on 2026-12-02), which adds to [0005](../docs/decisions/0005-channel-sms-and-web.md). Builds on [note 06](06-sms-in-canada.md) (RCS on Canadian carriers) and [note 13](13-open-questions-checked.md) §6 (RCS prices).

## In short

- **About 65% of Canadian phones are iPhones:** 64.74% iOS and 35.26% Android in October 2026 [V] ([StatCounter](https://gs.statcounter.com/os-market-share/mobile/canada)). With iMessage first, about one member in three would get the SMS fallback. That's a national figure, not one for newcomers or 18–35s [?].
- **Apple has no official way for a business to send iMessage first.** Every iMessage API runs real Macs and Apple IDs on Apple's private frameworks, so Apple can block it at any time [S].
- **Apple bans accounts for the pattern overlap sends in.** Lindy's account was banned for good, with no appeal, "for sending 10K messages in 12 hours". It blamed "a new account, high volume, low recipient diversity, and a lopsided send-to-receive ratio" [V] ([Lindy, 2026-03-16](https://lindy.ai/blog/imessage-api-three-rewrites-one-apple-ban-and-what-actually-works)). overlap's Tuesday 6 pm passes are outbound, unasked, and go to many people at once ([0029](../docs/decisions/0029-weekly-rhythm-and-plan-approval.md)), so they look like that unless the member texts first (see "Checked against overlap's pilot").
- **Business RCS is official and covers Canada's major carriers through Twilio**, with SMS fallback on the same sender pool ([note 06](06-sms-in-canada.md)) [V]. Twilio is already overlap's provider. Business RCS on iPhones in Canada is claimed by TELUS [S], and its links may not open on iPhone [S]. That matters, because the pass is a link.
- **The ban risk comes from cold, bursty, one-way sending,** and the pilot can avoid all of that if the member texts first. Vendors' guidance is in "What keeps a number alive" [V]/[S].
- **Poke and Instinct went iMessage first,** with other channels alongside. Poke moved from Linq to Apple's official Messages for Business in June 2026, and Instinct is reported to be applying [S]. That's the path this note suggests.
- **Before choosing a primary channel,** send one test pass from a Twilio RCS test sender to an iPhone on each of Bell, Rogers and TELUS (see "Still open").

## iMessage

### How the vendors work

There is no public iMessage API. Vendors run Mac minis, and sometimes paired iPhones, signed in to Apple IDs, and send through undocumented frameworks [S] ([Sendblue](https://www.sendblue.com/blog/imessage-api-without-mac), [Lindy engineering](https://www.lindy.ai/engineering/imessage-api)). In 2024 Apple blocked the Macs Beeper used for iMessage, and Beeper dropped the feature [S] ([9to5Google](https://9to5google.com/2024/01/26/beeper-imessage-disabled-apple-ban/)).

### Vendors

| Vendor | Price | Outbound (business texts first) | SMS fallback | Canada | Label |
| --- | --- | --- | --- | --- | --- |
| Sendblue | Sandbox free. "AI Agent" $100/month a line, "inbound-first". Enterprise custom | Only Enterprise lists "full outbound messaging" | "$0 SMS fallback fees"; each line sends iMessage, SMS and RCS | Not mentioned; the FAQ says number prices vary by country | [V] [pricing](https://sendblue.com/pricing) |
| Linq | Not published; custom quote after a 7-day trial | Not stated | "RCS and SMS fallback for Android users" | Not stated | [S] [Linq](https://linqapp.com/imessage-api) |
| Photon | Free up to 10 users; Pro $25/month up to 100 users; Business $250/month a line; Enterprise custom (added 2026-11-18) | Free and Pro: no. Business: up to 50 new contacts a line a day | Listed on every plan | Not stated | [V] [pricing](https://photon.codes/pricing) |
| LoopMessage | Reported $59.99 or $99.99/month, plus $15/month each for a number, SMS fallback and RCS | Not stated | Paid add-on | Not stated | [S] from a competitor, [Blooio](https://blooio.com/compare/blooio-vs-loopmessage) |

The price the pilot needs, outbound to Canadian numbers, isn't published by any of them [?]. A third-party blog reports outbound quotes from "$50 to $1,000+ per line" [S, anecdotal] ([getkanal](https://getkanal.com/blog/sendblue-pricing)).

### Running our own Mac (added 2026-11-18)

The vendors aren't the only way: the same bridge runs on a Mac of our own. BlueBubbles is free and self-hosted and needs a Mac that stays on [S] ([Linq](https://linqapp.com/blog/send-imessage-programmatically), [Sendblue](https://www.sendblue.com/blog/imessage-api-without-mac)). Photon's `imessage-kit` is MIT-licensed, macOS only, and reads the local Messages database and drives Messages by AppleScript [V] ([docs](https://photon.codes/docs/opensource/imessage-kit)); its pricing page lists no cold outreach and no SMS fallback for it [V]. Lindy went this way first, a Swift daemon on a Mac mini and then BlueBubbles, before its ban and the move to Linq [V] ([Lindy](https://lindy.ai/blog/imessage-api-three-rewrites-one-apple-ban-and-what-actually-works)). For overlap [I]: fine for a prototype with the owner as the one member; for members it makes a Mac at home part of production and puts the ban on our own Apple ID.

### What keeps a number alive

Apple publishes no iMessage API, no rate limits, no list of what causes a ban, and no appeals process [S] ([Blooio](https://docs.blooio.com/guides/messaging-safety), [Lindy](https://lindy.ai/blog/imessage-api-three-rewrites-one-apple-ban-and-what-actually-works)). Everything below comes from vendors and from Lindy's experience. It's the best available, not Apple's rules.

After its ban, Lindy moved to Linq and changed how it sends [V] ([Lindy engineering](https://www.lindy.ai/engineering/imessage-api)):

- "users text the system first (so Apple sees reciprocal conversations, not one-way blasts)"
- eight numbers, each with "a daily message cap per number"
- it watches the send-to-receive ratio, with a rough limit of "ten outbound messages per inbound message" (Lindy's estimate, not Apple's figure)

Photon, an iMessage vendor, lists what triggers a flag [V] ([Photon](https://photon.codes/docs/best-practices/imessage-deliverability)), "Avoid all five and blocks are rare":

1. Burst sending, "100+ messages from one line in a tight window"
2. Broadcasting with no conversation
3. Following up with non-responders more than 2–3 times
4. Cold outreach to people who never opted in
5. Off-hours sending, such as 3 a.m.

Photon's other guidance [V]:

- "Inbound-first integrations never surface the 'Report Junk' banner." When the business texts first, the banner shows and "often gets tapped after a couple of unanswered messages". Use a pre-filled `sms:` link so the user sends the first text.
- Send your contact card after the first exchange. Once the user saves it, the "Report Junk" banner never shows.
- Aim for at least three messages from the user in each conversation.
- No links or media in the first message: "Apple suppresses link-clicking until a reply arrives".
- New conversations are capped at 50 per line per day; replies in existing conversations don't count. One line handles 400–500 users in moderate conversational use. 5,000 outbound a day per server is a hard limit.
- A line with no traffic for about two months gets deactivated.
- "Use A2P channels such as Twilio for cold outreach, and reserve iMessage for warm conversations."

Other vendors agree on the direction but give different numbers [S]: Linq a 15% minimum reply rate ([Linq](https://help.linqapp.com/flagged-number)). Sendblue stops a line after 150 outbound in a row without a reply, and allows 200 contacts a day a line after 24 hours of silence ([Sendblue](https://docs.sendblue.com/limits/)). Blooio suggests a new number starts at 10–20 new conversations a day and ramps up ([Blooio](https://help.blooio.com/getting-started)).

### Checked against overlap's pilot [I]

| Trigger | overlap as designed | Change needed for iMessage |
| --- | --- | --- |
| Cold outreach | Members sign up on the web, then we text first | Sign-up ends with an `sms:` link that has the first text ready ("Hi overlap, it's Maya"), so the member starts the thread. Ditto does this with a join code ([note 14](14-instinct-and-ditto.md)). Reply with our contact card |
| Burst | About 50 members, at most 2 passes a week, about 6 pm Tuesday ([0029](../docs/decisions/0029-weekly-rhythm-and-plan-approval.md)) | Spread over about 30 minutes. At 50 members it stays under the 100-message burst and 50 new conversations a day, and they aren't new conversations anyway |
| Non-responders | Three ignored passes pause the member ([0031](../docs/decisions/0031-pass-rules-tap-ignored-counts-english.md)) | Already within "2–3" |
| Off-hours | Texts only between 9 am and 9 pm (rule 7) | None |
| Broadcast | Each pass is personal, with that member's own reason | None. The answer to a pass is IN, PASS or a question, so members reply often |
| Link in first message | The pass link goes in a pass, never in the first message | None, as long as the member's first text starts the thread |

So the pilot can avoid all five triggers with one design change: the member texts first [I]. Two risks remain: Apple's rules aren't published and can change, and a ban still means a new number. The SMS fallback stops the product going silent but doesn't keep the thread.

### How Poke and Instinct do it

- **Poke** started on Linq: it "leverages Linq, a solution that enables AI assistants to live within messaging apps" [V] ([TechCrunch, 2026-04-08](https://techcrunch.com/2026/04/08/poke-makes-ai-agents-as-easy-as-sending-a-text/)). The member enters a phone number on poke.com and there's no app. Poke texts first too: alerts, reminders, a news summary [V].
- **Poke then went official.** On 2026-06-04 Apple approved it as the first AI agent on Apple Messages for Business. Poke "will pay Apple on a per-user basis". Apple required it to offer live support when needed, say it is an AI, submit testimony from its messaging providers, and follow Apple's interface guidelines. "The approval does not mean Apple has opened iMessage to any AI agent." [S] ([iGeeksBlog](https://www.igeeksblog.com/apple-poke-messages-business-ai-agent/), citing TechCrunch)
- **Instinct** offers iMessage, WhatsApp, SMS, email and voice, from "its own phone number" ([note 14](14-instinct-and-ditto.md)) [S]. It hasn't said how it sends iMessage today [?]. On 2026-10-26 it was reported to be in Apple's approval process for Messages for Business, which would make it the second agent there after Poke. Apple hasn't confirmed this [S] ([RuntimeWire](https://runtimewire.com/article/instinct-apple-messages-for-business-integration), [Jane Manchun Wong](https://x.com/wongmjane/status/2114862984451465381)).
- **The pattern** [I]: start on a managed iMessage vendor (Linq), with the member texting first. Keep SMS and WhatsApp alongside so nobody is shut out. Move to Apple Messages for Business once the product is proven, which removes the ban risk. Apple approves this case by case, so overlap could only apply once it has members.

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

- **Follow Poke's and Instinct's path.** iMessage first through a managed vendor (Linq is the one Poke and Lindy used). The member texts first at sign-up, then we send our contact card. Tuesday passes go out over about 30 minutes. SMS fallback on the toll-free number keeps Android users and anyone who isn't on iMessage. Apply to Apple Messages for Business once overlap has members to show.
- **With the member texting first, the pilot avoids every ban trigger vendors list.** Even so, the risk isn't zero: Apple's rules are unpublished, and a ban means a new number.
- **RCS stays the official option to try alongside,** for the Android third. It's also what to switch to if iMessage goes badly. It needs the phone test below.
- **Either way,** the messaging layer and a member id separate from the phone number ([0005](../docs/decisions/0005-channel-sms-and-web.md)) come first, and the words stay in one place with a plainer SMS version.

## Still open

- **Phone test:** a Twilio RCS test sender, one pass to an iPhone (iOS 26.5+) and an Android phone on each of Bell, Rogers and TELUS. Does it arrive as RCS with the logo, and does the pass link open?
- **Vendor trial and quotes:** Photon's free tier first, with the owner as the one member; then outbound iMessage to Canadian and US numbers from Photon, Sendblue or Linq, for about 50 members and 2 passes a week each. No vendor page read says which countries it supports [?].
- **Apple's Business Register and Messages for Business documentation,** read at the source: can an invitation start a conversation with a number the member gave us, and what did Apple ask of Poke? TechCrunch's original report on Poke's approval wasn't read (AppleInsider was blocked to our fetcher).
- **A Linq quote and its rules** for about 50 Canadian members who text first. Do they offer SMS fallback in Canada? Linq's best-practices page has moved (404).
- **iPhone share among newcomers and 18–35s in Vancouver,** rather than the national figure.
- How Twilio bills an RCS message that falls back to SMS (already in the README's list).
