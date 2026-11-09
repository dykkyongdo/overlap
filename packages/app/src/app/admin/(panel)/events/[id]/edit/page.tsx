import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { updateEventAction } from "../../../../actions";
import { EventForm } from "@/components/admin/EventForm";
import { PageTitle, Skeleton } from "@/components/admin/ui";
import { getEvent } from "@/lib/repo";

export default function EditEventPage({ params }: PageProps<"/admin/events/[id]/edit">) {
  return (
    <>
      <PageTitle title="Edit event" />
      <Suspense fallback={<Skeleton rows={6} />}>
        <EditForm params={params} />
      </Suspense>
    </>
  );
}

async function EditForm({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  const event = await getEvent(id);
  if (!event) notFound();
  return (
    <div className="card p-6 sm:p-8">
      <EventForm action={updateEventAction.bind(null, id)} event={event} submitLabel="Save changes" />
    </div>
  );
}
