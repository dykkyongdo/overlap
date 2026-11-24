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
# The family's latest revision is the one Deploy registered, unless Terraform has replaced the
# task definition since: that one has the placeholder image until Deploy runs again.
image=$(aws ecs describe-task-definition --task-definition overlap-migrate \
  --query 'taskDefinition.containerDefinitions[0].image' --output text)
case $image in *:bootstrap) echo "overlap-migrate has the placeholder image: run Deploy first (gh workflow run Deploy)" >&2; exit 1 ;; esac

# run-task exits 0 even when nothing started; the reason is in failures.
read -r task why < <(aws ecs run-task --cluster overlap --launch-type FARGATE --task-definition overlap-migrate \
  --network-configuration "$net" --overrides "$overrides" --query '[tasks[0].taskArn, failures[0].reason]' --output text)
[ "$task" != None ] || { echo "The task didn't start: $why" >&2; exit 1; }
echo "Task ${task##*/}; waiting for it to stop..." >&2
aws ecs wait tasks-stopped --cluster overlap --tasks "$task"
# The log can lag the task by a few seconds. sql.ts always ends with a "row(s)" line or an error.
# ponytail: one page of log events (1 MB); page with --next-token if a statement ever prints more.
for _ in 1 2 3 4 5; do
  out=$(aws logs get-log-events --log-group-name /overlap/migrate --log-stream-name "ecs/migrate/${task##*/}" \
    --start-from-head --query 'events[].message' --output json 2>/dev/null | jq -r '.[]') && [ -n "$out" ] && break
  sleep 3
done
echo "${out:-No log lines arrived; look in /overlap/migrate.}"
code=$(aws ecs describe-tasks --cluster overlap --tasks "$task" --query 'tasks[0].containers[0].exitCode' --output text)
[ "$code" = 0 ] || { echo "The task exited with $code" >&2; exit 1; }
