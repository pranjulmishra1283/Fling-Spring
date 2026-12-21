FROM node:24-alpine AS ui
WORKDIR /ui
COPY web/package*.json ./
RUN npm ci --no-audit --no-fund
COPY web/ .
RUN npm run build

FROM maven:3.9-eclipse-temurin-21 AS build
WORKDIR /app
COPY pom.xml .
COPY src src
COPY --from=ui /ui/dist src/main/resources/static
RUN mvn -B verify

FROM eclipse-temurin:21-jre
WORKDIR /app
COPY --from=build /app/target/fling-*.jar app.jar
USER 10001
ENV PORT=8080
EXPOSE 8080
ENTRYPOINT ["sh","-c","exec java -XX:MaxRAMPercentage=55 -Djava.awt.headless=true -jar app.jar --server.port=$PORT"]
