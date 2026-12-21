package dev.pranjul;

import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.web.server.ResponseStatusException;
import static org.junit.jupiter.api.Assertions.*;

class FlingTest {
    @Test void privateRoomRequiresTwoLikes(){
        var api=new Fling();
        var a=new MockHttpSession();
        var b=new MockHttpSession();
        var id=api.create(a);
        var join=new Fling.Event("join","");
        var like=new Fling.Event("like","");
        var offer=new Fling.Event("offer","sdp");
        var poll=new Fling.Event("poll","");
        api.act(id,join,b);
        assertThrows(ResponseStatusException.class,()->api.act(id,join,new MockHttpSession()));
        assertThrows(ResponseStatusException.class,()->api.act(id,like,a));
        assertThrows(ResponseStatusException.class,()->api.introduce(id,new Fling.Intro("Test",17,"Coffee"),a));
        api.introduce(id,new Fling.Intro("A",26,"Books"),a);
        api.introduce(id,new Fling.Intro("B",27,"Coffee"),b);
        api.act(id,like,a);
        assertThrows(ResponseStatusException.class,()->api.act(id,offer,a));
        api.act(id,like,b);
        api.act(id,offer,a);
        assertEquals(java.util.List.of(offer),api.act(id,poll,b).get("events"));
        assertEquals(java.util.List.of(),api.act(id,poll,b).get("events"));
        api.act(id,new Fling.Event("leave",""),b);
        assertThrows(ResponseStatusException.class,()->api.act(id,poll,a));
    }
    @Test void duplicateVotesAndUndo(){
        var api=new Fling();
        var a=new MockHttpSession();
        var vote=new Fling.Choice(0,true);
        api.deck(a,vote);
        assertEquals(java.util.List.of(0),api.deck(a,vote).get("matches"));
        assertEquals(java.util.List.of(),api.deck(a,new Fling.Choice(-2,false)).get("matches"));
    }
}
