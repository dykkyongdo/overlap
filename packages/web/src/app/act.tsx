"use client";

import { type ReactNode, useActionState } from "react";

/** One button for one Server Action; shows what the agent said if it refused. */
export function Act(props: {
  action: (previous: string, form: FormData) => Promise<string>;
  label: string;
  children?: ReactNode;
}) {
  const [error, run, pending] = useActionState(props.action, "");
  return (
    <form action={run} style={{ display: "inline" }}>
      {props.children}
      <button type="submit" disabled={pending}>
        {props.label}
      </button>
      {error && <span role="alert"> {error}</span>}
    </form>
  );
}
