# 0003 Canada first, one city, built for many

- **Status:** Accepted; region amended by [0034](0034-aws-region-us-west-2.md) (infrastructure in `us-west-2`; members are still in Canada)
- **Date:** 2026-11-09
- **Decision:** v1 runs in Canada only, starting in one city (Vancouver). More cities come next, then the US and the rest of North America. The data model assumes many cities from the start: every person and plan has a city and a time zone, and nothing is hard-coded to one city. The code switches on only what v1 needs.

## Why it matters

Country decides the texting rules, the privacy law and where data lives. City count decides operations tooling. The decision is to design for the end state but build for one place.

## Options considered

- **Design for North America, build one city** (chosen, limited to Canada for v1).
- **One city, refactor later.** The simplest path, with a rewrite when growth comes.
- **Multi-city and US in code now.** City operations tooling and US texting registration before anyone uses it.

## Evidence

- Canadian local numbers can text Canadian numbers without registration, and texting US numbers needs A2P 10DLC registration or a verified toll-free number ([infra/SETUP.md](../../infra/SETUP.md), Step 4). [S] Re-check before building.
- Canada's privacy laws are PIPEDA federally and PIPA in BC. What they require for data stored outside Canada hasn't been researched yet. [?]

## Consequences

- One set of texting rules (Canadian carriers) and privacy rules for v1.
- Infrastructure lives in Canada where possible (`ca-central-1`; since [0034](0034-aws-region-us-west-2.md) it is `us-west-2`, Oregon, see [0009](0009-temporal-cloud-and-fargate.md) and [0010](0010-storage-hybrid.md)).
- The MVP's city matching ("Vancouver" matches "vancouver, BC") stays, and gets replaced by a proper city id when a second city opens.
