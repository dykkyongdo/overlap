#!/usr/bin/env bash
# Runs one SQL statement against production and prints its rows (runbook, "Seed" and "Checks").
# RDS is private, so this starts the migrations task (the image deploy.yml last registered, with
# DATABASE_URL from Secrets Manager) with its command replaced by packages/workers/src/sql.ts.
# Who: the owner, in a terminal set up by the runbook's routine. About a minute per statement.
#
# The statement stays in the task's description and the rows in the /overlap/migrate log (30 days):
# never select a text's body or a phone number.
#
#   infra/prod-sql.sh "select direction, kind, status, provider_sid, created_at from messages order by created_at"
set -euo pipefail

sql=${1:?usage: infra/prod-sql.sh "<one SQL statement>"}
export AWS_REGION=us-west-2

net=$(aws ecs describe-services --cluster overlap --services overlap-worker \
  --query 'services[0].networkConfiguration' --output json)
overrides=$(jq -n --arg sql "$sql" '{containerOverrides: [{name: "migrate",
  command: ["node", "packages/workers/src/sql.ts"], environment: [{name: "SQL", value: $sql}]}]}')
task=$(aws ecs run-task --cluster overlap --launch-type FARGATE --task-definition overlap-migrate \
  --network-configuration "$net" --overrides "$overrides" --query 'tasks[0].taskArn' --output text)
echo "Task ${task##*/}; waiting for it to stop..." >&2
aws ecs wait tasks-stopped --cluster overlap --tasks "$task"
aws logs get-log-events --log-group-name /overlap/migrate --log-stream-name "ecs/migrate/${task##*/}" \
  --start-from-head --query 'events[].message' --output json | jq -r '.[]'
code=$(aws ecs describe-tasks --cluster overlap --tasks "$task" --query 'tasks[0].containers[0].exitCode' --output text)
[ "$code" = 0 ] || { echo "The task exited with $code" >&2; exit 1; }
