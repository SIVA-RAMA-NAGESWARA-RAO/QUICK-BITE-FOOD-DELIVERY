#!/usr/bin/env bash
# One click start for macOS / Linux. PostgreSQL must be running on localhost:5432 (postgres/postgres).
# Logs go to ./logs/<service>.log, PIDs to ./logs/pids. Stop with scripts/stop-all.sh
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p logs

if [ ! -f api-gateway/target/api-gateway-1.0.0.jar ]; then
  echo "[QuickBite] First run - building..."
  ./mvnw -q clean install -DskipTests
fi

run() { # name, extra args...
  local name=$1; shift
  nohup java -Xmx256m -jar "$name/target/$name-1.0.0.jar" "$@" > "logs/$name$SUFFIX.log" 2>&1 &
  echo $! >> logs/pids
}

: > logs/pids
SUFFIX="" run service-registry
echo "[QuickBite] waiting for Eureka..."; for i in $(seq 1 40); do curl -sf localhost:8761/actuator/health >/dev/null && break; sleep 1; done
SUFFIX="" run auth-service
SUFFIX="" run restaurant-service
SUFFIX="" run payment-service
SUFFIX="" run order-service
if [ "${SECOND_ORDER:-0}" = "1" ]; then SUFFIX="-2" run order-service --server.port=8093; fi
sleep 20
SUFFIX="" run api-gateway

echo "Gateway http://localhost:8080   Eureka http://localhost:8761   (SECOND_ORDER=1 ./scripts/start-all.sh adds a 2nd order instance)"
