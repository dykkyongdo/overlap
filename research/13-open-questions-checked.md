# 13 Open questions checked at the source (November 2026)

- **Date:** 2026-11-10
- **Question:** The "to research" items left by notes 06, 07, 09 and 11: Temporal Cloud over HTTP, CASL's text, Ticketmaster's revenue clause, Twilio idempotency and ARRET, BC PIPA's statute, and exact prices.
- **Labels:** **[V]** read at the primary source today; **[S]** secondhand; **[I]** our inference; **[?]** open. Pages were read through a fetch tool that summarises, so a [V] line means the source was the primary one, and only text in quotation marks is verbatim. Nothing here is legal advice.

## Short answer

| Question | Answer | Label |
| --- | --- | --- |
| Can a Worker start and signal workflows on Temporal Cloud over HTTP? | **Yes, on an undocumented port.** The regional host on port 7243 takes start, signal and cancel with a Bearer key and a `temporal-namespace` header (spike, 2026-11-12). Temporal's docs don't mention it | [V] |
| Does every pass need an unsubscribe? | Yes, but the regulations let the sender's details **and** the unsubscribe sit on a linked web page when the message has no room. A mailing address is required | [V] statute text, [I] that a pass qualifies ([note 06](06-sms-in-canada.md)) |
| Does Ticketmaster's revenue clause have an exception? | The clause says "except as set forth below" and nothing below permits revenue. Still needs asking | [V] |
| Does Twilio's send call take an idempotency key? | No such parameter in the Messages reference | [V] |
| Does Twilio handle ARRET? | Not by default. It can be added as a custom keyword | [V] |
| Does BC PIPA restrict storage outside Canada? | The words "outside Canada" aren't in the Act | [V] |
| Prices | Fargate about US$8 a month, RDS about US$16 ($13.14 instance + $2.54 storage), a text about 1.5–1.7¢ | [V] AWS, [S] Twilio until re-read (section 6) |

## 1. Temporal Cloud over HTTP

- Temporal's API spec defines HTTP routes for the workflow service [V] ([openapiv3.yaml](https://github.com/temporalio/api/blob/master/openapi/openapiv3.yaml)):
  - start: `/api/v1/namespaces/{namespace}/workflows/{workflowId}`
  - signal: `/api/v1/namespaces/{namespace}/workflows/{workflow_execution.workflow_id}/signal/{signalName}`
  - signal-with-start: `/api/v1/namespaces/{namespace}/workflows/{workflowId}/signal-with-start/{signalName}`
