import { Reach, Words } from "../site.tsx";

export const metadata = { title: "Privacy · overlap" };
// Rendered per request, like every page here: nothing is prerendered (research 18).
export const dynamic = "force-dynamic";

// Design 0004, section 7; what is kept and for how long is decisions 0021, 0033 and 0034.
// ponytail: plain words written by us; a lawyer hasn't read them (docs/decisions/README.md, open
// questions: the 12 months, and storing in the US). Decision 0033 still has "what deletion does
// to their texts" open: re-read the deletion paragraph when it closes.
export default function Privacy() {
  return (
    <Words title="Privacy" changed="1 December 2026">
      <p>What overlap keeps about you, who can see it, and how to have it deleted.</p>

      <h2>What overlap keeps</h2>
      <ul>
        <li>
          What you put on the sign-up form: your first name, your mobile number, what you're into in
          your own words, when you're free, and whether you'd like company or an introduction. If
          you ask to be paired only with women or only with men, also how you describe yourself.
        </li>
        <li>That you ticked the two boxes, the exact words beside them, and when.</li>
        <li>Every text you send overlap and every text it sends you.</li>
        <li>The passes it sent you and what you answered.</li>
        <li>Short notes the agent writes for itself about what fits you.</li>
        <li>Any report or block you make, and any made about you.</li>
      </ul>

      <h2>What it's for</h2>
      <p>
        Finding plans and people that fit you, texting you about them, and keeping members safe.
        Nothing else: no advertising, and nothing is sold.
      </p>

      <h2>Who sees it</h2>
      <ul>
        <li>
          <strong>The person who runs overlap</strong> can read your texts and your answers. During
          the pilot a person approves every pass overlap sends unasked and every introduction, and
          reads every report.
        </li>
        <li>
          <strong>Other members</strong> never see your number, your answers or your words. If you
          both say yes to an introduction, they learn your first name and where to meet.
        </li>
        <li>
          <strong>Hosts</strong> never see your number, your answers or your words.
        </li>
        <li>
          A text from overlap never repeats anything sensitive you told it, such as your health,
          your religion or your money.
        </li>
        <li>Someone you report isn't told who reported them.</li>
      </ul>

      <h2>The companies that help run it</h2>
      <p>Each handles your information only to do its part:</p>
      <ul>
        <li>Twilio carries the texts.</li>
        <li>Anthropic's Claude reads your texts so the agent can answer and find plans.</li>
        <li>Amazon Web Services holds the database, in the United States (Oregon).</li>
        <li>
          Cloudflare runs these pages and the agent, and checks that the sign-up form is filled in
          by a person.
        </li>
        <li>Temporal runs the schedule that decides when a text goes out.</li>
        <li>Google serves the typefaces on these pages, so it sees your internet address.</li>
      </ul>
      <p>So your information is stored and handled outside Canada, mainly in the United States.</p>
      <p>
        No mobile information will be shared with third parties or affiliates for marketing or
        promotional purposes. Your consent to be texted is never shared with anyone.
      </p>

      <h2>Your choices</h2>
      <ul>
        <li>Reply STOP (or ARRET) and the texts stop. Reply START to come back.</li>
        <li>
          Text overlap to change what you're into or when you're free; it keeps what you said last.
        </li>
        <li>Ask what overlap holds about you, or for a correction, and a person will answer.</li>
        <li>
          Ask to be deleted and a person deletes your name, your number, your answers, the agent's
          notes, your passes and your introductions. A report you made, or one made about you, is
          kept without your name or number. The texts themselves are kept for up to 12 months as a
          record of what was sent, with your number replaced by a code that can't be turned back
          into it, and are then deleted. Until then your own words are still in those texts.
        </li>
      </ul>
      <Reach />
    </Words>
  );
}
