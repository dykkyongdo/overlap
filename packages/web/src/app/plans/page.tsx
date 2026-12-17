import Link from "next/link";
import { redirect } from "next/navigation";
import { adminCall, isAdmin } from "../../admin.ts";
import { Fill } from "../act.tsx";
import { addPlan } from "../actions.ts";
import { type Plan, Plans } from "./list.tsx";

export const dynamic = "force-dynamic";

/**
 * Plans the owner typed in (design 0005, section 4): never a source, and looked at by the
 * person who typed them (decision 0036, limit 2). A source's plans are under the source.
 */
export default async function PlansPage() {
  if (!(await isAdmin())) redirect("/");
  const res = await adminCall("/admin/plans");
  return (
    <main>
      <p>
        <Link href="/">Inbox</Link> · <Link href="/series">Series</Link> ·{" "}
        <Link href="/sources">Sources</Link>
      </p>
      <h1>Plans you typed in</h1>
      {res.ok ? (
        <Plans plans={(await res.json()) as Plan[]} />
      ) : (
        <p role="alert">The agent answered {res.status}. Try again, or look at its log.</p>
      )}

      <h2>Add a plan</h2>
      <Fill action={addPlan} label="Add the plan">
        <p>
          <label>
            Title <input name="title" required maxLength={200} />
          </label>
        </p>
        <p>
          <label>
            Starts <input name="startsAt" type="datetime-local" required />
          </label>{" "}
          <label>
            Ends (optional) <input name="endsAt" type="datetime-local" />
          </label>
        </p>
        <p>
          <label>
            Venue <input name="venue" required maxLength={300} />
          </label>{" "}
          <label>
            Meeting point: where exactly people find each other{" "}
            <input name="meetPoint" required maxLength={300} />
          </label>
        </p>
        <p>
          <label>
            City <input name="city" required defaultValue="Vancouver" />
          </label>{" "}
          <label>
            Time zone <input name="timezone" required defaultValue="America/Vancouver" />
          </label>
        </p>
        <p>
          <label>
            Price in dollars (empty: not known; 0: free){" "}
            <input name="price" type="number" min={0} step="0.01" />
          </label>{" "}
          <label>
            Capacity (optional) <input name="capacity" type="number" min={1} step={1} />
          </label>
        </p>
        <p>
          <label>
            Tags, with commas <input name="tags" />
          </label>
        </p>
        <p>
          <label>
            Description
            <br />
            <textarea name="description" rows={4} cols={60} maxLength={4000} />
          </label>
        </p>
      </Fill>
    </main>
  );
}
