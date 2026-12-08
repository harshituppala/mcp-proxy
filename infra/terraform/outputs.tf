output "ecr_repository_url" {
  description = "Amazon ECR repository URI for the mcp-proxy gateway image."
  value       = aws_ecr_repository.gateway.repository_url
}

output "backend_service_url" {
  description = "HTTPS endpoint for the mcp-proxy App Runner gateway."
  value       = module.backend_service.service_url
}

output "rds_endpoint" {
  description = "Private RDS PostgreSQL 16 endpoint."
  value       = module.database.rds_endpoint
}

output "frontend_bucket_name" {
  description = "Private S3 bucket hosting built console assets."
  value       = module.frontend_cdn.bucket_name
}

output "cloudfront_domain_name" {
  description = "CloudFront distribution domain for the mcp-proxy console."
  value       = module.frontend_cdn.cloudfront_domain_name
}
