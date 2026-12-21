package dev.pranjul;

import com.zaxxer.hikari.HikariDataSource;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import javax.sql.DataSource;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.http.*;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@SpringBootApplication
@EnableScheduling
public class Fling {
  public static void main(String[] args) {
    SpringApplication.run(Fling.class, args);
  }

  @Bean
  @ConfigurationProperties("spring.datasource.hikari")
  DataSource database(org.springframework.core.env.Environment env) {
    var pool = new HikariDataSource();
    var raw = env.getProperty("DATABASE_URL", "");
    if (raw.isBlank()) {
      if (Boolean.parseBoolean(env.getProperty("RENDER", "false")))
        throw new IllegalStateException("Set DATABASE_URL on Render");
      pool.setJdbcUrl(
          env.getProperty("spring.datasource.url", "jdbc:h2:file:./data/fling;MODE=PostgreSQL"));
      pool.setUsername("sa");
    } else {
      URI u = URI.create(raw);
      String[] auth = u.getRawUserInfo().split(":", 2);
      pool.setUsername(URLDecoder.decode(auth[0], StandardCharsets.UTF_8));
      pool.setPassword(URLDecoder.decode(auth[1], StandardCharsets.UTF_8));
      String query = Objects.toString(u.getRawQuery(), "");
      if (!query.contains("sslmode=")) query += (query.isEmpty() ? "" : "&") + "sslmode=require";
      pool.setJdbcUrl(
          "jdbc:postgresql://"
              + u.getHost()
              + ":"
              + (u.getPort() < 0 ? 5432 : u.getPort())
              + u.getPath()
              + "?"
              + query);
    }
    return pool;
  }
}

@RestControllerAdvice
class ApiErrors {
  @ExceptionHandler(ResponseStatusException.class)
  ResponseEntity<?> expected(ResponseStatusException e) {
    return ResponseEntity.status(e.getStatusCode())
        .body(Map.of("message", Objects.toString(e.getReason(), "Request refused.")));
  }
}
