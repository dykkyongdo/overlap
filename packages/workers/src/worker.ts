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

// The daily import (design 0005, section 5): created once, by whichever worker starts first.
// 5 am, so a feed is asked once a day and new plans are in before the texting hours. Changing
// the time later means updating the Schedule, not this code. A failure here is logged and the
// worker carries on: passes matter more than the import.
try {
  await new Client({ connection, namespace }).schedule.create({
    scheduleId: IMPORT_SCHEDULE_ID,
    spec: { calendars: [{ hour: 5 }], timezone: "America/Vancouver" },
    action: {
      type: "startWorkflow",
      workflowType: WORKFLOW_TYPES.import,
      workflowId: "import",
      taskQueue: TASK_QUEUE,
    },
  });
  console.log(`worker: created the ${IMPORT_SCHEDULE_ID} schedule`);
} catch (e) {
  if (!(e instanceof ScheduleAlreadyRunning)) {
    console.error(`worker: couldn't create the ${IMPORT_SCHEDULE_ID} schedule:`, e);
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
