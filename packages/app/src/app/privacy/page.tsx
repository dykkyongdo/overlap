import type { Metadata } from "next";
import { ProsePage } from "@/components/Prose";

export const metadata: Metadata = { title: "Privacy" };

// A plain-language starting point. Have it reviewed before you scale.

export default function Privacy() {
  return (
    <ProsePage title="Privacy" updated="October 2026">
      <p>
        overlap is a personal agent that finds plans, groups and people that fit you, and texts you about them. This page
        explains what we keep and why, in plain words.
      </p>
      <h2>What we collect</h2>
      <ul>
        <li>What you tell us when you sign up: first name, mobile number, area, interests, when you&apos;re free, and anything you write in your own words.</li>
        <li>What happens with your passes: which ones you said yes or no to, whether you went, and what you thought.</li>
        <li>The texts you send to and receive from overlap.</li>
      </ul>
      <h2>How we use it</h2>
      <ul>
        <li>To decide which plans genuinely fit you, and to text you about them.</li>
        <li>To introduce you to another newcomer when you ask to walk in together (we share only your first name).</li>
        <li>To get better at finding the right things for you over time.</li>
      </ul>
      <h2>Fit, not facts</h2>
      <p>
        Your profile is never shown to other members or hosts. When we suggest something, we share why it fits, not
        details about anyone. We never share your phone number with other members or hosts.
      </p>
      <h2>Who helps us run overlap</h2>
      <p>
        We use a small number of service providers to operate the service: Twilio to send and receive texts, Anthropic
        (Claude) to help match plans to what you&apos;ve told us and to read replies, Vercel to host the site, and a database
        provider to store data. They process data only to provide their service to us.
      </p>
      <h2>Texting</h2>
      <p>
        No mobile information will be shared with third parties or affiliates for marketing or promotional purposes. Text
        messaging originator opt-in data and consent are not shared with any third parties. We do not sell your
        information.
      </p>
      <h2>Your choices</h2>
      <ul>
        <li>Reply STOP to any text to stop all texts. Reply START to come back.</li>
        <li>Text us &ldquo;delete my data&rdquo; and we&apos;ll delete your profile and history within 30 days.</li>
        <li>You can sign up again at any time to update what you&apos;re into.</li>
      </ul>
    </ProsePage>
  );
}
