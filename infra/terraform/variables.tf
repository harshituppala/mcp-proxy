variable "project_name" {
  description = "Base identifier for mcp-proxy infrastructure resources."
  type        = string
  default     = "mcp-proxy"
}

variable "environment" {
  description = "Deployment environment label."
  type        = string
  default     = "prod"
}

variable "aws_region" {
  description = "AWS region for deployment."
  type        = string
  default     = "ca-central-1"
}

variable "vpc_cidr" {
  description = "CIDR block for the private gateway VPC."
  type        = string
  default     = "10.42.0.0/16"
}

variable "db_instance_class" {
  description = "RDS PostgreSQL instance class."
  type        = string
  default     = "db.t4g.micro"
}

variable "db_username" {
  description = "Master username for RDS PostgreSQL."
  type        = string
  default     = "mcpproxy_admin"
}

variable "backend_image_tag" {
  description = "Container image tag deployed to App Runner."
  type        = string
  default     = "latest"
}
