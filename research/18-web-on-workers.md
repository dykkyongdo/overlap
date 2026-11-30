# 18 The web app on Workers: what slice 2 assumes, checked at the source (November 2026)

- **Date:** 2026-11-29
- **Question:** Before `packages/web` is built ([design 0004](../docs/design/0004-safety.md), S2): does Next.js 16 still run on Workers through OpenNext, how does a page reach the agent Worker, does the web app need the database, what do previews do to production, and what does Turnstile ask for?
- **Fed into:** [design 0004](../docs/design/0004-safety.md) (S2 and S3). Raises points for [0016](../docs/decisions/0016-packages-split.md), [0013](../docs/decisions/0013-ci-cd-workflows.md) and [0015](../docs/decisions/0015-environments.md), listed at the end and answered by the owner the same day. Builds on [note 04](04-opennext-next16.md) and [note 01](01-deploy-pipeline.md).
- **Labels:** **[V]** read at the primary source today, **[S]** secondhand, **[I]** inferred, **[?]** unverified.

## In short

- **OpenNext still runs Next.js 16** [V], and the versions line up with what the repo pins [V]. Two things changed since note 04: Next.js 14 is no longer supported, and `proxy.ts` has experimental support.
- **Cloudflare now recommends vinext, not OpenNext, as the default way to run Next.js on Workers** [V]. vinext is in beta [V]. This is the one finding against a decision ([0016](../docs/decisions/0016-packages-split.md)).
- **A page reaches the agent over a service binding:** no public URL, no extra cost, and it works locally [V].
- **The web app needs no database connection.** Every action goes through the agent's admin routes, so there is no Hyperdrive binding and no SQL in `packages/web` [I, from design 0004, section 3].
- **A preview of the web Worker calls the production agent** [V]. A preview of the inbox could approve real passes.
- **Turnstile is free for this use** [V].
- **Server Actions on OpenNext are still not mentioned in its docs** [?], as in note 04. S2's scaffold tries one before anything is built on them.

## 1. Next.js on Workers

