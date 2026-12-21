# Fling · A dating App

[Open Fling · Live dating demo](https://fling-pranjul.onrender.com) · Java 21 · Spring Boot · WebRTC · Docker

A standalone Java 21 implementation inspired by the discovery flow of [the earlier Fling fork](https://github.com/pranjulmishra1283/Fling). All discovery profiles are fictional. Live calls require another person.

## Try a virtual date

1. Open **Share a dating invite**, create a dating profile and send the link privately to a trusted adult. Use two different browsers or devices. Tabs in the same browser profile share a session.
2. The guest selects **Accept introduction** and creates a profile. Each person selects **Like**. Only then does the server allow messages and call signaling.
3. Select **Join audio** on both devices, allow microphone access and use headphones. After connection, select **Share screen** in a desktop browser and choose a single tab or window. Use **Stop sharing** to keep talking without video.
4. **End call** stops media. **Unmatch** ends the room for both participants.

## How it works

Spring Boot serves the frontend and REST endpoints on one origin. Discovery choices live in the HTTP session. A randomly generated invite travels in the URL fragment. The first separate session to accept the invitation claims the guest role. There is no identity verification. Never post invitation links publicly.

The server checks both session IDs and mutual consent before queuing messages or WebRTC signals. Browsers poll for signaling and chat. Audio and shared video travel directly between peers. Chat is visible to the server. Direct connections may reveal network addresses. Google STUN helps with address discovery. There is no TURN relay, so calls can fail on restrictive networks.

This is a single-instance demo with in-memory rooms and no durable history. Rooms expire after 30 minutes without activity or on restart. Refreshing interrupts a call. The demo has no moderation or account system. Use sample data only.

## Run and test

Use Java 21 with Maven 3.9. Run `mvn verify` and `mvn spring-boot:run`, then open http://localhost:8080. Remote microphone and screen capture require HTTPS.

For Docker, run `docker build -t fling .` and `docker run --rm -p 8080:8080 fling`.
