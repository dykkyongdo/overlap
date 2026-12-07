// The public pages' frame: sign-up and the words pages (terms, privacy, safety). The look is
// signup.css, nested under .signup so none of it reaches the inbox.

import type { ReactNode } from "react";
import "./signup/signup.css";

const FONTS =
  "https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,400..800&family=Instrument+Sans:wght@400..700&family=Overpass+Mono:wght@400..600&display=swap";

/**
 * overlap's mailing address, which every page that asks for consent must show (decision 0023).
 * ponytail: empty until the owner picks one (put off on 2026-12-01), and the pages say nothing
 * about post until then; needed before the first real member.
 */
export const ADDRESS = "";

export function Site({ children }: { children: ReactNode }) {
  return (
    <div className="signup">
      <link rel="stylesheet" href={FONTS} precedence="default" />
      <header className="site">
        <div className="in">
          <a className="logo" href="/signup">
            overlap
          </a>
          <span className="small">Vancouver · by text</span>
        </div>
      </header>
      <main>
        <div className="in">{children}</div>
      </main>
      <footer>
        <div className="in">
          <span>overlap · {ADDRESS || "Vancouver, Canada"}</span>
          <nav aria-label="Footer">
            <a href="/safety">Safety</a>
            <a href="/privacy">Privacy</a>
            <a href="/terms">Terms</a>
          </nav>
        </div>
      </footer>
    </div>
  );
}

/** A words page: a title, the date it last changed, and plain paragraphs. */
export function Words({
  title,
  changed = "1 December 2026",
  children,
}: {
  title: string;
  changed?: string;
  children: ReactNode;
}) {
  return (
    <Site>
      <article className="prose">
        <h1>{title}</h1>
        <p className="small">Last changed {changed}</p>
        {children}
      </article>
    </Site>
  );
}

/** Who overlap is and how to reach it, as the terms and privacy pages both end. */
export function Reach() {
  return (
    <>
      <h2>Reaching overlap</h2>
      <p>
        Reply to any text from overlap and a person can read it.
        {ADDRESS && ` By post: overlap, ${ADDRESS}.`}
      </p>
    </>
  );
}
