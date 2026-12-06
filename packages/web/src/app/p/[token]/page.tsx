import { notFound } from "next/navigation";
import { sharedPlanCall } from "../../../admin.ts";
import { Site } from "../../site.tsx";

// The page behind a forwarded link (decision 0035, item 4; design 0005, section 8): a plan's
// facts and how to join overlap. Nothing about the member who sent it, and nothing here answers
// anything (0031): it only reads. Not indexed, and the listing link sends no referrer, so the
// token stays between the two friends.
export const metadata = { title: "A plan · overlap", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

// GET /admin/share/:token as JSON (packages/agent/src/db.ts, SharedPlan).
interface Plan {
  title: string;
  startsAt: string;
  timezone: string;
  venue: string;
  url: string | null;
}

const at = (p: Plan) =>
  new Date(p.startsAt).toLocaleString("en-CA", {
    weekday: "long",
    month: "long",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: p.timezone,
  });

function Join() {
  return (
    <>
      <h2>How to join overlap</h2>
      <p>
        overlap is a texting agent in Vancouver. Text it what you feel like doing, and it finds the
        thing. <a href="/signup">Sign up</a> once and say what you're into.
      </p>
    </>
  );
}

export default async function SharedPlan({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const res = await sharedPlanCall(token);
  if (!res || res.status === 404) notFound();
  if (res.status === 410) {
    return (
      <Site>
        <article className="prose">
          <h1>This plan is over</h1>
          <Join />
        </article>
      </Site>
    );
  }
  if (!res.ok) throw new Error(`share: the agent answered ${res.status}`);
  const plan = (await res.json()) as Plan;
  // A listing link comes from a host's feed: only a web address becomes a link.
  const listing = plan.url && /^https?:\/\//i.test(plan.url) ? plan.url : null;
  return (
    <Site>
      <article className="prose">
        <p className="small">A friend sent you this plan</p>
        <h1>{plan.title}</h1>
        <p>
          {at(plan)}
          <br />
          {plan.venue}
        </p>
        {listing && (
          <p>
            <a href={listing} rel="noreferrer noopener" target="_blank">
              See the listing
            </a>{" "}
            for tickets or sign-up.
          </p>
        )}
        <Join />
      </article>
    </Site>
  );
}
