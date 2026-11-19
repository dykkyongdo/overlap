variable "temporal_namespace" {
  description = "Temporal Cloud namespace, <name>.<account id>. Empty until iteration 5 makes it; nothing runs at worker_count = 0."
  type        = string
  default     = ""
}

variable "temporal_address" {
  description = "Temporal Cloud's gRPC endpoint for API-key auth in the namespace's region."
  type        = string
  default     = "us-west-2.aws.api.temporal.io:7233"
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

variable "github_repo" {
  description = "The only repository whose main branch may deploy (decision 0013)."
  type        = string
  default     = "dykkyongdo/overlap"
}
