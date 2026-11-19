# RDS Postgres 17 in the private subnets (decisions 0010, 0017). The password is made fresh in
# each run and only ever written, never stored: `password_wo` hands it to RDS and
# `secret_string_wo` to Secrets Manager, so it is in neither Terraform's state nor the plan.
# Both are sent only when `db_password_version` changes: bump it to rotate (then restart the
# worker, which reads the secret when its task starts).

locals {
  db_password_version = 1
}

ephemeral "random_password" "db" {
  length  = 32
  special = false # it goes into a URL as is
}

resource "aws_db_subnet_group" "main" {
  name       = "overlap"
  subnet_ids = aws_subnet.private[*].id
}

resource "aws_db_instance" "main" {
  identifier     = "overlap"
  engine         = "postgres"
  engine_version = "17" # the major version; RDS applies minor versions in the window
  instance_class = "db.t4g.micro"

  allocated_storage = 20
  storage_type      = "gp3"
  storage_encrypted = true

  db_name                = "overlap"
  username               = "overlap"
  password_wo            = ephemeral.random_password.db.result
  password_wo_version    = local.db_password_version
  db_subnet_group_name   = aws_db_subnet_group.main.name
  vpc_security_group_ids = [aws_security_group.database.id]
  publicly_accessible    = false
  multi_az               = false # one zone in slice 1 (design 0001, M6 "Left out")

  backup_retention_period   = 7
  deletion_protection       = true
  skip_final_snapshot       = false
  final_snapshot_identifier = "overlap-final"
  # ponytail: one user for the worker and the migrations; a least-privilege app user when
  # anything else connects.
}

# DATABASE_URL for the worker and the migrations task. RDS forces TLS; `require` encrypts without
# checking RDS's own CA, on a hop that never leaves the VPC (research 17, section 1).
resource "aws_secretsmanager_secret" "database" {
  name = "overlap/database"
}

resource "aws_secretsmanager_secret_version" "database" {
  secret_id = aws_secretsmanager_secret.database.id
  secret_string_wo = jsonencode({
    DATABASE_URL = "postgres://overlap:${ephemeral.random_password.db.result}@${aws_db_instance.main.address}:5432/overlap?sslmode=require"
  })
  secret_string_wo_version = local.db_password_version
}
