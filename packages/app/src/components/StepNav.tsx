"use client";

import { useEffect, useRef, useState } from "react";

/** The step pills on How it works: they stick under the header and follow along as you scroll. */
export function StepNav({ steps }: { steps: [id: string, label: string][] }) {
  const [active, setActive] = useState<string | null>(null);
  const list = useRef<HTMLOListElement>(null);

  useEffect(() => {
    const els = steps.map(([id]) => document.getElementById(id)).filter((el): el is HTMLElement => !!el);
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) setActive(e.target.id);
      },
      // A thin band a little above the middle of the screen: whichever step crosses it is "current".
      { rootMargin: "-38% 0px -58% 0px" },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [steps]);

  // On narrow screens the pills scroll sideways: keep the current one in view.
  useEffect(() => {
    const ol = list.current;
    const a = active && ol?.querySelector<HTMLElement>(`a[href="#${active}"]`);
    if (!ol || !a) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    ol.scrollTo({ left: a.offsetLeft - (ol.clientWidth - a.offsetWidth) / 2, behavior: still ? "auto" : "smooth" });
  }, [active]);

  return (
    <nav aria-label="Steps" className="site-header sticky top-[68px] z-30 py-3 backdrop-blur-lg backdrop-saturate-150">
      <ol ref={list} className="relative mx-auto flex w-full max-w-6xl gap-2 overflow-x-auto px-5 text-[14px] [scrollbar-width:none] sm:justify-center sm:px-8">
        {steps.map(([id, label], i) => {
          const on = active === id;
          return (
            <li key={id} className="shrink-0">
              <a
                href={`#${id}`}
                aria-current={on ? "step" : undefined}
                className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 transition-colors duration-300 ${
                  on ? "border-ink bg-ink text-fog" : "border-line bg-white text-ink hover:border-stone/40"
                }`}
              >
                <span className={`tabular-nums ${on ? "text-fog/60" : "text-stone"}`}>{i + 1}</span>
                {label}
              </a>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
