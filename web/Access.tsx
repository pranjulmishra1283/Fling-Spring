import React, { useState, useEffect, useRef } from "react";
import {
  ArrowRight,
  ArrowLeft,
  Heart,
  MapPin,
  ChevronLeft,
  ChevronRight,
  MessageCircle,
  Phone,
  ScreenShare,
  Eye,
  EyeOff,
  ShieldCheck,
  Copy,
  Lock,
  UserRound,
  KeyRound,
  Check,
  Sparkles,
  X,
} from "lucide-react";
import { api, errorMessage } from "./api";

const samples = [
  ["Mira", 27, "Delhi", "Books", "Coffee", "Music"],
  ["Kabir", 29, "Bengaluru", "Badminton", "Food", "Travel"],
  ["Tara", 26, "Pune", "Music", "Travel", "Art"],
  ["Neil", 28, "Mumbai", "Running", "Food", "Coffee"],
  ["Ira", 30, "Noida", "Art", "Books", "Travel"],
  ["Sam", 25, "Hyderabad", "Music", "Food", "Coffee"],
];
export function Brand() {
  return (
    <div className="brand">
      <img src="/assets/heart.svg" alt="" />
      fling<span>.</span>
    </div>
  );
}
function Sample({ i, card }: { i: number; card: string }) {
  const [name, age, city, ...tags] = samples[i];
  return (
    <article className={"sample " + card}>
      <div
        className="portrait"
        style={{
          backgroundPosition: (i % 3) * 50 + "% " + (i < 3 ? 0 : 100) + "%",
        }}
      />
      <div className="shade" />
      <div className="sample-note">Demo profile</div>
      <div className="sample-bio">
        <h2>
          {name}, {age}
        </h2>
        <div className="place">
          <MapPin />
          {city}
        </div>
        <div className="tags">
          {tags.map((t) => (
            <span key={t}>{t}</span>
          ))}
        </div>
      </div>
    </article>
  );
}
function Preview() {
  const [index, set] = useState(0);
  return (
    <div className="sample-area">
      <div className="cards">
        <Sample i={(index + 1) % 6} card="back" />
        <Sample key={index} i={index} card="front" />
        <span className="floatHeart">
          <Heart fill="currentColor" />
        </span>
        <div className="glint">
          <Sparkles />
        </div>
      </div>
      <div className="cycle">
        <button
          aria-label="Previous demo profile"
          onClick={() => set((index + 5) % 6)}
        >
          <ChevronLeft />
        </button>
        <div className="steps">
          {samples.map((_, i) => (
            <span key={i} className={i === index ? "on" : ""} />
          ))}
        </div>
        <button
          aria-label="Next demo profile"
          onClick={() => set((index + 1) % 6)}
        >
          <ChevronRight />
        </button>
      </div>
    </div>
  );
}
type Mode = "login" | "signup" | "recover";
type GoogleWindow = Window & {
  google?: {
    accounts: {
      id: {
        initialize: (p: {
          client_id: string;
          callback: (r: { credential: string }) => void;
        }) => void;
        renderButton: (el: HTMLElement, options: object) => void;
      };
    };
  };
};
function Google({
  client,
  onDone,
  fail,
}: {
  client: string;
  onDone: () => void;
  fail: (s: string) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const load = () => {
      const id = (window as GoogleWindow).google?.accounts.id;
      if (!id || !box.current) return;
      id.initialize({
        client_id: client,
        callback: async (r) => {
          try {
            await api("auth/google", { credential: r.credential, adult: true });
            onDone();
          } catch (e) {
            fail(errorMessage(e));
          }
        },
      });
      id.renderButton(box.current, { theme: "filled_black", shape: "pill" });
    };
    if ((window as GoogleWindow).google) load();
    else {
      const s = document.createElement("script");
      s.src = "https://accounts.google.com/gsi/client";
      s.onload = load;
      document.head.append(s);
    }
  }, [client]);
  return <div ref={box} />;
}
export function Recovery({ code, done }: { code: string; done: () => void }) {
  const [copied, set] = useState(false);
  return (
    <div className="centered">
      <div className="box access">
        <KeyRound className="hero-icon" />
        <h2>Save your recovery key</h2>
        <p>
          This key appears only once. Keep it somewhere private with your
          username so you can reset your password.
        </p>
        <code>{code}</code>
        <button
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(code);
              set(true);
            } catch {
              window.prompt("Copy your key", code);
            }
          }}
        >
          {copied ? (
            <>
              <Check />
              Copied
            </>
          ) : (
            <>
              <Copy />
              Copy key
            </>
          )}
        </button>
        <button className="primary wide" onClick={done}>
          I saved my key <ArrowRight />
        </button>
      </div>
    </div>
  );
}
export function Access({
  temporaryStorage,
  google,
  logged,
}: {
  temporaryStorage: boolean;
  google: string;
  logged: (key?: string) => void;
}) {
  const [mode, setMode] = useState<Mode | null>(null),
    [visible, reveal] = useState(false),
    [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [adult, setAdult] = useState(false);
  const guide = useRef<HTMLDialogElement>(null);
  function change(next: Mode | null) {
    setMode(next);
    fail("");
    reveal(false);
    setAdult(false);
    window.scrollTo(0, 0);
  }
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.currentTarget));
    wait(true);
    fail("");
    try {
      const result = await api<{ recovery: string } | undefined>(
        "auth/" + mode,
        { ...data, adult },
      );
      logged(result?.recovery);
    } catch (err) {
      fail(errorMessage(err));
    } finally {
      wait(false);
    }
  }
  return (
    <>
      <header className="public-nav">
        <Brand />
        <div className="line">
          <button
            className="link how"
            onClick={() => guide.current?.showModal()}
          >
            How it works
          </button>
          {mode ? (
            <button onClick={() => change(null)}>
              <ArrowLeft />
              Home
            </button>
          ) : (
            <>
              <button className="link" onClick={() => change("login")}>
                Log in
              </button>
              <button className="subtle" onClick={() => change("signup")}>
                Sign up
              </button>
            </>
          )}
        </div>
      </header>
      {!mode ? (
        <main className="landing">
          <div className="pitch">
            <div className="eyebrow">
              <span />
              Dating for adults · 18+
            </div>
            <h1>
              Find your
              <br />
              <em>spark.</em>
            </h1>
            <p>
              Meet people who share your interests. Match, chat and turn a voice
              call into a virtual date.
            </p>
            <button className="primary start" onClick={() => change("signup")}>
              Create account <ArrowRight />
            </button>
            <p className="signin">
              Already a member?{" "}
              <button className="link accent" onClick={() => change("login")}>
                Log in
              </button>
            </p>
          </div>
          <Preview />
          <div className="benefits">
            <span>
              <MessageCircle />
              Private chat
            </span>
            <span>
              <Phone />
              Voice dates
            </span>
            <span>
              <ScreenShare />
              Screen sharing
            </span>
          </div>
          <div className="sample-label">
            Fictional profiles · AI-generated portraits
            <button
              className="link accent mobile-guide"
              onClick={() => guide.current?.showModal()}
            >
              How it works
            </button>
          </div>
        </main>
      ) : (
        <div className="centered">
          <form key={mode} onSubmit={submit} className="box access">
            <h2>
              {mode === "signup"
                ? "Create your account"
                : mode === "recover"
                  ? "Reset password"
                  : "Welcome back"}
            </h2>
            <p>
              {mode === "signup"
                ? "Choose a private username. Your date will see your profile name instead."
                : mode === "recover"
                  ? "Use the recovery key you saved when signing up."
                  : "Log in to see your matches and messages."}
            </p>
            <label>
              Username
              <div className="control">
                <UserRound />
                <input
                  name="handle"
                  placeholder="Your username"
                  autoComplete="username"
                  required
                  pattern="[A-Za-z0-9_]{3,28}"
                  title="3–28 letters, numbers or underscores"
                  maxLength={28}
                />
              </div>
            </label>
            {mode === "recover" && (
              <label>
                Recovery key
                <div className="control">
                  <KeyRound />
                  <input
                    name="recovery"
                    autoComplete="off"
                    required
                    maxLength={64}
                  />
                </div>
              </label>
            )}
            <label>
              {mode === "recover" ? "New password" : "Password"}
              <div className="control">
                <Lock />
                <input
                  name="password"
                  placeholder={
                    mode === "login"
                      ? "Your password"
                      : "At least 10 characters"
                  }
                  type={visible ? "text" : "password"}
                  minLength={10}
                  maxLength={72}
                  required
                  autoComplete={
                    mode === "login" ? "current-password" : "new-password"
                  }
                />
                <button
                  type="button"
                  className="link"
                  aria-label={visible ? "Hide password" : "Show password"}
                  onClick={() => reveal(!visible)}
                >
                  {visible ? <EyeOff /> : <Eye />}
                </button>
              </div>
            </label>
            {mode === "login" && (
              <button
                type="button"
                className="link accent"
                onClick={() => change("recover")}
              >
                Forgot password?
              </button>
            )}
            {(mode === "signup" || (google && mode === "login")) && (
              <label className="line verify">
                <input
                  type="checkbox"
                  checked={adult}
                  onChange={(e) => setAdult(e.target.checked)}
                  required={mode === "signup"}
                />
                I’m at least 18 years old.
              </label>
            )}
            {mode === "signup" && (
              <small className="warning">
                Portfolio demo. Use test details only.{" "}
                {temporaryStorage
                  ? "The free database expires 30 days after setup and can lose accounts, photos and messages."
                  : "Use a sample photo and keep personal information out of chats."}
              </small>
            )}
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            <button className="primary wide" disabled={busy}>
              {busy
                ? "Please wait…"
                : mode === "signup"
                  ? "Sign up"
                  : mode === "login"
                    ? "Log in"
                    : "Reset password"}
              <ArrowRight />
            </button>
            {google && adult && (
              <Google client={google} onDone={() => logged()} fail={fail} />
            )}
            <div className="signin">
              {mode === "login" ? "New to Fling? " : "Already a member? "}
              <button
                type="button"
                className="link accent"
                onClick={() => change(mode === "login" ? "signup" : "login")}
              >
                {mode === "login" ? "Sign up" : "Log in"}
              </button>
            </div>
          </form>
        </div>
      )}
      <dialog ref={guide} className="box">
        <div className="line">
          <h2 className="grow">How it works</h2>
          <button
            className="small"
            aria-label="Close"
            onClick={() => guide.current?.close()}
          >
            <X />
          </button>
        </div>
        <p>
          <b>1. Make a profile.</b> Choose who you want to meet and switch on
          discovery. Only signed-in members with compatible preferences can
          discover you.
        </p>
        <p>
          <b>2. Like each other.</b> When both people tap the heart, a private
          conversation opens. The sample profiles on this page are fictional.
        </p>
        <p>
          <b>3. Start a voice date.</b> Either match can call. Both people
          choose whether to connect, and sharing your screen is optional.
        </p>
        <small className="line">
          <ShieldCheck />
          For a two-person test, sign up in two different browsers.
        </small>
      </dialog>
    </>
  );
}
