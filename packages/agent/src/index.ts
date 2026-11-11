// The agent Worker: the Twilio webhook and the member Durable Objects (decision 0016, design 0001).

import { DurableObject } from "cloudflare:workers";

/** One per member (design 0001, section 6). Iteration 5 of M3 fills it in. */
export class MemberAgent extends DurableObject<Env> {}

export default {
  async fetch() {
    return new Response("Not found", { status: 404 });
  },
} satisfies ExportedHandler<Env>;
