# backend-java

Spring Boot backend is the only API entry used by the frontend.

## Responsibilities
- Receive CSV upload requests from the frontend
- Validate request shape
- Call the Python agent for LLM extraction / reverse lookup
- Keep the boundary for future Language platform query/update integration

## Stack
- Spring Boot 3
- Spring Web
- Maven Wrapper (`./mvnw`)

## Run
```bash
cd backend-java
chmod +x mvnw
./mvnw spring-boot:run
```

## Package
```bash
cd backend-java
chmod +x mvnw
./mvnw clean package
java -jar target/backend-java-0.0.1-SNAPSHOT.jar
```

Optional env vars:
- `BACKEND_JAVA_PORT` default `8080`
- `PYTHON_AGENT_BASE_URL` default `http://127.0.0.1:8000`
