/** The overlap mark: three people, overlapping. On load the outer two slide in. */
export function Mark({ size = 28, dark = false }: { size?: number; dark?: boolean }) {
  const blend = dark ? "screen" : "multiply";
  return (
    <svg className="mark overflow-visible" width={size * 1.5} height={size} viewBox="0 0 48 32" aria-hidden="true">
      <circle className="mark-a" cx="14" cy="16" r="10.5" fill="#2F6B8A" style={{ mixBlendMode: blend }} />
      <circle className="mark-b" cx="24" cy="16" r="10.5" fill="#C4852B" style={{ mixBlendMode: blend }} />
      <circle className="mark-c" cx="34" cy="16" r="10.5" fill="#76598A" style={{ mixBlendMode: blend }} />
    </svg>
  );
}

export function Wordmark({ dark = false }: { dark?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2">
      <Mark size={20} dark={dark} />
      <span className={`display text-[22px] font-semibold ${dark ? "text-fog" : "text-ink"}`}>overlap</span>
    </span>
  );
}
