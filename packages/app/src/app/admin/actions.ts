"use server";

import { cookies } from "next/headers";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { twilioConfig, isProduction } from "@/lib/config";
import * as flows from "@/lib/flows";
import { parseEvent, type FormState } from "@/lib/forms";
import * as repo from "@/lib/repo";
import { ADMIN_COOKIE, createSessionValue, passwordMatches } from "@/lib/session";
import { sendSms } from "@/lib/sms";
import { seedSampleData } from "@/lib/seed";

export type ActionResult = { message: string; tone?: "ok" | "warn" | "error" } | null;

// ───────────────────────── login

export async function loginAction(_prev: FormState, fd: FormData): Promise<FormState> {
  if (!passwordMatches(String(fd.get("password") ?? ""))) {
    return { ok: false, errors: { password: "That's not it." } };
  }
  const { value, expires } = createSessionValue();
  (await cookies()).set(ADMIN_COOKIE, value, { httpOnly: true, secure: isProduction, sameSite: "lax", path: "/", expires });
  redirect("/admin");
}

export async function logoutAction() {
  (await cookies()).delete(ADMIN_COOKIE);
  redirect("/admin/login");
}

// ───────────────────────── events

export async function createEventAction(_prev: FormState, fd: FormData): Promise<FormState> {
  await requireAdmin();
  const { data, errors } = parseEvent(fd, { requireHostConsentForPhone: false });
  if (!data) return { ok: false, errors, message: "A couple of things to fix." };
  const event = await repo.createEvent(data, "live", "admin");
  redirect(`/admin/events/${event.id}`);
}

export async function updateEventAction(id: string, _prev: FormState, fd: FormData): Promise<FormState> {
  await requireAdmin();
  const { data, errors } = parseEvent(fd, { requireHostConsentForPhone: false });
  if (!data) return { ok: false, errors, message: "A couple of things to fix." };
  await repo.updateEvent(id, data);
  redirect(`/admin/events/${id}`);
}

export async function setEventStatusAction(id: string, status: "live" | "done" | "cancelled" | "pending") {
  await requireAdmin();
  if (status === "live") await flows.approveEvent(id);
  else await repo.setEventStatus(id, status);
  refresh();
}

export async function findPeopleAction(eventId: string, _prev: ActionResult): Promise<ActionResult> {
  await requireAdmin();
  try {
    const r = await flows.findPeople(eventId);
    refresh();
    if (r.candidates === 0) return { message: "Nobody available right now: everyone is either invited already, paused, or at their weekly limit.", tone: "warn" };
    const who = r.engine === "claude" ? "Claude" : "Simple matching (no Anthropic key)";
    return {
      message: `${who} looked at ${r.candidates} ${r.candidates === 1 ? "person" : "people"} and suggested ${r.suggested}.${r.warning ? ` ${r.warning}` : ""}`,
      tone: r.warning ? "warn" : "ok",
    };
  } catch (e) {
    return { message: e instanceof Error ? e.message : "Matching failed", tone: "error" };
  }
}

export async function suggestionsAction(eventId: string, _prev: ActionResult, fd: FormData): Promise<ActionResult> {
  await requireAdmin();
  const intent = String(fd.get("intent") ?? "send");
  if (intent.startsWith("dismiss:")) {
    await repo.deleteInvite(intent.slice("dismiss:".length));
    refresh();
    return { message: "Removed from suggestions." };
  }
  const ids = fd.getAll("send").map(String);
  if (!ids.length) return { message: "Tick at least one person to send a pass.", tone: "warn" };
  const items = ids.map((id) => ({ inviteId: id, reason: String(fd.get(`reason_${id}`) ?? "") }));
  const { sent, failed } = await flows.sendPasses(eventId, items);
  refresh();
  const mode = twilioConfig().live ? "" : " (dry run: nothing was really texted; see the person's messages)";
  return {
    message: `Sent ${sent} ${sent === 1 ? "pass" : "passes"}${mode}.${failed.length ? ` Failed: ${failed.join("; ")}` : ""}`,
    tone: failed.length ? "error" : "ok",
  };
}

export async function addPersonAction(eventId: string, _prev: ActionResult, fd: FormData): Promise<ActionResult> {
  await requireAdmin();
  const personId = String(fd.get("person_id") ?? "");
  const reason = String(fd.get("reason") ?? "").trim();
  if (!personId || !reason) return { message: "Pick someone and write the one-line reason they'll see.", tone: "warn" };
  await repo.addSuggestion(eventId, { person_id: personId, reason, admin_note: "Added by hand", fit: "good", pair_hint: null, pair_person_id: null });
  refresh();
  return { message: "Added to suggestions. Review it below, then send." };
}

