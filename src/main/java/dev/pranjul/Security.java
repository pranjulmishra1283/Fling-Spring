package dev.pranjul;

import com.nimbusds.jose.jwk.source.ImmutableSecret;
import jakarta.servlet.*;
import jakarta.servlet.http.*;
import java.io.IOException;
import java.security.SecureRandom;
import java.time.*;
import java.util.*;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.*;
import org.springframework.http.ResponseCookie;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.*;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.access.intercept.AuthorizationFilter;
import org.springframework.web.filter.OncePerRequestFilter;

@Configuration
class Security {
  private final JdbcTemplate db;
  private final JwtEncoder signer;
  private final JwtDecoder verifier;
  private final boolean secure;
  private static final String COOKIE = "fling_access";

  Security(JdbcTemplate db, @Value("${RENDER:false}") boolean secure) {
    this.db = db;
    this.secure = secure;
    var key = new SecretKeySpec(new SecureRandom().generateSeed(32), "HmacSHA256");
    signer = new NimbusJwtEncoder(new ImmutableSecret<>(key));
    verifier = NimbusJwtDecoder.withSecretKey(key).build();
  }

  @Bean
  BCryptPasswordEncoder passwords() {
    return new BCryptPasswordEncoder(11);
  }

  @Bean
  SecurityFilterChain filter(HttpSecurity http, @Value("${FLING_READ_ONLY:false}") boolean paused)
      throws Exception {
    return http.sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
        .headers(
            h ->
                h.contentSecurityPolicy(
                    c ->
                        c.policyDirectives(
                            "default-src 'self'; img-src 'self' blob: data:"
                                + " https://accounts.google.com; script-src 'self'"
                                + " https://accounts.google.com; style-src 'self' 'unsafe-inline'"
                                + " https://accounts.google.com; connect-src 'self'"
                                + " https://accounts.google.com; frame-src"
                                + " https://accounts.google.com; object-src 'none'; frame-ancestors"
                                + " 'none'; base-uri 'self'")))
        .logout(l -> l.disable())
        .requestCache(c -> c.disable())
        .authorizeHttpRequests(
            a ->
                a.requestMatchers(
                        "/api/bootstrap",
                        "/api/auth/**",
                        "/",
                        "/index.html",
                        "/assets/**",
                        "/error")
                    .permitAll()
                    .anyRequest()
                    .authenticated())
        .exceptionHandling(c -> c.authenticationEntryPoint((req, res, e) -> res.setStatus(401)))
        // Authenticate each request after session management so the CSRF token survives API calls.
        .addFilterBefore(
            new OncePerRequestFilter() {
              @Override
              protected void doFilterInternal(
                  HttpServletRequest req, HttpServletResponse res, FilterChain chain)
                  throws ServletException, IOException {
                if (paused && !Set.of("GET", "HEAD", "OPTIONS").contains(req.getMethod())) {
                  res.setStatus(503);
                  res.setHeader("Retry-After", "120");
                  res.setContentType("application/json");
                  res.getWriter()
                      .write(
                          "{\"message\":\"Database maintenance in progress. Please try again in a"
                              + " few minutes.\"}");
                  return;
                }
                if (!req.getServletPath().startsWith("/assets/") && req.getCookies() != null)
                  for (Cookie c : req.getCookies())
                    if (COOKIE.equals(c.getName())) {
                      try {
                        Jwt j = verifier.decode(c.getValue());
                        if (valid(j.getSubject(), j.getId())) {
                          var user =
                              UsernamePasswordAuthenticationToken.authenticated(
                                  j.getSubject(), null, List.of());
                          user.setDetails(j.getId());
                          SecurityContextHolder.getContext().setAuthentication(user);
                        }
                      } catch (JwtException ignored) {
                      }
                      break;
                    }
                chain.doFilter(req, res);
              }
            },
            AuthorizationFilter.class)
        .build();
  }

  boolean valid(String id, String ticket) {
    return db.queryForObject(
            "select count(*) from tickets where member_id=? and id=? and expiry>?",
            Integer.class,
            id,
            ticket,
            System.currentTimeMillis())
        == 1;
  }

  void issue(String id, HttpServletResponse res) {
    var now = Instant.now();
    var end = now.plus(Duration.ofHours(24));
    var ticket = UUID.randomUUID().toString();
    var claims = JwtClaimsSet.builder().subject(id).id(ticket).issuedAt(now).expiresAt(end).build();
    var encoded =
        signer.encode(
            JwtEncoderParameters.from(JwsHeader.with(MacAlgorithm.HS256).build(), claims));
    db.update("insert into tickets values(?,?,?)", ticket, id, end.toEpochMilli());
    cookie(res, encoded.getTokenValue(), 86400);
  }

  void cookie(HttpServletResponse res, String value, int age) {
    res.addHeader(
        "Set-Cookie",
        ResponseCookie.from(COOKIE, value)
            .httpOnly(true)
            .secure(secure)
            .sameSite("Strict")
            .path("/")
            .maxAge(age)
            .build()
            .toString());
  }
}
