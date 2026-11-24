# Hyperdrive reaches the private RDS through Workers VPC (research 17, section 1): a Cloudflare
# Tunnel run by a small cloudflared task next to the database, and a TCP VPC Service pointing at
# RDS through it. No domain, no Access token, and nothing open to the internet.
#
# Terraform owns the tunnel and the VPC Service. Two things stay out of it so no secret enters the
# state: the tunnel's token (the owner copies it into overlap/tunnel) and the Hyperdrive config,
# whose provider resource keeps the database password in state (it is Sensitive, not write-only);
# the owner creates it once with `wrangler hyperdrive create --service-id` (runbook).

resource "cloudflare_zero_trust_tunnel_cloudflared" "main" {
  account_id = var.cloudflare_account_id
  name       = "overlap"
  config_src = "cloudflare" # run by token; no config file in the container
}

resource "cloudflare_connectivity_directory_service" "database" {
  account_id   = var.cloudflare_account_id
  name         = "overlap-database"
  type         = "tcp"
  tcp_port     = 5432
  app_protocol = "postgresql"
  host = {
    hostname         = aws_db_instance.main.address # resolved by cloudflared inside the VPC
    resolver_network = { tunnel_id = cloudflare_zero_trust_tunnel_cloudflared.main.id }
  }
  # RDS signs with Amazon's own CA, which Workers VPC doesn't trust, so TLS encrypts but isn't
  # verified on this hop, as for the worker's sslmode=require (research 17, section 1).
  # ponytail: unverified on a hop inside the VPC; upload RDS's CA bundle as a
  # cloudflare_mtls_certificate and use verify_full if this ever leaves the VPC.
  tls_settings = { cert_verification_mode = "disabled" }
}

# The tunnel's token, a plain string, filled by the owner from their terminal (runbook).
resource "aws_secretsmanager_secret" "tunnel" {
  name        = "overlap/tunnel"
  description = "The Cloudflare Tunnel token for cloudflared"
}

resource "aws_cloudwatch_log_group" "tunnel" {
  name              = "/overlap/tunnel"
  retention_in_days = 30
}

# Out to Cloudflare's edge and RDS; nothing comes in.
resource "aws_security_group" "tunnel" {
  name   = "overlap-tunnel"
  vpc_id = aws_vpc.main.id
  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }
}

resource "aws_ecs_task_definition" "tunnel" {
  family                   = "overlap-tunnel"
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
    name             = "cloudflared"
    image            = "cloudflare/cloudflared:2026.10.7" # pinned; bump by hand
    essential        = true
    command          = ["tunnel", "--no-autoupdate", "run"]
    secrets          = [{ name = "TUNNEL_TOKEN", valueFrom = aws_secretsmanager_secret.tunnel.arn }]
    logConfiguration = { logDriver = "awslogs", options = merge(local.log_options, { "awslogs-group" = aws_cloudwatch_log_group.tunnel.name }) }
  }])
}

# Terraform owns this service whole, image included: nothing else deploys it.
resource "aws_ecs_service" "tunnel" {
  name            = "overlap-tunnel"
  cluster         = aws_ecs_cluster.main.id
  task_definition = aws_ecs_task_definition.tunnel.arn
  desired_count   = var.tunnel_count
  launch_type     = "FARGATE"
  # A new cloudflared connects before the old one goes, so Hyperdrive keeps its way in.
  deployment_minimum_healthy_percent = 100
  deployment_maximum_percent         = 200
  deployment_circuit_breaker {
    enable   = true
    rollback = true
  }
  network_configuration {
    subnets          = aws_subnet.public[*].id
    security_groups  = [aws_security_group.tunnel.id]
    assign_public_ip = true # no NAT gateway
  }
}
