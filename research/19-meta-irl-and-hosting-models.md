# 19 Meta's IRL app, and how other products handle hosting (December 2026)

- **Date:** 2026-12-01
- **Question:** Meta is reported to be launching an events app called IRL. What does that change for overlap, and how should overlap do the hosting side, given how Partiful, Luma, Meetup, Pie, RealRoots, Timeleft and 222 do it?
- **Fed into:** [0035](../docs/decisions/0035-an-ai-social-agent-asking-first.md), [0036](../docs/decisions/0036-approve-a-source-for-asked-answers.md), [0037](../docs/decisions/0037-hosting-overlap-runs-the-plan.md) (all Accepted on 2026-12-02).
- **Labels:** **[V]** read on the company's own page on 2026-12-01, **[S]** secondhand (a search summary, a review or the press), **[I]** inferred, **[?]** unverified. Prices and programme terms change often; re-check before relying on one.

## In short

- **Meta's IRL is a browse app for events that already exist** [S]. It is reported to launch on 2027-04-27. Nothing reported has it introducing strangers or running plans.
- **Four hosting models are in use:** a free tool for hosts, hosts who pay, hosts who are paid, and no host at all. Each fails overlap in a different place (section 3).
- **A fifth fits better [I]:** overlap runs the plan, and one member who is going is asked to greet.
- **Meeting the same people again is the weak point of every product looked at** [S], which matches [note 15](15-product-review.md).
- **Three texting agents now introduce people one to one** (Series, Boardy, Buddito) [V for what each site says]. None runs a group plan.

## 1. Meta's IRL

All [S], from small news sites repeating one report in the last days of November 2026. The App Store listing itself was not read.

- A standalone app listed on the App Store with an expected release of 2027-04-27. One site says it is in beta; the others don't.
- Browse local events (live music, markets, festivals, trivia nights), mark interest, share an event with friends, a map of what is nearby, follow venues, filter by category and by free.
- It draws on event data from Facebook and Instagram, and is described as aimed at younger users and as a rival to Partiful and Eventbrite.
- Launch countries: not reported [?].

**For overlap [I]:** "knowing what's on" stops being an edge the day this ships in Canada. What it doesn't do, as reported: pick one plan for one person and say why, find someone to walk in with, or bring the same people back together.

## 2. What each product does about hosts

