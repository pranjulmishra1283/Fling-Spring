package dev.pranjul;

import org.springframework.context.annotation.Configuration;
import org.springframework.messaging.*;
import org.springframework.messaging.simp.config.*;
import org.springframework.messaging.simp.stomp.*;
import org.springframework.messaging.support.*;
import org.springframework.security.core.Authentication;
import org.springframework.web.socket.config.annotation.*;

@Configuration
@EnableWebSocketMessageBroker
class Events implements WebSocketMessageBrokerConfigurer {
  private final Security auth;

  Events(Security auth) {
    this.auth = auth;
  }

  @Override
  public void registerStompEndpoints(StompEndpointRegistry registry) {
    registry.addEndpoint("/events");
  }

  @Override
  public void configureMessageBroker(MessageBrokerRegistry registry) {
    registry.enableSimpleBroker("/queue");
    registry.setPreservePublishOrder(true);
  }

  @Override
  public void configureClientInboundChannel(ChannelRegistration registration) {
    registration.interceptors(
        new ChannelInterceptor() {
          @Override
          public Message<?> preSend(Message<?> msg, MessageChannel channel) {
            var a = MessageHeaderAccessor.getAccessor(msg, StompHeaderAccessor.class);
            if (a == null || a.getCommand() == null) return msg;
            return switch (a.getCommand()) {
              case CONNECT, STOMP ->
                  a.getUser() instanceof Authentication user
                          && auth.valid(user.getName(), (String) user.getDetails())
                      ? msg
                      : null;
              case SUBSCRIBE ->
                  "/user/queue/updates".equals(a.getDestination())
                          && a.getUser() instanceof Authentication user
                          && auth.valid(user.getName(), (String) user.getDetails())
                          && a.getFirstNativeHeader("selector") == null
                      ? msg
                      : null;
              case UNSUBSCRIBE, DISCONNECT -> msg;
              default -> null;
            };
          }
        });
  }
}
