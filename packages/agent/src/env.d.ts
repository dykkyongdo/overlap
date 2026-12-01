// Secrets aren't in wrangler.jsonc, so `wrangler types` can't see them. They live in .dev.vars
// locally and in wrangler secrets in production; declared here so the generated Env stays as is.
interface Env {
  TWILIO_AUTH_TOKEN?: string;
  /** The owner's bearer token for /admin/passes/:id/approve and /reject (M5). Unset, they're refused. */
  ADMIN_TOKEN?: string;
  /** Claude for the member's agent (M4). Without it, turns the fast path can't settle are only read. */
  ANTHROPIC_API_KEY?: string;
  /** `live` sends replies through Twilio (M6); anything else, or unset, saves them as dry runs. */
  SEND_MODE?: string;
  /** Live, the only numbers that may be texted, comma-separated E.164. Empty texts nobody. */
  SEND_ONLY_TO?: string;
  /** The owner's own phone (E.164): "felt unsafe" texts it. Unset, the report is only logged. */
  OWNER_ALERT_TO?: string;
  TWILIO_ACCOUNT_SID?: string;
  /** The Messaging Service replies go out through; it carries Advanced Opt-Out. */
  TWILIO_MESSAGING_SERVICE_SID?: string;
  /** Turnstile's secret for the sign-up form's widget. Unset, every sign-up is refused. */
  TURNSTILE_SECRET?: string;
}
