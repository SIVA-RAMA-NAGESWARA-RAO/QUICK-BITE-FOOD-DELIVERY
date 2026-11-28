#!/bin/bash
set -euxo pipefail
exec > >(tee /var/log/quickbite-bootstrap.log) 2>&1

apt-get update -y
apt-get install -y ca-certificates curl git
curl -fsSL https://get.docker.com | sh
usermod -aG docker ubuntu

cd /opt
git clone --branch ${repo_branch} ${repo_url} quickbite
cd quickbite
export JWT_SECRET='${jwt_secret}'
echo "JWT_SECRET=${jwt_secret}" > .env

# 3 order-service replicas behind Eureka + Spring Cloud LoadBalancer
docker compose up -d --build --scale order-service=3
