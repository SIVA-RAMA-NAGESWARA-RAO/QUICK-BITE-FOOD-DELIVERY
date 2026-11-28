# One Dockerfile for every service:  docker build --build-arg SERVICE=order-service -t quickbite/order-service .
FROM maven:3.9-eclipse-temurin-17 AS build
ARG SERVICE
WORKDIR /workspace
COPY pom.xml .
COPY quickbite-common/pom.xml quickbite-common/
COPY service-registry/pom.xml service-registry/
COPY auth-service/pom.xml auth-service/
COPY restaurant-service/pom.xml restaurant-service/
COPY payment-service/pom.xml payment-service/
COPY order-service/pom.xml order-service/
COPY api-gateway/pom.xml api-gateway/
RUN mvn -B -q -pl ${SERVICE} -am dependency:go-offline || true
COPY . .
RUN mvn -B -q -pl ${SERVICE} -am package -DskipTests

FROM eclipse-temurin:17-jre
ARG SERVICE
RUN useradd -r -u 1001 quickbite
WORKDIR /app
COPY --from=build /workspace/${SERVICE}/target/${SERVICE}-1.0.0.jar app.jar
USER quickbite
ENV JAVA_OPTS="-XX:MaxRAMPercentage=75 -XX:+UseG1GC"
ENTRYPOINT ["sh", "-c", "exec java $JAVA_OPTS -jar app.jar"]
