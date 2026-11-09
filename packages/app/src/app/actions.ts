"use server";

import { redirect } from "next/navigation";
import { signUp, submitHostPlan } from "@/lib/flows";
import { parseEvent, parsePerson, type FormState } from "@/lib/forms";

export async function joinAction(_prev: FormState, fd: FormData): Promise<FormState> {
  // Bots fill every field; people never see this one.
  if (String(fd.get("website") ?? "")) return { ok: true, errors: {}, name: "friend" };
  const { data, errors } = parsePerson(fd);
  if (!data) return { ok: false, errors, message: "A couple of things to fix." };
  try {
    const person = await signUp(data);
    return { ok: true, errors: {}, name: person.first_name };
  } catch (e) {
    console.error("[join]", e);
    return { ok: false, errors: {}, message: "Something went wrong on my side. Try again in a minute." };
  }
}

export async function hostAction(_prev: FormState, fd: FormData): Promise<FormState> {
  if (String(fd.get("website") ?? "")) redirect("/host/thanks");
  const { data, errors } = parseEvent(fd, { requireHostConsentForPhone: true });
  if (!data) return { ok: false, errors, message: "A couple of things to fix." };
  try {
    await submitHostPlan(data);
  } catch (e) {
    console.error("[host]", e);
    return { ok: false, errors: {}, message: "Something went wrong on my side. Try again in a minute." };
  }
  redirect("/host/thanks");
}
