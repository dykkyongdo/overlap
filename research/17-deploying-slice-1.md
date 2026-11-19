# 17 Deploying slice 1: what M6's plan assumed, checked at the source (November 2026)

- **Date:** 2026-11-13
- **Question:** Before M6's Terraform and workflows ([design 0001](../docs/design/0001-ask-get-a-pass-go.md), section 7): how does Hyperdrive reach a private RDS, what can Terraform own on each platform, how does Worker Versioning behave for workflows that wait for weeks, and what does Twilio's toll-free verification ask for?
- **Fed into:** [design 0001](../docs/design/0001-ask-get-a-pass-go.md) ("Decided for M6"). Raises questions for [0009](../docs/decisions/0009-temporal-cloud-and-fargate.md), [0014](../docs/decisions/0014-terraform.md) and [0023](../docs/decisions/0023-texting-in-canada.md), listed at the end for the owner. Builds on [note 01](01-deploy-pipeline.md), [02](02-costs.md), [06](06-sms-in-canada.md) and [13](13-open-questions-checked.md).

## In short

- **Hyperdrive reaches a private RDS through Workers VPC, with no domain and no Access token.** Cloudflare calls it "the recommended way to connect Hyperdrive to a private database that is not exposed to the public Internet" [V]. It is in beta and free during the beta [S]. The older route, a tunnel with a public hostname and an Access service token, needs a domain on Cloudflare, which overlap doesn't have yet.
- **Worker Versioning doesn't keep deploys from changing code under a pass that waits for weeks,** unless every old version keeps running until its last workflow ends [V for Temporal's behaviour, I for what it means for a pass]. [0009](../docs/decisions/0009-temporal-cloud-and-fargate.md) assumed it would. This is the one finding that needs the owner before M6's container work.
- **The Worker and its Durable Object are best owned by `wrangler deploy`, not Terraform** [I]; [0014](../docs/decisions/0014-terraform.md) lists "Durable Object namespaces" under Terraform.
- **Toll-free verification needs a business website, a publicly hosted image of the opt-in, and a business registration number unless the applicant is a sole proprietor** [V]. Twilio says it reviews within three business days [V], faster than the 2 to 3 weeks in note 06 [S].
- **Temporal Cloud has `aws-ca-central-1`** [V] (superseded: the namespace goes in `aws-us-west-2`, [0034](../docs/decisions/0034-aws-region-us-west-2.md)), and its Terraform provider can own the namespace with API-key auth [V].

## 1. Hyperdrive to a private database

Two routes, both through a Cloudflare Tunnel run next to the database:

| | Tunnel and Access | Workers VPC |
| --- | --- | --- |
| What it needs | A tunnel, a **public hostname on a domain in the Cloudflare account**, an Access application with a Service Auth policy, a service token [V] | A tunnel and a TCP VPC Service pointing at the database's private address or DNS name; the Hyperdrive config takes the service's id [V] |
| Status | General [V] | **Beta**, free during the beta, on all Workers plans [S] |
| Terraform | `cloudflare_hyperdrive_config` with `access_client_id` and `access_client_secret` [V] | `cloudflare_connectivity_directory_service` (provider 5.13.0 or later) [S]; a Hyperdrive config that takes its id wasn't found in the provider docs [?] |
| Account role | — | Connectivity Directory Admin to create a VPC Service [V] |

