# 07 BC PIPA on storing data outside Canada, and the Durable Object size limit (November 2026)

- **Date:** 2026-11-10
- **Question:** Does BC PIPA allow member Durable Object data to live in the US? How big can one member's Durable Object get?
- **Labels:** **[V]** read at the primary source today; **[S]** secondhand; **[I]** our inference; **[?]** open.

## BC PIPA

**Short answer: PIPA does not stop a private company storing personal information outside Canada.** It expects notice and reasonable security. This closes the open question on [0010](../docs/decisions/0010-storage-hybrid.md), subject to a statute read or a lawyer before launch.

- The BC privacy commissioner (OIPC): "Unlike FIPPA, PIPA does not restrict storage and access to personal information outside of Canada." [V] ([OIPC blog, 2018-01-11](https://www.oipc.bc.ca/blog/news/in-the-clouds-and-beyond-navigating-access-and-storage-outside-of-canada/)). FIPPA is the public-sector law; its rule doesn't apply to overlap.
- The same post expects organizations to:
  - **tell people** how their information is protected and **whether it will be transferred out of Canada**, ideally in an easy-to-find privacy policy with a contact person [V];
  - keep **reasonable security**, check the provider has "robust security practices" matched to the data's sensitivity, and consider encryption and a privacy impact assessment [V].
- PIPA applies to any BC organization handling anyone's information, inside or outside BC [S] ([BC government](https://www2.gov.bc.ca/gov/content/employment-business/business/managing-a-business/running-a-business/protect-personal-information)).
- Alberta's PIPA makes the foreign-transfer notice explicit; BC's gets there through openness and safeguarding [S] ([BLG](https://www.blg.com/insights/perspectives/doing-business-in-canada/canadian-privacy-laws-and-data-protection)). Some compliance sites list "adequate protection for transfers" as a PIPA rule; not found in a primary source [?].

**Caveats.** The OIPC post is from 2018. The statute text wasn't read. Treat this as strong but not final.

**What it means** [I]: the plan in [0010](../docs/decisions/0010-storage-hybrid.md) already says the privacy policy names the US jurisdiction for Durable Objects. Add one line to the pre-launch checklist: a short privacy impact assessment of what sits in a member's Durable Object (their own words, conversation), and encryption at rest is Cloudflare's default.

## Durable Object size

- **10 GB of SQLite storage per Durable Object** on Workers Paid (1 GB on Free). Writes fail at the cap; the object keeps running [S] ([Cloudflare limits](https://developers.cloudflare.com/durable-objects/platform/limits)). Read through search results, not the page itself.
- One member's texts and memory are kilobytes to low megabytes a year [I]. The limit won't matter for a per-member object.

## Fed into

- [0010](../docs/decisions/0010-storage-hybrid.md): the BC PIPA open question and the Durable Object limit.
