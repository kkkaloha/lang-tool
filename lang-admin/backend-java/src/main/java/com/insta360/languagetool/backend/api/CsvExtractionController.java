package com.insta360.languagetool.backend.api;

import com.insta360.languagetool.backend.agent.AgentClient;
import com.insta360.languagetool.backend.agent.AgentClient.AgentResponse;
import java.io.IOException;
import java.util.UUID;
import java.util.regex.Pattern;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@CrossOrigin(origins = "*", exposedHeaders = "X-Request-Id")
@RequestMapping("/api/language-admin")
public class CsvExtractionController {
  private static final Logger LOGGER = LoggerFactory.getLogger(CsvExtractionController.class);
  private static final Pattern ZERO_ROWS_PATTERN =
      Pattern.compile("\"rows\"\\s*:\\s*\\[\\s*\\]");
  private final AgentClient agentClient;

  public CsvExtractionController(AgentClient agentClient) {
    this.agentClient = agentClient;
  }

  @PostMapping(
      path = "/csv-extractions",
      consumes = MediaType.APPLICATION_JSON_VALUE,
      produces = MediaType.APPLICATION_JSON_VALUE)
  public ResponseEntity<?> createCsvExtraction(@RequestBody CsvExtractionRequest request) {
    String requestId = UUID.randomUUID().toString();
    String fileName = request.fileName() == null ? "" : request.fileName().trim();
    String csvText = request.csvText() == null ? "" : request.csvText();

    LOGGER.info(
        "CSV extraction request started requestId={} fileName={} csvChars={}",
        requestId,
        fileName,
        csvText.length());

    if (!fileName.toLowerCase().endsWith(".csv")) {
      LOGGER.warn(
          "CSV extraction request rejected requestId={} reason=invalid_extension fileName={}",
          requestId,
          fileName);
      return responseWithRequestId(requestId, HttpStatus.BAD_REQUEST, new ErrorResponse("仅支持 .csv 文件"));
    }

    if (csvText.trim().isEmpty()) {
      LOGGER.warn(
          "CSV extraction request rejected requestId={} reason=empty_csv fileName={}",
          requestId,
          fileName);
      return responseWithRequestId(requestId, HttpStatus.BAD_REQUEST, new ErrorResponse("CSV 内容不能为空"));
    }

    try {
      AgentResponse response = agentClient.extractCsv(new CsvExtractionRequest(fileName, csvText), requestId);
      if (response.statusCode() >= 400) {
        LOGGER.error(
            "CSV extraction downstream error requestId={} status={} body={}",
            requestId,
            response.statusCode(),
            trimForLog(response.body()));
        return responseWithRequestId(
            requestId,
            HttpStatus.valueOf(response.statusCode()),
            new ErrorResponse(
                "Python Agent 返回错误：" + trimForLog(response.body()) + "；requestId=" + requestId));
      } else if (ZERO_ROWS_PATTERN.matcher(response.body()).find()) {
        LOGGER.warn(
            "CSV extraction returned zero rows requestId={} body={}",
            requestId,
            trimForLog(response.body()));
      } else {
        LOGGER.info(
            "CSV extraction completed requestId={} status={}",
            requestId,
            response.statusCode());
      }
      return ResponseEntity.status(response.statusCode())
          .header("X-Request-Id", requestId)
          .contentType(MediaType.APPLICATION_JSON)
          .body(response.body());
    } catch (IOException error) {
      LOGGER.error(
          "CSV extraction failed when calling Python agent requestId={} error={}",
          requestId,
          error.getMessage(),
          error);
      return responseWithRequestId(
          requestId,
          HttpStatus.BAD_GATEWAY,
          new ErrorResponse("调用 Python Agent 失败，请查看后端/agent 日志定位 requestId=" + requestId));
    } catch (InterruptedException error) {
      Thread.currentThread().interrupt();
      LOGGER.error(
          "CSV extraction interrupted requestId={} error={}",
          requestId,
          error.getMessage(),
          error);
      return responseWithRequestId(
          requestId,
          HttpStatus.BAD_GATEWAY,
          new ErrorResponse("调用 Python Agent 时被中断，请查看日志定位 requestId=" + requestId));
    } catch (Exception error) {
      LOGGER.error(
          "CSV extraction unexpected failure requestId={} error={}",
          requestId,
          error.getMessage(),
          error);
      return responseWithRequestId(
          requestId,
          HttpStatus.INTERNAL_SERVER_ERROR,
          new ErrorResponse("后端处理失败：" + error.getMessage() + "；requestId=" + requestId));
    }
  }

  private static ResponseEntity<ErrorResponse> responseWithRequestId(
      String requestId, HttpStatus status, ErrorResponse body) {
    return ResponseEntity.status(status).header("X-Request-Id", requestId).body(body);
  }

  private static String trimForLog(String value) {
    if (value == null) {
      return "";
    }
    return value.length() <= 800 ? value : value.substring(0, 800) + "...";
  }
}
