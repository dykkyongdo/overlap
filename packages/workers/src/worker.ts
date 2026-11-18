// The worker process: polls Temporal for workflow and activity tasks. Locally it talks to
// `temporal server start-dev`; on Fargate (M6) to Temporal Cloud with mTLS or an API key.

import { fileURLToPath } from "node:url";
import { TASK_QUEUE } from "@overlap/shared";
import { smsConfig } from "@overlap/shared/sms";
import { NativeConnection, Worker } from "@temporalio/worker";
import postgres from "postgres";
import { createActivities } from "./activities.ts";

const sql = postgres(
  process.env.DATABASE_URL ?? "postgres://overlap:overlap@localhost:5433/overlap",
  { transform: postgres.camel },
);

const worker = await Worker.create({
  connection: await NativeConnection.connect({
    address: process.env.TEMPORAL_ADDRESS ?? "localhost:7233",
  }),
  namespace: process.env.TEMPORAL_NAMESPACE ?? "default",
  taskQueue: TASK_QUEUE,
  workflowsPath: fileURLToPath(new URL("./workflows.ts", import.meta.url)),
  // Dry runs unless SEND_MODE=live; then only SEND_ONLY_TO's numbers are texted.
  activities: createActivities(sql, smsConfig(process.env)),
});

// Ctrl-C or a Fargate stop: finish running activities, then exit. Waits resume on another worker.
await worker.run();
await sql.end();
