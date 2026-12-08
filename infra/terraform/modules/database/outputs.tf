output "private_subnet_ids" {
  value = aws_subnet.private[*].id
}

output "app_security_group_id" {
  value = aws_security_group.app.id
}

output "rds_endpoint" {
  value = aws_db_instance.postgres.endpoint
}

output "db_secret_arn" {
  value = aws_secretsmanager_secret.db_url.arn
}

output "signing_key_secret_arn" {
  value = aws_secretsmanager_secret.signing_key.arn
}
