import type { Metadata } from "next";
import { ProsePage } from "@/components/Prose";

export const metadata: Metadata = { title: "Terms" };

// A plain-language starting point. Have it reviewed before you scale.

export default function Terms() {
  return (
    <ProsePage title="Terms" updated="October 2026">
      <p>By signing up for overlap, you agree to these terms.</p>
      <h2>Text messages</h2>
      <ul>
        <li>Program: overlap texts you passes to plans that fit what you told us, plus reminders and short follow-ups.</li>
        <li>How often: a few texts a week at most. Message frequency varies.</li>
        <li>Message and data rates may apply.</li>
        <li>Reply STOP to cancel at any time. Reply HELP for help.</li>
        <li>Carriers are not liable for delayed or undelivered messages.</li>
      </ul>
      <h2>Who can use overlap</h2>
      <p>You must be 18 or older and use your own mobile number.</p>
      <h2>Meeting people</h2>
      <ul>
        <li>Plans are run by independent hosts, not by overlap. We don&apos;t run background checks on members or hosts.</li>
        <li>Meet in public places, tell a friend where you&apos;re going, and leave if anything feels off.</li>
        <li>Be kind. We remove anyone who makes others feel unsafe. Report anything by replying to any text.</li>
      </ul>
      <h2>Hosts</h2>
      <p>
        If you post a plan, you confirm the details are accurate, that you&apos;re allowed to host it where you say, and that
        you&apos;ll welcome the people overlap sends.
      </p>
      <h2>The service</h2>
      <p>
        overlap is in early access and will change as we learn. We may pause or stop the service. To the extent the law
        allows, overlap is provided as is, and we aren&apos;t liable for what happens at plans run by others.
      </p>
    </ProsePage>
  );
}
