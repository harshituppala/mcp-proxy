locals {
  name_prefix = "${var.project_name}-${var.environment}"
}

resource "aws_ecr_repository" "gateway" {
  name                 = "${local.name_prefix}-gateway"
  image_tag_mutability = "IMMUTABLE"

  image_scanning_configuration {
    scan_on_push = true
  }
}

module "database" {
  source = "./modules/database"

  name_prefix       = local.name_prefix
  vpc_cidr          = var.vpc_cidr
  db_instance_class = var.db_instance_class
  db_username       = var.db_username
}

module "iam" {
  source = "./modules/iam"

  name_prefix        = local.name_prefix
  secret_arns        = [module.database.db_secret_arn, module.database.signing_key_secret_arn]
  ecr_repository_arn = aws_ecr_repository.gateway.arn
}

module "frontend_cdn" {
  source = "./modules/frontend_cdn"

  name_prefix = local.name_prefix
}

module "backend_service" {
  source = "./modules/backend_service"

  name_prefix            = local.name_prefix
  ecr_repository_url     = aws_ecr_repository.gateway.repository_url
  image_tag              = var.backend_image_tag
  vpc_subnet_ids         = module.database.private_subnet_ids
  vpc_security_group_id  = module.database.app_security_group_id
  ecr_access_role_arn    = module.iam.apprunner_ecr_role_arn
  instance_role_arn      = module.iam.apprunner_instance_role_arn
  db_secret_arn          = module.database.db_secret_arn
  signing_key_secret_arn = module.database.signing_key_secret_arn
  cors_origin            = "https://${module.frontend_cdn.cloudfront_domain_name}"
}
