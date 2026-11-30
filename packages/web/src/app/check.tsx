"use client";

import { useActionState } from "react";
import { reachAgent } from "./actions.ts";

export function Check() {
  const [result, action, pending] = useActionState(reachAgent, "");
  return (
    <form action={action}>
      <button type="submit" disabled={pending}>
        Check the agent
      </button>
      <p role="status">{result}</p>
    </form>
  );
}
