// Plays Twilio locally: posts one inbound SMS, signed as Twilio signs it, to `wrangler dev`.
// A local dev tool only; nothing in production runs it. M5's script plays the whole story.
//
//   pnpm --filter @overlap/agent fake-inbound "yep" --from +16045550100 [--sid SMxxx] [--url ...]
//
// A text that starts with a dash goes after `--`: fake-inbound --from +16045550100 -- "-1".
// Each run is a new text (a fresh MessageSid) unless --sid replays one. The token comes from
// packages/agent/.dev.vars (what wrangler dev checks with), else TWILIO_AUTH_TOKEN; it is never
// printed, only where it came from.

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
  fail(
    'usage: fake-inbound "text" --from +1604... [--sid SM...] [--url ...] (a text starting with - goes after --)',
  );

function fromDevVars(): string | undefined {
  try {
    const vars = readFileSync(new URL("../.dev.vars", import.meta.url), "utf8");
    const value = /^(?:export\s+)?TWILIO_AUTH_TOKEN=(.+)$/m.exec(vars)?.[1]?.trim();
    // As dotenv does: one pair of matching quotes around the value is not part of it.
    return value?.replace(/^(["'])(.*)\1$/, "$2") || undefined;
  } catch {
    return undefined;
  }
}

function token(): string | undefined {
  const local = fromDevVars();
  if (local) {
    console.error("fake-inbound: token from .dev.vars");
    return local;
  }
  if (process.env.TWILIO_AUTH_TOKEN) {
    console.error("fake-inbound: token from TWILIO_AUTH_TOKEN");
    return process.env.TWILIO_AUTH_TOKEN;
  }
  return undefined;
}
const authToken =
  token() ?? fail("no TWILIO_AUTH_TOKEN in packages/agent/.dev.vars or the environment");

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
if (!res.ok) process.exitCode = 1;
