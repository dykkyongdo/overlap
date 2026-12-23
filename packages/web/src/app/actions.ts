"use server";

// Every export here can be POSTed to by anyone. Login and logout need no session; every other
// action reaches the agent through adminCall, which checks it.

import { getCloudflareContext } from "@opennextjs/cloudflare";
import { refresh } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { adminCall, isAdmin } from "../admin.ts";
import { COOKIE, DAYS, sameToken, sessionCookie } from "../session.ts";
import { instantOf } from "./format.ts";

// A __Host- cookie is only kept when set with Secure and Path=/, its deletion included.
const FLAGS = { httpOnly: true, secure: true, sameSite: "strict", path: "/" } as const;

/** The admin token once, then the cookie. Setting it re-renders the page, now as the inbox. */
export async function login(_previous: string, form: FormData): Promise<string> {
  const { env } = await getCloudflareContext({ async: true });
  const given = String(form.get("token") ?? "").trim();
  // Trimmed both sides: a secret piped in from `k` can end in a newline.
  if (!(await sameToken(given, env.ADMIN_TOKEN?.trim()))) return "That isn't the admin token.";
  const value = await sessionCookie(given, new Date());
  (await cookies()).set(COOKIE, value, { ...FLAGS, maxAge: DAYS * 86_400 });
  return "";
}

export async function logout(): Promise<void> {
  (await cookies()).set(COOKIE, "", { ...FLAGS, maxAge: 0 });
}

// The inbox's buttons (design 0004, section 6). Each is one POST to an agent admin route through
// adminCall, so none runs without a login; the agent decides everything else, and its refusal
// ("Already sent", "It's outside 9 am to 9 pm for them") is shown as it is. Arguments arrive
// from the browser, so they're checked before they go into a path, and the login is checked
// before that, so someone who isn't logged in learns nothing from what they sent.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function post(
  kind: "passes" | "intros" | "replies" | "reports" | "sources" | "plans" | "series",
  id: string,
  verb: string,
  allowed: readonly string[],
  body?: unknown,
): Promise<string> {
  if (!(await isAdmin())) throw new Error("Not logged in");
  if (!UUID.test(id) || !allowed.includes(verb)) return "That isn't something the inbox can do.";
  const res = await adminCall(`/admin/${kind}/${id}/${verb}`, { method: "POST", body });
  if (!res.ok) return (await res.text()) || `The agent answered ${res.status}.`;
  // Switching off closes unanswered offers; someone can say yes while it does (the agent's
  // closeOffers), and their reminders are gone, so the owner is told to text them.
  const { saidYesMeanwhile: n = 0 } = (
    verb === "off" ? await res.json().catch(() => ({})) : {}
  ) as { saidYesMeanwhile?: number };
  refresh();
  return n > 0 ? `Off. ${n} said yes while it closed: text them yourself.` : "";
}

export async function decidePass(id: string, verb: string, _previous: string, _form: FormData) {
  return post("passes", id, verb, ["approve", "reject"]);
}

/**
 * "Approve all" beside a session: each pass on the page, as its own button would. One the agent
 * refuses (already decided, its workflow gone) doesn't stop the rest; the agent or Temporal not
 * answering does, as the next would wait on it too.
 * ponytail: one call at a time, a second or so for a session's worth; an agent route that takes
 * the list when there are hundreds.
 */
export async function approvePasses(ids: string[], _previous: string, _form: FormData) {
  if (!(await isAdmin())) throw new Error("Not logged in");
  if (!Array.isArray(ids) || !ids.every((id) => UUID.test(id))) {
    return "That isn't something the inbox can do.";
  }
  let approved = 0;
  let refusal = "";
  for (const id of ids) {
    const res = await adminCall(`/admin/passes/${id}/approve`, { method: "POST" }).catch(
      () => null,
    );
    if (res?.ok) {
      approved++;
      continue;
    }
    refusal = (await res?.text()) || `The agent answered ${res?.status ?? "nothing"}.`;
    if (!res || res.status >= 500) break;
  }
  refresh();
  return refusal && `Approved ${approved} of ${ids.length}. ${refusal}`;
}

/** Approving asks both members, each at their next texting hour; neither is told who. */
export async function decideIntro(id: string, verb: string, _previous: string, _form: FormData) {
  return post("intros", id, verb, ["approve", "reject"]);
}

export async function heldReply(id: string, verb: string, _previous: string, _form: FormData) {
  return post("replies", id, verb, ["send", "discard"]);
}

