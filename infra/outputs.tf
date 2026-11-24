# What the workflows (iteration 6) and the runbook need. None of it is secret.

output "aws_region" { value = data.aws_region.here.region }
output "ecr_repository" { value = aws_ecr_repository.workers.repository_url }
output "ecs_cluster" { value = aws_ecs_cluster.main.name }
output "ecs_service" { value = aws_ecs_service.worker.name }
output "migrate_task_family" { value = aws_ecs_task_definition.migrate.family }
output "task_subnets" { value = aws_subnet.public[*].id }
output "task_security_group" { value = aws_security_group.worker.id }
output "deploy_role_arn" { value = aws_iam_role.deploy.arn }
output "plan_role_arn" { value = aws_iam_role.plan.arn }
output "worker_secret_arn" { value = aws_secretsmanager_secret.worker.arn }
output "database_address" { value = aws_db_instance.main.address }
output "tunnel_id" { value = cloudflare_zero_trust_tunnel_cloudflared.main.id }
output "vpc_service_id" { value = cloudflare_connectivity_directory_service.database.service_id }
output "temporal_namespace" { value = temporalcloud_namespace.main.id }
output "temporal_service_account_id" { value = temporalcloud_service_account.app.id }
