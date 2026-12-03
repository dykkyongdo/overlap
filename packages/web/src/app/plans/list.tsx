import { Act } from "../act.tsx";
import { planOff } from "../actions.ts";
import { when } from "../format.ts";

// A coming plan as the agent lists it (packages/agent/src/db.ts, CataloguePlan).
export interface Plan {
  id: string;
  title: string;
  venue: string;
  startsAt: string;
  timezone: string;
  sourceUrl: string | null;
  status: string;
  approvedAt: string | null;
  offAt: string | null;
}

/**
 * Coming plans, each with its "switch off". The button stays on a plan that is already off:
 * pressing it again closes any offer the first press didn't reach.
 */
export function Plans({ plans }: { plans: Plan[] }) {
  if (plans.length === 0) return <p>None still to come.</p>;
  return (
    <ul>
      {plans.map((p) => (
        <li key={p.id}>
          <strong>{p.title}</strong>, {when(p.startsAt, p.timezone)}, {p.venue}
          {/* A feed's link is text from outside: only an https one becomes a link. */}
          {p.sourceUrl?.startsWith("https://") && (
            <>
              {" "}
              <a href={p.sourceUrl} rel="noreferrer">
                listing
              </a>
            </>
          )}
          {p.status !== "live" && ` (${p.status})`}
          {p.offAt ? " (off)" : !p.approvedAt && " (nobody has looked at it)"}{" "}
          <Act action={planOff.bind(null, p.id)} label="Switch off" />
        </li>
      ))}
    </ul>
  );
}
