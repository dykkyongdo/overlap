# 03 Where data can live: Temporal, Durable Objects, and Canadian privacy law

- **Date:** 2026-11-09
- **Question:** Can every piece of the stack keep members' data in Canada? Where it can't, is storing it outside Canada allowed under PIPEDA and BC PIPA?
- **Labels:** **[V]** read at the primary source today; **[S]** law-firm or other secondary summaries; **[?]** unresolved. This is not legal advice.

## The stack

| Piece | Can it stay in Canada? | Source |
| --- | --- | --- |
| RDS Postgres, ECS Fargate | Yes, `ca-central-1` | — |
| **Temporal Cloud** | **Yes.** `ca-central-1` ("North America – Central Canada") is a supported AWS region for namespaces | [V] [Temporal Cloud regions](https://docs.temporal.io/cloud/regions) |
| **Durable Objects** | **No.** The jurisdictions are `eu`, `us` and `fedramp`. Location hints are `wnam` and `enam` for North America. There's no Canadian option of either kind | [V] [Durable Objects data location](https://developers.cloudflare.com/durable-objects/reference/data-location/) |

So the only piece that leaves Canada is the member Durable Objects ([0010](../docs/decisions/0010-storage-hybrid.md)), which hold each member's conversation, agent memory and own words. With the `us` jurisdiction they're guaranteed to stay in the United States. With only a location hint they usually sit in North America, but nothing is guaranteed.

## PIPEDA (federal)

- PIPEDA **doesn't prohibit** transferring personal information to service providers outside Canada. The organisation stays **accountable** for it, and PIPEDA treats domestic and international transfers the same way. [S] Secondary summaries of the OPC's 2009 [Guidelines for Processing Personal Data Across Borders](https://www.priv.gc.ca/en/privacy-topics/personal-information-transferred-across-borders/gl_dab_090127/).
- **No separate consent** is required for processing outside Canada. The OPC proposed requiring consent in 2019 and then didn't adopt it. [S] ([Torys](https://www.torys.com/fr-ca/our-latest-thinking/publications/2019/09/opc-not-changing-guidelines-on-transfers-for-processing), [Goodmans](https://www.goodmans.ca/insights/article/Privacy_Commissioner_Reverses_its_Position_on_Cross_Border_Transfers_of_Personal_Information))
- **Be transparent:** tell people their information may be stored outside Canada and may be subject to that country's laws. [S]
- Draft OPC guidance from September 2026 reportedly expects organisations to assess the risks of service providers that process data outside Canada. [S] ([Bennett Jones](https://www.bennettjones.com/Insights/Blogs/2026/09/OPC-Issues-New-PIPEDA-Guidance-on-Assessing-Third-Party-Service-Providers)), not checked against the OPC's own site.

## BC PIPA (private sector)

- **Unresolved [?].** No OIPC guidance found that addresses PIPA and storage outside Canada. BC's well-known data-residency rule applied to the *public* sector (FIPPA), and Bill 22 relaxed even that. [S]
- OIPC guidance for small businesses using cloud services: the organisation stays accountable, must be transparent, and should review the provider's terms. [S] ([OIPC BC](https://oipc.bc.ca/guidance-documents/3646))

## What this means for overlap

- Storing member Durable Object data in the US appears to be **allowed under PIPEDA**, if overlap stays accountable and says so in its privacy policy [S]. BC PIPA still needs a direct read of the statute or a lawyer [?].
- Temporal can run in Canada, so everything except the member Durable Objects stays in Canada.
- Ways to reduce exposure, if needed:
  1. Use the `us` jurisdiction, so the location is at least known and stated.
  2. Keep less in the Durable Object: conversation and memory there, with members' raw words kept in RDS.
  3. Keep all private state in RDS, with the Durable Object holding only ordering and short-lived state.

## Fed into

[0009](../docs/decisions/0009-temporal-cloud-and-fargate.md), [0010](../docs/decisions/0010-storage-hybrid.md).
