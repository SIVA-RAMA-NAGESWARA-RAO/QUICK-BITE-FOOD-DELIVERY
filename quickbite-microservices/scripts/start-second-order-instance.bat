@echo off
REM Starts a SECOND order-service on port 8093 so Eureka + Spring Cloud LoadBalancer can round-robin.
REM Then call GET http://localhost:8080/api/orders/_instance repeatedly: the port alternates 8083 / 8093.
cd /d "%~dp0\.."
start "quickbite-order-2" cmd /k java -Xmx256m -jar order-service\target\order-service-1.0.0.jar --server.port=8093
