# 20 What the agent can read on the listing platforms (December 2026)

- **Date:** 2026-12-02
- **Question:** [0035](../docs/decisions/0035-an-ai-social-agent-asking-first.md) has overlap sit on top of the listing platforms. [Note 09](09-event-sources-vancouver.md) found most of them closed. Is there a way to read them without scraping?
- **Fed into:** [0035](../docs/decisions/0035-an-ai-social-agent-asking-first.md), [0036](../docs/decisions/0036-approve-a-source-for-asked-answers.md), both Accepted on 2026-12-02. Corrects note 09's Luma row.
- **Labels:** **[V]** fetched or read at the source on 2026-12-02, **[S]** secondhand (a search summary or a forum), **[I]** inferred, **[?]** unverified.

## In short

- **Luma is open through calendar feeds.** Every public Luma calendar, and Luma's Vancouver city page, has an iCal feed anyone can subscribe to. No key, no Luma Plus, nothing for the organiser to do. [V]
- **Meetup's feeds are signed.** A group's feed link works only with a signature Meetup gives a logged-in person. [V]
- **A live web search is the fallback** for a question the catalogue can't answer. It needs a decision, since [0029](../docs/decisions/0029-weekly-rhythm-and-plan-approval.md) has a live search wait for a person.
- **Paid aggregators and search-result scrapers are not worth it yet.**

## 1. Luma: public iCal feeds

Luma's help page describes three feeds: a person's own events, a calendar ("all published events on that calendar"), and a Discover city page ("all upcoming approved events in that city"). [V]

Fetched without logging in on 2026-12-02 [V]:

| Feed | Result |
| --- | --- |
| Vancouver city, `api.lu.ma/ics/get?entity=discover&id=discplace-…` | 200, `text/calendar`, 13 events |
| One calendar listed on that page, `api.lu.ma/ics/get?entity=calendar&id=cal-…` | 200, `text/calendar`, 73 events, past ones included |
| The Vancouver page itself | names the calendars behind its events, so more feeds can be found from it |

Each event carries a title, start and end, a place with coordinates, the organiser, a description and a link back to its Luma page. The feed asks to be refreshed every 12 hours. Price and whether it is sold out are not in it. [V]

The city feed is small because Luma picks what goes on a city page. The calendars are where the volume is. [I]

Luma's terms were read by keyword for scraping, crawling and automated access; no such clause was found. [V] for the read. That is not a lawyer's opinion, and the feed URLs are not a documented API, so they can change. [I]

Note 09 said Luma gives "only calendars you own or are given keys to". That is true of its API and wrong for the feeds.

## 2. Meetup: signed feeds

`meetup.com/<group>/events/ical/` and `/rss/` for a real Vancouver group both return 403 "Invalid feed signature" when fetched without logging in. [V]

A logged-in member of a group gets a feed link with a signature in it. Whether a link from the owner's own Meetup account keeps working for a server, and what Meetup's terms say about that: [?], not tested. The other routes are an organiser sharing their link, or Meetup Pro's API (note 09).

## 3. A live web search for what the catalogue lacks

Claude's API has a web search tool that can be limited to a list of domains, given the member's city, and capped per request. [S], search summary of Anthropic's docs; the price per search was not retrieved.

It would let the agent answer "any pottery classes this weekend?" from the open web and send the source's own link. Three things stand in the way:

- **0029 has a live search wait for a person.** [0036](../docs/decisions/0036-approve-a-source-for-asked-answers.md) could cover it if an approved source may be a domain as well as a feed.
- **A page is text from outside** and may carry instructions (note 11).
- **Nobody has checked the plan is real, public and welcoming.**

## 4. Not for now

- **PredictHQ and other paid aggregators.** Prices are by quote, and whether the events may be shown to consumers is not stated. [S]
- **Google's events through SerpApi.** Google sued SerpApi in December 2025 over scraping its results; no ruling found. [S]
- **Eventbrite.** No public search. An endpoint for a venue's events may return other organisers' events. [S], forum posts; needs a token to test.
- **Meta's IRL.** No way to read it is known. [?]

## Still to check

- The signed Meetup link from a logged-in account, and Meetup's terms on it.
- How many Luma calendars are active in Vancouver, counted from the city page over a few weeks.
- Eventbrite's venue endpoint with a real token.
- The web search tool's price, at the source.

## Sources

- Luma: [iCal syncing](https://help.luma.com/p/ical-syncing), [Vancouver](https://luma.com/vancouver), [terms](https://luma.com/terms)
- Meetup: a group's `/events/ical/` fetched directly; [a WordPress thread on feeds needing a login](https://wordpress.org/support/topic/events-from-meetupcom-stopped-updating)
- Claude's web search tool: [docs](https://platform.claude.com/docs/en/agents-and-tools/tool-use/web-search-tool)
- PredictHQ: [pricing](https://www.predicthq.com/pricing)
- SerpApi: [Google's post](https://blog.google/technology/safety-security/serpapi-lawsuit/), [Search Engine Land on the motion to dismiss](https://searchengineland.com/serpapi-motion-dismiss-google-scraping-lawsuit-469889)
- Eventbrite: [its API forum](https://groups.google.com/g/eventbrite-api/c/SNNa2yz9RQg)
