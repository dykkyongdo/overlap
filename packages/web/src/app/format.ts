export const KINDS: Record<string, string> = {
  felt_unsafe: "Felt unsafe",
  harassment: "Harassment",
  uncomfortable: "Uncomfortable",
  no_show: "No-show",
  other: "Other",
  block: "Block request",
};

// ponytail: reports and texts in Vancouver time, the only city; the owner's own zone when
// there's a second one.
export const when = (iso: string, timeZone = "America/Vancouver") =>
  new Date(iso).toLocaleString("en-CA", { dateStyle: "medium", timeStyle: "short", timeZone });
