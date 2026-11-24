# GitHub Actions reaches AWS through OIDC, with no stored keys, and only from this repository's
# main branch (decision 0013, research 01 pattern 6). The role can push one ECR repository, roll
# one service, run the migrations, and read the worker secret for Temporal's promote step.
# infra-plan.yml has its own role for pull requests, which can only read the state (below).

resource "aws_iam_openid_connect_provider" "github" {
  url            = "https://token.actions.githubusercontent.com"
  client_id_list = ["sts.amazonaws.com"]
}

resource "aws_iam_role" "deploy" {
  name = "overlap-github-deploy"
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Federated = aws_iam_openid_connect_provider.github.arn }
      Action    = "sts:AssumeRoleWithWebIdentity"
      Condition = {
        StringEquals = {
          "token.actions.githubusercontent.com:aud" = "sts.amazonaws.com"
          "token.actions.githubusercontent.com:sub" = "${var.github_oidc_subject}:ref:refs/heads/main"
        }
      }
    }]
  })
}

locals {
  task_family_arn = "arn:aws:ecs:${data.aws_region.here.region}:${data.aws_caller_identity.me.account_id}:task-definition"
}

resource "aws_iam_role_policy" "deploy" {
  name = "deploy-workers"
  role = aws_iam_role.deploy.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      { Effect = "Allow", Action = "ecr:GetAuthorizationToken", Resource = "*" },
      {
        Effect = "Allow"
        Action = [
          "ecr:BatchCheckLayerAvailability", "ecr:BatchGetImage", "ecr:CompleteLayerUpload",
          "ecr:DescribeImages", "ecr:InitiateLayerUpload", "ecr:PutImage", "ecr:UploadLayerPart",
        ]
        Resource = aws_ecr_repository.workers.arn
      },
      # Registering and reading task definitions can't be narrowed to a family.
      { Effect = "Allow", Action = ["ecs:RegisterTaskDefinition", "ecs:DescribeTaskDefinition"], Resource = "*" },
      { Effect = "Allow", Action = ["ecs:UpdateService", "ecs:DescribeServices"], Resource = aws_ecs_service.worker.id },
      {
        Effect    = "Allow"
        Action    = "ecs:RunTask"
        Resource  = "${local.task_family_arn}/${aws_ecs_task_definition.migrate.family}:*"
        Condition = { ArnEquals = { "ecs:cluster" = aws_ecs_cluster.main.arn } }
      },
      {
        Effect    = "Allow"
        Action    = ["ecs:DescribeTasks"]
        Resource  = "*"
        Condition = { ArnEquals = { "ecs:cluster" = aws_ecs_cluster.main.arn } }
      },
      {
        Effect    = "Allow", Action = "iam:PassRole", Resource = aws_iam_role.execution.arn
        Condition = { StringEquals = { "iam:PassedToService" = "ecs-tasks.amazonaws.com" } }
      },
      { Effect = "Allow", Action = "secretsmanager:GetSecretValue", Resource = aws_secretsmanager_secret.worker.arn },
      { Effect = "Allow", Action = "logs:GetLogEvents", Resource = "${aws_cloudwatch_log_group.migrate.arn}:*" },
    ]
  })
}

# infra-plan.yml: `terraform plan -refresh=false -lock=false` on pull requests. It can read the
# state and nothing else in AWS, so it changes nothing. Anyone who can push a branch here can use
# it, with whatever code their pull request runs: the state holds no secret (the passwords and
# keys are write-only or set by hand, database.tf, cloudflare.tf, temporal.tf), but it does map
# the whole stack. Fork pull requests get no OIDC token. Accepted in 0013 for a one-person repo;
# gate the job behind an environment's approval once others can push.
# ponytail: no refresh, so drift made outside Terraform doesn't show; a person's plan before each
# apply refreshes.
resource "aws_iam_role" "plan" {
  name = "overlap-github-plan"
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Federated = aws_iam_openid_connect_provider.github.arn }
      Action    = "sts:AssumeRoleWithWebIdentity"
      Condition = {
        StringEquals = {
          "token.actions.githubusercontent.com:aud" = "sts.amazonaws.com"
          "token.actions.githubusercontent.com:sub" = "${var.github_oidc_subject}:pull_request"
        }
      }
    }]
  })
}

locals {
  state_bucket = "arn:aws:s3:::overlap-tfstate-${data.aws_caller_identity.me.account_id}" # infra/bootstrap's
}

resource "aws_iam_role_policy" "plan" {
  name = "read-state"
  role = aws_iam_role.plan.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      { Effect = "Allow", Action = "s3:ListBucket", Resource = local.state_bucket },
      { Effect = "Allow", Action = "s3:GetObject", Resource = "${local.state_bucket}/overlap.tfstate" },
    ]
  })
}
