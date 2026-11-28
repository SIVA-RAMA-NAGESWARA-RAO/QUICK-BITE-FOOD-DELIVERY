variable "region" {
  description = "AWS region"
  type        = string
  default     = "ap-south-1"
}

variable "instance_type" {
  description = "EC2 size. 7 JVMs + Postgres need at least 4 GB RAM."
  type        = string
  default     = "t3.medium"
}

variable "key_name" {
  description = "Name of an existing EC2 key pair for SSH"
  type        = string
}

variable "admin_cidr" {
  description = "CIDR allowed to reach SSH and the Eureka dashboard, e.g. 203.0.113.7/32"
  type        = string
  default     = "0.0.0.0/0"
}

variable "repo_url" {
  description = "Git repository containing this project (docker-compose.yml at its root)"
  type        = string
}

variable "repo_branch" {
  description = "Branch to deploy"
  type        = string
  default     = "main"
}

variable "jwt_secret" {
  description = "HS256 signing secret shared by gateway and services (>= 32 chars)"
  type        = string
  sensitive   = true
}
