# overlap's infrastructure (decision 0014): AWS, Cloudflare and Temporal Cloud. A person runs plan
# and apply; CI only posts plans (decision 0013). Before the first init, apply infra/bootstrap,
# then:
#   terraform -chdir=infra init -backend-config="bucket=<bootstrap's state_bucket output>"
# The Cloudflare and Temporal providers read their keys from CLOUDFLARE_API_TOKEN and
# TEMPORAL_CLOUD_API_KEY in the shell that runs plan (runbook).

terraform {
  # 1.11 for write-only arguments: the database password never enters the state (database.tf).
  required_version = ">= 1.11"
  required_providers {
    aws           = { source = "hashicorp/aws", version = "6.72.0" }
    random        = { source = "hashicorp/random", version = "3.9.0" }
    cloudflare    = { source = "cloudflare/cloudflare", version = "5.28.1" }
    temporalcloud = { source = "temporalio/temporalcloud", version = "1.11.0" }
  }
  backend "s3" {
    key          = "overlap.tfstate"
    region       = "us-west-2"
    use_lockfile = true # S3's own lock; no DynamoDB table
  }
}

provider "aws" {
  region = "us-west-2" # Oregon (decision 0034)
  # overlap's account. Credentials for any other account in the organization fail here instead of
  # building a second stack there.
  allowed_account_ids = ["703230062731"]
  default_tags { tags = { project = "overlap" } }
}

provider "cloudflare" {}

provider "temporalcloud" {
  allowed_account_id = var.temporal_account_id # a key for another account fails instead of writing there
}

data "aws_caller_identity" "me" {}
data "aws_region" "here" {}
