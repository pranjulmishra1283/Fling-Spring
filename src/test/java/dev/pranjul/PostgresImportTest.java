package dev.pranjul;

import static org.junit.jupiter.api.Assertions.*;

import java.sql.SQLException;
import java.util.UUID;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator;

class PostgresImportTest {
  @Test
  void neonUsesVerifiedTlsWithoutEmbeddingCredentials() {
    try (var pool =
        Fling.postgres(
            "postgresql://test:test%2Bsecret@demo.ap-southeast-1.aws.neon.tech/fling?sslmode=require")) {
      assertFalse(pool.getJdbcUrl().contains("secret"));
      assertTrue(pool.getJdbcUrl().contains("sslmode=verify-full"));
      assertEquals("test+secret", pool.getPassword());
    }
    var e =
        assertThrows(
            IllegalArgumentException.class,
            () -> Fling.postgres("postgresql://test:private secret@invalid/"));
    assertFalse(e.getMessage().contains("secret"));
  }

  @Test
  @EnabledIfEnvironmentVariable(named = "FLING_TEST_POSTGRES", matches = ".+")
  void rollbackPreservationAndRepeatability() throws Exception {
    String url = System.getenv("FLING_TEST_POSTGRES");
    String suffix = UUID.randomUUID().toString().replace("-", "");
    String a = "source_" + suffix, b = "target_" + suffix;
    try (var admin = Fling.postgres(url);
        var from = Fling.postgres(url);
        var to = Fling.postgres(url)) {
      var db = new JdbcTemplate(admin);
      db.execute("create schema " + a);
      db.execute("create schema " + b);
      try {
        from.setSchema(a);
        to.setSchema(b);
        var schema = new ResourceDatabasePopulator(new ClassPathResource("schema.sql"));
        schema.execute(from);
        schema.execute(to);
        var old = new JdbcTemplate(from);
        var next = new JdbcTemplate(to);
        old.execute(
            "insert into members(id,handle,joined,photo) values"
                + " ('1','alex',1,decode('0001ff','hex')),('2','ria',2,null)");
        old.execute("insert into decisions values ('1','2','like',1),('2','1','like',2)");
        old.execute("insert into tickets values ('test','1',500)");
        old.execute(
            "insert into chats(seq,sender,recipient,body,sent) values (24,'1','2','Hello"
                + " नमस्ते',3)");
        old.execute("insert into reports values ('1','2','Spam',10)");
        next.execute(
            "alter table reports add constraint simulate_failure check(category <> 'Spam')");
        assertThrows(SQLException.class, () -> PostgresImport.transfer(from, to));
        assertEquals(0, next.queryForObject("select count(*) from members", Integer.class));
        assertEquals(2, old.queryForObject("select count(*) from members", Integer.class));
        next.execute("alter table reports drop constraint simulate_failure");
        PostgresImport.transfer(from, to);
        PostgresImport.transfer(from, to);
        assertEquals(1, next.queryForObject("select count(*) from chats", Integer.class));
        assertEquals("Hello नमस्ते", next.queryForObject("select body from chats", String.class));
        assertEquals(
            "0001ff",
            next.queryForObject(
                "select encode(photo,'hex') from members where id='1'", String.class));
        assertEquals(0, next.queryForObject("select count(*) from tickets", Integer.class));
        assertEquals(
            25,
            next.queryForObject(
                "insert into chats(sender,recipient,body,sent) values('2','1','Welcome',4)"
                    + " returning seq",
                Long.class));
        assertThrows(SQLException.class, () -> PostgresImport.transfer(to, from));
      } finally {
        db.execute("drop schema " + a + " cascade");
        db.execute("drop schema " + b + " cascade");
      }
    }
  }
}
