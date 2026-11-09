"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

declare global {
  interface Window {
    __overlapMotion?: boolean;
  }
}

/** Tells the boot script in <head> that the page hydrated, so scroll reveals can wait for <Observe>. */
export function MotionReady() {
  useEffect(() => {
    window.__overlapMotion = true;
    document.documentElement.dataset.motion = "ready";
  }, []);
  return null;
}

/**
 * A div that knows when it's on screen (data-inview="true"), for the CSS in
 * globals.css. "once" reveals its pieces the first time it scrolls into view;
 * "loop" plays looping illustrations only while visible.
 */
export function Observe({ mode = "once", className, children }: { mode?: "once" | "loop"; className?: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [inView, setInView] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          setInView(true);
          if (mode === "once") io.disconnect();
        } else if (mode === "loop") {
          setInView(false);
        }
      },
      { rootMargin: "0px 0px -12% 0px", threshold: 0.15 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [mode]);

  return (
    <div ref={ref} className={className} data-observe={mode} data-inview={inView ? "true" : undefined}>
      {children}
    </div>
  );
}
