package dev.pranjul;

import static org.springframework.http.HttpStatus.*;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.security.Principal;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.*;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api")
class Dating {
  private final JdbcTemplate db;
  private final SimpMessagingTemplate socket;

  Dating(JdbcTemplate db, SimpMessagingTemplate socket) {
    this.db = db;
    this.socket = socket;
  }

  // Socket messages only invalidate cached data. Private content always requires a current ticket.
  void notifyUser(String id, String kind) {
    Runnable send = () -> socket.convertAndSendToUser(id, "/queue/updates", kind);
    if (TransactionSynchronizationManager.isSynchronizationActive()) {
      TransactionSynchronizationManager.registerSynchronization(
          new TransactionSynchronization() {
            @Override
            public void afterCommit() {
              send.run();
            }
          });
    } else send.run();
  }

  record Profile(
      @NotBlank @Size(max = 40) String name,
      @Min(18) @Max(110) int age,
      @NotBlank @Size(max = 55) String city,
      @NotBlank @Pattern(regexp = "Woman|Man|Nonbinary") String gender,
      @NotBlank @Pattern(regexp = "Woman|Man|Nonbinary|Everyone") String seeking,
      @NotBlank @Size(max = 360) String bio,
      @NotNull @Size(max = 60) String occupation,
      @NotEmpty @Size(max = 6)
          List<@NotBlank @Pattern(regexp = "[A-Za-z ]{1,30}") String> interests,
      boolean visible) {}

  @PostMapping("/profile")
  void edit(@Valid @RequestBody Profile p, Principal a) {
    db.update(
        """
        update members set display_name=?,age=?,city=?,gender=?,seeking=?,bio=?,occupation=?,interests=?,visible=?
        where id=?
        """,
        p.name.strip(),
        p.age,
        p.city.strip(),
        p.gender,
        p.seeking,
        p.bio.strip(),
        p.occupation.strip(),
        String.join(",", new LinkedHashSet<>(p.interests)),
        p.visible,
        a.getName());
  }

  record Person(
      String id,
      String name,
      int age,
      String city,
      String gender,
      String bio,
      String occupation,
      List<String> interests,
      String photo,
      int unread) {}

  private static final String FIELDS =
      "p.id,p.display_name,p.age,p.city,p.gender,p.bio,p.occupation,p.interests,p.photo_key";

  private Person person(java.sql.ResultSet r, int index) throws java.sql.SQLException {
    String tags = r.getString("interests");
    return new Person(
        r.getString("id"),
        r.getString("display_name"),
        r.getInt("age"),
        r.getString("city"),
        r.getString("gender"),
        r.getString("bio"),
        r.getString("occupation"),
        tags == null ? List.of() : List.of(tags.split(",")),
        r.getString("photo_key"),
        r.getInt("unread"));
  }

  @GetMapping("/me")
  Map<String, Object> me(Principal user) {
    return db.queryForObject(
        "select "
            + FIELDS
            + ",0 as unread,p.handle,p.visible,p.seeking from members p where p.id=?",
        (r, i) ->
            Map.of(
                "profile",
                person(r, i),
                "handle",
                r.getString("handle").startsWith("g-") ? "Google account" : r.getString("handle"),
                "visible",
                r.getBoolean("visible"),
                "seeking",
                Objects.toString(r.getString("seeking"), "Everyone")),
        user.getName());
  }

  private static final String AVAILABLE =
      """
      from members p join members me on me.id=?
      where me.id<>p.id and me.visible and p.visible
      and (me.seeking='Everyone' or me.seeking=p.gender)
      and (p.seeking='Everyone' or p.seeking=me.gender)
      and not exists(select 1 from decisions d where d.actor=me.id and d.target=p.id)
      and not exists(select 1 from decisions d where d.actor=p.id and d.target=me.id and d.kind in ('block','ended'))
      """;
  private static final String PAIRED =
      """
      from members p
      join decisions mine on mine.target=p.id and mine.actor=? and mine.kind='like'
      join decisions theirs on theirs.actor=p.id and theirs.target=mine.actor and theirs.kind='like'
      """;

  @GetMapping("/discover")
  List<Person> discover(
      Principal user,
      @RequestParam(defaultValue = "18") int min,
      @RequestParam(defaultValue = "110") int max,
      @RequestParam(defaultValue = "") String city,
      @RequestParam(defaultValue = "") String tag) {
    return db.query(
        "select "
            + FIELDS
            + ",0 as unread "
            + AVAILABLE
            + """
            and p.age between ? and ? and lower(p.city) like ? and lower(p.interests) like ?
            order by p.joined desc limit 60
            """,
        this::person,
        user.getName(),
        Math.max(18, min),
        Math.min(110, max),
        "%" + city.strip().toLowerCase(Locale.ROOT) + "%",
        "%" + tag.toLowerCase(Locale.ROOT) + "%");
  }