/** Says who a report is about: the form's choice is "<plan id>:<person id>". Records the block. */
export async function resolveReport(id: string, _previous: string, form: FormData) {
  if (!(await isAdmin())) throw new Error("Not logged in");
  const [planId = "", aboutPersonId = ""] = String(form.get("about") ?? "").split(":");
  if (!UUID.test(planId) || !UUID.test(aboutPersonId)) return "Pick who it was about first.";
  return post("reports", id, "resolve", ["resolve"], { aboutPersonId, planId });
}

/** A person has followed up: the report leaves the inbox. */
export async function handleReport(id: string, _previous: string, _form: FormData) {
  const error = await post("reports", id, "handled", ["handled"]);
  if (error) return error;
  redirect("/");
}

// The catalogue (design 0005, sections 4 and 5; decision 0036). The agent checks every field
// again; here the form's text only becomes the JSON it expects.

/** Approving lets a source's plans answer a member at once. Off hides them and stops the import. */
export async function sourceAction(id: string, verb: string, _previous: string, _form: FormData) {
  return post("sources", id, verb, ["approve", "off"]);
}

/** Hides one plan and closes its unanswered offers; nobody is told. */
export async function planOff(id: string, _previous: string, _form: FormData) {
  return post("plans", id, "off", ["off"]);
}

async function create(
  path: "/admin/sources" | "/admin/plans" | "/admin/series",
  body: unknown,
): Promise<string> {
  const res = await adminCall(path, { method: "POST", body });
  if (!res.ok) return (await res.text()) || `The agent answered ${res.status}.`;
  refresh();
  return "";
}

/** A new source starts `proposed`: imported, and each plan waits for a person. */
export async function addSource(_previous: string, form: FormData): Promise<string> {
  if (!(await isAdmin())) throw new Error("Not logged in");
  const text = (name: string) => String(form.get(name) ?? "").trim();
  return create("/admin/sources", {
    name: text("name"),
    url: text("url"),
    city: text("city"),
    timezone: text("timezone"),
  });
}

/** A plan typed in by the owner, who has therefore looked at it (0036, limit 2). */
export async function addPlan(_previous: string, form: FormData): Promise<string> {
  if (!(await isAdmin())) throw new Error("Not logged in");
  const text = (name: string) => String(form.get(name) ?? "").trim();
  const timezone = text("timezone");
  const startsAt = instantOf(text("startsAt"), timezone);
  const endsAt = text("endsAt") ? instantOf(text("endsAt"), timezone) : null;
  if (!startsAt || (text("endsAt") && !endsAt)) {
    return "Give the times as a date and a time that exist, in a real time zone.";
  }
  // Empty is "not known". Anything that isn't a number would turn into the same null on its way
  // to the agent, so it stops here; the agent refuses a capacity that isn't whole.
  const number = (value: string) => (value === "" ? null : Number(value));
  const capacity = number(text("capacity"));
  const price = number(text("price"));
  if (![capacity, price].every((n) => n === null || Number.isFinite(n))) {
    return "Capacity and price must be numbers.";
  }
  const priceCents = price === null ? null : Math.round(price * 100);
  return create("/admin/plans", {
    title: text("title"),
    description: text("description"),
    tags: text("tags")
      .split(",")
      .map((tag) => tag.trim())
      .filter(Boolean),
    city: text("city"),
    timezone,
    venue: text("venue"),
    meetPoint: text("meetPoint"),
    startsAt,
    endsAt,
    capacity,
    priceCents,
  });
}

// Series (design 0006, section 5): overlap's own weekly plans. The import makes each session.

/** Pause and end make no new sessions; the ones already made go ahead. */
export async function seriesAction(id: string, verb: string, _previous: string, _form: FormData) {
  return post("series", id, verb, ["pause", "resume", "end"]);
}

/** A weekly plan, entered once. Numbers go as typed; the agent refuses one that isn't whole. */
export async function addSeries(_previous: string, form: FormData): Promise<string> {
  if (!(await isAdmin())) throw new Error("Not logged in");
  const text = (name: string) => String(form.get(name) ?? "").trim();
  return create("/admin/series", {
    title: text("title"),
    description: text("description"),
    tags: text("tags")
      .split(",")
      .map((tag) => tag.trim())
      .filter(Boolean),
    city: text("city"),
    timezone: text("timezone"),
    venue: text("venue"),
    meetPoint: text("meetPoint"),
    weekday: Number(text("weekday")),
    startsAt: text("startsAt"),
    minutes: Number(text("minutes")),
    capacity: Number(text("capacity")),
  });
}
