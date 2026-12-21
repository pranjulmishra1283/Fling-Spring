const $ = (id) => document.getElementById(id);
const show = (id, yes) => ($(id).hidden = !yes);
const say = (message) => ($("error").textContent = message);
async function api(path, body) {
  const r = await fetch(
    "/api/" + path,
    body === undefined
      ? {}
      : {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
  );
  if (!r.ok)
    throw Object.assign(
      new Error(
        r.status === 403
          ? "This room is full or access was denied."
          : r.status === 404
            ? "This room has closed."
            : "Request failed. Try again.",
      ),
      { status: r.status },
    );
  return r.json();
}
function on(id, fn) {
  $(id).onclick = async () => {
    say("");
    try {
      await fn();
    } catch (e) {
      say(e.message);
    }
  };
}
let profiles = [],
  state = { history: [], matches: [] };
let noticeTimer;
async function choose(id, like = false) {
  const card = $("card");
  if (card.getAttribute("aria-busy") === "true") return;
  card.setAttribute("aria-busy", "true");
  clearTimeout(noticeTimer);
  show("notice", false);
  try {
    state = await api("deck", { id, like });
    draw();
    if (like && state.matches.includes(id)) {
      $("matchedName").textContent =
        "Demo match with " + profiles[id].name + "!";
      show("notice", true);
      noticeTimer = setTimeout(() => show("notice", false), 2400);
    }
  } finally {
    card.removeAttribute("aria-busy");
  }
}
const icon = (id, style = "") =>
  '<svg class="' +
  style +
  '" aria-hidden="true"><use href="#i-' +
  id +
  '"/></svg>';
function portrait(i) {
  const photo = document.createElement("div");
  photo.className = "portrait";
  photo.style.setProperty("--x", (i % 3) * 50 + "%");
  photo.style.setProperty("--y", i < 3 ? "0%" : "100%");
  photo.setAttribute("aria-hidden", "true");
  return photo;
}
function draw() {
  const relevant = profiles
    .map((p, i) => i)
    .filter(
      (i) => !$("filter").value || profiles[i].tags.includes($("filter").value),
    );
  const remaining = relevant.filter(
    (i) => !state.history.some((c) => c.id === i),
  );
  const hit = remaining[0],
    card = $("card"),
    p = profiles[hit];
  $("count").textContent = state.matches.length;
  $("matches").replaceChildren();
  if (!state.matches.length)
    $("matches").innerHTML = `
    <div class="empty">
    <svg viewBox="0 0 90 70" aria-hidden="true" style="stroke:none">
     <g fill="#ffdae5" transform="rotate(-10 35 31)"><rect x="12" y="10" width="47" height="37" rx="15"/><path d="M21 40v15l14-10z"/></g>
     <g transform="rotate(8 56 40)"><rect x="33" y="22" width="45" height="36" rx="14" fill="#ff7797" stroke="white" stroke-width="3"/><path fill="#ff7797" d="m57 55 13 8-2-12Z"/><path fill="white" d="M55 49c-17-11-6-19 0-12 6-7 17 1 0 12"/></g>
     <path fill="#dc2455" d="M72 3q0 8 8 8-8 1-8 9-2-9-9-9 8-1 9-8ZM9 41q0 6 6 6-6 1-6 7-1-6-6-7 5 0 6-6Z"/>
    </svg>
    <b>No matches yet</b><p>Like a profile to see if it’s mutual.</p></div>`;
  for (const i of state.matches) {
    const row = document.createElement("div");
    row.className = "person";
    row.innerHTML =
      '<div class="avatar"></div><div><b></b><div class="location"></div></div>' +
      icon("heart", "filled");
    row.querySelector(".avatar").append(portrait(i));
    row.querySelector("b").textContent =
      profiles[i].name + ", " + profiles[i].age;
    row.querySelector(".location").textContent =
      profiles[i].city + " · Demo match";
    $("matches").append(row);
  }
  if (p) {
    card.innerHTML = `
      <div class="hero">
        <div class="hero-top"><span>Demo profile</span><span>${relevant.length - remaining.length + 1} / ${relevant.length}</span></div>
        <div class="profile-body">
          <div class="identity"><h2></h2><div class="place">${icon("pin")}</div></div>
          <p></p><div class="tags"></div>
        </div>
      </div>
      <div class="actions">
        <button id="pass">${icon("x")} Pass</button>
        <button id="undo" aria-label="Undo" title="Undo last choice">${icon("undo")}</button>
        <button class="hot" id="heart">${icon("heart", "filled")} Like</button>
      </div>`;
    card.querySelector(".hero").prepend(portrait(hit));
    card.querySelector("h2").textContent = p.name + ", " + p.age;
    card.querySelector(".place").append(p.city);
    card.querySelector("p").textContent = p.bio;
    for (const tag of p.tags) {
      const x = document.createElement("span");
      x.innerHTML = icon(tag);
      x.append(tag);
      card.querySelector(".tags").append(x);
    }
    on("pass", () => choose(hit));
    on("heart", () => choose(hit, true));
  } else {
    card.innerHTML =
      '<div class="caught">' +
      icon("compass") +
      '<h2>You’re caught up.</h2><p>Try another interest or undo your last choice.</p><div class="row"><button id="undo">' +
      icon("undo") +
      ' Undo</button><button id="all" class="ink">All interests</button></div></div>';
    show("all", !!$("filter").value);
    on("all", () => {
      $("filter").value = "";
      draw();
    });
  }
  $("undo").disabled = !state.history.length;
  on("undo", () => choose(-2));
  card.classList.add("enter");
}
on("home", () => {
  $("filter").value = "";
  draw();
  window.scrollTo(0, 0);
});
on("help", () => $("guide").showModal());
for (const id of ["dismiss", "gotIt"]) on(id, () => $("guide").close());
$("filter").onchange = draw;
let room = "",
  host = false,
  timer,
  pc,
  mic,
  display,
  sender,
  ready = false,
  candidates = [],
  negotiating = false;
const send = (type, data = "") => api("rooms/" + room, { type, data });
function roomView() {
  show("notice", false);
  show("discover", false);
  show("room", true);
  show("home", false);
  show("open", false);
  show("roomNav", true);
  window.scrollTo(0, 0);
}
async function start() {
  if (room || $("open").disabled) return;
  $("invite").disabled = $("open").disabled = true;
  try {
    room = await api("rooms", {});
  } finally {
    $("invite").disabled = $("open").disabled = false;
  }
  history.replaceState(null, "", "#" + room);
  roomView();
  $("link").value = location.href;
  poll();
}
on("invite", start);
on("open", start);
on("copy", async () => {
  try {
    await navigator.clipboard.writeText($("link").value);
    $("copy").textContent = "Copied ✓";
  } catch {
    $("link").select();
    say("Select Copy to share this link manually.");
  }
});
on("join", async () => {
  await send("join");
  show("join", false);
  $("leave").textContent = "End introduction";
  poll();
});
$("intro").onsubmit = async (e) => {
  e.preventDefault();
  if (!$("bio").value.trim()) return say("Add an idea for your first date.");
  try {
    const res = await fetch("/api/rooms/" + room + "/profile", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: $("nickname").value.trim(),
        age: Number($("age").value),
        bio: $("bio").value.trim(),
      }),
    });
    if (!res.ok)
      throw Error(
        "Check your profile details. Both participants must be 18 or older.",
      );
    show("intro", false);
    say("");
  } catch (err) {
    say(err.message);
  }
};
on("like", async () => {
  await send("like");
  show("like", false);
});
on("leave", async () => {
  clearTimeout(timer);
  stop();
  if (room && $("join").hidden) await send("leave").catch(() => {});
  location.replace(location.pathname);
});
function line(who, text) {
  const p = document.createElement("p"),
    now = new Date();
  p.classList.toggle("mine", who === "You");
  p.setAttribute("aria-label", who + " · " + text);
  const stamp = document.createElement("time");
  stamp.dateTime = now.toISOString();
  stamp.textContent = now.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
  p.append(text, stamp);
  $("log").append(p);
  if ($("log").childElementCount > 100) $("log").firstChild.remove();
  $("log").scrollTop = $("log").scrollHeight;
}
$("form").onsubmit = async (e) => {
  e.preventDefault();
  const text = $("msg").value.trim();
  if (!text) return;
  try {
    await send("chat", text);
    line("You", text);
    $("msg").value = "";
  } catch (err) {
    say(err.message);
  }
};
async function poll() {
  try {
    const r = await send("poll");
    host = r.host;
    const other = r.other;
    const title = r.matched
      ? "It’s a <em>match!</em>"
      : !r.introduced
        ? "Your <em>profile.</em>"
        : !r.joined
          ? "Invite a <em>date.</em>"
          : "Your <em>date.</em>";
    if ($("roomTitle").innerHTML !== title) $("roomTitle").innerHTML = title;
    const message = r.matched
      ? "You both liked each other. Say hello or start a voice date."
      : !r.introduced
        ? "Tell your date a little about yourself. For adults 18+ only."
        : !r.joined
          ? "Send your invite to one person and keep this page open."
          : !other
            ? "Waiting for your date’s profile…"
            : r.liked
              ? "Like sent. Chat unlocks if they like you back."
              : "See a spark? Like their profile or end the introduction.";
    if ($("status").textContent !== message) $("status").textContent = message;
    show("intro", !r.introduced);
    show("sharing", host && r.introduced && !r.joined);
    show("date", !!other && r.introduced);
    if (other) {
      $("initial").textContent = Array.from(other.name)[0].toUpperCase();
      $("theirName").textContent = other.name + ", " + other.age;
      $("theirBio").textContent = "My ideal first date: " + other.bio;
    }
    show("like", !!other && r.introduced && !r.liked);
    show("paired", r.matched);
    $("leave").textContent = r.matched
      ? "Unmatch"
      : other
        ? "Pass & leave"
        : "End introduction";
    for (const event of r.events) await receive(event);
  } catch (e) {
    if ([403, 404].includes(e.status)) {
      stop();
      show("date", false);
      show("intro", false);
      show("paired", false);
      show("sharing", false);
      show("like", false);
      $("status").textContent = e.message;
      $("roomTitle").textContent = "Date ended";
      $("leave").textContent = "Back to Discover";
      return;
    }
    say(e.message);
  }
  timer = setTimeout(poll, 1200);
}
function stopShare() {
  display?.getTracks().forEach((t) => t.stop());
  display = null;
  sender?.replaceTrack(null).catch(() => {});
  show("preview", false);
  $("preview").srcObject = null;
  $("screen").textContent = "Share screen";
}
function stop() {
  stopShare();
  pc?.close();
  pc = null;
  sender = null;
  mic?.getTracks().forEach((t) => t.stop());
  mic = null;
  ready = false;
  negotiating = false;
  candidates = [];
  for (const id of ["remote", "sound"]) {
    $(id).srcObject = null;
    show(id, false);
  }
  for (const id of ["end", "screen", "mute"]) show(id, false);
  $("mute").textContent = "Mute";
  show("call", true);
  $("connection").textContent = "Call ended.";
}
function wire(type, value) {
  return send(type, JSON.stringify(value));
}
async function offer() {
  if (!host || !ready || !pc || negotiating) return;
  negotiating = true;
  await pc.setLocalDescription(await pc.createOffer());
  await wire("offer", pc.localDescription);
}
on("call", async () => {
  if (!navigator.mediaDevices?.getUserMedia || !window.RTCPeerConnection)
    throw Error("Use a browser with WebRTC and microphone support.");
  $("call").disabled = true;
  try {
    mic = await navigator.mediaDevices.getUserMedia({
      audio: true,
      video: false,
    });
    const peer = (pc = new RTCPeerConnection({
      iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
    }));
    setTimeout(() => {
      if (pc === peer && peer.connectionState !== "connected")
        $("connection").textContent =
          "Still waiting. Check that both people joined audio. If both joined, end the call and try another network.";
    }, 25000);
    peer.addTrack(mic.getAudioTracks()[0], mic);
    if (host)
      sender = peer.addTransceiver("video", { direction: "sendrecv" }).sender;
    peer.onicecandidate = (e) => {
      if (e.candidate && peer === pc)
        wire("ice", e.candidate).catch((err) => say(err.message));
    };
    peer.ontrack = ({ track }) => {
      const id = track.kind === "audio" ? "sound" : "remote",
        el = $(id);
      el.srcObject = new MediaStream([track]);
      const play = () => {
        show(id, true);
        el.play().catch(() => say("Press play to start incoming media."));
      };
      track.onunmute = play;
      track.onmute = () => show(id, false);
      if (!track.muted) play();
    };
    peer.onconnectionstatechange = () => {
      if (peer !== pc) return;
      const s = peer.connectionState;
      $("connection").textContent =
        s === "failed"
          ? "Connection failed. End the call and retry on another network."
          : "Audio · " + s;
      show("screen", s === "connected");
    };
    $("connection").textContent = "Waiting for the other person to join audio…";
    show("call", false);
    show("mute", true);
    show("end", true);
    if (host) await offer();
    else await send("ready");
  } catch (e) {
    stop();
    throw e;
  } finally {
    $("call").disabled = false;
  }
});
async function receive({ type, data }) {
  if (type === "chat") return line($("theirName").textContent, data);
  if (type === "hangup") return stop();
  if (type === "ready" && host) {
    ready = true;
    return offer();
  }
  if (!pc) return;
  const value = JSON.parse(data);
  if (type === "ice") {
    if (pc.remoteDescription) await pc.addIceCandidate(value);
    else candidates.push(value);
    return;
  }
  if ((type === "offer" && !host) || (type === "answer" && host)) {
    await pc.setRemoteDescription(value);
    if (!host) {
      const video = pc
        .getTransceivers()
        .find((t) => t.receiver.track.kind === "video");
      video.direction = "sendrecv";
      sender = video.sender;
      await pc.setLocalDescription(await pc.createAnswer());
      await wire("answer", pc.localDescription);
    }
    for (const c of candidates) await pc.addIceCandidate(c);
    candidates = [];
  }
}
on("mute", () => {
  const t = mic.getAudioTracks()[0];
  t.enabled = !t.enabled;
  $("mute").textContent = t.enabled ? "Mute" : "Unmute";
});
on("end", async () => {
  stop();
  await send("hangup");
});
on("screen", async () => {
  if (display) return stopShare();
  if (!navigator.mediaDevices.getDisplayMedia)
    throw Error("Use a desktop browser to share a screen.");
  const stream = await navigator.mediaDevices.getDisplayMedia({
    video: true,
    audio: false,
  });
  display = stream;
  try {
    const t = stream.getVideoTracks()[0];
    t.onended = stopShare;
    await sender.replaceTrack(t);
    $("preview").srcObject = stream;
    show("preview", true);
    $("screen").textContent = "Stop sharing";
  } catch (e) {
    stopShare();
    throw e;
  }
});
window.addEventListener("pagehide", () => {
  clearTimeout(timer);
  stop();
});
async function init() {
  const token = location.hash.slice(1);
  if (/^[a-f0-9-]{36}$/.test(token)) {
    room = token;
    roomView();
    show("join", true);
    $("leave").textContent = "Decline";
    $("status").textContent =
      "You have a dating invitation. Adults only. Join only if you trust the sender. No microphone or screen is shared when joining.";
    return;
  }
  profiles = await api("profiles");
  for (const tag of [...new Set(profiles.flatMap((p) => p.tags))].sort())
    $("filter").add(new Option(tag, tag));
  await choose(-1);
}
init().catch((e) => say(e.message));
