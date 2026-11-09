import { after } from "next/server";
import { appUrl, isProduction, twilioConfig } from "@/lib/config";
import { handleInbound } from "@/lib/flows";
import { isValidTwilioSignature } from "@/lib/sms";

// Twilio calls this URL every time someone texts your overlap number.
// Set it in Twilio: Phone Numbers → your number → Messaging → "A message comes in"
//   Webhook, HTTP POST, https://<your-domain>/api/twilio/inbound

const EMPTY_TWIML = '<?xml version="1.0" encoding="UTF-8"?><Response></Response>';

export async function POST(request: Request) {
  const form = await request.formData();
  const params: Record<string, string> = {};
  for (const [k, v] of form.entries()) params[k] = String(v);

  const signature = request.headers.get("x-twilio-signature");
  const { authToken } = twilioConfig();
  if (authToken) {
    const path = new URL(request.url).pathname;
    const candidates = [request.url, `${appUrl()}${path}`];
    if (!candidates.some((u) => isValidTwilioSignature(u, params, signature))) {
      return new Response("Invalid signature", { status: 403 });
    }
  } else if (isProduction) {
    // Never accept unsigned texts in production.
    return new Response("Twilio is not configured", { status: 503 });
  }

  const from = params.From;
  const body = params.Body ?? "";
  if (!from) return new Response("Missing From", { status: 400 });

  // Answer Twilio right away; do the work (including any Claude call) just after.
  after(async () => {
    try {
      await handleInbound({ from, body, sid: params.MessageSid });
    } catch (e) {
      console.error("[twilio inbound]", e);
    }
  });

  return new Response(EMPTY_TWIML, { headers: { "Content-Type": "text/xml" } });
}
