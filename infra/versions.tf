# overlap's infrastructure (decision 0014): AWS here; Cloudflare and Temporal Cloud join in M6's
# iteration 5. A person runs plan and apply; CI only posts plans (decision 0013). Before the
# first init, apply infra/bootstrap, then:
#   terraform -chdir=infra init -backend-config="bucket=<bootstrap's state_bucket output>"

terraform {
  # 1.11 for write-only arguments: the database password never enters the state (database.tf).
  required_version = ">= 1.11"
  required_providers {
    aws    = { source = "hashicorp/aws", version = "6.72.0" }
    random = { source = "hashicorp/random", version = "3.9.0" }
  }
  backend "s3" {
    key          = "overlap.tfstate"
    region       = "us-west-2"
    use_lockfile = true # S3's own lock; no DynamoDB table
  }
}

provider "aws" {
  region = "us-west-2" # Oregon (decision 0034)
  default_tags { tags = { project = "overlap" } }
}

data "aws_caller_identity" "me" {}
data "aws_region" "here" {}