- The spec has no server list and says nothing about Cloud for these routes [V].
- Temporal Cloud's API-key page says keys are "an authentication mechanism for executing and managing Workflows via the SDK and Temporal CLI", and the only namespace endpoint it names is gRPC, `<namespace>.<account>.tmprl.cloud:7233` [V] ([docs](https://docs.temporal.io/cloud/api-keys)).
- The server's frontend API reference describes only the gRPC API [V] ([docs](https://docs.temporal.io/self-hosted-guide/server-frontend-api-reference)).
- The Cloud endpoint `https://{namespace}.{account}.tmprl.cloud/api/v1` in note 11 comes only from third-party spec mirrors [S] ([apis.io](https://apis.io/apis/temporal-io/temporal-io-workflow-messaging-api/)). Not found in anything Temporal publishes [?].
- A 2023 forum answer from Temporal staff ("The Server currently only has a gRPC API") predates the HTTP port and says nothing about Cloud [S] ([thread](https://community.temporal.io/t/is-that-possible-to-send-signal-to-a-temporal-workflow-through-rest-api/7953)).

**Spike, local half (2026-11-11)** [V], with `curl` against `temporal server start-dev --http-port 7243` and the overlap worker running:

- `POST /api/v1/namespaces/default/workflows/pass-<id>` with `{"workflowType":{"name":"PassWorkflow"},"taskQueue":{"name":"overlap"},"input":["<id>"]}` started the workflow (`"started":true`).
- Arguments go as plain JSON: `"input":["<id>"]` and `"input":[true]` reached the workflow as a string and a boolean, with no payload encoding.
- `POST .../signal/approve` (`{}`) then `.../signal/answer` (`{"input":[true]}`) moved the pass to `accepted`, with `offer` and `youre_in` saved as dry-run texts.
- Sending each signal twice was accepted; the workflow used the first of each, as built in M2.
- Starting the same workflow id again returned gRPC code 6, `WorkflowExecutionAlreadyStartedFailure`, with the original run id, so a retried start can't create a second run while the first is running.
- A misspelled signal name (`aprove`) was accepted with no error and nothing handled it, so signal names belong in one list in `shared` that both sides import.

**Spike, from a Worker (2026-11-11)** [V], with `wrangler dev` (wrangler 4.153.0) calling the same dev server through `packages/agent/src/temporal.ts`:

- `fetch` from the local Workers runtime to `http://localhost:7243` needed no extra setup, and the requests and responses matched curl's. Start, `approve` and `answer(true)` moved a pass to `accepted` with both dry-run texts saved.
- With Temporal's default id reuse policy, a start with the id of a workflow that has **finished** begins a second run. Sending `workflowIdReusePolicy: WORKFLOW_ID_REUSE_POLICY_REJECT_DUPLICATE` makes that a 409 with `WorkflowExecutionAlreadyStartedFailure` too, so the agent's start is once only.
- Cancel is `POST .../workflows/{id}/cancel` with `{}`. It returned 200 for a running workflow and for a closed one, and 404 `NotFoundFailure` for an id that never existed. A signal to a closed workflow is also 404 `NotFoundFailure`.
- A cancelled `PassWorkflow` ended as `CANCELED` and its pass row stayed `suggested`: the workflow has no clean-up on cancel yet.
- Only the local runtime is covered. A deployed Worker can't reach localhost, so this says nothing about Cloud.

**Spike, Cloud half (2026-11-12)** [V], with `curl` against a trial namespace in AWS `us-west-2`, authenticated with an API key. The working endpoint came from get-shit-done's note 15, which found it by probing Temporal Cloud on 2026-11-08; Temporal doesn't document it.

- **The HTTP API is on the regional host, port 7243:** `https://us-west-2.aws.api.temporal.io:7243/api/v1/namespaces/{namespace}/...`, over HTTP/1.1, with `Authorization: Bearer <key>` **and** a `temporal-namespace: <namespace>` header. Without the header: `403 Request unauthorized.`
- The other doors are closed: port 443 on the namespace host and on the regional host resets the connection, and port 7233 accepts the key but then answers `415 invalid gRPC request content-type "application/json"` (gRPC only).
- On 7243 every call matched the local dev server: start 200 (`"started":true`), a second start 409 code 6, `approve` and `answer` 200 (both show in the history as signals), a signal to an unknown id 404 `NotFoundFailure`, cancel 200 `{}`, and after terminate a start under `REJECT_DUPLICATE` 409. Each call took 0.1 to 0.5 s from a laptop in Vancouver.
- The response `content-type` is the literal `*`, so code mustn't branch on it.

**What it means** [I]:

- A Worker can start, signal and cancel workflows on Temporal Cloud with `fetch`, so no fallback is needed. `temporal.ts` needs only the `temporal-namespace` header.
- The endpoint is undocumented and could change without notice, so the calls stay in one module and the first deploy checks them. Not yet tried from Cloudflare's edge, only from a laptop [?]; nor from `ca-central-1` [I: the same regional gateway].
- If it ever stops working, there are two fallbacks. Note 11's is an authenticated HTTP endpoint in the Fargate workers service, which needs a load balancer. A cheaper one: the agent Worker writes a row to a `signals` table in Postgres through Hyperdrive, which design 0001 already has, and the worker process reads it and signals with the Node client. No new public endpoint, at the cost of a short delay.

## 2. CASL, from the Act and the regulations

The CRTC's own pages (bulletin 2012-548, the FAQ) returned 403 again, to the fetcher and to a headless browser, so those stay [S]. The Act and the CRTC regulations were read on the Justice Laws site instead.

- **A commercial electronic message** is one that "has as its purpose, or one of its purposes, to encourage participation in a commercial activity" [V] ([Act s. 1(2)](https://laws-lois.justice.gc.ca/eng/acts/E-1.6/FullText.html)).
- **Each one needs** consent, identification of the sender, a way to contact them, and an unsubscribe mechanism (s. 6(1), 6(2)) [V].
- **Identification** is the sender's name and "the mailing address, and either a telephone number providing access to an agent or a voice messaging system", an email address or a web address [V] ([regulations s. 2(1)](https://laws-lois.justice.gc.ca/eng/regulations/SOR-2012-36/FullText.html)).
- **When there's no room:** "If it is not practicable to include the information referred to in subsection (1) and the unsubscribe mechanism", they may be posted on a web page "readily accessible by the person to whom the message is sent", reached "by means of a link that is clearly and prominently set out in the message" (s. 2(2)) [V].
- The unsubscribe "must be able to be readily performed" (s. 3(2)) [V].
- **Unsubscribe** is free, by the same electronic means or another if that isn't practicable, stays valid for 60 days, and is honoured within 10 business days (Act s. 11) [V].
- **Proof of consent** is on the sender, who "has the onus of proving it" (s. 13) [V].
- The exemptions in s. 6(6) (a requested quote, confirming a transaction) remove the consent requirement only, not the content requirements [V].

**What it means** [I]:

- A pass already carries its pass link. If that page shows overlap's name, mailing address, a contact and an unsubscribe button, s. 2(2) is the provision that lets the text itself stay short. Keeping `STOP to stop texts` in the text as well is the safer reading and costs about 20 characters.
- **overlap needs a mailing address** before the first text. A PO box or registered-office address is the usual answer; not checked [?].
- Store the consent record (page wording, time) from the first sign-up.

## 3. Ticketmaster's revenue clause

From the Discovery API terms, last updated 2023-06-27 [V] ([terms](https://developer.ticketmaster.com/support/terms-of-use/)):

- You may not "derive revenues from the use or provision of the Ticketmaster API", "whether for direct commercial or monetary gain or otherwise", "except as set forth below". Nothing after that point permits a revenue use.
- You may not "Cache or store any Event Content other than for reasonable periods in order to provide the service you are providing."
- Ticketmaster may block apps whose calls are "not primarily in response to direct user actions."
- You must "Remove from your application within 24 hours any Event Content" its owner asks you to remove.

**What it means** [I]: usable for the free pilot, searched live when a member asks. Before any price is charged, it needs a written answer from Ticketmaster or it comes out. That fits design 0002 only as a secondary source, behind feeds and organiser calendars (note 09).

## 4. Twilio: sending once, and ARRET

- **No idempotency parameter** on creating a Message. The reference lists the parameters (`To`, `From`, `MessagingServiceSid`, `Body`, `StatusCallback`, `ValidityPeriod` and others) and none deduplicates [V] ([Message resource](https://www.twilio.com/docs/messaging/api/message-resource)). Twilio's error pages mention an `Idempotency-Key` header for other products [S].
- **Default opt-out keywords** on long codes: "STOP, UNSUBSCRIBE, END, QUIT, STOPALL, REVOKE, OPTOUT, and CANCEL" [V] ([Advanced Opt-Out](https://www.twilio.com/docs/messaging/tutorials/advanced-opt-out)). ARRET isn't among them.
- **Advanced Opt-Out** (a Messaging Service feature) takes extra keywords and per-language replies, French included. Twilio then sends the confirmation itself and calls the webhook with an `OptOutType` of START, STOP or HELP [V].
- **Toll-free:** "Toll-Free US numbers always unsubscribe a user who replies STOP", and "Only the keywords START and UNSTOP can fully undo the blocking" [V]. Whether a Canadian toll-free number behaves the same isn't stated [?].
- ARRET is mandatory on Canadian short codes [S] ([Twilio support](https://support.twilio.com/hc/en-us/articles/223181928-Industry-standards-for-HELP-and-STOP-for-Canada-short-codes)); nothing found requiring it on toll-free.

**What it means** [I]:

- The send activity has to dedupe on its own: note 11's claim-then-send, and on an uncertain retry, list recent messages to that number on Twilio before resending.
- Send through a Messaging Service with Advanced Opt-Out, add ARRET with a French reply, and let the webhook's `OptOutType` set `people.status`. The agent's own "stop texting me" path stays as the second route.

## 5. BC PIPA, from the Act

Read at BC Laws [V] ([Personal Information Protection Act](https://www.bclaws.gov.bc.ca/civix/document/id/complete/statreg/03063_01)):

- The words "outside Canada" don't appear. No section restricts where personal information is stored.
- s. 34: "An organization must protect personal information in its custody or under its control" by reasonable security arrangements.
- s. 4(2): an organization is responsible for information under its control, including information "not in the custody of the organization". That covers data held by Cloudflare.
- s. 35(2): personal information must be destroyed when "retention is no longer necessary for legal or business purposes."

**What it means** [I]:

- This agrees with the commissioner's 2018 post in note 07. The open question on [0010](../docs/decisions/0010-storage-hybrid.md) can close, short of a lawyer's read. Pending amendments weren't checked [?].
- s. 35(2) bears on [0021](../docs/decisions/0021-member-deletion.md): texts kept after deletion still hold the phone number and the member's words, so they need a stated purpose and a retention period.

## 6. Prices

AWS, `ca-central-1`, from AWS's published price lists [V] (ECS list dated 2026-10-19, RDS list dated 2026-10-29), in US dollars:

| Item | Rate | A month (730 h) |
| --- | --- | --- |
| Fargate ARM vCPU | $0.03565 an hour | |
| Fargate ARM memory | $0.00389 per GB-hour | |
| One task, 0.25 vCPU and 0.5 GB | | about $7.93 |
| RDS PostgreSQL `db.t4g.micro`, Single-AZ | $0.018 an hour | about $13.14 |
| RDS PostgreSQL `db.t4g.micro`, Multi-AZ | $0.035 an hour | about $25.55 |
| RDS gp3 storage, Single-AZ | $0.127 per GB-month | $2.54 for 20 GB |

Twilio, Canada, in US dollars [V] ([pricing](https://www.twilio.com/en-us/sms/pricing/ca)):

| Item | Price |
| --- | --- |
| SMS, long code or toll-free, each way | $0.0083 a segment |
| Carrier fee on an outbound SMS | $0.0064 to $0.0087, by carrier |
| Toll-free number | $2.15 a month |
| RCS Basic, each way | $0.0083 a message |
| Carrier fee on an outbound RCS Basic | $0.0047 to $0.0073, by carrier |
| RCS Single, outbound | $0.022 a message, plus $0.0073 to $0.018 |

- An outbound text is therefore about 1.5 to 1.7 cents a segment, which matches [0005](../docs/decisions/0005-channel-sms-and-web.md). Inbound carrier fees are higher on some carriers; the page's columns didn't read cleanly, so check before budgeting [S].
- RCS in Canada needs each sender approved by Twilio and then by the carriers, and "the final launch timeline can vary" [V] ([guidelines](https://www.twilio.com/en-us/guidelines/ca/rcs)). How a fallback SMS is billed isn't stated [?].

## Still open

- A curl against a Temporal Cloud namespace (section 1).
- An email to Ticketmaster about the revenue clause.
- CRTC bulletin 2012-548 at the source: open it in an ordinary browser; it blocks automated readers.
- Whether STOP on a Canadian toll-free number blocks at the carrier, as on US ones.
- The OpenNext spike for the web package ([0016](../docs/decisions/0016-packages-split.md)): not started.

## Fed into

- [design 0001](../docs/design/0001-ask-get-a-pass-go.md): M3's spike and its fallback, the unsubscribe wording and pass page, the send activity, ARRET.
- [0010](../docs/decisions/0010-storage-hybrid.md): BC PIPA. [0021](../docs/decisions/0021-member-deletion.md): retention of kept texts.
- [0022](../docs/decisions/0022-find-events-and-stay-in-the-chat.md): Ticketmaster as a secondary source.
- [0009](../docs/decisions/0009-temporal-cloud-and-fargate.md), [0005](../docs/decisions/0005-channel-sms-and-web.md) and [note 02](02-costs.md): prices.
