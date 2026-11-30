"use client";

import { useActionState } from "react";
import { login } from "./actions.ts";

export function Login() {
  const [error, action, pending] = useActionState(login, "");
  return (
    <form action={action}>
      <label>
        Admin token <input name="token" type="password" autoComplete="current-password" required />
      </label>{" "}
      <button type="submit" disabled={pending}>
        Log in
      </button>
      <p role="alert">{error}</p>
    </form>
  );
}
