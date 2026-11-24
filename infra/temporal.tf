# The Temporal Cloud namespace in Oregon (decisions 0009, 0034), with API-key auth, and the
# service account whose key the worker and the agent use. The key itself is made by the owner in
# Temporal Cloud and goes straight into Secrets Manager and wrangler secrets (runbook), so it is
# never in Terraform's state.

resource "temporalcloud_namespace" "main" {
  name           = "overlap"
  regions        = ["aws-us-west-2"]
  retention_days = 30 # history after a workflow closes: enough to look back at a pass
  api_key_auth   = true
  namespace_lifecycle = {
    enable_delete_protection = true
  }
}

resource "temporalcloud_service_account" "app" {
  name           = "overlap-app"
  account_access = "read"
  namespace_accesses = [{
    namespace_id = temporalcloud_namespace.main.id
    permission   = "write" # start, signal and cancel workflows, and run a worker
  }]
}