From [opennext.js.org/cloudflare](https://opennext.js.org/cloudflare) and its [get started](https://opennext.js.org/cloudflare/get-started) page:

- "All minor and patch versions of Next.js 16 and the latest minor of Next.js 15 are supported." Next.js 14 is "no longer supported" [V].
- Supported: App Router, Route Handlers, SSG, SSR, Middleware, image optimization, PPR, ISR, `after`, `'use cache'`, Turbopack [V]. Node Middleware (`proxy.ts`) has "experimental support since `@opennextjs/cloudflare` 1.20.3" [V]; note 04 found it unsupported.
- "your app should use the Node.js runtime"; "The edge runtime is not supported yet" [V].
- "You must enable the `nodejs_compat` compatibility flag" and "set your compatibility date to `2024-09-23` or later" [V]. The agent Worker already has both.
- Server Actions: not stated [?].

On npm today [V]: `next` 16.4.6; `@opennextjs/cloudflare` 1.20.19, which asks for `next` `>=16.4.5` and `wrangler` `^4.148.0`. The repo pins `wrangler` 4.153.0 and the MVP is on `next` 16.4.5, so both fit.

**What a project needs** (get started, steps 3 to 6) [V]:

- `wrangler.jsonc`: `main` is `.open-next/worker.js`, `assets` is `.open-next/assets` with binding `ASSETS`; "The `main` and `assets` values should also not be changed". The sample also has the flag `global_fetch_strictly_public` and a service binding to itself, `WORKER_SELF_REFERENCE`.
- `open-next.config.ts` with `defineCloudflareConfig(...)`.
- Scripts: `build` is `next build`; `preview` and `deploy` are `opennextjs-cloudflare build && opennextjs-cloudflare preview` (or `deploy`).
- `next.config.ts` calls `initOpenNextCloudflareForDev()`, so `next dev` sees the bindings.

**Caching.** "SSR route will work out of the box without any caching config" [V]. R2, KV or Static Assets storage is for SSG and ISR. The inbox and sign-up are rendered per request, so slice 2 configures no cache store; whether the three prerendered words pages need the read-only Static Assets cache is settled in the scaffold [?].

**Size.** The two sources disagree: OpenNext says "3 MiB on the Workers Free plan, and 10 MiB on the Workers Paid plan", compressed; Cloudflare's [limits](https://developers.cloudflare.com/workers/platform/limits/) page says "Worker size (uncompressed) | 64 MiB" and "There is no compressed size limit" [V, both]. overlap is on Workers Paid, and a few pages are far under either [I]. Startup must finish in 1 second [V].

### vinext

From [Cloudflare's Next.js guide](https://developers.cloudflare.com/workers/framework-guides/web-apps/nextjs/) and the [vinext README](https://github.com/cloudflare/vinext):

- "vinext is a Vite plugin that reimplements the Next.js API surface." "Cloudflare recommends vinext as the default way to run Next.js applications on Cloudflare Workers." [V]
- OpenNext is listed for when "You maintain an existing OpenNext application that cannot yet migrate to vinext because of a compatibility gap" [V]. The guide doesn't call it deprecated.
- "vinext is in beta" [V]. Its README: "Under active development", "not yet a drop-in replacement for every application or production workload", and "OpenNext has been around much longer than vinext, is more mature, and covers more of the Next.js API surface" [V].
- It lists Server Actions, ISR and `proxy.ts` as supported, `next/image` as partial, and `"use cache"` as partly implemented [V]. Bindings are `import { env } from "cloudflare:workers"` [V].

## 2. Bindings, and reaching the agent

- **Bindings in a page or action:** `import { getCloudflareContext } from "@opennextjs/cloudflare"` [V] ([bindings](https://opennext.js.org/cloudflare/bindings)). Called in a route Next.js prerenders, it "makes `next build` fail"; such a route sets `export const dynamic = "force-dynamic"` or awaits a dynamic API first [V]. Every page that calls the agent is dynamic anyway.
- **Service bindings** ([docs](https://developers.cloudflare.com/workers/runtime-apis/bindings/service-bindings/)): `"services": [{ "binding": "AGENT", "service": "overlap-agent" }]`, then `env.AGENT.fetch(request)`. They "allow one Worker to call another, without going through a publicly-accessible URL", and "Service bindings don't increase costs" [V]. Each call counts toward the subrequest limit [V].
- **Locally:** "Local development is supported for Service bindings": `wrangler dev` runs in each Worker's directory [V]. Whether `next dev` (through `initOpenNextCloudflareForDev`) finds a `wrangler dev` agent the same way isn't stated [?]; if not, `opennextjs-cloudflare preview` runs the built app in the real runtime.
- **The admin token still guards the agent's routes.** The binding only removes the public hop; the web Worker sends the bearer token on every call, so the agent's check stays the one place that decides [I].

## 3. The database

OpenNext's [database page](https://opennext.js.org/cloudflare/howtos/db): "Instead of creating a global client, you should create a new client for each request"; its Hyperdrive example uses `pg` with `maxUses: 1`, and postgres.js isn't mentioned [V].

It doesn't apply here: `packages/web` holds no behaviour and makes no query (design 0004, section 3). One Worker, the agent, talks to Postgres, as today [I].

## 4. Previews

Two different things carry the name now:

- **Version URLs** ("previously called preview URLs"): `wrangler versions upload` gives a URL that "runs one uploaded version against your production resources" [V]. "Version URLs are not generated for Workers that implement a Durable Object" [V], which confirms [0016](../docs/decisions/0016-packages-split.md)'s reason for a separate web Worker (it was [S] there).
- **Previews** ([docs](https://developers.cloudflare.com/workers/previews/)): `npx wrangler preview`, Wrangler 4.135.0 or later, named after the branch; "an isolated, production-like environment under the same Worker" with its own variables, secrets and URL [V]. "Preview URLs are public by default. Use Cloudflare Access to require sign-in." [V]

The line that matters: "Service bindings from a Preview call the bound Worker's production deployment" [V]. So a preview of the web Worker, holding the admin token, would approve real passes and resolve real reports.

[0013](../docs/decisions/0013-ci-cd-workflows.md) names `wrangler versions upload --preview-alias` for `preview.yml`; that command now makes Version URLs, and the branch feature is `wrangler preview` [V].

## 5. Turnstile

From [server-side validation](https://developers.cloudflare.com/turnstile/get-started/server-side-validation/) and [plans](https://developers.cloudflare.com/turnstile/plans/):

- `POST https://challenges.cloudflare.com/turnstile/v0/siteverify` with `secret` and `response`; `remoteip` and `idempotency_key` are optional [V].
- A token is valid for "300 seconds (5 minutes) from generation" and "intended for single use"; a replay returns `timeout-or-duplicate` [V].
- Free: "Up to 20 widgets", "10 hostnames per widget", unlimited challenges [V].
- Whether a widget accepts a `*.workers.dev` hostname isn't stated [?]. Checked when the widget is made (S3).

The check runs in the agent's sign-up route, not in the page, so a form posted straight at the web Worker can't skip it [I].

## What this changes in design 0004

- **No Hyperdrive and no cache store in `packages/web`.** One binding: the agent.
- **S2's scaffold tries a Server Action first.** If it fails on OpenNext, the inbox's buttons post to Route Handlers, which are listed as supported; nothing else changes.
- **No `preview.yml` in this slice.**

## For the owner

1. **OpenNext or vinext ([0016](../docs/decisions/0016-packages-split.md)).** Options: (a) OpenNext, as decided: mature, covers Next.js 16, but no longer Cloudflare's recommended path; (b) vinext: recommended, in beta; (c) plain pages from a Worker, no framework. Recommendation: (a), and look again when vinext leaves beta.
2. **Previews ([0013](../docs/decisions/0013-ci-cd-workflows.md), [0015](../docs/decisions/0015-environments.md)).** A web preview reaches production through the agent. Options: (a) no previews in this slice; (b) previews now, without the admin token. Recommendation: (a).

**Answered 2026-11-29:** (1) OpenNext, as 0016 says; (2) no previews in this slice. 0013 and 0015 each get a line: a web preview must not hold the admin token, and `preview.yml` uses `wrangler preview`.
