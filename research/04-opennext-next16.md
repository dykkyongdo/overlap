# 04 Next.js 16 on Cloudflare Workers through OpenNext

- **Date:** 2026-11-09
- **Question:** Can `packages/web` ([0016](../docs/decisions/0016-packages-split.md)) run Next.js 16 on Cloudflare Workers with `@opennextjs/cloudflare`, with the features the MVP uses?
- **Labels:** **[V]** read at the primary source today; **[I]** inferred.

## What OpenNext supports

From [opennext.js.org/cloudflare](https://opennext.js.org/cloudflare) [V]:

- **Versions:** "All minor and patch versions of Next.js 16" are supported, along with the latest minors of 14 and 15.
- **Supported:** App Router, Route Handlers, dynamic routes, SSG, SSR, Middleware, image optimization (through Cloudflare Images), Partial Prerendering, ISR, `after`, `'use cache'` (Composable Caching) and Turbopack.
- **Not supported:** "Node Middleware, introduced in 15.2."
- **Not mentioned:** Server Actions, the `cacheComponents` flag and the `proxy` file convention.

## The catch: Next.js 16 Proxy runs on Node

From this repo's Next.js docs (`packages/app/node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/proxy.md`) [V]:

- In v16, Middleware is renamed to **Proxy**, and "Proxy defaults to using the Node.js runtime".
- "The `runtime` config option is not available in Proxy files. Setting the `runtime` config option in Proxy will throw an error."
- The same docs say to verify authentication inside each Server Function rather than relying on Proxy alone.

**Putting these together [I]:** a Next.js 16 `proxy.ts` is Node middleware, and OpenNext doesn't support Node middleware yet. So `packages/web` should have **no `proxy.ts`**.

## What this means for overlap

- The MVP's `src/proxy.ts` checks the admin cookie on every `/admin` page. In `packages/web`, that check moves into the admin layout and pages, through a shared `requireAdmin()`. Server actions already call it (rule 5 in `CLAUDE.md`).
- The MVP uses `cacheComponents` and Partial Prerendering. PPR and `'use cache'` are listed as supported, but `cacheComponents` isn't named. Check it in a small spike before porting.
- Server Actions aren't mentioned. They're a core Next.js feature, but check them in the same spike.

## Fed into

[0008](../docs/decisions/0008-platform-cloudflare-and-temporal.md), [0016](../docs/decisions/0016-packages-split.md).
