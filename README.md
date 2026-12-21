# Fling

[Open the dating demo](https://fling-pranjul.onrender.com) · Java 21 · Spring Boot · React · TypeScript · PostgreSQL · WebRTC

Fling is a standalone dating app for adults. Members choose who can discover them. Two likes open a private conversation where either person can suggest a voice date. Sharing a screen is a separate choice during a connected call.

The portraits on the welcome page are fictional examples. Discovery shows registered members only. Use test details and sample images for this portfolio demo. Treat all demo data as temporary.

## Try it with two accounts

1. Open Fling in a normal window and a private window, or use two devices with headphones. Create a different username in each and save each recovery key privately.
2. Complete both profiles. Choose **Everyone** under **Show me**, pick an interest and enable **Show me in Discover**. Set a distinctive test city on both profiles to find each other with **Filters**.
3. Refresh **Discover** in the first window. Tap **Like** on each other's cards. Only the second like creates the match.
4. Open **Matches** in the first window and select the other profile. Type and send a message. Watch the typing indicator and read receipt.
5. Tap the phone, confirm and allow microphone access. The other person can decline or accept. After **Voice connected**, choose **Share screen** in a supported desktop browser and select a single test tab. **Stop sharing** keeps the audio call going.
6. End the call. Open the shield in chat and select **Unmatch**. The conversation disappears for both people. Remove test accounts from **Profile** when done.

## Architecture

| Area | Implementation |
| --- | --- |
| Client | React, TypeScript, Vite and Tailwind CSS. Spring serves the production build and API on the same origin. |
| Sign-in | Spring Security, BCrypt, CSRF protection and HTTP-only JWT cookies with revocable database tickets. Password recovery rotates the key and revokes existing tickets. |
| Discovery | Mutual preferences, age, city and interests. Visibility is opt-in. Passing is reversible. Blocking, reporting and unmatching remove contact. |
| Data | Spring JDBC and PostgreSQL with transactional row locking for competing likes and messages. One resized, re-encoded photo per member with access checks. |
| Live updates | Authenticated STOMP over WebSocket delivers update notifications. Clients fetch chat and signaling data through authorized endpoints, with a polling fallback. |
| Calls | Peer-to-peer WebRTC. Audio, mute, separate screen consent, local preview and call teardown. The server checks the match when sending and fetching signals. |

## Run locally

Use Docker with the bundled local H2 database, then open [localhost](http://localhost:8080).

```sh
docker build -t fling .
docker run --rm -p 127.0.0.1:8080:8080 fling
```

The local database lives inside this disposable container. To use PostgreSQL, export a private PostgreSQL connection URL as `DATABASE_URL` and add `-e DATABASE_URL` to the run command. TLS is required by default. Use `sslmode=disable` only for a local test server without TLS.

To run without Docker, use Java 21, Maven 3.9 and Node.js 24.

```sh
(cd web && npm ci && npm run build)
mvn clean verify
java -jar target/fling-1.0.0.jar --spring.web.resources.static-locations="file:$PWD/web/dist/,classpath:/static/"
```

The Maven suite covers authentication, CSRF, profile visibility, mutual likes, delivery permissions, receipts, blocking and unmatching. The frontend build type-checks the React app.

## Deploy and operate

Deploy the Dockerfile as a single web service. Set `DATABASE_URL` as a private environment variable. Use a direct Neon Postgres connection for the schema setup or a same-region internal URL on Render. The application uses a four-connection pool that releases idle connections. The app initializes the schema on startup and refuses to start on Render without the database variable. Keep credentials out of source control. Optional Google sign-in requires a Google web client with the deployed origin and `GOOGLE_CLIENT_ID`. Username sign-in and key recovery work independently.

This is a portfolio demo. Age is self-declared. Reports are recorded without a live moderation team. Chat is stored on the server and is not end-to-end encrypted. Only share a window you intend the other person to see. Direct calls can expose network addresses. HTTPS is required outside localhost. Google STUN helps establish calls. Restrictive networks may need a TURN relay, which is not configured here.

A restart ends calls and requires members to sign in again. Accounts, photos and chats remain in the configured database while it is available. Before public use, provide durable storage and backups, a moderation process, a TURN service and shared signaling for multiple instances.


### Moving an existing Fling database

1. Create an empty PostgreSQL database and test the migration on a separate instance. Use a direct endpoint for the migration. Store both URLs in the hosting provider's secret settings.
2. Deploy the current release on the original database with `FLING_READ_ONLY=true`. Wait for the maintenance page and let in-flight writes finish.
3. Keep the source URL as `FLING_IMPORT_URL`, set `DATABASE_URL` to the destination and turn off `FLING_READ_ONLY` in the same deployment. Startup reads a consistent snapshot and compares every copied row, including photo bytes, before committing. The migration skips session tickets and advances the message ID sequence.
4. Check the import completion log and verify the app against the destination. Remove `FLING_IMPORT_URL` from the service. A completion marker prevents accidental reimport on restart. If import fails before the switch, restore the original settings. After new writes reach the destination, reconcile changes before any rollback.

For the integration test, set `FLING_TEST_POSTGRES` to the URL of a local disposable PostgreSQL database and run `mvn verify`. The test creates and removes its own randomly named schemas. It checks rollback, repeated imports, Unicode messages, photos and protection against merging into a populated destination.
