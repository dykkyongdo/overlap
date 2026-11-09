# 05 What agents can book and pay for (November 2026)

- **Date:** 2026-11-09
- **Question:** Can overlap's agent find events, book them and pay for them on a member's behalf today, in Canada? What's coming, and what does overlap need to build now so it can add booking and payments later without a rebuild?
- **Labels:** **[V]** read at the primary source today; **[S]** secondary (trade press, vendor blogs), not re-checked; **[I]** our inference; **[?]** unresolved. Most writing on this topic is vendor marketing, and the dates often don't agree, so most of this note is [S].

## Short answer

| Step | Possible now? | How |
| --- | --- | --- |
| **Find events** | Partly | Ticketmaster's Discovery API is public. Meetup offers a GraphQL API. Eventbrite removed public search around 2020. Venues and the city are scattered. The rest means scraping, and their terms may forbid it |
| **Book a restaurant table** | Through a partner, or carefully through a browser | ChatGPT, Zest and Meta's Muse book through OpenTable and Resy partner connections. A browser agent can fill in the booking form, but Resy has banned accounts for it |
| **RSVP or book on a simple site** | Yes, with a browser agent | Free RSVPs, community-centre sign-ups and small venue forms are just web forms. The agent fills them in with the member's name and email after the member says yes. Big sites detect and block this |
| **Buy event tickets** | No | Ticketmaster's purchase API is for approved partners only, and its terms ban automated buying. Agents send people to the checkout page |
| **Pay with an agent credential in Canada** | Not yet | Visa's program in Canada is a test with five banks. Stripe's agent wallet asks the person to approve every purchase in Link. Country availability isn't stated |
| **Sell plans hosted on overlap** | Yes | overlap is the seller, so a normal Stripe Checkout link works today. No agent protocol is needed |
| **Group chat, voting and booking for a group** | Yes, someone already does it | Zest (New York) does this over text for restaurants. A competitor and a proof that it works |

So in v1 overlap can **find, suggest and coordinate**. It can **book free RSVPs and simple forms with a browser agent** once the member says yes, falling back to sending the link when that fails. It can **take payment only for its own hosted plans**. Paid bookings with other merchants wait for partner deals or for agent payments to reach Canada.

## Finding events

