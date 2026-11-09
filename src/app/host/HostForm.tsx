"use client";

import { useActionState } from "react";
import { hostAction } from "../actions";
import { EventFields } from "@/components/EventFields";
import { PendingButton, useKeepValuesSubmit } from "@/components/form";
import { emptyForm } from "@/lib/forms";

export function HostForm() {
  const [state, action, pending] = useActionState(hostAction, emptyForm);
  const onSubmit = useKeepValuesSubmit(action);
  return (
    <form onSubmit={onSubmit} className="grid gap-8" noValidate>
      <input type="text" name="website" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden="true" />
      <EventFields errors={state.errors} audience="host" />
      <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center">
        <PendingButton pending={pending} pendingText="Posting…" className="btn-primary h-14 px-8 text-[16px]">
          Post my plan
        </PendingButton>
        {state.message && <p className="text-[14px] font-medium text-alert">{state.message}</p>}
      </div>
    </form>
  );
}
