# The Terraform state bucket (decision 0014). Applied once, by hand, with local state, before
# anything in infra/: `terraform -chdir=infra/bootstrap init && terraform -chdir=infra/bootstrap apply`.
# Its own state stays on that laptop (git-ignored); the bucket never changes after this.

terraform {
  required_version = ">= 1.11"
  required_providers {
    aws = { source = "hashicorp/aws", version = "6.72.0" }
  }
}

provider "aws" {
  region = "us-west-2"
  default_tags { tags = { project = "overlap" } }
}

data "aws_caller_identity" "me" {}

resource "aws_s3_bucket" "state" {
  # Bucket names are global, so the account id keeps it ours.
  bucket = "overlap-tfstate-${data.aws_caller_identity.me.account_id}"
  lifecycle { prevent_destroy = true }
}

resource "aws_s3_bucket_versioning" "state" {
  bucket = aws_s3_bucket.state.id
  versioning_configuration { status = "Enabled" }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "state" {
  bucket = aws_s3_bucket.state.id
  rule {
    apply_server_side_encryption_by_default { sse_algorithm = "AES256" }
  }
}

resource "aws_s3_bucket_public_access_block" "state" {
  bucket                  = aws_s3_bucket.state.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

output "state_bucket" {
  value = aws_s3_bucket.state.bucket
}
