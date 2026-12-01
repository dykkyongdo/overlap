import { getCloudflareContext } from "@opennextjs/cloudflare";
import { SignUpForm } from "./form.tsx";
import "./signup.css";

export const metadata = { title: "Sign up · overlap" };
// Rendered per request: the Turnstile site key is read from the Worker's variables.
export const dynamic = "force-dynamic";

const FONTS =
  "https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,400..800&family=Instrument+Sans:wght@400..700&family=Overpass+Mono:wght@400..600&display=swap";

/** Sign-up (design 0003, round 2; design 0004, section 7). Public: no login. */
export default async function SignUpPage() {
  const { env } = await getCloudflareContext({ async: true });
  return (
    <div className="signup">
      <link rel="stylesheet" href={FONTS} precedence="default" />
      <header className="site">
        <div className="in">
          <span className="logo">overlap</span>
          <span className="small">Vancouver · by text</span>
        </div>
      </header>
      <main>
        <div className="in">
          <SignUpForm siteKey={env.TURNSTILE_SITE_KEY} />
        </div>
      </main>
      <footer>
        <div className="in">
          <span>overlap · Vancouver, Canada</span>
          <nav aria-label="Footer">
            <a href="/privacy">Privacy</a>
            <a href="/terms">Terms</a>
          </nav>
        </div>
      </footer>
    </div>
  );
}
