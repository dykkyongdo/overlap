// Plays Twilio locally: posts one inbound SMS, signed as Twilio signs it, to `wrangler dev`.
// A local dev tool only; nothing in production runs it. M5's script plays the whole story.
//
//   pnpm --filter @overlap/agent fake-inbound "yep" --from +16045550100 [--sid SMxxx] [--url ...]
//
// Each run is a new text (a fresh MessageSid) unless --sid replays one. The token comes from
// TWILIO_AUTH_TOKEN, else packages/agent/.dev.vars; it is never printed.

import { createHmac, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    from: { type: "string" },
    to: { type: "string", default: "+16045550000" },
    sid: { type: "string", default: `SM${randomBytes(16).toString("hex")}` },
    url: { type: "string", default: "http://localhost:8787/twilio/inbound" },
  },
});

const fail = (why: string): never => {
  console.error(`fake-inbound: ${why}`);
  process.exit(1);
};

const body = positionals.join(" ");
if (!body || !values.from)
  fail('usage: fake-inbound "text" --from +1604... [--sid SM...] [--url ...]');

function token(): string | undefined {
  if (process.env.TWILIO_AUTH_TOKEN) return process.env.TWILIO_AUTH_TOKEN;
  try {
    const vars = readFileSync(new URL("../.dev.vars", import.meta.url), "utf8");
    return /^TWILIO_AUTH_TOKEN=(.+)$/m.exec(vars)?.[1]?.trim();
  } catch {
    return undefined;
  }
}
const authToken =
  token() ?? fail("no TWILIO_AUTH_TOKEN in the environment or packages/agent/.dev.vars");

// The fields of an inbound SMS the webhook reads, plus To and NumMedia, which Twilio also sends.
const params: Record<string, string> = {
  From: values.from ?? "",
  To: values.to,
  Body: body,
  MessageSid: values.sid,
  NumMedia: "0",
};

// Twilio's signature: HMAC-SHA1 of the URL, then each name and value sorted by name; Base64.
const signed =
  values.url +
  Object.keys(params)
    .sort()
    .map((k) => k + params[k])
    .join("");
const signature = createHmac("sha1", authToken).update(signed, "utf8").digest("base64");

const res = await fetch(values.url, {
  method: "POST",
  headers: { "content-type": "application/x-www-form-urlencoded", "x-twilio-signature": signature },
  body: new URLSearchParams(params),
}).catch(() => fail(`can't reach ${values.url}; is wrangler dev running?`));

console.log(`${res.status} ${await res.text()}  (sid ${values.sid})`);
