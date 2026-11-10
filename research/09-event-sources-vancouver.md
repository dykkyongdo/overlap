# 09 Where Vancouver events can come from (November 2026)

- **Date:** 2026-11-10
- **Question:** For step 1 of [0022](../docs/decisions/0022-find-events-and-stay-in-the-chat.md) (overlap finds plans itself): which event sources exist for Vancouver, and what do their terms allow?
- **Labels:** **[V]** read at the primary source today; **[S]** secondhand; **[I]** our inference; **[?]** open.

## Short answer

No single source covers Vancouver. The free, permissive ones are the city's feeds and community calendars; the big commercial APIs have limits that matter for a business. Ticketmaster's terms forbid deriving revenue from the API, which may conflict with charging members later; [note 13](13-open-questions-checked.md) §3 says it still needs asking.

| Source | Access | What it gives | Catch | Label |
| --- | --- | --- | --- | --- |
| **Ticketmaster Discovery API** | Free key | Concerts, sports, big venues | 5,000 calls/day, 2–5 per second (sources disagree). Cache only "for reasonable periods". Remove content within 24 h when asked. **"Derive revenue from the use or provision of the Ticketmaster API" is forbidden** (the exception it refers to isn't stated). Terms dated 2023-06-27 | [V] [terms](https://developer.ticketmaster.com/support/terms-of-use/), [S] [limits](https://developer.ticketmaster.com/products-and-docs/apis/discovery-api/v2) |
| **Meetup GraphQL** | Only Meetup Pro members can create OAuth clients; access ends when Pro lapses; Meetup can deny or revoke at its discretion | Groups and events, RSVPs | A paid Pro subscription and Meetup's goodwill. Fine for a partner deal, fragile as a base | [S] [Meetup help](https://help.meetup.com/hc/en-us/articles/41467209211917-What-happens-to-my-API-access-when-my-Meetup-Pro-subscription-expires) |
| **Luma** | Luma Plus on the calendar; a key per calendar | Events on calendars you manage, and events listed on them | Only calendars you own or are given keys to. Big for Vancouver tech and community events [I] | [S] [Luma API](https://help.luma.com/p/luma-api.md) |
| **Eventbrite** | Public search removed (2019/2020) | Only your own organization's events | | [S] (note 05) |
| **City of Vancouver** | Open Data Portal (Open Government Licence – Vancouver), an events RSS feed | City and Park Board events and the ones it funds; community centre locations | No programs feed; each of the 24 community centres lists its own. Registration runs on ActiveNet | [S] [open data](https://vancouver.ca/your-government/data-and-maps.aspx), [events RSS](https://vancouver.ca/events-html-rss.aspx), [ActiveNet](https://anc.ca.apm.activecommunities.com/vancouver) |
| **Vancouver Public Library** | Its events show up in the city's RSS and in Read Local BC's iCal feeds | Talks, workshops, free | VPL's own feed not found | [S] |
| **Community calendars** (WordPress "The Events Calendar" sites) | Most expose `?ical=1` | Readings, family services, local groups | Many small feeds to maintain | [S] |

## Ideas from this [I]

- **iCal and RSS first.** Free, meant to be subscribed to, no terms against reading them. One parser covers the city, VPL-adjacent calendars and many community sites.
- **Partners, not scraping, for the platforms.** Run clubs, book clubs and community groups in Vancouver mostly live on Meetup, Luma and Instagram. Asking organizers to add overlap to their Luma calendar or share a Meetup feed turns them into hosts, which is what [0022](../docs/decisions/0022-find-events-and-stay-in-the-chat.md) wants anyway.
- **Ticketmaster is for "a concert this weekend" only**, and needs a re-read of the revenue clause (or a question to Ticketmaster) before overlap charges anything.
- **Each plan records its source and licence**, alongside "how you get in" from [0022](../docs/decisions/0022-find-events-and-stay-in-the-chat.md), so a source's content can be removed within 24 hours when asked.
- Scraping (Instagram, Eventbrite pages) wasn't researched and likely breaks terms [?].

## Fed into

- [0022](../docs/decisions/0022-find-events-and-stay-in-the-chat.md) step 1: its evidence line "Event sources … [?]".
