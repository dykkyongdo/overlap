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

variable "github_repo" {
  description = "The only repository whose main branch may deploy (decision 0013)."
  type        = string
  default     = "dykkyongdo/overlap"
}
