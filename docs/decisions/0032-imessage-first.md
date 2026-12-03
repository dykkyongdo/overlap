# 0032 iMessage first, the member texts first, SMS as the fallback

- **Status:** Accepted
- **Date:** 2026-11-12
- **Accepted:** 2026-12-02, by the owner, with the vendor still open and before the trial on a real iPhone that Consequences asks for. Nothing is built until a vendor is chosen and iMessage has its own design; until then overlap texts by SMS.
- **Decision:** In v1, overlap texts members by **iMessage when their phone has it**, through a managed iMessage vendor, not a Mac of our own. The vendor is open between Photon, Sendblue and Linq, and is chosen after a trial (amended 2026-11-18; this named Linq before). Everyone else gets **SMS from the verified toll-free number** ([0023](0023-texting-in-canada.md)), with the same words. To keep the iMessage number safe:
  1. **The member texts first.** Sign-up ends with a button that opens Messages with a first text already written ("Hi overlap, it's Maya"). overlap answers with its contact card. Nothing is sent by iMessage to a member who hasn't texted first; until they do, they get SMS.
  2. **Unasked passes are spread out.** The Tuesday passes ([0029](0029-weekly-rhythm-and-plan-approval.md)) go out over about 30 minutes from 6 pm, not all at once.
  3. **overlap applies to Apple Messages for Business** once the pilot has members to show, and moves iMessage there if Apple approves.

  This adds to [0005](0005-channel-sms-and-web.md): web pages and the messaging layer stay, and iMessage becomes the first channel behind that layer.

## Why it matters

The pass is the product, and how it looks in the thread shapes whether people say yes. In iMessage it shows as a card, with a blue bubble, typing dots and tapbacks. In SMS it's plain text and a raw link from an unknown number ([the mockups](../../research/16-imessage-and-rcs.md) compare the channels). The products closest to overlap went iMessage first. But Apple has no official way to send iMessage first, and it bans numbers that look like spam. Choosing iMessage changes sign-up, the weekly send, the words and which vendors hold members' texts.

## Options considered

- **iMessage first through a managed vendor, the member texts first, SMS fallback** (chosen). The look the owner wants, for about two members in three. The path Poke and Instinct took.
- **RCS first through Twilio, SMS fallback.** Official, no new vendor and no ban risk. It shows a card, tap buttons and a verified name. Whether business RCS shows properly on Canadian iPhones, and whether its links open there, is unconfirmed.
- **SMS only, as decided in 0005.** Works on every phone and is the cheapest to build. Plain text and a raw link.
- **A Mac of our own,** with BlueBubbles or Photon's open-source `imessage-kit`. Free software and no vendor, but the Mac becomes something production depends on, a ban lands on our own Apple ID with no appeal, and the open-source kit lists no SMS fallback. Fine for a prototype, not for members.
- **iMessage only.** Turns away about a third of Canadian phones, which shrinks the pool everyone is matched from. A ban would leave overlap silent.
- **Apple Messages for Business now.** Official, but the member has to start the conversation, and Apple approves case by case. Poke was approved only after it had users.

## Evidence

- 64.74% of Canadian mobile phones ran iOS in October 2026, and 35.26% Android. [V], [research 16](../../research/16-imessage-and-rcs.md). That's the national figure; the share among newcomers and 18–35s isn't known [?].
- Apple banned Lindy's iMessage account for good, with no appeal, "for sending 10K messages in 12 hours", and blamed a new account, high volume, few recipients and a lopsided send-to-receive ratio. After moving to Linq, Lindy has users text first and caps each number daily. [V], research 16.
- Vendors list five things that trigger a flag: bursts, broadcasts, following up non-responders more than 2–3 times, cold outreach, and off-hours sending. "Avoid all five and blocks are rare." When the user sends the first text, the "Report Junk" banner never shows. [V] Photon, [S] other vendors, research 16. Apple publishes none of this.
- Poke started on Linq, texts users first, and was approved as the first AI agent on Apple Messages for Business in June 2026; it pays Apple per user. [V] for Linq, [S] for the approval, research 16.
- Instinct offers iMessage, WhatsApp, SMS, email and voice from its own number. It is reported to be in Apple's approval process for Messages for Business. [S], research 14 and 16.
- Sendblue charges $100/month a line for answering texts, and full outbound is on Enterprise by quote. Linq doesn't publish prices. [V]/[S], research 16. What the pilot would cost is [?].
- Photon: free up to 10 users and $25/month up to 100, both on a managed shared number with SMS and RCS fallback and no texting first; $250/month for a dedicated line that may text up to 50 new contacts a day. Its `imessage-kit` is MIT-licensed and runs on a Mac you control. [V] its pricing page and docs, research 16. Which countries' numbers it supports isn't stated [?].
- Lindy built its own bridge on a Mac mini, rewrote it on BlueBubbles, was banned, and moved to Linq. [V], research 16.
- That the pilot as designed avoids all five triggers once the member texts first: [I], the table in research 16.

## Consequences

- **Accepting this waits on two things:** a vendor that works for about 50 members across North America, and the owner trying the sign-up flow (the member texts first) on a real iPhone. The owner tries Photon's free tier first, as the one member, at no cost. To ask whichever vendor is chosen: does it reach Canadian and US numbers, does it fall back to SMS there, where are members' texts stored, and do Tuesday's unasked passes, sent into a thread the member started, count against its outbound limits?
- **Slice 1 doesn't wait for this** (settled with the owner on 2026-11-18). Design 0001's M6 finishes on SMS, which is the fallback either way; iMessage gets its own design once this is Accepted.
- **The messaging layer from 0005 is needed now,** with two channels behind it: the vendor for iMessage and Twilio for SMS. If the vendor also sends SMS, Twilio may not be needed for members' texts [?].
- **A member id separate from the phone number** (0005) comes first. Each member records which channel last worked, and whether they've texted first.
- **Sign-up changes.** It ends with an `sms:` link carrying the first text. Until the member sends it, they're on SMS. Design 0003 (the member journey) needs this step.
- **Words stay in one place,** in two forms: an iMessage form that can use curly quotes and a pass card, and an SMS form that `smsSafe()` cleans. Rule 4 in CLAUDE.md gets a line.
- **The weekly send changes.** `PassWorkflow`'s Tuesday sends are spread over about 30 minutes. That's still "about 6 pm" in 0029.
- **Opting out works on iMessage too.** Carriers handle STOP on SMS; on iMessage overlap has to handle STOP and ARRET itself ([0023](0023-texting-in-canada.md)). The closing line CASL needs goes on unasked passes on both channels.
- **Members' texts pass through another company.** The vendor is likely in the US, so this needs checking against [0010](0010-storage-hybrid.md) and BC PIPA [?].
- **Something to watch during the pilot:** iMessage delivery failures, replies per pass for each line, and any "Report Junk". A ban means a new number and a text to members explaining it, so that text is written ahead of time.
- **RCS stays the backup,** to try for Android members and to switch to if iMessage goes badly. The phone test from research 16 is still worth doing.
- **On acceptance,** 0005 gained a line pointing here, and `docs/architecture.md` (Channel) was updated.
