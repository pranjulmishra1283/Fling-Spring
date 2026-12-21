import React, { useState, useEffect, useRef, useCallback } from "react";
import { createRoot } from "react-dom/client";
import { Client } from "@stomp/stompjs";
import {
  Send,
  MessageCircle,
  Phone,
  Shield,
  Compass,
  Heart,
  UserRound,
  ArrowLeft,
  CheckCheck,
  ChevronRight,
  RefreshCw,
} from "lucide-react";
import {
  api,
  boot,
  errorMessage,
  time,
  type Me,
  type Person,
  type Signal,
  type Msg,
  type Bootstrap,
} from "./api";
import { Access, Brand, Recovery } from "./Access";
import { Avatar, Discover, Profile, Safety } from "./Profile";
import { Voice, type VoiceControls } from "./Voice";
import "./style.css";

type Tab = "Discover" | "Matches" | "Profile";
function Chat({
  p,
  me,
  back,
  notice,
  dial,
  typing,
  revision,
  refresh,
}: {
  p: Person;
  me: Me;
  back: () => void;
  notice: (m: string) => void;
  dial: () => void;
  typing: boolean;
  revision: number;
  refresh: () => void;
}) {
  const [messages, set] = useState<Msg[]>([]),
    [menu, toggle] = useState(false),
    [text, write] = useState(""),
    [busy, wait] = useState(false),
    [confirm, ask] = useState(false),
    [more, showMore] = useState(false);
  const log = useRef<HTMLDivElement>(null),
    lastTyping = useRef(0);
  const [newest, bump] = useState(0);
  useEffect(() => {
    let current = true;
    async function load() {
      const data = await api<Msg[]>("chat/" + p.id);
      if (!current) return;
      set((prev) => [
        ...prev.filter((m) => m.seq < (data[0]?.seq || 0)),
        ...data,
      ]);
      if (data.length === 100) showMore(true);
      if (
        document.visibilityState === "visible" &&
        data.some((m) => m.sender === p.id && !m.seen)
      ) {
        await api("read/" + p.id + "?through=" + data[data.length - 1].seq, {});
        refresh();
      }
    }
    load().catch((e) => {
      if (current) notice(errorMessage(e));
    });
    return () => {
      current = false;
    };
  }, [p.id, revision, newest]);
  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [messages.at(-1)?.seq]);
  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim() || busy) return;
    try {
      wait(true);
      await api("chat/" + p.id, { body: text });
      write("");
      bump((n) => n + 1);
    } catch (e) {
      notice(errorMessage(e));
    } finally {
      wait(false);
    }
  }
  async function earlier() {
    const list = await api<Msg[]>(
      "chat/" + p.id + "?before=" + messages[0].seq,
    );
    set((prev) => [
      ...list,
      ...prev.filter((m) => m.seq > (list.at(-1)?.seq || 0)),
    ]);
    showMore(list.length === 100);
  }
  async function act(kind: string, reason?: string) {
    try {
      await api("people/" + p.id, { kind, reason });
      back();
      refresh();
      notice(
        kind === "report"
          ? "Report saved. Profile blocked."
          : kind === "block"
            ? "Profile blocked."
            : "You unmatched.",
      );
    } catch (e) {
      notice(errorMessage(e));
    }
  }
  return (
    <section className="chat box">
      <div className="line chat-head">
        <button className="small" aria-label="Back to matches" onClick={back}>
          <ArrowLeft />
        </button>
        <Avatar p={p} />
        <div className="grow">
          <b>
            {p.name}, {p.age}
          </b>
          <small>{typing ? "Typing…" : p.city}</small>
        </div>
        <button
          className="small accent"
          aria-label="Start voice date"
          onClick={() => ask(true)}
        >
          <Phone />
        </button>
        <button
          className="small"
          aria-label="Safety options"
          onClick={() => toggle(true)}
        >
          <Shield />
        </button>
      </div>
      <div ref={log} className="messages" role="log" aria-label="Conversation">
        {more && (
          <button
            className="link"
            onClick={() => earlier().catch((e) => notice(errorMessage(e)))}
          >
            Earlier messages
          </button>
        )}
        {!messages.length && (
          <div className="empty">
            <Heart fill="currentColor" />
            <h2>
              It’s a <em>match!</em>
            </h2>
            <p>Say hello to {p.name}.</p>
          </div>
        )}
        {messages.map((m) => (
          <div
            className={m.sender === me.profile.id ? "bubble mine" : "bubble"}
            key={m.seq}
          >
            {m.body}
            <div className="timestamp">
              {time(m.sent)}
              {m.sender === me.profile.id &&
                (m.seen ? (
                  <span aria-label="Read">
                    <CheckCheck /> Read
                  </span>
                ) : (
                  "Sent"
                ))}
            </div>
          </div>
        ))}
      </div>
      <form className="line composer" onSubmit={send}>
        <input
          value={text}
          aria-label="Message"
          placeholder="Write a message…"
          maxLength={1500}
          onChange={(e) => {
            write(e.target.value);
            if (Date.now() - lastTyping.current > 1700 && e.target.value) {
              lastTyping.current = Date.now();
              api("signals/" + p.id, {
                type: "typing",
                call: crypto.randomUUID(),
                data: "",
              }).catch(() => {});
            }
          }}
        />
        <button
          className="primary small"
          aria-label="Send"
          disabled={busy || !text.trim()}
        >
          <Send />
        </button>
      </form>
      {menu && <Safety p={p} paired act={act} close={() => toggle(false)} />}
      {confirm && (
        <div className="overlay">
          <div className="box" role="dialog">
            <h2>Call {p.name}?</h2>
            <p>
              Your browser will ask for microphone access. A direct call may
              reveal your network address to your match. You choose separately
              whether to share a screen.
            </p>
            <div className="line">
              <button onClick={() => ask(false)}>Cancel</button>
              <button
                className="primary"
                onClick={() => {
                  ask(false);
                  dial();
                }}
              >
                <Phone />
                Call now
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
function Home({ initial, exit }: { initial: Me; exit: () => void }) {
  const [me, setMe] = useState(initial),
    [tab, select] = useState<Tab>(
      initial.profile.name ? "Discover" : "Profile",
    );
  const [matches, setMatches] = useState<Person[]>([]),
    [open, view] = useState(""),
    [toast, alert] = useState(""),
    [revision, bump] = useState(0),
    [typing, setTyping] = useState(""),
    [version, fresh] = useState(0);
  const voice = useRef<VoiceControls | null>(null),
    timer = useRef<number>(0),
    typeTimer = useRef<number>(0);
  const current = matches.find((m) => m.id === open);
  const notice = useCallback((s: string) => {
    alert(s);
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => alert(""), 3800);
  }, []);
  function navigate(t: Tab, id = "") {
    select(t);
    view(id);
    window.scrollTo(0, 0);
    if (t === "Discover") fresh((n) => n + 1);
  }
  const refresh = useCallback(async () => {
    const list = await api<Person[]>("matches");
    setMatches(list);
    voice.current?.check(list);
    return list;
  }, []);
  useEffect(() => {
    let alive = true,
      connected = false;
    let pending = Promise.resolve();
    function sync(kind = "all") {
      pending = pending
        .then(async () => {
          if (!alive) return;
          if (kind !== "signals") {
            await refresh();
            bump((n) => n + 1);
          }
          if (kind === "signals" || kind === "all") {
            const events = await api<Signal[]>("signals", {});
            if (!events.length) return;
            const people = await refresh();
            for (const signal of events) {
              if (!alive) return;
              const peer = people.find((p) => p.id === signal.from);
              if (!peer) continue;
              if (signal.type === "typing") {
                setTyping(peer.id);
                clearTimeout(typeTimer.current);
                typeTimer.current = window.setTimeout(
                  () => setTyping(""),
                  3200,
                );
              } else await voice.current?.receive(signal, peer);
            }
          }
        })
        .catch(() => {
          if (alive && navigator.onLine === false)
            notice("Offline. Waiting to reconnect…");
        });
    }
    const client = new Client({
      brokerURL:
        (location.protocol === "https:" ? "wss://" : "ws://") +
        location.host +
        "/events",
      reconnectDelay: 5000,
      connectionTimeout: 9000,
    });
    client.onConnect = () => {
      connected = true;
      client.subscribe("/user/queue/updates", (msg) => sync(msg.body));
      sync();
    };
    client.onWebSocketClose = () => {
      connected = false;
    };
    client.activate();
    sync();
    const focus = () => {
      if (!document.hidden) sync();
    };
    document.addEventListener("visibilitychange", focus);
    let last = 0;
    const t = setInterval(() => {
      if (!connected || Date.now() - last > 13000) {
        last = Date.now();
        sync();
      }
    }, 2000);
    return () => {
      alive = false;
      clearInterval(t);
      client.deactivate();
      document.removeEventListener("visibilitychange", focus);
    };
  }, []);
  async function logout(deleting: boolean) {
    try {
      voice.current?.close();
      await api(deleting ? "delete" : "logout", {});
      exit();
    } catch (e) {
      notice(errorMessage(e));
    }
  }
  async function choose(p: Person) {
    await refresh();
    navigate("Matches", p.id);
    notice("You matched with " + p.name + "!");
  }
  const unread = matches.reduce((n, p) => n + p.unread, 0);
  const list = (
    <div className="box matchlist">
      <div className="line spread">
        <h3>Your matches</h3>
        <span className="counter">{matches.length}</span>
      </div>
      {!matches.length ? (
        <div className="empty">
          <MessageCircle />
          <p>When you both like each other, you’ll see your match here.</p>
        </div>
      ) : (
        matches.map((p) => (
          <button
            key={p.id}
            className="item"
            onClick={() => navigate("Matches", p.id)}
          >
            <Avatar p={p} />
            <div className="grow">
              <b>{p.name}</b>
              <small>{p.city}</small>
            </div>
            {p.unread ? (
              <span className="counter">{p.unread}</span>
            ) : (
              <ChevronRight />
            )}
          </button>
        ))
      )}
    </div>
  );
  return (
    <>
      <header>
        <Brand />
        <nav>
          {(["Discover", "Matches", "Profile"] as Tab[]).map((t, i) => {
            const Icon = [Compass, MessageCircle, UserRound][i];
            return (
              <button
                key={t}
                className={"link " + (t === tab ? "active" : "")}
                disabled={!me.profile.name && t !== "Profile"}
                onClick={() => navigate(t)}
              >
                <Icon />
                {t}
                {i === 1 && unread > 0 ? (
                  <span className="counter">{unread}</span>
                ) : null}
              </button>
            );
          })}
        </nav>
        <button
          aria-label="My account"
          className="link"
          onClick={() => navigate("Profile")}
        >
          <Avatar p={me.profile} />
        </button>
      </header>
      <main className="workspace">
        {tab === "Profile" ? (
          <Profile
            me={me}
            exit={logout}
            notice={notice}
            saved={async () => {
              setMe(await api<Me>("me"));
              navigate("Discover");
            }}
          />
        ) : tab === "Discover" ? (
          <div className="columns">
            <Discover
              key={version}
              me={me}
              choose={(p) => choose(p).catch((e) => notice(errorMessage(e)))}
              edit={() => navigate("Profile")}
              notice={notice}
            />
            <aside>
              {list}
              <div className="box tip">
                <Phone />
                <h3>Take it off text</h3>
                <p>
                  After a match, tap the phone icon in chat. Once connected,
                  share a tab or a window for a virtual date.
                </p>
              </div>
            </aside>
          </div>
        ) : current ? (
          <Chat
            key={current.id}
            me={me}
            p={current}
            typing={typing === current.id}
            revision={revision}
            refresh={() => refresh().catch(() => {})}
            notice={notice}
            back={() => navigate("Matches")}
            dial={() => voice.current?.dial(current)}
          />
        ) : (
          <div className="matches-page">
            {list}
            <button
              className="link accent"
              onClick={() => navigate("Discover")}
            >
              <Compass />
              Discover people
            </button>
          </div>
        )}
      </main>
      <Voice controls={voice} notice={notice} />
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </>
  );
}
function App() {
  const [config, set] = useState<Bootstrap | null>(null),
    [me, member] = useState<Me | null>(null),
    [recovery, key] = useState(""),
    [error, fail] = useState("");
  async function init() {
    try {
      fail("");
      const cfg = await boot();
      if (cfg.signedIn) member(await api<Me>("me"));
      else member(null);
      set(cfg);
    } catch (e) {
      fail(errorMessage(e));
    }
  }
  useEffect(() => {
    init();
    const ended = () => {
      member(null);
      key("");
      init();
    };
    window.addEventListener("session-ended", ended);
    return () => window.removeEventListener("session-ended", ended);
  }, []);
  if (recovery)
    return (
      <Recovery
        code={recovery}
        done={() => {
          key("");
          init();
        }}
      />
    );
  if (error)
    return (
      <div className="centered">
        <p>{error}</p>
        <button onClick={init}>
          <RefreshCw />
          Try again
        </button>
      </div>
    );
  if (!config)
    return (
      <div className="centered">
        <Brand />
        <small>Opening Fling…</small>
      </div>
    );
  if (config.maintenance)
    return (
      <main className="centered">
        <Brand />
        <h2>Back in a few minutes</h2>
        <p>
          Fling is moving its database. You can sign in again when the move is
          complete.
        </p>
        <button onClick={init}>Try again</button>
      </main>
    );
  if (!me)
    return (
      <Access
        temporaryStorage={config.temporaryStorage}
        google={config.google}
        logged={(code) => {
          if (code) key(code);
          else init();
        }}
      />
    );
  return (
    <Home
      initial={me}
      exit={() => {
        member(null);
        init();
      }}
    />
  );
}
createRoot(document.getElementById("root")!).render(<App />);
