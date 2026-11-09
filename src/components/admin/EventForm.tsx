"use client";

import { useActionState } from "react";
import { EventFields } from "../EventFields";
import { PendingButton, useKeepValuesSubmit } from "../form";
import { emptyForm, type FormState } from "@/lib/forms";
import type { EventRow } from "@/lib/types";

export function EventForm({
  action,
  event,
  submitLabel,
}: {
  action: (prev: FormState, fd: FormData) => Promise<FormState>;
  event?: EventRow | null;
  submitLabel: string;
}) {
  const [state, dispatch, pending] = useActionState(action, emptyForm);
  const onSubmit = useKeepValuesSubmit(dispatch);
  return (
    <form onSubmit={onSubmit} className="grid gap-8" noValidate>
      <EventFields errors={state.errors} event={event} audience="admin" />
      <div className="flex items-center gap-3">
        <PendingButton pending={pending} pendingText="Saving…">
          {submitLabel}
        </PendingButton>
        {state.message && <p className="text-[14px] font-medium text-alert">{state.message}</p>}
      </div>
    </form>
  );
}
