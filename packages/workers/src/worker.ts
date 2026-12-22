// The worker process: polls Temporal for workflow and activity tasks. Locally it talks to
// `temporal server start-dev`; on Fargate to Temporal Cloud with an API key (Dockerfile).

import { fileURLToPath } from "node:url";
import { TASK_QUEUE, WORKFLOW_TYPES } from "@overlap/shared";
import { smsConfig } from "@overlap/shared/sms";
import { Client, ScheduleAlreadyRunning } from "@temporalio/client";
import { NativeConnection, Worker } from "@temporalio/worker";
import postgres from "postgres";
import { createActivities } from "./activities.ts";

const sql = postgres(
  process.env.DATABASE_URL ?? "postgres://overlap:overlap@localhost:5433/overlap",
  { transform: postgres.camel },
);

/** The Worker Deployment each build joins; workers-deploy.yml must promote under this name. */
const DEPLOYMENT_NAME = "overlap-workers";

const IMPORT_SCHEDULE_ID = "import-daily";
const MATCH_SCHEDULE_ID = "match-tuesday";

const { TEMPORAL_API_KEY: apiKey, BUILD_ID: buildId } = process.env;
// The image sets NODE_ENV=production. Unversioned there, the worker would take tasks meant for
// the promoted build without a word, so a missing BUILD_ID stops it instead.
if (process.env.NODE_ENV === "production" && !buildId) {
  throw new Error("BUILD_ID is required in production: build with --build-arg BUILD_ID=<commit>");
}
console.log(buildId ? `worker: build ${buildId} in ${DEPLOYMENT_NAME}` : "worker: unversioned");

const connection = await NativeConnection.connect({
  address: process.env.TEMPORAL_ADDRESS ?? "localhost:7233",
  // Temporal Cloud: TLS, with the key as a Bearer token. The dev server needs neither.
  ...(apiKey ? { tls: true, apiKey } : {}),
});
const namespace = process.env.TEMPORAL_NAMESPACE ?? "default";

// Each Schedule is created once, by whichever worker starts first. Changing its time later means
// updating the Schedule, not this code. A failure is logged and the worker carries on: passes
// matter more than either.
// - The daily import (design 0005, section 5) at 5 am, so a feed is asked once a day and new
//   plans are in before the texting hours.
// - Tuesday's matching (design 0006, section 7) at 9 am, after that day's import, so the
//   owner approves in the morning and passes go out within texting hours.
const schedules = [
  {
    scheduleId: IMPORT_SCHEDULE_ID,
    calendar: { hour: 5 },
    workflowType: WORKFLOW_TYPES.import,
    workflowId: "import",
  },
  {
    scheduleId: MATCH_SCHEDULE_ID,
    calendar: { dayOfWeek: "TUESDAY", hour: 9 },
    workflowType: WORKFLOW_TYPES.match,
    workflowId: "match",
  },
] as const;
const client = new Client({ connection, namespace });
for (const { scheduleId, calendar, workflowType, workflowId } of schedules) {
  try {
    await client.schedule.create({
      scheduleId,
      spec: { calendars: [calendar], timezone: "America/Vancouver" },
      action: {
        type: "startWorkflow",
        workflowType,
        workflowId,
        taskQueue: TASK_QUEUE,
      },
    });
    console.log(`worker: created the ${scheduleId} schedule`);
  } catch (e) {
    if (!(e instanceof ScheduleAlreadyRunning)) {
      console.error(`worker: couldn't create the ${scheduleId} schedule:`, e);
    }
  }
}

const worker = await Worker.create({
  connection,
  namespace,
  taskQueue: TASK_QUEUE,
  // With a BUILD_ID (the image's commit), the worker joins the Worker Deployment and gets no
  // tasks until its build is promoted. Auto-Upgrade: a waiting pass moves to the new build, so
  // workflow changes still need patched() (decision 0009). Without one, as locally: unversioned.
  ...(buildId
    ? {
        workerDeploymentOptions: {
          useWorkerVersioning: true,
          version: { deploymentName: DEPLOYMENT_NAME, buildId },
          defaultVersioningBehavior: "AUTO_UPGRADE",
        },
      }
    : {}),
  workflowsPath: fileURLToPath(new URL("./workflows.ts", import.meta.url)),
  // Dry runs unless SEND_MODE=live; then only SEND_ONLY_TO's numbers are texted.
  activities: createActivities(sql, smsConfig(process.env), undefined, process.env.WEB_URL),
});

// Ctrl-C or a Fargate stop: finish running activities, then exit. Waits resume on another worker.
await worker.run();
await sql.end();
