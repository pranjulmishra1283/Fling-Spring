package dev.pranjul;

import static org.springframework.http.HttpStatus.*;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.security.Principal;
import java.util.*;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/signals")
class Calls {
  record Outgoing(
      @NotBlank
          @Pattern(regexp = "typing|ring|accept|decline|offer|answer|ice|hangup|share|stopshare")
          String type,
      @NotNull UUID call,
      @NotNull @Size(max = 24000) String data) {}

  record Signal(String from, String type, UUID call, String data, long sent) {}

  private final Map<String, List<Signal>> mail = new HashMap<>();
  private final Dating dating;

  Calls(Dating dating) {
    this.dating = dating;
  }

  @Scheduled(fixedDelay = 30000)
  synchronized void sweep() {
    mail.values().forEach(q -> q.removeIf(item -> item.sent < System.currentTimeMillis() - 45000));
    mail.values().removeIf(List::isEmpty);
  }

  @PostMapping("/{id}")
  synchronized void send(Principal user, @PathVariable UUID id, @Valid @RequestBody Outgoing out) {
    var target = id.toString();
    dating.requirePair(user.getName(), target);
    var q = mail.computeIfAbsent(target, k -> new ArrayList<>());
    if (q.size() >= 100) throw new ResponseStatusException(TOO_MANY_REQUESTS);
    q.add(new Signal(user.getName(), out.type, out.call, out.data, System.currentTimeMillis()));
    dating.notifyUser(target, "signals");
  }

  @PostMapping
  synchronized List<Signal> take(Principal user) {
    var q = mail.remove(user.getName());
    if (q == null) return List.of();
    var checked = new HashMap<String, Boolean>();
    return q.stream()
        .filter(
            s ->
                s.sent > System.currentTimeMillis() - 45000
                    && checked.computeIfAbsent(s.from, k -> dating.paired(user.getName(), k)))
        .toList();
  }
}
