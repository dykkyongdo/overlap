import { createEventAction } from "../../../actions";
import { EventForm } from "@/components/admin/EventForm";
import { PageTitle } from "@/components/admin/ui";

export default function NewEventPage() {
  return (
    <>
      <PageTitle title="New event" sub="Events you add here go live straight away, ready for matching." />
      <div className="card p-6 sm:p-8">
        <EventForm action={createEventAction} submitLabel="Create event" />
      </div>
    </>
  );
}