  @GetMapping("/matches")
  List<Person> matches(Principal user) {
    return db.query(
        "select "
            + FIELDS
            + """
            ,(select count(*) from chats c where c.sender=p.id and c.recipient=mine.actor and c.seen=false) as unread
            """
            + PAIRED
            + " order by unread desc, greatest(mine.decided,theirs.decided) desc",
        this::person,
        user.getName());
  }

  boolean paired(String a, String b) {
    return db.queryForObject("select count(*) " + PAIRED + " where p.id=?", Integer.class, a, b)
        == 1;
  }

  boolean available(String a, String b) {
    return db.queryForObject("select count(*) " + AVAILABLE + " and p.id=?", Integer.class, a, b)
        == 1;
  }

  void requirePair(String a, String b) {
    if (!paired(a, b)) throw new ResponseStatusException(FORBIDDEN, "A mutual match is required.");
  }

  private void lock(String a, String b) {
    if (a.equals(b)
        || db.queryForList(
                    "select id from members where id in (?,?) order by id for update",
                    String.class,
                    a,
                    b)
                .size()
            != 2) throw new ResponseStatusException(NOT_FOUND, "Profile unavailable.");
  }

  @Transactional
  @PostMapping("/reset-passes")
  void reset(Principal user) {
    db.update("delete from decisions where actor=? and kind='pass'", user.getName());
  }

  record Decision(
      @NotBlank @Pattern(regexp = "like|pass|block|report|unmatch") String kind,
      @Size(max = 80) String reason) {}

  @Transactional
  @PostMapping("/people/{id}")
  Map<String, Boolean> decide(
      @PathVariable UUID id, Principal user, @Valid @RequestBody Decision d) {
    String a = user.getName(), b = id.toString();
    lock(a, b);
    boolean match = paired(a, b);
    if (!match && !available(a, b))
      throw new ResponseStatusException(CONFLICT, "This profile is no longer available.");
    if (match && (d.kind.equals("like") || d.kind.equals("pass")))
      throw new ResponseStatusException(CONFLICT);
    if (!match && d.kind.equals("unmatch")) throw new ResponseStatusException(FORBIDDEN);
    String kind = d.kind;
    if (kind.equals("report")) {
      if (d.reason == null || d.reason.isBlank()) throw new ResponseStatusException(BAD_REQUEST);
      db.update("insert into reports values(?,?,?,?)", a, b, d.reason, System.currentTimeMillis());
      kind = "block";
    }
    if (match) {
      db.update(
          "delete from chats where (sender=? and recipient=?) or (sender=? and recipient=?)",
          a,
          b,
          b,
          a);
      db.update("delete from decisions where actor=? and target=?", a, b);
      if (kind.equals("unmatch")) kind = "ended";
    }
    db.update("insert into decisions values(?,?,?,?)", a, b, kind, System.currentTimeMillis());
    boolean now = paired(a, b);
    if (match || now) notifyUser(b, "matches");
    return Map.of("matched", now);
  }

  record Message(long seq, String sender, String body, long sent, boolean seen) {}

  record Text(@NotBlank @Size(max = 1500) String body) {}

  @Transactional
  @PostMapping("/chat/{id}")
  void message(@PathVariable UUID id, Principal user, @Valid @RequestBody Text t) {
    String a = user.getName(), b = id.toString();
    lock(a, b);
    requirePair(a, b);
    if (db.queryForObject(
            "select count(*) from chats where sender=? and sent>?",
            Integer.class,
            a,
            System.currentTimeMillis() - 60000)
        > 75) throw new ResponseStatusException(TOO_MANY_REQUESTS, "Please slow down.");
    db.update(
        "insert into chats(sender,recipient,body,sent) values(?,?,?,?)",
        a,
        b,
        t.body.strip(),
        System.currentTimeMillis());
    notifyUser(b, "messages");
  }

  @GetMapping("/chat/{id}")
  List<Message> messages(
      @PathVariable UUID id,
      Principal user,
      @RequestParam(defaultValue = "9223372036854775807") long before) {
    String a = user.getName(), b = id.toString();
    requirePair(a, b);
    var results =
        db.query(
            """
            select seq,sender,body,sent,seen from chats where ((sender=? and recipient=?) or (sender=? and recipient=?)) and seq<?
            order by seq desc limit 100
            """,
            (r, i) ->
                new Message(
                    r.getLong("seq"),
                    r.getString("sender"),
                    r.getString("body"),
                    r.getLong("sent"),
                    r.getBoolean("seen")),
            a,
            b,
            b,
            a,
            before);
    Collections.reverse(results);
    return results;
  }

  @PostMapping("/read/{id}")
  void mark(@PathVariable UUID id, Principal user, @RequestParam long through) {
    var b = id.toString();
    requirePair(user.getName(), b);
    if (db.update(
            "update chats set seen=true where sender=? and recipient=? and seen=false and seq<=?",
            b,
            user.getName(),
            through)
        > 0) notifyUser(b, "read");
  }
}