| Product | Hosting model | What its own page or the press says | Label |
| --- | --- | --- | --- |
| Partiful | A free tool. The host brings their own guests | "Create for free", "Takes 30 seconds", "Send them a link. No app needed", text blasts, automated reminders, questions asked at RSVP | [V] |
| Luma | A free tool, with a paid tier | Free: unlimited events and guests, reminders by email, SMS and WhatsApp, approval before registration, a 5% fee on paid events. Plus is US$59 a month billed yearly, with no fee | [V] |
| Meetup | Hosts pay | Organiser prices rose on 2024-06-06, "for the first time since 2019" [V, Meetup's blog]. A price tracker lists about US$45 a month, and Trustpilot reviewers describe closing groups over the price [S] | mixed |
| Pie | Hosts are paid | 2024: US$5 to 10 per RSVP from a US$1M fund; the founder said the business model that pays for it was not worked out [V, TechCrunch 2024-11-19]. Now: points worth US$1 each as gift cards, 1 per "yes" RSVP, 10 for an invite-only plan, 50 for a public one, capped at 3,500 a month, and "Plan must have at least 2 'Yes' RSVPs to qualify" [V, Pie's Creator Club page] | [V] |
| RealRoots | Paid guides, members pay | Guides are paid "$20-25/hr in most cities" for groups of 5 to 10 [V]. Members pay about US$25 for a first meeting and about US$289 for 6 to 8 weeks with the same group; some groups keep meeting afterwards and some stop when the paid sessions end [S, one newsletter's review of Reddit and YouTube accounts] | mixed |
| Timeleft | No host | "We'll match you with your group and handle the details"; the venue and the group are shown just before [V]. Reviews: the table "resets every week", one reviewer's whole table didn't come, and a table depends on its loudest or quietest person [S] | mixed |
| 222 | No host | The site says only "let us plan" [V]. Members pay a small fee and venues pay to partner [S]; [note 08](08-friend-apps-and-safety.md) has more | mixed |

## 3. The models against overlap's situation

Desk testing only: each model read against what overlap will face. No member has tried any of it. [I] throughout.

| Situation | Open listings | Paid hosts | No host | Member hosts, agent helps | overlap runs it, a member greets |
| --- | --- | --- | --- | --- | --- |
| Day one, few members, one owner | No organiser comes for 50 members | Costs money | Works | Thin: needs volunteers | Works |
| Someone is in charge on the night | Yes | Yes | No | Yes | Yes |
| The host doesn't turn up | The plan dies | The plan dies | n/a | The plan dies | Another member is asked |
| No-shows at a free plan | The host's problem | The host's problem | A fee | The agent confirms | The agent confirms |
| The same people meet again | No | While it's paid for | No | Possible | Built in |
| Safety with no host checks | Fails ([open question](../docs/decisions/README.md#open)) | Money draws strangers | Fine | Fine: the host is a member | Fine |
| Different from Meta's IRL | No | Partly | Yes | Yes | Yes |
| Cost for a solo founder | Low | High | Medium | Low | Low |

Why the last column: it keeps what "no host" gets right (the product owns the plan, so nothing depends on a volunteer organiser) and adds the one thing its reviews miss (a person who says hello). The greeter can be swapped the same day, which a host can't.

## 4. Other evidence used

- **No-shows.** One vendor's data on about 1,070 events: a median of about 28% for free events and 17% for paid, and about 37% for free events of 10 to 49 people [S, PheedLoop]. [Note 12](12-product-mechanics.md) has the same 28% and 17% from another summary.
- **Hours.** About 50 hours together to become a casual friend, more for adults [S here; [note 10](10-friendship-loneliness-and-landscape.md) has it [V]].
- **Texting agents.** Buddito: one-to-one friend introductions in iMessage, both say yes first, "it introduces you, then leaves" [V]. Series and Boardy: [note 15](15-product-review.md), and Boardy's own site [V].
- **How many members would agree to greet, or to host:** nothing found [?].

## Sources

- Meta's IRL: [Time News](https://time.news/meta-lists-irl-app-for-local-events-due-april-27-2027/), [TalkWithTech](https://talkwithtech.com/meta-irl-offline-events-app/), [Khanlist](https://khanlist.com/story/metas-new-app-is-like-facebook-events-but-irl-d9a8fd3d), [FRNT](https://frnt.com/story/95816/meta-develops-irl-app-to-aggregate-local-events-and-encourage-offline-socializing), [News Minimalist](https://www.newsminimalist.com/articles/metas-irl-app-helps-users-find-local-events-and-meet-up-offline-19893275)
- [Partiful](https://partiful.com), [Luma pricing](https://luma.com/pricing), [Timeleft](https://timeleft.com), [222](https://222.place)
- Meetup: [its blog on the 2024 prices](https://www.meetup.com/blog/new-organizer-pricing-key-improvements/), [a price tracker](https://recurdash.com/subscription-pricing/meetup), [Trustpilot](https://ca.trustpilot.com/review/meetup.com)
- Pie: [TechCrunch, 2024-11-19](https://techcrunch.com/2024/11/19/irl-social-app-pie-is-coming-to-sf-to-make-you-less-lonely), [Creator Club](https://getpie.app/creator-club)
- RealRoots: [become a guide](https://therealroots.com/become-a-guide), [Relationship Tech's review](https://relationshiptech.substack.com/p/real-roots-relationship-tech-tool), [Boston Globe, 2026-10-26](https://www.bostonglobe.com/2026/10/26/business/paying-friends-apps/)
- Timeleft reviews: [Trustpilot](https://ca.trustpilot.com/review/timeleft.com), [Nexspark](https://nexspark.org/journal/timeleft-review), [Buddito's blog](https://buddito.com/blog/timeleft-review/) (a competitor's page)
- 222: [Fast Company](https://fastcompany.com/91356813/222-aims-to-end-loneliness-by-engineering-chance)
- No-shows: [PheedLoop](https://pheedloop.com/blog/event-data-lab-report-5)
- Hours: [University of Kansas](https://news.ku.edu/2018/03/06/study-reveals-number-hours-it-takes-make-friend)
- Texting agents: [Buddito](https://buddito.com), [Boardy](https://www.boardy.ai/), [TechCrunch on Series](https://techcrunch.com/2026/04/24/two-college-kids-raise-a-5-1-million-pre-seed-to-build-an-ai-social-network-in-imessage/)
