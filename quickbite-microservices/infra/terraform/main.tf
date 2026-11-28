terraform {
  required_version = ">= 1.5"
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.0"
    }
  }
}

provider "aws" {
  region = var.region
}

data "aws_ami" "ubuntu" {
  most_recent = true
  owners      = ["099720109477"] # Canonical
  filter {
    name   = "name"
    values = ["ubuntu/images/hvm-ssd/ubuntu-jammy-22.04-amd64-server-*"]
  }
}

data "aws_vpc" "default" {
  default = true
}

resource "aws_security_group" "quickbite" {
  name_prefix = "quickbite-"
  description = "QuickBite API gateway, Eureka dashboard and SSH"
  vpc_id      = data.aws_vpc.default.id

  ingress {
    description = "API Gateway"
    from_port   = 8080
    to_port     = 8080
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }
  ingress {
    description = "Eureka dashboard (restrict to your IP in production)"
    from_port   = 8761
    to_port     = 8761
    protocol    = "tcp"
    cidr_blocks = [var.admin_cidr]
  }
  ingress {
    description = "SSH"
    from_port   = 22
    to_port     = 22
    protocol    = "tcp"
    cidr_blocks = [var.admin_cidr]
  }
  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }
}

resource "aws_instance" "quickbite" {
  ami                    = data.aws_ami.ubuntu.id
  instance_type          = var.instance_type
  key_name               = var.key_name
  vpc_security_group_ids = [aws_security_group.quickbite.id]

  root_block_device {
    volume_size = 30
    volume_type = "gp3"
  }

  # Installs Docker, clones the repository and starts the whole stack with docker compose.
  user_data = templatefile("${path.module}/user_data.sh", {
    repo_url   = var.repo_url
    repo_branch = var.repo_branch
    jwt_secret = var.jwt_secret
  })

  tags = {
    Name    = "quickbite-platform"
    Project = "QuickBite"
  }
}

resource "aws_eip" "quickbite" {
  instance = aws_instance.quickbite.id
  domain   = "vpc"
}
