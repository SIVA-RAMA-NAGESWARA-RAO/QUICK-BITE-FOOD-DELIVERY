@echo off
REM ===========================================================================
REM  QuickBite - one click start for Windows.
REM  Prerequisite: PostgreSQL running on localhost:5432 (user postgres / password postgres).
REM  The database "quickbite" is created automatically.
REM  Usage: double click, or  scripts\start-all.bat
REM ===========================================================================
setlocal
cd /d "%~dp0\.."

where java >nul 2>nul || (echo [ERROR] Java 17+ not found on PATH. Install a JDK or run from STS. & pause & exit /b 1)

if not exist "api-gateway\target\api-gateway-1.0.0.jar" (
  echo [QuickBite] First run - building all services, this takes a minute...
  call mvnw.cmd -q clean install -DskipTests || (echo [ERROR] Build failed & pause & exit /b 1)
)

echo [QuickBite] Starting Eureka service registry...
start "quickbite-eureka" cmd /k java -Xmx256m -jar service-registry\target\service-registry-1.0.0.jar
timeout /t 12 /nobreak >nul

echo [QuickBite] Starting business services...
start "quickbite-auth"       cmd /k java -Xmx256m -jar auth-service\target\auth-service-1.0.0.jar
start "quickbite-restaurant" cmd /k java -Xmx256m -jar restaurant-service\target\restaurant-service-1.0.0.jar
start "quickbite-payment"    cmd /k java -Xmx256m -jar payment-service\target\payment-service-1.0.0.jar
start "quickbite-order"      cmd /k java -Xmx256m -jar order-service\target\order-service-1.0.0.jar
timeout /t 20 /nobreak >nul

echo [QuickBite] Starting API gateway...
start "quickbite-gateway"    cmd /k java -Xmx256m -jar api-gateway\target\api-gateway-1.0.0.jar

echo.
echo  Gateway : http://localhost:8080
echo  Eureka  : http://localhost:8761
echo  Import postman\QuickBite.postman_collection.json + QuickBite.postman_environment.json
echo  Load balancing demo: run scripts\start-second-order-instance.bat
echo.
endlocal
