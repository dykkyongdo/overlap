import { fmtWhen } from "@/lib/time";
import type { Message } from "@/lib/types";
import { Pill } from "./ui";

/** A text conversation, like on a phone: theirs on the left, overlap's on the right. */
export function Thread({ messages }: { messages: Message[] }) {
  if (!messages.length) return <p className="text-[14px] text-stone">No texts yet.</p>;
  return (
    <ol className="grid gap-3">
      {messages.map((m) => {
        const out = m.direction === "out";
        return (
          <li key={m.id} className={`flex flex-col ${out ? "items-end" : "items-start"}`}>
            <div
              className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-[14px] leading-relaxed whitespace-pre-line sm:max-w-[70%] ${
                out ? "rounded-br-md bg-ink text-fog" : "rounded-bl-md bg-soft text-ink"
              }`}
            >
              {m.body}
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[12px] text-stone">
              <span>{fmtWhen(m.created_at)}</span>
              {m.kind && m.kind !== "inbound" && <span>· {m.kind}</span>}
              {m.status === "dry_run" && <Pill tone="amber">dry run</Pill>}
              {m.error && <Pill tone="red">{m.error.slice(0, 60)}</Pill>}
              {m.ai_summary && <span>· {m.ai_summary}</span>}
              {m.needs_reply && <Pill tone="amber">needs reply</Pill>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
