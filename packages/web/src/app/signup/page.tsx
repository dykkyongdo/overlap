import { getCloudflareContext } from "@opennextjs/cloudflare";
import { Site } from "../site.tsx";
import { SignUpForm } from "./form.tsx";

export const metadata = { title: "Sign up · overlap" };
// Rendered per request: the Turnstile site key is read from the Worker's variables.
export const dynamic = "force-dynamic";

/** Sign-up (design 0003, round 2; design 0004, section 7). Public: no login. */
export default async function SignUpPage() {
  const { env } = await getCloudflareContext({ async: true });
  return (
    <Site>
      <SignUpForm siteKey={env.TURNSTILE_SITE_KEY} />
    </Site>
  );
}
