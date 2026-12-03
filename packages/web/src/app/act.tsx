"use client";

import { type FormEvent, type ReactNode, useActionState, useState, useTransition } from "react";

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

/**
 * A form with fields for one Server Action. Sent by hand, not as a form action: React clears a
 * form after its action runs, and a refusal should leave what was typed. Cleared once it works.
 */
export function Fill(props: {
  action: (previous: string, form: FormData) => Promise<string>;
  label: string;
  children: ReactNode;
}) {
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    start(async () => {
      // A throw (the agent out of reach) would otherwise look like nothing happened.
      const refusal = await props
        .action("", new FormData(form))
        .catch(() => "That didn't go through. Try again, or look at the agent's log.");
      setError(refusal);
      if (!refusal) form.reset();
    });
  }
  return (
    <form onSubmit={submit}>
      {props.children}
      <p>
        <button type="submit" disabled={pending}>
          {props.label}
        </button>
        {error && <span role="alert"> {error}</span>}
      </p>
    </form>
  );
}
