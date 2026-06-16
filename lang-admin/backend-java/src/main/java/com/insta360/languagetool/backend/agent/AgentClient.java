package com.insta360.languagetool.backend.agent;

import com.insta360.languagetool.backend.api.CsvExtractionRequest;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;

@Component
public class AgentClient {
  private static final Logger LOGGER = LoggerFactory.getLogger(AgentClient.class);
  private final HttpClient httpClient;
  private final String baseUrl;

  public AgentClient(
      @Value("${python-agent.base-url:http://127.0.0.1:8000}") String baseUrl) {
    this.httpClient = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build();
    this.baseUrl = baseUrl.endsWith("/") ? baseUrl.substring(0, baseUrl.length() - 1) : baseUrl;
  }

  public AgentResponse extractCsv(CsvExtractionRequest payload, String requestId)
      throws IOException, InterruptedException {
    String jsonPayload =
        """
        {
          "fileName": %s,
          "csvText": %s
        }
        """
            .formatted(
                toJsonString(payload.fileName() == null ? "" : payload.fileName()),
                toJsonString(payload.csvText() == null ? "" : payload.csvText()));

    HttpRequest request =
        HttpRequest.newBuilder(URI.create(baseUrl + "/agent/csv-extractions"))
            .header("Content-Type", MediaType.APPLICATION_JSON_VALUE)
            .header("X-Request-Id", requestId)
            .POST(HttpRequest.BodyPublishers.ofString(jsonPayload, StandardCharsets.UTF_8))
            .build();

    LOGGER.info(
        "Calling Python agent requestId={} fileName={} csvChars={} url={}",
        requestId,
        payload.fileName(),
        payload.csvText() == null ? 0 : payload.csvText().length(),
        baseUrl + "/agent/csv-extractions");

    HttpResponse<String> response =
        httpClient.send(request, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));

    LOGGER.info(
        "Python agent responded requestId={} status={} bodyChars={}",
        requestId,
        response.statusCode(),
        response.body() == null ? 0 : response.body().length());

    return new AgentResponse(response.statusCode(), response.body());
  }

  private static String toJsonString(String value) {
    StringBuilder builder = new StringBuilder(value.length() + 16);
    builder.append('"');
    for (char current : value.toCharArray()) {
      switch (current) {
        case '\\' -> builder.append("\\\\");
        case '"' -> builder.append("\\\"");
        case '\n' -> builder.append("\\n");
        case '\r' -> builder.append("\\r");
        case '\t' -> builder.append("\\t");
        default -> {
          if (current < 0x20) {
            builder.append(String.format("\\u%04x", (int) current));
          } else {
            builder.append(current);
          }
        }
      }
    }
    builder.append('"');
    return builder.toString();
  }

  public record AgentResponse(int statusCode, String body) {}
}
