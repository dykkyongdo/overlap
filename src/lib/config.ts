// Everything the app reads from environment variables lives here, so it is easy
// to see what can be configured. Values are read when called (not at import),
// so changes in Vercel take effect on the next deploy without code changes.

export function appUrl(): string {
  const explicit = process.env.APP_URL;
  if (explicit) return explicit.replace(/\/$/, "");
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  if (vercel) return `https://${vercel}`;
  return "http://localhost:3000";
}

export const TIMEZONE = process.env.APP_TIMEZONE || "America/Vancouver";

/** How many passes one person can get in 7 days. Keeps us from becoming noise. */
export const MAX_PASSES_PER_WEEK = Number(process.env.MAX_PASSES_PER_WEEK || 2);

export function twilioConfig() {
  const accountSid = process.env.TWILIO_ACCOUNT_SID || "";
  const authToken = process.env.TWILIO_AUTH_TOKEN || "";
  const from = process.env.TWILIO_FROM_NUMBER || "";
  const messagingServiceSid = process.env.TWILIO_MESSAGING_SERVICE_SID || "";
  return {
    accountSid,
    authToken,
    from,
    messagingServiceSid,
    /** When false, texts are logged in the admin instead of being sent. */
    live: Boolean(accountSid && authToken && (from || messagingServiceSid)),
  };
}

export function anthropicConfig() {
  return {
    apiKey: process.env.ANTHROPIC_API_KEY || "",
    model: process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5",
    enabled: Boolean(process.env.ANTHROPIC_API_KEY),
  };
}

export function databaseUrl(): string {
  return process.env.DATABASE_URL || process.env.POSTGRES_URL || "";
}

export const isProduction = process.env.NODE_ENV === "production";
export const onVercel = Boolean(process.env.VERCEL);
