# The Temporal worker on Fargate, ARM64 (decision 0009), and the migrations as a one-off task
# from the same image (decision 0017). Terraform owns the size, the environment, the secrets and
# the count; workers-deploy.yml owns the image: it copies the latest task definition, swaps the
# image and rolls the service, so Terraform ignores the service's task definition (research 01).

locals {
  # Until the first image is pushed. With worker_count = 0 nothing runs it.
  placeholder_image = "${aws_ecr_repository.workers.repository_url}:bootstrap"
}

resource "aws_ecr_repository" "workers" {
  name                 = "overlap-workers"
  image_tag_mutability = "IMMUTABLE" # one tag per commit, never moved
  image_scanning_configuration { scan_on_push = true }
}

resource "aws_ecr_lifecycle_policy" "workers" {
  repository = aws_ecr_repository.workers.name
  policy = jsonencode({
    rules = [{
      rulePriority = 1
      description  = "Keep the last 20 images, enough to roll back"
      selection    = { tagStatus = "any", countType = "imageCountMoreThan", countNumber = 20 }
      action       = { type = "expire" }
    }]
  })
}

# Filled by the owner from their terminal, never by Terraform (runbook): every key below must be
# present, even empty, or the task won't start.
resource "aws_secretsmanager_secret" "worker" {
  name        = "overlap/worker"
  description = "JSON: TEMPORAL_API_KEY, TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_MESSAGING_SERVICE_SID, SEND_ONLY_TO"
}

resource "aws_cloudwatch_log_group" "worker" {
  name              = "/overlap/worker"
  retention_in_days = 30
}

# infra/prod-sql.sh names this log group, the "ecs" stream prefix, the overlap-migrate family and
# its container "migrate": change them together.
resource "aws_cloudwatch_log_group" "migrate" {
  name              = "/overlap/migrate"
  retention_in_days = 30
}

resource "aws_ecs_cluster" "main" {
  name = "overlap"
}

# Pulls the image, writes logs and reads the secrets when a task starts. The tasks
# themselves call no AWS API, so they get no task role.
resource "aws_iam_role" "execution" {
  name = "overlap-ecs-execution"
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Service = "ecs-tasks.amazonaws.com" }
      Action    = "sts:AssumeRole"
    }]
  })
}

resource "aws_iam_role_policy_attachment" "execution" {
  role       = aws_iam_role.execution.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AmazonECSTaskExecutionRolePolicy"
}

resource "aws_iam_role_policy" "execution_secrets" {
  name = "read-overlap-secrets"
  role = aws_iam_role.execution.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect   = "Allow"
      Action   = "secretsmanager:GetSecretValue"
      Resource = [aws_secretsmanager_secret.database.arn, aws_secretsmanager_secret.worker.arn, aws_secretsmanager_secret.tunnel.arn]
    }]
  })
}

locals {
  db_secret = [{ name = "DATABASE_URL", valueFrom = "${aws_secretsmanager_secret.database.arn}:DATABASE_URL::" }]
  worker_secrets = [
    for key in ["TEMPORAL_API_KEY", "TWILIO_ACCOUNT_SID", "TWILIO_AUTH_TOKEN", "TWILIO_MESSAGING_SERVICE_SID", "SEND_ONLY_TO"] :
    { name = key, valueFrom = "${aws_secretsmanager_secret.worker.arn}:${key}::" }
  ]
  log_options = {
    "awslogs-region"        = data.aws_region.here.region
    "awslogs-stream-prefix" = "ecs"
  }
}

resource "aws_ecs_task_definition" "worker" {
  family                   = "overlap-worker"
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = 256
  memory                   = 1024 # the workflows are bundled at start; 0.5 GB is close (research 13)
  execution_role_arn       = aws_iam_role.execution.arn
  runtime_platform {
    cpu_architecture        = "ARM64"
    operating_system_family = "LINUX"
  }
  container_definitions = jsonencode([{
    name      = "worker"
    image     = local.placeholder_image
    essential = true
    # Temporal's worker drains on SIGTERM; ECS waits this long before SIGKILL.
    stopTimeout = 60
    environment = [
      { name = "TEMPORAL_ADDRESS", value = temporalcloud_namespace.main.endpoints.grpc_address },
      { name = "TEMPORAL_NAMESPACE", value = temporalcloud_namespace.main.id },
      { name = "SEND_MODE", value = var.send_mode },
      { name = "WEB_URL", value = var.web_url },
    ]
    secrets          = concat(local.db_secret, local.worker_secrets)
    logConfiguration = { logDriver = "awslogs", options = merge(local.log_options, { "awslogs-group" = aws_cloudwatch_log_group.worker.name }) }
  }])
}

resource "aws_ecs_task_definition" "migrate" {
  family                   = "overlap-migrate"
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = 256
  memory                   = 512
  execution_role_arn       = aws_iam_role.execution.arn
  runtime_platform {
    cpu_architecture        = "ARM64"
    operating_system_family = "LINUX"
  }
  container_definitions = jsonencode([{
    name             = "migrate"
    image            = local.placeholder_image
    essential        = true
    command          = ["dbmate", "--migrations-dir", "packages/shared/db/migrations", "--no-dump-schema", "--wait", "up"]
    secrets          = local.db_secret
    logConfiguration = { logDriver = "awslogs", options = merge(local.log_options, { "awslogs-group" = aws_cloudwatch_log_group.migrate.name }) }
  }])
}

resource "aws_ecs_service" "worker" {
  name            = "overlap-worker"
  cluster         = aws_ecs_cluster.main.id
  task_definition = aws_ecs_task_definition.worker.arn
  desired_count   = var.worker_count
  launch_type     = "FARGATE"
  # The old task keeps working until the new one runs; a failed rollout rolls back by itself.
  deployment_minimum_healthy_percent = 100
  deployment_maximum_percent         = 200
  deployment_circuit_breaker {
    enable   = true
    rollback = true
  }
  network_configuration {
    subnets          = aws_subnet.public[*].id
    security_groups  = [aws_security_group.worker.id]
    assign_public_ip = true # no NAT gateway
  }
  lifecycle {
    ignore_changes = [task_definition] # workers-deploy.yml's
  }
}