export async function pairAction(eventId: string, _prev: ActionResult): Promise<ActionResult> {
  await requireAdmin();
  const r = await flows.pairWalkIns(eventId);
  refresh();
  if (!r.pairs && !r.unpaired) return { message: "Nobody is waiting to be paired.", tone: "warn" };
  return {
    message: `Paired ${r.pairs * 2} people into ${r.pairs} ${r.pairs === 1 ? "pair" : "pairs"}.${r.unpaired ? ` ${r.unpaired} still waiting for a buddy.` : ""}`,
  };
}

export async function attendanceAction(inviteId: string, value: "attended" | "no_show" | null) {
  await requireAdmin();
  await flows.markAttendance(inviteId, value);
  refresh();
}

export async function runDailyAction(_prev: ActionResult): Promise<ActionResult> {
  await requireAdmin();
  const r = await flows.runDailyJobs();
  refresh();
  return {
    message: `Sent ${r.reminders} reminder${r.reminders === 1 ? "" : "s"} and ${r.followups} follow-up${r.followups === 1 ? "" : "s"}. Expired ${r.expired} unanswered pass${r.expired === 1 ? "" : "es"}, closed ${r.closed} past event${r.closed === 1 ? "" : "s"}.`,
  };
}

// ───────────────────────── people & messages

export async function sendManualSmsAction(personId: string, _prev: ActionResult, fd: FormData): Promise<ActionResult> {
  await requireAdmin();
  const body = String(fd.get("body") ?? "").trim();
  const person = await repo.getPerson(personId);
  if (!person || !body) return { message: "Write something first.", tone: "warn" };
  if (person.status === "stopped") return { message: `${person.first_name} opted out. You can't text them.`, tone: "error" };
  const r = await sendSms({ to: person.phone, body, kind: "manual", personId });
  refresh();
  return r.ok ? { message: r.dryRun ? "Saved (dry run, not really sent)." : "Sent." } : { message: `Failed: ${r.error}`, tone: "error" };
}

export async function simulateInboundAction(personId: string, _prev: ActionResult, fd: FormData): Promise<ActionResult> {
  await requireAdmin();
  if (twilioConfig().live && isProduction) return { message: "Simulating texts is off once Twilio is live.", tone: "warn" };
  const body = String(fd.get("body") ?? "").trim();
  const person = await repo.getPerson(personId);
  if (!person || !body) return { message: "Type the text they'd send.", tone: "warn" };
  await flows.handleInbound({ from: person.phone, body, sid: null });
  refresh();
  return { message: `Handled "${body}" as if ${person.first_name} texted it.` };
}

export async function setPersonStatusAction(personId: string, status: "active" | "paused") {
  await requireAdmin();
  const person = await repo.getPerson(personId);
  if (person && person.status !== "stopped") await repo.setPersonStatus(personId, status);
  refresh();
}

export async function saveNotesAction(personId: string, _prev: ActionResult, fd: FormData): Promise<ActionResult> {
  await requireAdmin();
  await repo.setPersonNotes(personId, String(fd.get("notes") ?? "").slice(0, 4000));
  refresh();
  return { message: "Saved." };
}

export async function replyAction(messageId: string, personId: string, _prev: ActionResult, fd: FormData): Promise<ActionResult> {
  await requireAdmin();
  const intent = String(fd.get("intent") ?? "send");
  if (intent === "done") {
    await repo.annotateMessage(messageId, { needs_reply: false });
    refresh();
    return { message: "Marked as handled." };
  }
  const body = String(fd.get("body") ?? "").trim();
  const person = await repo.getPerson(personId);
  if (!person || !body) return { message: "Write a reply first.", tone: "warn" };
  const r = await sendSms({ to: person.phone, body, kind: "reply", personId });
  if (r.ok) await repo.annotateMessage(messageId, { needs_reply: false });
  refresh();
  return r.ok ? { message: r.dryRun ? "Replied (dry run)." : "Replied." } : { message: `Failed: ${r.error}`, tone: "error" };
}

export async function seedAction(_prev: ActionResult): Promise<ActionResult> {
  await requireAdmin();
  if (isProduction) return { message: "Sample data is only for local testing.", tone: "warn" };
  const r = await seedSampleData();
  refresh();
  return { message: `Added ${r.people} sample people and ${r.events} sample events.` };
}
