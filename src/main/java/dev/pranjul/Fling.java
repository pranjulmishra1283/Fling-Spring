package dev.pranjul;

import com.zaxxer.hikari.HikariDataSource;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import javax.sql.DataSource;
import org.springframework.beans.factory.InitializingBean;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.sql.init.dependency.DependsOnDatabaseInitialization;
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
    var raw = env.getProperty("DATABASE_URL", "");
    if (!raw.isBlank()) return postgres(raw);
    if (!env.getProperty("FLING_IMPORT_URL", "").isBlank())
      throw new IllegalStateException("A migration requires a PostgreSQL destination");

    if (Boolean.parseBoolean(env.getProperty("RENDER", "false")))
      throw new IllegalStateException("Set DATABASE_URL on Render");
    var pool = new HikariDataSource();
    pool.setJdbcUrl(
        env.getProperty("spring.datasource.url", "jdbc:h2:file:./data/fling;MODE=PostgreSQL"));
    pool.setUsername("sa");
    return pool;
  }

  static HikariDataSource postgres(String raw) {
    var pool = new HikariDataSource();
    try {
      URI u = URI.create(raw);
      if (!Set.of("postgres", "postgresql").contains(u.getScheme())
          || u.getHost() == null
          || u.getRawUserInfo() == null
          || u.getRawPath().length() < 2
          || u.getFragment() != null) throw new IllegalArgumentException();

      String[] auth = u.getRawUserInfo().split(":", 2);
      pool.setUsername(URLDecoder.decode(auth[0].replace("+", "%2B"), StandardCharsets.UTF_8));
      pool.setPassword(URLDecoder.decode(auth[1].replace("+", "%2B"), StandardCharsets.UTF_8));
      String query = Objects.toString(u.getRawQuery(), "");
      if (u.getHost().endsWith(".neon.tech")) {
        // The direct Neon endpoint presents a public certificate. Use the JRE trust store.
        query = "sslmode=verify-full&sslfactory=org.postgresql.ssl.DefaultJavaSSLFactory";
      } else if (!query.contains("sslmode="))
        query += (query.isEmpty() ? "" : "&") + "sslmode=require";
      pool.setJdbcUrl(
          "jdbc:postgresql://"
              + u.getHost()
              + ":"
              + (u.getPort() < 0 ? 5432 : u.getPort())
              + u.getRawPath()
              + "?"
              + query);
      return pool;
    } catch (RuntimeException invalid) {
      // A URI parser exception can contain the entire connection string.
      throw new IllegalArgumentException("Invalid PostgreSQL connection URL");
    }
  }

  @Bean
  @DependsOnDatabaseInitialization
  InitializingBean migrateIfRequested(
      DataSource destination, org.springframework.core.env.Environment env) {
    return () -> {
      var from = env.getProperty("FLING_IMPORT_URL", "");
      if (from.isBlank()) return;
      if (env.getProperty("FLING_READ_ONLY", Boolean.class, false))
        throw new IllegalStateException("Turn off maintenance mode for the destination");
      try (var source = postgres(from)) {
        source.setMaximumPoolSize(1);
        source.setMinimumIdle(0);
        source.setReadOnly(true);
        PostgresImport.transfer(source, destination);
      } catch (Exception e) {
        throw new IllegalStateException(
            "Fling import stopped. Check both URLs and use an empty destination. Source data is"
                + " unchanged.");
      }
    };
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
