// Secrets aren't in wrangler.jsonc, so `wrangler types` can't see them. They live in .dev.vars
// locally and in wrangler secrets in production; declared here so the generated Env stays as is.
interface Env {
  TWILIO_AUTH_TOKEN?: string;
  /** The owner's bearer token for /admin/passes/:id/approve and /reject (M5). Unset, they're refused. */
  ADMIN_TOKEN?: string;
  /** Claude for the member's agent (M4). Without it, turns the fast path can't settle are only read. */
  ANTHROPIC_API_KEY?: string;
}
