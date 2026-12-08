resource "aws_cloudwatch_log_group" "gateway" {
  name              = "/mcp-proxy/${var.name_prefix}/gateway"
  retention_in_days = 30
}

resource "aws_apprunner_vpc_connector" "this" {
  vpc_connector_name = "${var.name_prefix}-vpc-conn"
  subnets            = var.vpc_subnet_ids
  security_groups    = [var.vpc_security_group_id]
}

resource "aws_apprunner_service" "gateway" {
  service_name = "${var.name_prefix}-gateway"

  source_configuration {
    authentication_configuration {
      access_role_arn = var.ecr_access_role_arn
    }

    image_repository {
      image_identifier      = "${var.ecr_repository_url}:${var.image_tag}"
      image_repository_type = "ECR"

      image_configuration {
        port = "8000"

        runtime_environment_variables = {
          MCP_PROXY_POLICY_PATH          = "/app/policies/default.yaml"
          MCP_PROXY_APPROVAL_TTL_SECONDS = "600"
          MCP_PROXY_LOG_LEVEL            = "INFO"
          MCP_PROXY_CORS_ORIGINS         = var.cors_origin
        }

        runtime_environment_secrets = {
          MCP_PROXY_DATABASE_URL        = var.db_secret_arn
          MCP_PROXY_SIGNING_KEY_PEM_ARN = var.signing_key_secret_arn
        }
      }
    }

    auto_deployments_enabled = false
  }

  instance_configuration {
    cpu               = "1024"
    memory            = "2048"
    instance_role_arn = var.instance_role_arn
  }

  network_configuration {
    egress_configuration {
      egress_type       = "VPC"
      vpc_connector_arn = aws_apprunner_vpc_connector.this.arn
    }
  }

  health_check_configuration {
    protocol            = "HTTP"
    path                = "/health"
    interval            = 10
    timeout             = 3
    healthy_threshold   = 1
    unhealthy_threshold = 5
  }
}
