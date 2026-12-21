package dev.pranjul;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.security.Principal;
import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.web.server.ResponseStatusException;

@SpringBootTest(
    properties = {
      "spring.datasource.url=jdbc:h2:mem:verification;MODE=PostgreSQL",
      "RENDER=false",
      "DATABASE_URL=",
      "FLING_IMPORT_URL=",
      "FLING_READ_ONLY=false"
    })
@AutoConfigureMockMvc
class FlingTest {
  @Autowired MockMvc mvc;
  @Autowired ObjectMapper json;

  @Test
  void loginPreservesCsrfAcrossRequestsAndLogoutRevokesAccess() throws Exception {
    var session = new MockHttpSession();
    var initial =
        mvc.perform(get("/api/bootstrap").session(session))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse();
    var token = json.readTree(initial.getContentAsString()).get("csrf").asText();
    var signup =
        mvc.perform(
                post("/api/auth/signup")
                    .session(session)
                    .header("X-CSRF-TOKEN", token)
                    .contentType("application/json")
                    .content(
                        """
                        {"handle":"test_member","password":"local-test-passphrase","adult":true}
                        """))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse();
    var cookie = signup.getCookie("fling_access");
    assertNotNull(cookie);
    assertTrue(cookie.isHttpOnly());
    mvc.perform(get("/api/me").session(session).cookie(cookie)).andExpect(status().isOk());
    mvc.perform(post("/api/signals").session(session).cookie(cookie))
        .andExpect(status().isForbidden());
    mvc.perform(post("/api/signals").session(session).cookie(cookie).header("X-CSRF-TOKEN", token))
        .andExpect(status().isOk());
    mvc.perform(post("/api/logout").session(session).cookie(cookie).header("X-CSRF-TOKEN", token))
        .andExpect(status().isOk());
    mvc.perform(get("/api/me").session(session).cookie(cookie))
        .andExpect(status().isUnauthorized());
  }

  @Autowired Dating dates;
  @Autowired JdbcTemplate db;
  @Autowired Calls calls;

  Principal add(String name) {
    String id = Accounts.uuid();
    db.update("insert into members(id,handle,joined) values(?,?,?)", id, name, 0);
    Principal p = () -> id;
    dates.edit(
        new Dating.Profile(
            name, 26, "Delhi", "Woman", "Everyone", "Coffee", "Engineer", List.of("Coffee"), true),
        p);
    return p;
  }

  Principal a, b, c;

  UUID id(Principal p) {
    return UUID.fromString(p.getName());
  }

  @BeforeEach
  void setup() {
    db.update("delete from members");
    a = add("Alice");
    b = add("Bob");
    c = add("Charlie");
  }

  void match() {
    assertFalse(dates.decide(id(b), a, new Dating.Decision("like", null)).get("matched"));
    assertTrue(dates.decide(id(a), b, new Dating.Decision("like", null)).get("matched"));
  }

  @Test
  void discoveryAndPrivacy() {
    assertEquals(2, dates.discover(a, 18, 35, "Delhi", "Coffee").size());
    assertTrue(dates.discover(a, 30, 35, "", "").isEmpty());
    dates.edit(
        new Dating.Profile(
            "Charlie", 28, "Pune", "Man", "Everyone", "Books", "", List.of("Books"), false),
        c);
    assertEquals(1, dates.discover(a, 18, 99, "", "").size());
    dates.decide(id(b), a, new Dating.Decision("pass", null));
    assertTrue(dates.discover(a, 18, 99, "", "").isEmpty());
    dates.reset(a);
    assertEquals(1, dates.discover(a, 18, 99, "", "").size());
  }

  @Test
  void mutualLikeRequiredForChatAndSignaling() {
    match();
    assertThrows(
        ResponseStatusException.class, () -> dates.message(id(b), c, new Dating.Text("Hello")));
    var call = new Calls.Outgoing("ring", UUID.randomUUID(), "");
    assertThrows(ResponseStatusException.class, () -> calls.send(c, id(a), call));
    calls.send(a, id(b), call);
    assertTrue(calls.take(c).isEmpty());
    assertEquals(1, calls.take(b).size());
    assertTrue(calls.take(b).isEmpty());
  }

  @Test
  void readAndUnmatch() {
    match();
    dates.message(id(a), b, new Dating.Text("Tea?"));
    assertEquals(1, dates.matches(a).get(0).unread());
    dates.mark(id(b), a, Long.MAX_VALUE);
    assertTrue(dates.messages(id(a), b, Long.MAX_VALUE).get(0).seen());
    dates.decide(id(a), b, new Dating.Decision("unmatch", null));
    assertTrue(dates.matches(a).isEmpty());
    assertThrows(ResponseStatusException.class, () -> dates.messages(id(a), b, Long.MAX_VALUE));
    assertEquals(0, db.queryForObject("select count(*) from chats", Integer.class));
  }

  @Test
  void reportRemovesAccess() {
    match();
    dates.decide(id(b), a, new Dating.Decision("report", "Spam"));
    assertFalse(dates.available(b.getName(), a.getName()));
    assertTrue(dates.matches(b).isEmpty());
    assertEquals(1, db.queryForObject("select count(*) from reports", Integer.class));
  }
}
