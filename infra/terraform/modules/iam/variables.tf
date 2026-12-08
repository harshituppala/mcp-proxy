variable "name_prefix" {
  type = string
}

variable "secret_arns" {
  type = list(string)
}

variable "ecr_repository_arn" {
  type = string
}
