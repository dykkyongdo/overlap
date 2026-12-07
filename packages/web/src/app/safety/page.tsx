import { Words } from "../site.tsx";

export const metadata = { title: "Safety · overlap" };
// Rendered per request, like every page here: nothing is prerendered (research 18).
export const dynamic = "force-dynamic";

// How REPORT and BLOCK work (decision 0018), as built in design 0004, section 5. The quoted
// questions are the texts in packages/shared/src/copy.ts; change them together.
export default function Safety() {
  return (
    <Words title="REPORT and BLOCK" changed="1 December 2026">
      <p>
        Two words you can text overlap at any time. Both are read by a person, and neither goes
        through the AI.
      </p>

      <h2>If you're in danger</h2>
      <p>
        Call 911. overlap isn't an emergency service. If you text it that you feel unsafe, the
        person who runs overlap is alerted straight away and will get back to you, but they can't
        send help.
      </p>

      <h2>REPORT</h2>
      <p>Text REPORT when something went wrong with a person or at a plan.</p>
      <ul>
        <li>
          overlap asks what happened. Send a number (1 made me uncomfortable, 2 harassment, 3 didn't
          show, 4 felt unsafe, 5 something else) or say it in your own words.
        </li>
        <li>
          If you sent a number, it then asks which plan it was and who. A name or what they looked
          like is fine.
        </li>
        <li>A person at overlap reads it and texts you back.</li>
      </ul>

      <h2>BLOCK</h2>
      <p>
        Text BLOCK to be kept apart from someone, without saying why. overlap asks who and which
        plan. After that you're never introduced to each other, and never offered a plan the other
        has been offered or has said yes to.
      </p>

      <h2>What happens next</h2>
      <ul>
        <li>
          If it was someone overlap introduced you to and you pick them from its list, you're kept
          apart from that moment. Otherwise it starts as soon as a person has read your report and
          worked out who it was.
        </li>
        <li>A report keeps the two of you apart in the same way a block does.</li>
        <li>The other person isn't told that you reported or blocked them.</li>
        <li>
          A report on its own punishes no one. A person decides whether someone is warned, paused or
          removed.
        </li>
        <li>
          Both words still work after you've told overlap to STOP. It saves what you sent for a
          person, and doesn't ask its questions.
        </li>
      </ul>

      <h2>Meeting someone new</h2>
      <ul>
        <li>
          overlap only ever introduces two members at a plan in a public place, and only when both
          have said yes.
        </li>
        <li>It shares first names, never numbers. Swapping numbers is up to you.</li>
        <li>
          overlap doesn't check anyone's identity. Tell a friend where you're going, and leave if
          anything feels off.
        </li>
      </ul>
    </Words>
  );
}
