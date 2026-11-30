// Secrets aren't in wrangler.jsonc, so `pnpm types` can't see them. Locally in .dev.vars, in
// production a wrangler secret (runbook, section 5).
interface CloudflareEnv {
  /** The agent's admin token: the login checks it, the cookie is signed with it, and every agent
   * call carries it. Unset, nobody can log in. */
  ADMIN_TOKEN?: string;
}
