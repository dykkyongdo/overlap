"use client";

import { useActionState } from "react";
import { loginAction } from "../actions";
import { FieldError, PendingButton, useKeepValuesSubmit } from "@/components/form";
import { emptyForm } from "@/lib/forms";

export function LoginForm() {
  const [state, action, pending] = useActionState(loginAction, emptyForm);
  const onSubmit = useKeepValuesSubmit(action);
  return (
    <form onSubmit={onSubmit} className="grid gap-4">
      <div>
        <label className="field-label" htmlFor="password">Password</label>
        <input id="password" name="password" type="password" className="input" autoFocus autoComplete="current-password" />
        <FieldError message={state.errors.password} />
      </div>
      <PendingButton pending={pending} pendingText="Checking…" className="btn-primary w-full">
        Log in
      </PendingButton>
    </form>
  );
}
