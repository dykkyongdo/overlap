import { Reach, Words } from "../site.tsx";

export const metadata = { title: "Terms · overlap" };
// Rendered per request, like every page here: nothing is prerendered (research 18).
export const dynamic = "force-dynamic";

// Design 0004, section 7. ponytail: plain words written by us; a lawyer hasn't read them
// (docs/decisions/README.md, open questions).
export default function Terms() {
  return (
    <Words title="Terms" changed="6 December 2026">
      <p>
        overlap is an AI agent you text. Text it what you feel like doing, and it finds a plan in
        Vancouver that fits. Now and then it also sends a plan that fits what you told it, and after
        you say yes to one it can offer someone to walk in with. It is a pilot, run by one person.
        By signing up you agree to what's on this page.
      </p>

      <h2>Who can sign up</h2>
      <p>
        You must be 18 or older, and the mobile number you give must be your own. overlap texts that
        number once to ask for a YES, and does nothing more until you send it.
      </p>

      <h2>The texts</h2>
      <ul>
        <li>Answers when you text it, with plans that fit what you asked for.</li>
        <li>Plans it sends you itself: two a week at most, on Tuesdays at about 6 pm.</li>
        <li>
          If you ask it to tell you whenever something comes up: a text when it finds one, on any
          day, at most one a week for each thing you asked about. You can keep three such asks at a
          time.
        </li>
        <li>
          The texts overlap starts itself come only between 9 am and 9 pm, apart from the one that
          confirms your number right after you sign up.
        </li>
        <li>Message and data rates may apply.</li>
        <li>
          Reply STOP (or ARRET) at any time and the texts stop. Reply START if you want them back.
        </li>
        <li>overlap costs nothing during the pilot.</li>
      </ul>

      <h2>Plans and people</h2>
      <ul>
        <li>
          Plans are run by other people and groups, not by overlap. Whether you go is up to you, and
          so is anything a plan charges.
        </li>
        <li>
          overlap doesn't check anyone's identity or background, members and hosts alike. Treat the
          people you meet as you would anyone new.
        </li>
        <li>
          overlap introduces you to another member only when you both say yes, only at a plan in a
          public place, and shares only your first name.
        </li>
        <li>
          Be decent to the people you meet. A person at overlap reads every report, and can pause or
          remove anyone who makes others feel unsafe.
        </li>
      </ul>
      <p>
        To flag someone or to be kept apart from them, text REPORT or BLOCK:{" "}
        <a href="/safety">how they work</a>.
      </p>

      <h2>Not an emergency service</h2>
      <p>
        If you're in danger, call 911. overlap is read by a person, but not at every hour, and it
        can't send help.
      </p>

      <h2>The service</h2>
      <p>
        overlap is early and will change as it learns; it may pause or stop. As far as the law
        allows, it is provided as it is, and overlap isn't liable for what happens at plans run by
        others.
      </p>

      <p>
        What overlap keeps about you is on the <a href="/privacy">Privacy page</a>.
      </p>
      <Reach />
    </Words>
  );
}
