FROM maven:3.9-eclipse-temurin-21 AS build
WORKDIR /app
COPY pom.xml .
COPY src src
RUN mvn -q -DskipTests package
FROM eclipse-temurin:21-jre
RUN useradd -r qfk
USER qfk
COPY --from=build /app/target/*.jar app.jar
EXPOSE 8080
# Keep the JVM inside the 512 MB instance: bounded heap and the lighter serial collector.
ENV JAVA_TOOL_OPTIONS="-XX:MaxRAMPercentage=70 -XX:+UseSerialGC -XX:TieredStopAtLevel=1"
ENTRYPOINT ["java","-jar","/app.jar"]
