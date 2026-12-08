output "service_url" {
  value = aws_apprunner_service.gateway.service_url
}

output "log_group_name" {
  value = aws_cloudwatch_log_group.gateway.name
}
