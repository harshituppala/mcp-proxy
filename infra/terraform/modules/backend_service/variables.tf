variable "name_prefix" {
  type = string
}

variable "ecr_repository_url" {
  type = string
}

variable "image_tag" {
  type = string
}

variable "vpc_subnet_ids" {
  type = list(string)
}

variable "vpc_security_group_id" {
  type = string
}

variable "ecr_access_role_arn" {
  type = string
}

variable "instance_role_arn" {
  type = string
}

variable "db_secret_arn" {
  type = string
}

variable "signing_key_secret_arn" {
  type = string
}

variable "cors_origin" {
  type = string
}
