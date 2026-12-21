package dev.pranjul;

import static org.springframework.http.HttpStatus.*;

import jakarta.servlet.http.*;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.security.core.Authentication;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.oauth2.jwt.*;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api")
class Accounts {
  final Security security;
  final JdbcTemplate db;
  final BCryptPasswordEncoder encoder;
  final String clientId;
  final String dummy;

  @Value("${FLING_READ_ONLY:false}")
  boolean paused;

  private final boolean temporaryStorage;

  private final Map<String, Integer> attempts = new ConcurrentHashMap<>();
  private final JwtDecoder google =
      NimbusJwtDecoder.withJwkSetUri("https://www.googleapis.com/oauth2/v3/certs").build();

  Accounts(
      Security security,
      JdbcTemplate db,
      BCryptPasswordEncoder encoder,
      @Value("${GOOGLE_CLIENT_ID:}") String clientId) {
    this.security = security;
    this.db = db;
    temporaryStorage =
        db.getDataSource() instanceof com.zaxxer.hikari.HikariDataSource source
            && source.getJdbcUrl().startsWith("jdbc:postgresql://dpg-");
    this.encoder = encoder;
    this.clientId = clientId;
    dummy = encoder.encode(UUID.randomUUID().toString());
  }

  @Scheduled(fixedRate = 300000)
  void sweep() {
    attempts.clear();
    db.update("delete from tickets where expiry<?", System.currentTimeMillis());
  }

  void throttle(HttpServletRequest r) {
    if (attempts.merge(r.getRemoteAddr(), 1, Integer::sum) > 30)
      throw new ResponseStatusException(
          TOO_MANY_REQUESTS, "Too many attempts. Try again in five minutes.");
  }

  static String uuid() {
    return UUID.randomUUID().toString();
  }

  @GetMapping("/bootstrap")
  Map<String, Object> bootstrap(CsrfToken token, Authentication a) {
    return Map.of(
        "csrf",
        token.getToken(),
        "signedIn",
        a != null,
        "google",
        clientId,
        "maintenance",
        paused,
        "temporaryStorage",
        temporaryStorage);
  }

  record Credentials(
      @NotBlank @Pattern(regexp = "[a-zA-Z0-9_]{3,28}") String handle,
      @NotBlank @Size(min = 10, max = 72) String password,
      boolean adult,
      @Size(max = 64) String recovery) {}

  private String check(Credentials c) {
    if (c.password.getBytes(StandardCharsets.UTF_8).length > 72)
      throw new ResponseStatusException(BAD_REQUEST, "Password exceeds 72 UTF-8 bytes.");
    return c.handle.toLowerCase(Locale.ROOT);
  }

  @Transactional
  @PostMapping("/auth/signup")
  Map<String, String> signup(
      @Valid @RequestBody Credentials c, HttpServletRequest req, HttpServletResponse res) {
    throttle(req);
    var handle = check(c);
    if (!c.adult) throw new ResponseStatusException(BAD_REQUEST, "Fling is for adults only.");
    String id = uuid(), recovery = uuid();
    try {
      db.update(
          "insert into members(id,handle,password_hash,recovery_hash,joined) values(?,?,?,?,?)",
          id,
          handle,
          encoder.encode(c.password),
          encoder.encode(recovery),
          System.currentTimeMillis());
    } catch (DuplicateKeyException ex) {
      throw new ResponseStatusException(CONFLICT, "That username is taken.");
    }
    security.issue(id, res);
    return Map.of("recovery", recovery);
  }

  @PostMapping("/auth/login")
  void login(@Valid @RequestBody Credentials c, HttpServletRequest req, HttpServletResponse res) {
    throttle(req);
    var rows =
        db.queryForList(
            "select id,password_hash from members where handle=? and password_hash is not null",
            check(c));
    if (!encoder.matches(
            c.password, rows.isEmpty() ? dummy : (String) rows.get(0).get("password_hash"))
        || rows.isEmpty())
      throw new ResponseStatusException(UNAUTHORIZED, "Check your username and password.");
    security.issue((String) rows.get(0).get("id"), res);
  }

  @Transactional
  @PostMapping("/auth/recover")
  Map<String, String> recover(
      @Valid @RequestBody Credentials c, HttpServletRequest req, HttpServletResponse res) {
    throttle(req);
    var rows =
        db.queryForList(
            "select id,recovery_hash from members where handle=? and recovery_hash is not null for"
                + " update",
            check(c));
    if (!encoder.matches(
            Objects.toString(c.recovery, ""),
            rows.isEmpty() ? dummy : (String) rows.get(0).get("recovery_hash"))
        || rows.isEmpty())
      throw new ResponseStatusException(UNAUTHORIZED, "Check your username and recovery key.");
    var id = (String) rows.get(0).get("id");
    var next = uuid();
    db.update(
        "update members set password_hash=?,recovery_hash=? where id=?",
        encoder.encode(c.password),
        encoder.encode(next),
        id);
    db.update("delete from tickets where member_id=?", id);
    security.issue(id, res);
    return Map.of("recovery", next);
  }

  record Identity(@NotBlank String credential, boolean adult) {}

  @PostMapping("/auth/google")
  void google(@Valid @RequestBody Identity input, HttpServletRequest req, HttpServletResponse res) {
    throttle(req);
    if (clientId.isBlank() || !input.adult) throw new ResponseStatusException(FORBIDDEN);
    try {
      var j = google.decode(input.credential);
      if (!j.getAudience().contains(clientId)
          || !"https://accounts.google.com".equals(j.getClaimAsString("iss"))
          || !Boolean.TRUE.equals(j.getClaimAsBoolean("email_verified"))
          || j.getSubject() == null
          || j.getExpiresAt() == null) throw new ResponseStatusException(UNAUTHORIZED);
      var ids =
          db.queryForList("select id from members where google_id=?", String.class, j.getSubject());
      String id = ids.isEmpty() ? uuid() : ids.get(0);
      if (ids.isEmpty())
        db.update(
            "insert into members(id,handle,google_id,joined) values(?,?,?,?)",
            id,
            "g-" + id,
            j.getSubject(),
            System.currentTimeMillis());
      security.issue(id, res);
    } catch (JwtException ex) {
      throw new ResponseStatusException(UNAUTHORIZED, "Google sign-in failed.");
    }
  }

  @PostMapping("/logout")
  void logout(Authentication a, HttpServletResponse res) {
    db.update("delete from tickets where id=?", a.getDetails());
    security.cookie(res, "", 0);
  }

  @Transactional
  @PostMapping("/delete")
  void delete(Authentication a, HttpServletResponse res) {
    db.update("delete from members where id=?", a.getName());
    security.cookie(res, "", 0);
  }
}
