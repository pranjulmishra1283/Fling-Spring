import React, { useEffect, useRef, useState } from "react";
import {
  Phone,
  PhoneOff,
  ScreenShare,
  ScreenShareOff,
  Mic,
  MicOff,
  Volume2,
} from "lucide-react";
import { api, type Signal, type Person, errorMessage } from "./api";

type Phase = "idle" | "incoming" | "ringing" | "connecting" | "live";
type Session = {
  id: string;
  peer: Person;
  caller: boolean;
  phase: Phase;
  pc?: RTCPeerConnection;
  mic?: MediaStream;
  display?: MediaStream;
  sender?: RTCRtpSender;
  pending: RTCIceCandidateInit[];
  timer?: number;
};
export type VoiceControls = {
  dial: (p: Person) => void;
  receive: (s: Signal, p: Person) => Promise<void>;
  check: (matches: Person[]) => void;
  close: () => void;
};
function send(call: Session, type: string, value?: unknown) {
  return api("signals/" + call.peer.id, {
    call: call.id,
    type,
    data: value === undefined ? "" : JSON.stringify(value),
  });
}
export function Voice({
  controls,
  notice,
}: {
  controls: React.MutableRefObject<VoiceControls | null>;
  notice: (s: string) => void;
}) {
  const active = useRef<Session | null>(null);
  const [status, setStatus] = useState<Phase>("idle"),
    [muted, setMuted] = useState(false),
    [sharing, setSharing] = useState(false),
    [watching, setWatching] = useState(false),
    [blocked, setBlocked] = useState(false);
  const remote = useRef<HTMLVideoElement>(null),
    audio = useRef<HTMLAudioElement>(null),
    preview = useRef<HTMLVideoElement>(null);
  function phase(c: Session, v: Phase) {
    c.phase = v;
    setStatus(v);
  }
  function stopScreen(c: Session) {
    c.display?.getTracks().forEach((t) => t.stop());
    c.display = undefined;
    c.sender?.replaceTrack(null).catch(() => {});
    if (preview.current) preview.current.srcObject = null;
    setSharing(false);
  }
  function close(signal = true, reason = "") {
    const c = active.current;
    if (!c) return;
    active.current = null;
    clearTimeout(c.timer);
    if (signal)
      send(c, c.phase === "incoming" ? "decline" : "hangup").catch(() => {});
    stopScreen(c);
    c.mic?.getTracks().forEach((t) => t.stop());
    c.pc?.close();
    for (const ref of [remote, audio])
      if (ref.current) ref.current.srcObject = null;
    setStatus("idle");
    setMuted(false);
    setWatching(false);
    setBlocked(false);
    if (reason) notice(reason);
  }
  function timeout(c: Session) {
    clearTimeout(c.timer);
    c.timer = window.setTimeout(() => {
      if (active.current === c)
        close(true, "No connection. Please try the call again.");
    }, 40000);
  }
  async function connect(c: Session) {
    phase(c, "connecting");
    timeout(c);
    try {
      if (!navigator.mediaDevices?.getUserMedia || !window.RTCPeerConnection)
        throw Error("Use a supported browser with microphone access.");
      const mic = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: false,
      });
      if (c !== active.current) {
        mic.getTracks().forEach((t) => t.stop());
        return;
      }
      c.mic = mic;
      const pc = (c.pc = new RTCPeerConnection({
        iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
      }));
      pc.addTrack(mic.getAudioTracks()[0], mic);
      if (c.caller)
        c.sender = pc.addTransceiver("video", { direction: "sendrecv" }).sender;
      pc.onicecandidate = (e) => {
        if (e.candidate && active.current === c)
          send(c, "ice", e.candidate).catch(() => {});
      };
      pc.onconnectionstatechange = () => {
        if (active.current !== c) return;
        if (pc.connectionState === "connected") {
          clearTimeout(c.timer);
          phase(c, "live");
        }
        if (pc.connectionState === "failed")
          close(true, "Unable to connect. Try a different network.");
        if (pc.connectionState === "disconnected") timeout(c);
      };
      pc.ontrack = ({ track }) => {
        if (c !== active.current) return;
        const video = track.kind === "video",
          el = video ? remote.current : audio.current;
        if (!el) return;
        el.srcObject = new MediaStream([track]);
        const play = () => {
          if (c !== active.current) return;
          if (video) setWatching(true);
          el.play().catch(() => {
            if (!video) setBlocked(true);
          });
        };
        track.onunmute = play;
        track.onmute = () => {
          if (video && active.current === c) setWatching(false);
        };
        if (!track.muted) play();
      };
      if (c.caller) {
        phase(c, "ringing");
        await send(c, "ring");
      } else await send(c, "accept");
    } catch (e) {
      if (active.current === c) close(true, errorMessage(e));
    }
  }
  async function receive(s: Signal, p: Person) {
    const c = active.current;
    if (s.type === "ring") {
      const other: Session = {
        id: s.call,
        peer: p,
        phase: "incoming",
        caller: false,
        pending: [],
      };
      if (c) {
        if (c.id !== s.call) await send(other, "decline");
        return;
      }
      active.current = other;
      phase(other, "incoming");
      timeout(other);
      return;
    }
    if (!c || c.id !== s.call || c.peer.id !== s.from) return;
    if (s.type === "decline" || s.type === "hangup") {
      close(false, s.type === "decline" ? "Call declined." : "Call ended.");
      return;
    }
    const pc = c.pc;
    if (!pc) return;
    try {
      if (s.type === "accept" && c.caller && c.phase === "ringing") {
        phase(c, "connecting");
        timeout(c);
        await pc.setLocalDescription(await pc.createOffer());
        await send(c, "offer", pc.localDescription);
      } else if (s.type === "ice") {
        const candidate = JSON.parse(s.data);
        if (pc.remoteDescription) await pc.addIceCandidate(candidate);
        else c.pending.push(candidate);
      } else if (
        (s.type === "offer" && !c.caller) ||
        (s.type === "answer" && c.caller)
      ) {
        const description = JSON.parse(s.data);
        if (description.type !== s.type) throw Error();
        await pc.setRemoteDescription(description);
        if (!c.caller) {
          const transceiver = pc
            .getTransceivers()
            .find((t) => t.receiver.track.kind === "video");
          if (transceiver) {
            transceiver.direction = "sendrecv";
            c.sender = transceiver.sender;
          }
          await pc.setLocalDescription(await pc.createAnswer());
          await send(c, "answer", pc.localDescription);
        }
        for (const ice of c.pending) await pc.addIceCandidate(ice);
        c.pending = [];
      } else if (s.type === "stopshare") setWatching(false);
      else if (s.type === "share" && remote.current?.srcObject)
        setWatching(true);
    } catch {
      if (active.current === c)
        close(true, "Could not establish the call. Please retry.");
    }
  }
  async function share(c: Session) {
    if (c.display) {
      stopScreen(c);
      await send(c, "stopshare").catch(() => {});
      return;
    }
    if (!c.sender || !navigator.mediaDevices.getDisplayMedia) {
      notice("Use a supported desktop browser to share your screen.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: false,
      });
      if (c !== active.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      c.display = stream;
      const t = stream.getVideoTracks()[0];
      t.onended = () => {
        if (active.current === c && c.display === stream) {
          stopScreen(c);
          send(c, "stopshare").catch(() => {});
        }
      };
      await c.sender.replaceTrack(t);
      if (active.current !== c || !c.display) return;
      if (preview.current) preview.current.srcObject = stream;
      setSharing(true);
      await send(c, "share");
    } catch {
      if (active.current === c) {
        stopScreen(c);
        notice("Screen sharing cancelled.");
      }
    }
  }
  controls.current = {
    dial(p) {
      if (active.current) {
        notice("Finish your current call first.");
        return;
      }
      const c: Session = {
        id: crypto.randomUUID(),
        peer: p,
        phase: "connecting",
        caller: true,
        pending: [],
      };
      active.current = c;
      connect(c);
    },
    receive,
    check(matches) {
      if (
        active.current &&
        !matches.some((m) => m.id === active.current?.peer.id)
      )
        close(false, "Match ended.");
    },
    close: () => close(),
  };
  useEffect(() => {
    const exit = () => close();
    window.addEventListener("pagehide", exit);
    return () => {
      window.removeEventListener("pagehide", exit);
      exit();
    };
  }, []);
  const c = active.current;
  return (
    <section hidden={!c} className="callbox box" aria-label="Voice date">
      <audio ref={audio} autoPlay />
      {c && (
        <>
          <div className="line wrap">
            <div className="grow">
              <strong>{c.peer.name}</strong>
              <small role="status">
                {status === "live"
                  ? "Voice connected"
                  : status === "ringing"
                    ? "Calling…"
                    : status === "incoming"
                      ? "Incoming voice call"
                      : "Connecting…"}
              </small>
            </div>
            {status === "incoming" && (
              <button className="accept" onClick={() => connect(c)}>
                <Phone />
                Accept
              </button>
            )}
            <button className="danger" onClick={() => close()}>
              <PhoneOff />
              {status === "incoming" ? "Decline" : "End call"}
            </button>
          </div>
          {status === "incoming" && (
            <small>
              Direct calls may reveal your network address to your match.
            </small>
          )}
          {status === "live" && (
            <div className="line wrap">
              <button
                onClick={() => {
                  const t = c.mic?.getAudioTracks()[0];
                  if (t) {
                    t.enabled = !t.enabled;
                    setMuted(!t.enabled);
                  }
                }}
              >
                {muted ? (
                  <>
                    <MicOff />
                    Unmute
                  </>
                ) : (
                  <>
                    <Mic />
                    Mute
                  </>
                )}
              </button>
              <button onClick={() => share(c)}>
                {sharing ? (
                  <>
                    <ScreenShareOff />
                    Stop sharing
                  </>
                ) : (
                  <>
                    <ScreenShare />
                    Share screen
                  </>
                )}
              </button>
              {blocked && (
                <button
                  onClick={() =>
                    audio.current?.play().then(() => setBlocked(false))
                  }
                >
                  <Volume2 />
                  Play audio
                </button>
              )}
            </div>
          )}
        </>
      )}
      <video
        ref={remote}
        hidden={!watching}
        muted
        playsInline
        controls
        autoPlay
      />
      <video
        className="preview"
        ref={preview}
        hidden={!sharing}
        muted
        playsInline
        autoPlay
      />
    </section>
  );
}
