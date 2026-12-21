package dev.pranjul;

import org.junit.jupiter.api.*;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.server.ResponseStatusException;
import java.util.*;
import java.security.Principal;
import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest(properties={"spring.datasource.url=jdbc:h2:mem:verification;MODE=PostgreSQL","RENDER=false","DATABASE_URL="})
class FlingTest {
    @Autowired Dating dates;
    @Autowired JdbcTemplate db;
    @Autowired Calls calls;
    Principal add(String name){
        String id=Accounts.uuid();
        db.update("insert into members(id,handle,joined) values(?,?,?)",id,name,0);
        Principal p=()->id;
        dates.edit(new Dating.Profile(name,26,"Delhi","Woman","Everyone","Coffee","Engineer",List.of("Coffee"),true),p);
        return p;
    }
    Principal a,b,c;
    UUID id(Principal p){return UUID.fromString(p.getName());}
    @BeforeEach void setup(){
        db.update("delete from members");
        a=add("Alice");b=add("Bob");c=add("Charlie");
    }
    void match(){
        assertFalse(dates.decide(id(b),a,new Dating.Decision("like",null)).get("matched"));
        assertTrue(dates.decide(id(a),b,new Dating.Decision("like",null)).get("matched"));
    }
    @Test void discoveryAndPrivacy(){
        assertEquals(2,dates.discover(a,18,35,"Delhi","Coffee").size());
        assertTrue(dates.discover(a,30,35,"","").isEmpty());
        dates.edit(new Dating.Profile("Charlie",28,"Pune","Man","Everyone","Books","",List.of("Books"),false),c);
        assertEquals(1,dates.discover(a,18,99,"","").size());
        dates.decide(id(b),a,new Dating.Decision("pass",null));
        assertTrue(dates.discover(a,18,99,"","").isEmpty());
        dates.reset(a);
        assertEquals(1,dates.discover(a,18,99,"","").size());
    }
    @Test void mutualLikeRequiredForChatAndSignaling(){
        match();
        assertThrows(ResponseStatusException.class,()->dates.message(id(b),c,new Dating.Text("Hello")));
        var call=new Calls.Outgoing("ring",UUID.randomUUID(),"");
        assertThrows(ResponseStatusException.class,()->calls.send(c,id(a),call));
        calls.send(a,id(b),call);
        assertTrue(calls.take(c).isEmpty());
        assertEquals(1,calls.take(b).size());
        assertTrue(calls.take(b).isEmpty());
    }
    @Test void readAndUnmatch(){
        match();
        dates.message(id(a),b,new Dating.Text("Tea?"));
        assertEquals(1,dates.matches(a).get(0).unread());
        dates.mark(id(b),a,Long.MAX_VALUE);
        assertTrue(dates.messages(id(a),b,Long.MAX_VALUE).get(0).seen());
        dates.decide(id(a),b,new Dating.Decision("unmatch",null));
        assertTrue(dates.matches(a).isEmpty());
        assertThrows(ResponseStatusException.class,()->dates.messages(id(a),b,Long.MAX_VALUE));
        assertEquals(0,db.queryForObject("select count(*) from chats",Integer.class));
    }
    @Test void reportRemovesAccess(){
        match();
        dates.decide(id(b),a,new Dating.Decision("report","Spam"));
        assertFalse(dates.available(b.getName(),a.getName()));
        assertTrue(dates.matches(b).isEmpty());
        assertEquals(1,db.queryForObject("select count(*) from reports",Integer.class));
    }
}
