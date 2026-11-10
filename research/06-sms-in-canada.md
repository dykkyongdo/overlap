# 06 Texting members in Canada: CASL, number types, RCS (November 2026)

- **Date:** 2026-11-10
- **Question:** What does CASL require in overlap's texts, and which kind of number gets texts delivered to Canadian phones?
- **Labels:** **[V]** read at the primary source today; **[S]** from search summaries or vendor pages, not re-read at the source; **[I]** our inference; **[?]** open. The CRTC's own pages returned 403 to our fetcher, so the CRTC lines are [S].

## Short answer

- **Use a verified toll-free number for the pilot.** Canadian carriers filter app-sent texts on ordinary local numbers. Twilio recommends a short code or a verified toll-free number instead [V]. Verifying a toll-free number is free and takes about 2–3 weeks [S]. A short code takes 12–16 weeks [V], so it waits until there's volume.
- **Every pass is probably a commercial message under CASL** [I]. It encourages taking part in a plan, and some plans cost money. So each one needs consent, overlap's name, and a working way to unsubscribe. Saying it only in the welcome text is likely **not** enough.
- **RCS now works on all major Canadian carriers through Twilio** (2026-10-08) [V]. It's a later channel behind the messaging layer ([0005](../docs/decisions/0005-channel-sms-and-web.md)), not a v1 change.

## CASL in a text

| Requirement | What it says | Label |
| --- | --- | --- |
| Consent | "You must obtain consent to send commercial electronic messages, including text messages." CASL is technology-neutral, so texts follow the same rules as email | [V] [ISED](https://ised-isde.canada.ca/site/canada-anti-spam-legislation/en/node/35) |
| Identification | "include your business name in commercial messages, including texts" | [V] ISED |
| Unsubscribe in **every** message | Each commercial message carries an unsubscribe mechanism, free, by the same channel or a web page. It must be "clearly and prominently" set out and "readily performed" | [S] [CRTC info session](https://www.crtc.gc.ca/eng/com500/info.htm) |
| For SMS specifically | The user "should have the choice between replying to the SMS message with the word 'STOP' or 'Unsubscribe' and clicking on a link" to a web page where they can unsubscribe | [S] [CRTC bulletin 2012-548](https://crtc.gc.ca/eng/archive/2012/2012-548.htm) |
| Honour it | Within 10 business days. The mechanism must keep working for 60 days after the message is sent | [S] |
| Honouring matters more than offering | "It is not enough for a business to simply offer their clients a 'STOP' response." | [V] ISED |
| Identification when space is short | The 2012-548 bulletin allows the sender's details to sit on a web page linked from the message when including them is impractical | [S] |
| French keywords | Vendors say ARRET should also work. Not found in CRTC text | [S] |
| Quiet hours | Not in CASL. Twilio: send "during the recipient's daytime hours unless the message is urgent". overlap's 9-to-9 rule already covers it | [V] [Twilio CA](https://www.twilio.com/en-us/guidelines/ca/sms) |

**Enforcement history.** In Compu-Finder (FCA, 2020) a broken second unsubscribe link in each message was a violation, and the CRTC acted against Rogers over a mechanism that couldn't be "readily performed" [S] ([Torys](https://www.torys.com/insights/publications/2020/06/fca-confirms-casl-is-constitutional-but-limits-business-communications-exemption), [Bennett Jones](https://www.bennettjones.com/Blogs-Section/Unsubscribe-Problems-Nets-Telecommunications-Provider-Under-Anti-spam-Law)).

**What this means for the copy** [I]:

- End each pass with something short like `overlap. STOP to stop texts` and keep the pass link, whose page has an unsubscribe button. That gives both the STOP reply and the web page the CRTC describes, for about 25 characters. The page must also show overlap's mailing address ([note 13](13-open-questions-checked.md) §2).
- Replies inside a conversation the member started ("anything this weekend?" → answer) are closer to a requested message. Treat them the same anyway; it's cheaper than arguing case by case.
- STOP, ARRET and UNSUBSCRIBE should all work, and START or UNSTOP should resubscribe. Twilio handles the English keywords on long codes and toll-free by default [?, check in the console]; ARRET may need our own handling.
- Record when and how each member consented (the sign-up page, its wording, the time). CASL puts the burden of proving consent on the sender [S].

## Which number

| Type | Canada support | Notes | Label |
| --- | --- | --- | --- |
| Local long code | Yes | "Canadian mobile carriers enforce strict filtering on A2P messages." Twilio's 2017 post: carriers treat "long codes are only for person-to-person messages" | [V] Twilio CA, [V] [Twilio blog 2017](https://www.twilio.com/en-us/blog/insights/compliance/due-to-casl-canadian-carriers-might-be-locking-out-your-users-html) |
| Toll-free | Yes, "Requires Verification" | Free verification, ~2–3 weeks. Handset-level delivery receipts | [V] provisioning, [S] timing |
| Short code | Yes, 12–16 weeks to provision | Messages over 160 ASCII characters "will not be delivered" | [V] |
| Alphanumeric sender | Not supported | | [V] |
| 10DLC registration | Only for texts to **US** numbers | Canada-only senders aren't required to register, but unregistered long-code traffic is still filtered | [S] |

Other points from Twilio's Canada page [V]: two-way SMS and MMS are supported; concatenated long texts are supported "for certain sender ID types"; Twilio doesn't check for landlines; the forbidden-content list (adult, cannabis, firearms, high-risk finance) applies to every number type.

Vendors claim filtering starts at 100–250 messages a day per unregistered number [S, unverified]. The pilot is below that, but a toll-free number avoids depending on it.

## RCS

- Twilio: RCS is supported on "all major Canadian carriers", with Rogers added on 2026-10-08. Senders already approved by the other carriers were submitted to Rogers automatically [V] ([changelog](https://www.twilio.com/en-us/changelog/rcs-messaging-now-supports-rogers-canada)).
- TELUS launched RCS for Business in May 2025 [S]. Sinch reached all Tier 1 Canadian carriers on 2026-09-24 [S].
- iOS 26.5 (May 2026) brought end-to-end encrypted RCS on Bell, Rogers and Telus [S]. RCS business messages reach iPhones too.
- RCS gives a verified brand name, logo and buttons ("I'm in" as a tap in the thread), with SMS as the fallback [I]. That fits [0006](../docs/decisions/0006-one-pass-for-everything.md) well. Prices are in [note 13](13-open-questions-checked.md) §6 [V]; how a fallback SMS is billed isn't stated [?].

## Disagrees with

- [0003](../docs/decisions/0003-canada-first.md) line 19, "Canadian local numbers can text Canadian numbers without registration": true, but unregistered long-code traffic is still filtered (the 10DLC row above).
- [design 0001](../docs/design/0001-ask-get-a-pass-go.md) §6, "How to stop is said once, in the welcome text" and "The CASL requirements haven't been checked yet. [?]": this note and [note 13](13-open-questions-checked.md) §2 check them, and point to an unsubscribe in every pass.

## Fed into

- [design 0001](../docs/design/0001-ask-get-a-pass-go.md): unsubscribe wording on every pass, ARRET handling, consent record.
- [0005](../docs/decisions/0005-channel-sms-and-web.md) and the open question "A local Canadian number or a verified toll-free number?" → toll-free.
- [backlog: more channels](backlog.md#more-channels): RCS.
