"use client";

import { createContext, useActionState, useContext, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { useKeepValuesSubmit } from "../form";

// A form for admin Server Actions that return a message ("Sent 6 passes").
// Inputs keep their values after submitting, and buttons show a pending state.

type Result = { message: string; tone?: "ok" | "warn" | "error" } | null;
const Pending = createContext(false);

export function ActionForm({
  action,
  children,
  className,
}: {
  action: (prev: Result, fd: FormData) => Promise<Result>;
  children: ReactNode;
  className?: string;
}) {
  const [state, dispatch, pending] = useActionState(action, null);
  const onSubmit = useKeepValuesSubmit(dispatch);
  const tone = state?.tone ?? "ok";
  return (
    <Pending.Provider value={pending}>
      <form onSubmit={onSubmit} className={className}>
        {children}
        {state?.message && (
          <p
            role="status"
            className={`mt-3 rounded-xl px-3 py-2 text-[14px] ${
              tone === "error" ? "bg-alert/10 text-alert" : tone === "warn" ? "bg-ochre/15 text-[#7a5212]" : "bg-cedar/10 text-cedar-deep"
            }`}
          >
            {state.message}
          </p>
        )}
      </form>
    </Pending.Provider>
  );
}

/** Works inside ActionForm and inside plain <form action={...}>. */
export function Button({
  children,
  className = "btn-primary",
  name,
  value,
  pendingText,
}: {
  children: ReactNode;
  className?: string;
  name?: string;
  value?: string;
  pendingText?: string;
}) {
  const ctx = useContext(Pending);
  const { pending: native } = useFormStatus();
  const pending = ctx || native;
  return (
    <button type="submit" className={className} name={name} value={value} disabled={pending}>
      {pending && pendingText ? pendingText : children}
    </button>
  );
}
