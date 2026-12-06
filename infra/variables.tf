variable "cloudflare_account_id" {
  description = "The Cloudflare account (not secret; in terraform.tfvars)."
  type        = string
}

variable "temporal_account_id" {
  description = "The Temporal Cloud account id, the part after the dot in a namespace id (not secret; in terraform.tfvars)."
  type        = string
}

variable "send_mode" {
  description = "dry_run, or live to text the numbers in the worker secret's SEND_ONLY_TO."
  type        = string
  default     = "dry_run"
  validation {
    condition     = contains(["dry_run", "live"], var.send_mode)
    error_message = "send_mode is dry_run or live."
  }
}

variable "web_url" {
  description = "The web Worker's address (https://overlap-web.<subdomain>.workers.dev), for the link a member forwards after a yes. Empty: the text goes without it."
  type        = string
  default     = ""
  validation {
    condition     = var.web_url == "" || can(regex("^https://[^/]+$", var.web_url))
    error_message = "web_url is https://<host>, with no path or trailing slash."
  }
}

variable "worker_count" {
  description = "Worker tasks. 0 until the first image is in ECR (runbook), then 1 (decision 0009)."
  type        = number
  default     = 0
}

variable "tunnel_count" {
  description = "cloudflared tasks. 0 until overlap/tunnel holds the token (runbook), then 1."
  type        = number
  default     = 0
}

variable "budget_email" {
  description = "Where AWS sends the cost alerts (infra/budget.tf). In terraform.tfvars; CI gets it as a secret."
  type        = string
  sensitive   = true # kept out of plan output, which infra-plan.yml posts on pull requests
}

variable "github_oidc_subject" {
  description = "The start of GitHub's OIDC subject for this repository. It uses GitHub's immutable form, owner and repository with their numeric ids, so a renamed or recreated repository can't take over the roles (gh api repos/OWNER/REPO/actions/oidc/customization/sub)."
  type        = string
  default     = "repo:dykkyongdo@125712030/overlap@1451796048"
}
