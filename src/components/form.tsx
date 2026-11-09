"use client";

import { useFormStatus } from "react-dom";
import { useTransition, type FormEvent, type ReactNode } from "react";

/** Checkbox chips that submit like normal checkboxes (FormData.getAll(name)). */
export function Chips({
  name,
  options,
  defaultValue = [],
  type = "checkbox",
}: {
  name: string;
  options: readonly string[] | { value: string; label: string }[];
  defaultValue?: string[];
  type?: "checkbox" | "radio";
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((o) => {
        const value = typeof o === "string" ? o : o.value;
        const label = typeof o === "string" ? o : o.label;
        return (
          <label key={value} className="relative">
            <input
              type={type}
              name={name}
              value={value}
              defaultChecked={defaultValue.includes(value)}
              className="peer absolute inset-0 opacity-0"
            />
            <span className="chip">{label}</span>
          </label>
        );
      })}
    </div>
  );
}

export function SubmitButton({
  children,
  pendingText,
  className = "btn-primary",
  name,
  value,
  formAction,
}: {
  children: ReactNode;
  pendingText?: string;
  className?: string;
  name?: string;
  value?: string;
  formAction?: (formData: FormData) => void | Promise<void>;
}) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className={className} disabled={pending} name={name} value={value} formAction={formAction}>
      {pending ? pendingText ?? "Working…" : children}
    </button>
  );
}

export function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return <p className="mt-1.5 text-[13px] font-medium text-alert">{message}</p>;
}

/**
 * React resets a <form action={...}> after it submits, which would wipe what
 * people typed when there's a validation error. This submits through
 * onSubmit instead, so their answers stay put.
 */
export function useKeepValuesSubmit(dispatch: (fd: FormData) => void) {
  const [, startTransition] = useTransition();
  return (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter as HTMLElement | null);
    startTransition(() => dispatch(fd));
  };
}

export function PendingButton({ pending, children, pendingText, className = "btn-primary" }: { pending: boolean; children: ReactNode; pendingText: string; className?: string }) {
  return (
    <button type="submit" className={className} disabled={pending}>
      {pending ? pendingText : children}
    </button>
  );
}
