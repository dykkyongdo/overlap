"use client";

import { useEffect, useRef } from "react";
import { TIMEZONES } from "@/lib/options";

/**
 * Time zone picker for plans. For a new plan it quietly picks the host's own
 * time zone from their browser, so most hosts never need to touch it.
 */
export function TimezoneSelect({ defaultValue, fallback }: { defaultValue?: string | null; fallback: string }) {
  const ref = useRef<HTMLSelectElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || defaultValue) return;
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (!tz) return;
    if (![...el.options].some((o) => o.value === tz)) el.add(new Option(tz.replace(/_/g, " "), tz));
    el.value = tz;
  }, [defaultValue]);

  const initial = defaultValue || fallback;
  const known = TIMEZONES.some((t) => t.value === initial);
  return (
    <select ref={ref} id="timezone" name="timezone" className="input appearance-none" defaultValue={initial}>
      {!known && <option value={initial}>{initial.replace(/_/g, " ")}</option>}
      {TIMEZONES.map((t) => (
        <option key={t.value} value={t.value}>
          {t.label}
        </option>
      ))}
    </select>
  );
}
