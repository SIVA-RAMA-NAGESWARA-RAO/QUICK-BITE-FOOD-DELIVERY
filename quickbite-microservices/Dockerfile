# Render Blueprint sets SERVICE as a runtime environment variable.
# Build all Spring Boot modules because Render Docker Blueprint does not pass
# per-service Docker build args from envVars.
FROM maven:3.9-eclipse-temurin-17 AS build
WORKDIR /workspace

COPY pom.xml .
COPY quickbite-common/pom.xml quickbite-common/
COPY service-registry/pom.xml service-registry/
COPY auth-service/pom.xml auth-service/
COPY restaurant-service/pom.xml restaurant-service/
COPY payment-service/pom.xml payment-service/
COPY order-service/pom.xml order-service/
COPY api-gateway/pom.xml api-gateway/

RUN mvn -B -q -DskipTests dependency:go-offline || true
COPY . .
RUN mvn -B -q -DskipTests package

FROM eclipse-temurin:17-jre
RUN useradd -r -u 1001 quickbite
WORKDIR /app

COPY --from=build /workspace/service-registry/target/service-registry-1.0.0.jar /app/service-registry.jar
COPY --from=build /workspace/auth-service/target/auth-service-1.0.0.jar /app/auth-service.jar
COPY --from=build /workspace/restaurant-service/target/restaurant-service-1.0.0.jar /app/restaurant-service.jar
COPY --from=build /workspace/payment-service/target/payment-service-1.0.0.jar /app/payment-service.jar
COPY --from=build /workspace/order-service/target/order-service-1.0.0.jar /app/order-service.jar
COPY --from=build /workspace/api-gateway/target/api-gateway-1.0.0.jar /app/api-gateway.jar

USER quickbite
ENV JAVA_OPTS="-XX:MaxRAMPercentage=60 -XX:+UseSerialGC -XX:ActiveProcessorCount=1"
ENTRYPOINT ["sh", "-c", "case \"$SERVICE\" in service-registry|auth-service|restaurant-service|payment-service|order-service|api-gateway) exec java $JAVA_OPTS -jar /app/$SERVICE.jar ;; *) echo \"Invalid SERVICE: $SERVICE\" >&2; exit 64 ;; esac"]
