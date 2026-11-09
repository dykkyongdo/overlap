import { connection } from "next/server";
import { passUrl } from "@/lib/copy";
import { getEvent, getInviteByToken } from "@/lib/repo";

// "Add to calendar": a standard .ics file that Apple, Google and Outlook calendars open.

const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

export async function GET(_req: Request, ctx: RouteContext<"/p/[token]/calendar">) {
  await connection();
  const { token } = await ctx.params;
  const invite = await getInviteByToken(token);
  const event = invite ? await getEvent(invite.event_id) : null;
  if (!invite || !event || invite.status === "suggested") return new Response("Not found", { status: 404 });

  const end = event.ends_at ?? new Date(event.starts_at.getTime() + 2 * 60 * 60 * 1000);
  const location = [event.venue_name, event.address].filter(Boolean).join(", ");
  const description = [invite.reason, event.meet_point ? `Meet: ${event.meet_point}` : "", `Your pass: ${passUrl(token)}`]
    .filter(Boolean)
    .join("\n");

  const ics = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//overlap//pass//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${invite.id}@overlap`,
    `DTSTAMP:${stamp(new Date())}`,
    `DTSTART:${stamp(event.starts_at)}`,
    `DTEND:${stamp(end)}`,
    `SUMMARY:${esc(event.title)}`,
    location ? `LOCATION:${esc(location)}` : "",
    `DESCRIPTION:${esc(description)}`,
    `URL:${passUrl(token)}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ]
    .filter(Boolean)
    .join("\r\n");

  return new Response(ics, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="overlap-${event.title.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.ics"`,
      "Cache-Control": "no-store",
    },
  });
}