- **Ticketmaster Discovery API:** public, built for search; buying goes through a separate partner API. [S] ([Vorp Labs](https://vorplabs.com/agent-tools/ticketmaster-cli), [Jentic](https://jentic.com/apis/ticketmaster.com))
- **Eventbrite:** the public event search endpoint was removed in late 2019 or February 2020; sources disagree on the date. [S] ([Eventbrite API group](https://groups.google.com/g/eventbrite-api/c/NxLHqrcuuJQ))
- **Meetup:** the REST API is retired; there's a GraphQL API at `api.meetup.com/gql`, and RSVPs are a GraphQL operation. Who can get access and whether it costs money is [?]. [S] ([Jentic](https://jentic.com/apis/meetup.com/meetup))
- **Scrapers** exist for Meetup and Eventbrite (on Apify, for example), but scraping may break the sites' terms. Not checked. [?]
- Vancouver's own sources (city calendars, venues, community centres, run clubs) haven't been looked at yet. [?]

## Booking

- **Restaurants.** OpenAI added booking to ChatGPT on 2026-08-10, through OpenTable (worldwide), Resy (US only) and Yelp (US and Canada). [S] ([TechJack](https://techjacksolutions.com/ai-brief/chatgpt-now-books-restaurant-reservations-via-opentable-resy/))
  - Neither OpenTable nor Resy has a self-serve API that lets a new AI vendor make bookings. Resy gives API access to partners it approves. [S] ([Hyperleap](https://hyperleap.ai/blog/restaurant-booking-apis-ai-agents))
  - OpenTable has an "In House Booking API (Voice AI API)" behind partner approval and a QA review. [S], unconfirmed ([Ainora](https://ainora.lt/blog/restaurant-booking-api-for-ai-agents-2026))
  - Agents that drive the diner app directly have had accounts banned. [S]
- **Tickets.** Ticketmaster has no public purchase API, and its terms ban automated buying; the US BOTS Act also applies. Most agent features stop at a recommendation and hand off to checkout. [S] ([Vorp Labs](https://vorplabs.com/agent-tools/ticketmaster-cli), [Queue-it](https://queue-it.com/blog/agentic-ai-in-ticketing/))
- **Zest.** A restaurant concierge you text, launched 2026-10-30.
  - It books through OpenTable or Resy and mentions SevenRooms. [V] ([TechCrunch](https://techcrunch.com/2026/10/30/zests-new-ai-agent-finds-restaurants-and-books-reservations-over-text/))
  - It can join a group chat, combine the members' tastes, run a vote in the thread and book for the group. [V]
  - It doesn't take payment. It reads users' card transactions through Plaid to learn their tastes. [V]
  - The article doesn't say whether it uses SMS or iMessage. [?]
  - This is the "overlap stays in the chat" idea, for restaurants only, already live in New York. [I]

## Booking through a browser (computer use)

What Claude or ChatGPT does when you give it your details and ask it to book: it opens the site and fills in the form. overlap's agent can do the same.

- **Meta Muse** launched in September 2026: US only, 18+. It books dinners "with your approval", and the person sets permissions and reviews each action. Its restaurant bookings go through an OpenTable connector, a partner link, not only the browser. [S] ([Meta](https://ai.meta.com/muse/), [eesel review](https://www.eesel.ai/blog/meta-muse-agent-review))
- **Sites push back.**
  - Resy suspended a user's account when it noticed agent activity. [S] ([Slate](https://slate.com/technology/2026/09/meta-muse-ai-app-review.html))
  - Amazon reportedly blocked Meta's shopping agent in September 2026. [S] ([Browserbase](https://browserbase.com/blog/who-let-the-bots-in-rethinking-captchas-in-the-age-of-ai-agents))
  - Anti-bot systems such as Cloudflare Turnstile and DataDome check IP, browser fingerprint and behaviour. Challenges often appear on later steps, so a booking can stop halfway. [S] ([ToolDirectory](https://tooldirectory.ai/blog/cloud-browser-api-ai-agents-guide-2026), sponsored)
- **The emerging fix** is signed agent identity ("Web Bot Auth"): the agent says who it is instead of pretending to be a person. It isn't widely adopted. [S]
- **Why overlap differs from Claude booking for you** [I]. Claude in your own browser looks like you: your account, your connection. overlap books for many members from cloud servers, which is exactly the pattern anti-bot systems flag. If one site bans overlap's pattern, every member loses that site at once. So browser booking suits small sites with simple forms, not the big platforms.
- No independent tests were found of how reliably agents complete real bookings. [?]

## Payments

- **Stripe Link wallet for agents**, launched 2026-04-29 on Stripe's Issuing for agents. [V] ([Stripe blog](https://stripe.com/blog/giving-agents-the-ability-to-pay))
  - The person connects their Link wallet to the agent through OAuth.
  - The agent asks for a one-time card or a Shared Payment Token (SPT). It never sees the real card.
  - **The person approves every request in Link.** Spending limits and "act without asking" are planned, not available.
  - The post doesn't say which countries it covers. [?]
  - The limits are reportedly $500 per request and per day, and $20,000 per 30 days, but sources disagree. [S] ([link-cli](https://github.com/stripe/link-cli))
- **Shared Payment Tokens:** scoped to an amount and an expiry, and single-use for one-off purchases. [S] ([RisingWave](https://risingwave.com/blog/stripe-shared-payment-tokens-spt-explained/); the [Stripe docs](https://docs.stripe.com/agentic-commerce/concepts/shared-payment-tokens) exist but weren't read in full)
- **Visa in Canada:** "Agentic Ready" expanded to Canadian card issuers on 2026-05-05 (BMO, CIBC, RBC, Scotiabank, TD). It's a **controlled test** with live cards at real merchants, "to identify readiness gaps before agent-led transactions scale". It isn't a consumer launch. [V] ([Visa Canada](https://www.visa.ca/en_CA/about-visa/newsroom/press-releases/agentic-ready.html))
- **Mastercard Agent Pay:** agentic tokens are live in the US (Citi and U.S. Bank first, late 2025), and Europe had its first live payment with Santander in March 2026. Nothing found for Canada. [S] ([Shatale](https://shatale.com/blog/mastercard-agent-pay-visa-intelligent-commerce), [The Paypers](https://thepaypers.com/payments/news/clink-adds-mastercard-agent-pay-support-for-ai-agent-payments))
- **Protocols:**
  - **ACP (Stripe and OpenAI, 2025):** ChatGPT's in-chat checkout moved into "Apps" in March 2026, and ACP now mostly carries product feeds. [S] ([Digital Commerce 360](https://www.digitalcommerce360.com/2026/03/06/openai-shifts-checkout-plans-agentic-commerce-strategy/))
  - **AP2 (Google):** an agent purchase is approved through three signed "mandates": the intent, the cart and the payment. v0.2 adds fully autonomous purchases, and the spec moved to the FIDO Alliance in 2026. Little real use yet. [S] ([Wikipedia](https://en.wikipedia.org/wiki/Agentic_commerce), [Google codelab](https://codelabs.developers.google.com/next26/adk-agent-commerce))
  - **UCP (Google):** announced January 2026. [S]
  - None of them is the clear winner yet. [I]
- **Splitting a payment across a group:** nothing found in any of these. [?]

## Connectors

"Connector" means two different things, and only one of them is open to overlap today. [I], from the findings above.

**1. Partner connectors: overlap connects to a business.** This is how ChatGPT, Zest and Muse book restaurants: OpenTable and Resy made deals with them. Each one is a partner agreement, and big platforms grant them to apps with large audiences. A new app with no users will likely wait or be turned down. [I]

| Service | What's open | What needs a deal |
| --- | --- | --- |
| Ticketmaster | Search (Discovery API, an MCP connector) | Holding seats and buying (Partner API) [S] |
| Meetup | A GraphQL API with RSVP operations; access terms [?] | [?] |
| OpenTable | Nothing self-serve found | Booking (a partner API with a QA review) [S] |
| Resy | Nothing self-serve | Booking (approved partners only) [S] |
| Eventbrite | Event details by ID; public search removed | [?] |

**2. Member connectors: the member links their own account.** The member taps "connect", signs in through OAuth, and lets overlap act for them.

- **Google Calendar.** Read when the member is free, and add plans they said yes to. This is open to any app through OAuth, but Google reviews apps that read calendars. [I]; the review steps weren't checked.
- **Stripe Link wallet.** Pay with the member's approval of each purchase. Canada not confirmed. [V] (see Payments)
- **Booking accounts (OpenTable, Resy).** No way found for a third-party app to act through a member's own account without a partner deal. [S]

**What this means:** connectors don't unlock booking on their own. In v1 they can find events (search APIs) and help with free time (calendar). Booking at the big sites needs partner access, which comes with users. Each connector is one more tool behind the same server checks, so adding one later doesn't change the design.

## Event sources for Vancouver (follow-up, same day)

| Source | What's open | Evidence |
| --- | --- | --- |
| Ticketmaster Discovery API | Search with `countryCode=CA`; 5,000 calls a day; 5 or 2 requests a second (the sources disagree); higher limits case by case after a terms review | [S] ([docs](https://developer.ticketmaster.com/products-and-docs/apis/discovery-api/v2), [FAQ](https://developer.ticketmaster.com/support/faq/)) |
| Meetup | The API is **only for Meetup Pro subscribers**, and having Pro doesn't guarantee approval. Useful only through organisers who have Pro | [S] (Meetup help centre, through search; the page returned 403 to us) |
| Luma | The official API covers **only calendars you manage**, needs Luma Plus and has no public discovery. Useful only through organisers | [S] ([Luma docs](https://docs.lu.ma)) |
| City of Vancouver | An open data portal with an API (a key for large datasets), under the Open Government Licence. The city's events calendar is a web page with no documented feed | [S] ([data and maps](https://vancouver.ca/your-government/data-and-maps.aspx), [calendar](https://vancouver.ca/news-calendar/50236.aspx)) |
| Venue pages | **2 of 24** Vancouver venues publish schema.org `Event` markup (the Commodore, Granville Island); 1 has iCal (Granville Island). Most link out to Ticketmaster, TicketWeb or Eventbrite. The City and Park Board pages refused a plain request | [V] survey on 2026-11-09, details in [design 0002 §6](../docs/design/0002-find-coordinate-book.md#6-checks-run-on-2026-11-09) |
| Ticketmaster terms | Caching "for reasonable periods" is allowed; Ticketmaster may block apps whose calls aren't "primarily in response to direct user actions"; no deriving revenue from the API, with the exception missing from the page | [V] ([terms](https://developer.ticketmaster.com/support/terms-of-use/)) |

**Organisers connecting their own calendars** is the legitimate way to get Meetup and Luma events. A community that wants members gives overlap access to its own calendar. [I]

**Browser:** Cloudflare Browser Run (the docs' new name for Browser Rendering). Workers Paid includes 10 browser hours a month, then $0.09 an hour, with 10 browsers at once. [V] ([pricing](https://developers.cloudflare.com/browser-run/pricing/))

**Calendar:** Google's `calendar.freebusy` scope ("View your availability in your calendars") [V] ([Calendar auth](https://developers.google.com/workspace/calendar/api/auth)). Whether Google classes it as sensitive isn't stated on that page. [?] Sensitive scopes need verification, typically 3 to 5 business days. [S] ([Google](https://developers.google.com/identity/protocols/oauth2/production-readiness/sensitive-scope-verification))

The working plan built on this is [design 0002](../docs/design/0002-find-coordinate-book.md).

## What it means for overlap [I]

1. **Three ways to get in, tried in order:** a partner connection where we have one, a browser agent for simple forms, and the link as the fallback that always works. All three wait for the member's yes first.
2. **Don't rebuild the architecture now; leave room for it.** [0007](../docs/decisions/0007-agent-claude-with-tools.md) already says the agent acts only through tools and the server checks every call. Booking and paying become new tools behind the same check, not a new system. The pieces to get right now are cheap:
   - **A plan says how you get in.** Each plan records where it came from (hosted on overlap, or found outside) and how to get in: a link, an RSVP at a partner, or a payment through overlap. Then "book it" is a case in code, not a schema change.
   - **Commitments are pending actions.** Anything that commits a member (an RSVP, a booking, later a payment) is a step that waits for their own "yes" in the thread. It works like a pass: a Temporal workflow that sends, waits and expires. Agent payment schemes are converging on the same rule: the person approves the exact thing, at the exact price.
   - **overlap never holds card numbers.** When payments come in, they stay on Stripe's side (Checkout today; SPTs or one-time cards later). That keeps overlap out of PCI scope.
3. **The only way to take payment in v1 is for hosted plans.** When a host charges, overlap is the seller and Stripe Checkout works today. It touches the pricing question ([backlog](backlog.md#pricing)), so it's a separate decision.
4. **Partners for the big sites.** Browser booking covers small sites. The big ones (OpenTable, Resy, Ticketmaster) block it, so booking there needs partner access. That's business development, and it can start before the code.
5. **Zest is the closest product.** It covers restaurants and groups over text in New York. overlap is different: it introduces people who don't know each other yet, and it covers events, communities and introductions as well as dinners. Worth watching.
6. **Look again in about six months.** Watch for three things: Stripe's agent wallet opening in Canada with spending limits, Visa or Mastercard agent payments reaching Canadian consumers, and one protocol pulling ahead.

## Still to check

- Whether Meetup's GraphQL API can be used for search and RSVPs, and under what terms.
- Which Vancouver sources have feeds or APIs.
- Whether Stripe's Link agent wallet is available in Canada.
- Whether OpenTable's partner API exists and what it takes to get in.
- Whether Ticketmaster's partner programme is open to an app like overlap.
- Meetup's API terms, and whether it can be used for search and RSVPs (the first partner to apply to).
- What Google's app review requires to read members' calendars.
- Where a browser agent would run (Cloudflare Browser Rendering or a hosted browser service), and what it costs per booking.
- A small test: how many real Vancouver RSVP forms a browser agent can complete without being blocked.
