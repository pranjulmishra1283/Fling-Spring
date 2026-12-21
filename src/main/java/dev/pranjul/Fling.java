package dev.pranjul;

import java.util.*;
import java.time.Instant;
import jakarta.servlet.http.HttpSession;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.scheduling.annotation.*;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import static org.springframework.http.HttpStatus.*;

@SpringBootApplication
@EnableScheduling
@RestController
@RequestMapping("/api")
public class Fling {
    public static void main(String[] args) { SpringApplication.run(Fling.class,args); }

    record Profile(String name, int age, String city, String bio, List<String> tags) {}
    static final List<Profile> people = List.of(
        new Profile("Mira",27,"Delhi","I know a quiet bookshop above a very loud café.",List.of("Books","Coffee","Music")),
        new Profile("Kabir",29,"Bengaluru","Looking for a doubles partner and a post-game dosa.",List.of("Sport","Food","Travel")),
        new Profile("Tara",26,"Pune","I collect concert stubs and make playlists for train rides.",List.of("Music","Travel","Art")),
        new Profile("Neil",28,"Mumbai","Sunday runs, filter coffee and very ambitious pasta.",List.of("Coffee","Food","Sport")),
        new Profile("Ira",30,"Noida","Sketching old buildings, one weekend at a time.",List.of("Art","Books","Travel")),
        new Profile("Sam",25,"Hyderabad","Show me your favourite live music venue.",List.of("Food","Music","Coffee")));
    record Choice(int id, boolean like) {}
    @GetMapping("/profiles") List<Profile> profiles(){ return people; }
    @PostMapping("/deck")
    Map<String,Object> deck(HttpSession session,@RequestBody Choice c){
        synchronized(session){
            @SuppressWarnings("unchecked")
            var history=(List<Choice>)session.getAttribute("choices");
            if(history==null){history=new ArrayList<>();session.setAttribute("choices",history);}
            if(c.id==-2 && !history.isEmpty()) history.remove(history.size()-1);
            else if(c.id>=0 && c.id<people.size() && history.stream().noneMatch(x->x.id==c.id)) history.add(c);
            return Map.of("history",List.copyOf(history),"matches",history.stream()
                .filter(x->x.like && x.id%2==0).map(Choice::id).toList());
        }
    }

    record Event(String type,String data){}
    record Intro(String name, int age, String bio) {}
    static class Room {
        Intro first, second;
        final String host;
        String guest;
        boolean hostLikes,guestLikes;
        Instant touched=Instant.now();
        final List<Event> toHost=new ArrayList<>(),toGuest=new ArrayList<>();
        Room(String host){this.host=host;}
    }
    private final Map<UUID,Room> rooms=new HashMap<>();
    @Scheduled(fixedDelay=60000)
    synchronized void expire(){rooms.values().removeIf(r->r.touched.isBefore(Instant.now().minusSeconds(1800)));}
    @PostMapping("/rooms")
    synchronized UUID create(HttpSession s){
        if(rooms.size()>=300)throw new ResponseStatusException(TOO_MANY_REQUESTS);
        UUID id=UUID.randomUUID();
        rooms.put(id,new Room(s.getId()));
        return id;
    }
    @PostMapping("/rooms/{id}/profile")
    synchronized void introduce(@PathVariable UUID id,@RequestBody Intro intro,HttpSession s){
        Room r=rooms.get(id);
        if(r==null) throw new ResponseStatusException(NOT_FOUND);
        if(intro.age<18 || intro.age>110 || intro.name==null || intro.name.isBlank()
            || intro.name.length()>30 || intro.bio==null || intro.bio.isBlank() || intro.bio.length()>160)
            throw new ResponseStatusException(BAD_REQUEST);
        if(r.hostLikes || r.guestLikes)throw new ResponseStatusException(CONFLICT);
        if(s.getId().equals(r.host))r.first=intro;
        else if(s.getId().equals(r.guest))r.second=intro;
        else throw new ResponseStatusException(FORBIDDEN);
    }
    @PostMapping("/rooms/{id}")
    synchronized Map<String,Object> act(@PathVariable UUID id,@RequestBody Event e,HttpSession s){
        Room r=rooms.get(id);
        if(r==null)throw new ResponseStatusException(NOT_FOUND);
        boolean host=s.getId().equals(r.host);
        if(!host && r.guest==null && "join".equals(e.type))r.guest=s.getId();
        if(!host && !s.getId().equals(r.guest))throw new ResponseStatusException(FORBIDDEN);
        var inbox=host?r.toHost:r.toGuest;
        var outbox=host?r.toGuest:r.toHost;
        switch(Objects.toString(e.type,"")){
            case "leave" -> rooms.remove(id);
            case "like" -> {
                if(r.first==null || r.second==null)throw new ResponseStatusException(CONFLICT);
                if(host)r.hostLikes=true;else r.guestLikes=true;
            }
            case "join","poll" -> {}
            case "ready","offer","answer","ice","hangup","chat" -> {
                if(!r.hostLikes || !r.guestLikes)throw new ResponseStatusException(FORBIDDEN);
                if(e.data==null || e.data.length()>("chat".equals(e.type)?500:24000))
                    throw new ResponseStatusException(BAD_REQUEST);
                if(outbox.size()>=80)throw new ResponseStatusException(TOO_MANY_REQUESTS);
                outbox.add(e);
            }
            default -> throw new ResponseStatusException(BAD_REQUEST);
        }
        r.touched=Instant.now();
        boolean poll="poll".equals(e.type);
        var result=new HashMap<String,Object>();
        result.put("other", host?r.second:r.first);
        result.put("introduced", (host?r.first:r.second)!=null);
        result.putAll(Map.<String,Object>of("host",host,"joined",r.guest!=null,"liked",host?r.hostLikes:r.guestLikes,
            "matched",r.hostLikes && r.guestLikes,"events",poll?List.copyOf(inbox):List.of()));
        if(poll)inbox.clear();
        return result;
    }
}
