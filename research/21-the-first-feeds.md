# 21 The first feeds, looked at before writing the parser (December 2026)

- **Date:** 2026-12-03
- **Question:** [Design 0005](../docs/design/0005-finding.md) imports iCal feeds daily. What do the real feeds contain: which time format, any repeat rules, what is missing? Is a hand-written parser enough, or does it need an iCal library?
- **Fed into:** [design 0005](../docs/design/0005-finding.md), F1.2 (`packages/shared/src/ical.ts`).
- **Labels:** **[V]** fetched on 2026-12-03, once each, **[S]** secondhand, **[I]** inferred, **[?]** unverified.

## In short

- **Two kinds of feed are plain iCal and need no library:** Luma's, and a WordPress "The Events Calendar" site (the Roundhouse community centre). Neither uses a repeat rule: every occurrence is its own event. [V]
- **The city and the library don't publish iCal.** The library has an RSS feed with its own event fields; the city's pages refuse a script. The library gets its own parser in design 0005 (F1.7); the city is left out. [V]
- **No feed carries a price.** [V]

## What each feed has

| | Luma, Vancouver city page | Luma, one calendar | Roundhouse (`roundhouse.ca/events/?ical=1`) |
| --- | --- | --- | --- |
| Events | 15 | 74, past ones included | 20 |
| Times | UTC (`…Z`) | UTC | Local, with `TZID=America/Vancouver` |
| Repeat rules | none | none | none |
| Place | An address in 12; the event's own link in 3, where the host hides the address | An address in all 74 | An address; one event has only "British Columbia" |
| Link to the listing | First line of the description; no `URL` | Same | `URL` |
| Categories | none | none | `CATEGORIES` |
| Price | none | none | none |
| Status | `TENTATIVE` on every event | Same | none |
| Escaping | Commas not escaped | Same | `\,` as the standard says |
| Refresh asked for | 12 hours | 12 hours | 1 hour |

All [V].

## What the parser does with it

- **An event needs an id, a title, a start time and a place.** Luma's hidden-address events have a link where the place goes, so they are skipped: 3 of the city page's 15 today. [V]
- **`TENTATIVE` means nothing on Luma,** since every event has it. Only `CANCELLED` is skipped. [I]
- **A local time is converted with the runtime's time zone data, not the feed's own `VTIMEZONE` block.** The Roundhouse's block still lists a clock change in November 2026; Node's data (2026e) has Vancouver on daylight time all year. A feed with a stale block would otherwise put winter events an hour out. [V] for both facts, [I] for which is right.
- **A repeating event is skipped,** as is an all-day one (no time). When a feed we want uses repeat rules, that is when to add a library.
- **Luma's description opens with boilerplate** ("Get up-to-date information at: …", then "Address:"). It is stored as it comes. [V]
- **A vague place gets through.** "British Columbia" is a place as far as the parser can tell. A person sees it: plans from a source that isn't approved wait one by one, and an approved source's offers are in the daily read ([0036](../docs/decisions/0036-approve-a-source-for-asked-answers.md)).

## The city and the library

- **Vancouver Public Library:** `gateway.bibliocommons.com/v2/libraries/vpl/rss/events` returns RSS, 25 events a page, with start and end in UTC, a full address, a room, "is cancelled", "is virtual" and whether registration is full. No price field; library events are free [S]. It is better data than either iCal feed, in a format the parser doesn't read. [V] Paging (looked at on 2026-12-03, for F1.7): `?page=2` gives the next 25, and a page covers about half a day, so a week ahead is about 15 pages; `limit` is ignored. Of 25 events on the first page, 7 were tagged "Adults"; most were for children or teens. Skipping events tagged only for children or teens (Babies, Toddlers, Preschool Age Children, School Age Children, Tweens, Teens, with no Adults, Seniors or All Ages) kept 30 of 125 over five pages: talks, film nights, board games, ESL practice, tech help. Including online-only and full events, the other 95 were skipped. The worker's own headers get a 200. [V]
- **City of Vancouver:** `vancouver.ca/events-html-rss.aspx` and the events calendar both answer 403 to a script. [V] Whether the city offers a feed a program may read: [?].
- **So "one city feed" in design 0005's F1 can be a community centre's.** The Roundhouse is a Park Board centre with a working feed; how many of the other 23 centres have one wasn't checked. [?]

## Not checked

- Luma's and the Roundhouse's terms for this use: note 20 read Luma's by keyword only, and a lawyer's read is an [open question](../docs/decisions/README.md#open).
- Whether an event keeps its id when its time changes. The Roundhouse's ids contain the start time, so a moved event may come back as a new one. [I]
