"use server";

import { refresh } from "next/cache";
import { respond, setDeclineReason, setTogether } from "@/lib/flows";
import { getInviteByToken } from "@/lib/repo";
import { DECLINE_REASONS } from "@/lib/options";

// The pass link itself is the key: tokens are random and unguessable,
// so whoever has the link can answer that one pass, nothing else.

export async function acceptPass(token: string, together: boolean) {
  const invite = await getInviteByToken(token);
  if (invite) await respond(invite.id, "accept", together ? { together: true } : {});
  refresh();
}

export async function declinePass(token: string) {
  const invite = await getInviteByToken(token);
  if (invite) await respond(invite.id, "decline");
  refresh();
}

export async function toggleTogether(token: string, on: boolean) {
  const invite = await getInviteByToken(token);
  if (invite) await setTogether(invite.id, on, false);
  refresh();
}

export async function giveDeclineReason(token: string, reason: string) {
  const invite = await getInviteByToken(token);
  if (invite && invite.status === "declined" && DECLINE_REASONS.some((r) => r.value === reason)) {
    await setDeclineReason(invite.id, reason);
  }
  refresh();
}