Sources: [Connect to a private database using Tunnel](https://developers.cloudflare.com/hyperdrive/configuration/connect-to-private-database/), [using Workers VPC](https://developers.cloudflare.com/hyperdrive/configuration/connect-to-private-database-vpc/), [the changelog of 2026-04-29](https://developers.cloudflare.com/changelog/post/2026-04-29-hyperdrive-vpc-private-databases/), [VPC Services in Terraform](https://developers.cloudflare.com/workers-vpc/configuration/vpc-services/terraform).

Details that shape the build:

- **TLS is required, and Workers VPC verifies in full by default** ("`verify_full` — it verifies both the certificate chain and the hostname"). Self-signed certificates need `verify_ca` or `disabled`, and "Uploading a custom CA certificate to Workers VPC is not supported yet" [V]. RDS signs with Amazon's own RDS CAs, which aren't in public trust stores [I], so full verification will likely fail and the config may need `disabled` [?]. The tunnel still encrypts from Cloudflare to the `cloudflared` task; the hop from that task to RDS stays inside the VPC, on TLS that isn't verified [I]. Check in M6's iteration 5.
- **postgres.js works through Hyperdrive from 3.4.5,** with `max: 5` per request, `fetch_types: false` when no array types are used, and `prepare` left on: "Do not use `prepare: false` with Postgres.js" [V] ([Postgres.js](https://developers.cloudflare.com/hyperdrive/examples/connect-to-postgres/postgres-drivers-and-libraries/postgres-js/)). The agent reads one array, `plans.tags` in `searchPlans`, so `fetch_types` stays on unless M6's iteration 5 shows the tags still parse without it [I].
- **The webhook can stay on `*.workers.dev`.** Twilio needs a public HTTPS URL, not a domain of ours [I], and the Workers VPC route needs none.

**What this changes in M6's plan:** M6's iteration 5 uses Workers VPC, not Access, so no domain is needed. The `cloudflared` task stays (about US$9 a month [I]). If Workers VPC's beta blocks the build, the fallback is the Access route once overlap has a domain.

## 2. Worker Versioning for workflows that wait for weeks

From Temporal's docs ([Worker Versioning](https://docs.temporal.io/production-deployment/worker-deployments/worker-versioning), [Configure a Worker](https://docs.temporal.io/production-deployment/worker-deployments/worker-versioning/configure-worker), [Roll out and pin](https://docs.temporal.io/production-deployment/worker-deployments/worker-versioning/roll-out-and-pin), [CLI](https://docs.temporal.io/cli/command-reference/worker)):

- A worker joins a Worker Deployment with `workerDeploymentOptions: { useWorkerVersioning: true, version: { deploymentName, buildId } }`; TypeScript SDK 1.12 or later [V]. Ours is 1.24.0.
- `temporal worker deployment set-current-version --deployment-name … --build-id …` makes a version current [S]. New workflows go to the Current version, or the Ramping one for a set share [V]. Versioned workers get no tasks until their version is promoted, and once a Current version is set, unversioned workers get none [S].
- **Two behaviours.** "A Pinned Workflow is guaranteed to complete on a single Worker Deployment Version"; "An Auto-Upgrade Workflow will automatically move to a new code version as you roll it out", and needs patching to stay replay-safe [V]. "Pinned Workflows can block version drainage, especially when they run for a long time" [V], and the docs warn against pinning long-running workflows [V]. TypeScript sets the behaviour per workflow with `setWorkflowOptions({ versioningBehavior: 'PINNED' }, wf)` [V].

What it means for overlap [I]:

- A pass workflow lives from the agent's queue to four days after the plan: up to about 14 days of waiting for approval, then the plan, then the day after. **Pinned** would mean every deployed version keeps a running worker until its last pass ends: one ECS service per live version, a rainbow deploy. **Auto-Upgrade** is one worker, as [0009](../docs/decisions/0009-temporal-cloud-and-fargate.md) planned, but each deploy moves waiting workflows onto the new code, so workflow changes need `patched()` exactly as without versioning.
- With one worker and Auto-Upgrade, versioning still buys one thing: a new build gets no new workflows until it's promoted, and promotion is a step the deploy can check ([note 01](01-deploy-pipeline.md), pattern 10). It costs one more step that can fail and leave new workflows with no worker.
- **The HTTP API's start sets no version override** [I from the request shape in [note 13](13-open-questions-checked.md)], so a started workflow takes its type's registered behaviour on the Current version [S].

## 3. Terraform's reach on each platform

- **Temporal Cloud:** `temporalcloud_namespace` takes `name`, `regions` (`["aws-ca-central-1"]`; `["aws-us-west-2"]` since [0034](../docs/decisions/0034-aws-region-us-west-2.md)), `retention_days`, and `api_key_auth = true` [V] ([provider docs](https://github.com/temporalio/terraform-provider-temporalcloud/blob/main/docs/resources/namespace.md)). `aws-ca-central-1` is a Temporal Cloud region [V] ([regions](https://docs.temporal.io/cloud/regions)). The HTTP API was tried from a laptop against `us-west-2` only ([note 13](13-open-questions-checked.md)); `ca-central-1`'s regional host is assumed to answer the same way [?].
- **Cloudflare:** Hyperdrive and VPC Services have Terraform resources (section 1). The Worker and its Durable Object classes are made by `wrangler deploy` from `wrangler.jsonc`, migrations included [I]. Owning the same Worker from Terraform as well would have two tools write it, the split that [0014](../docs/decisions/0014-terraform.md) forbids for the ECS image. So: Terraform owns the tunnel, the VPC Service and Hyperdrive; `deploy.yml` owns the Worker, its Durable Objects and its secrets [I].
- **AWS:** nothing new beyond [note 01](01-deploy-pipeline.md); the provider pins and lock file are settled in [0014](../docs/decisions/0014-terraform.md).

## 4. Twilio: the toll-free verification and opt-outs

From [Toll-free verification by API](https://www.twilio.com/docs/messaging/compliance/toll-free/api-onboarding) and [Advanced Opt-Out](https://www.twilio.com/docs/messaging/tutorials/advanced-opt-out):

- **Required:** business name, **business website**, a notification email, the use case and its summary, a sample message, the opt-in type (`WEB_FORM`, `VERBAL`, …), **URLs of publicly hosted images showing the opt-in**, the expected monthly volume, the toll-free number, and a Trust Hub primary customer profile [V].
- **A business registration number is "Required for all business types except SOLE_PROPRIETOR"** [V]. Whether overlap applies as a sole proprietor or a registered business is the owner's call; Twilio recommends a number "to reduce review times and minimize the risk of rejection" [V].
- **Privacy policy and terms URLs are accepted, not required** [V]. [0023](../docs/decisions/0023-texting-in-canada.md) already asks for a mailing address and a contact on the pass page.
- **Review: "within three business days"** [V].
- **Advanced Opt-Out** belongs to a Messaging Service and covers every sender in it, toll-free and long codes [V]. Language-specific keywords and replies, French included, are set by us: "Twilio doesn't perform translation" [V]. A matched keyword adds `OptOutType` (`STOP`, `START` or `HELP`) to the inbound webhook, and Twilio has already replied, so the app shouldn't [V]. That matches [design 0001](../docs/design/0001-ask-get-a-pass-go.md), section 8, item 8.

## For the owner

1. **Worker Versioning ([0009](../docs/decisions/0009-temporal-cloud-and-fargate.md)).** Options: (a) Auto-Upgrade with one worker, promotion checked by the deploy, workflow changes patched as now; (b) Pinned with a rainbow of ECS services, one per live version, retired when drained; (c) no versioning in slice 1, one worker, `patched()` for workflow changes. Recommendation: (a). It keeps 0009's "one task" and its checked promotion, and it's honest that versioning won't freeze running passes. Needs a line in 0009 before M6's iteration 3.
2. **Who owns the Worker and its Durable Object ([0014](../docs/decisions/0014-terraform.md)).** Recommendation: `wrangler deploy`, with Terraform owning the tunnel, VPC Service and Hyperdrive. Needs a line in 0014 before M6's iteration 5.
3. **The toll-free application ([0023](../docs/decisions/0023-texting-in-canada.md)).** 0023 already records a sole proprietorship for the pilot (added 2026-11-11); what was open is and which website and opt-in image: the MVP at `overlap-ebon.vercel.app` has a sign-up page, but its wording would need to match what members are told by text. Research's open row "Is the name overlap free to use in Canada, and which domain" bears on the website.

**Answered 2026-11-13:** (1) Auto-Upgrade with one worker, 0009 amended in place; (2) `wrangler deploy`, 0014 amended in place; (3) a sole proprietor, with the MVP's site. All three are in [design 0001](../docs/design/0001-ask-get-a-pass-go.md), section 8, items 14 to 17.
