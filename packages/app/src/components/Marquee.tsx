// A slow strip of the kinds of plans your agent finds. The list is drawn twice
// so the loop is seamless; hovering pauses it; reduced motion holds it still.

const PLANS: [string, string, string][] = [
  ["Thu 6:30 pm", "Run club, coffee after", "bg-harbour"],
  ["Fri 9:30 pm", "Co-op board games", "bg-plum"],
  ["Sat 10 am", "Wheel-throwing for beginners", "bg-ochre"],
  ["Sun 2 pm", "Bouldering, newcomers welcome", "bg-cedar"],
  ["Tue 7 pm", "Supper club, eight seats", "bg-ochre"],
  ["Wed 6 pm", "Sketching in the park", "bg-harbour"],
  ["Sat 9 am", "Beach volleyball, all levels", "bg-plum"],
  ["Thu 7 pm", "Photo walk, film or phone", "bg-cedar"],
  ["Mon 7 pm", "Book club, short reads", "bg-harbour"],
  ["Sun 11 am", "Seawall walk and brunch", "bg-ochre"],
];

function Item({ when, what, dot, copy }: { when: string; what: string; dot: string; copy?: boolean }) {
  return (
    <li className="shrink-0 pr-3" aria-hidden={copy || undefined}>
      <span className="inline-flex items-center gap-2.5 rounded-full border border-line bg-white py-2 pr-4 pl-3 text-[14px] whitespace-nowrap">
        <span className={`h-2.5 w-2.5 rounded-full ${dot}`} aria-hidden="true" />
        <span className="font-semibold text-ink">{when}</span>
        <span className="text-stone">{what}</span>
      </span>
    </li>
  );
}

export function PlansMarquee() {
  return (
    <div className="marquee overflow-hidden py-1">
      <ul className="marquee-track" aria-label="Examples of plans">
        {PLANS.map(([when, what, dot]) => (
          <Item key={when + what} when={when} what={what} dot={dot} />
        ))}
        {PLANS.map(([when, what, dot]) => (
          <Item key={"copy-" + when + what} when={when} what={what} dot={dot} copy />
        ))}
      </ul>
    </div>
  );
}
