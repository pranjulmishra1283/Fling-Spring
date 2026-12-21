import React, { useState, useRef } from "react";
import {
  Camera,
  Trash2,
  LogOut,
  MapPin,
  EyeOff,
  Check,
  Shield,
  User,
  Flag,
  Ban,
  HeartOff,
  X,
  Heart,
  SlidersHorizontal,
} from "lucide-react";
import {
  api,
  errorMessage,
  imageUrl,
  interests,
  type Me,
  type Person,
} from "./api";
export function Avatar({ p }: { p: Person }) {
  return (
    <span className="avatar">
      {imageUrl(p) ? (
        <img src={imageUrl(p)} alt="" />
      ) : (
        p.name?.[0]?.toUpperCase() || <User />
      )}
    </span>
  );
}
export function Profile({
  me,
  saved,
  exit,
  notice,
}: {
  me: Me;
  saved: () => Promise<void>;
  exit: (deleting: boolean) => void;
  notice: (s: string) => void;
}) {
  const p = me.profile;
  const [tags, select] = useState(p.interests),
    [busy, setBusy] = useState(false),
    [photo, setPhoto] = useState(imageUrl(p)),
    [file, setFile] = useState<Blob | null>(null);
  const [error, setError] = useState(""),
    [confirm, ask] = useState(false);
  const pick = useRef<HTMLInputElement>(null);
  async function choose(f?: File) {
    if (!f) return;
    setBusy(true);
    try {
      if (!["image/jpeg", "image/png"].includes(f.type) || f.size > 12_000_000)
        throw Error("Choose a JPEG or PNG under 12 MB.");
      const img = await createImageBitmap(f);
      if (Math.min(img.width, img.height) < 100)
        throw Error("Choose a larger image.");
      const canvas = document.createElement("canvas"),
        scale = Math.min(1, 900 / Math.max(img.width, img.height));
      canvas.width = img.width * scale;
      canvas.height = img.height * scale;
      canvas
        .getContext("2d")!
        .drawImage(img, 0, 0, canvas.width, canvas.height);
      img.close();
      const blob = await new Promise<Blob>((resolve, reject) =>
        canvas.toBlob(
          (b) => (b ? resolve(b) : reject(Error("Image conversion failed."))),
          "image/jpeg",
          0.87,
        ),
      );
      if (photo.startsWith("blob:")) URL.revokeObjectURL(photo);
      setFile(blob);
      setPhoto(URL.createObjectURL(blob));
      setError("");
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!tags.length) {
      setError("Pick at least one interest.");
      return;
    }
    setBusy(true);
    setError("");
    const values = Object.fromEntries(new FormData(e.currentTarget));
    try {
      if (file) {
        const fd = new FormData();
        fd.append("file", file, "portrait.jpg");
        await api("photo", fd);
      } else if (!photo && p.photo) await api("photo", undefined, "DELETE");
      await api("profile", {
        ...values,
        age: Number(values.age),
        visible: values.visible === "on",
        interests: tags,
      });
      await saved();
      notice("Profile saved.");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="profile-form">
      <div className="line spread">
        <h2>{p.name ? "My profile" : "Tell us about you"}</h2>
        <button className="link" onClick={() => exit(false)}>
          <LogOut />
          Log out
        </button>
      </div>
      <form className="box" onSubmit={submit}>
        <div className="line wrap">
          <div className="upload">
            {photo ? <img src={photo} alt="Your profile" /> : <Camera />}
          </div>
          <div>
            <b>{me.handle}</b>
            <small>Private sign-in name</small>
            <button
              type="button"
              className="link accent"
              onClick={() => pick.current?.click()}
            >
              {photo ? "Change photo" : "Upload photo"}
            </button>
          </div>
          {photo && (
            <button
              type="button"
              aria-label="Remove photo"
              className="small"
              onClick={() => {
                setFile(null);
                setPhoto("");
              }}
            >
              <Trash2 />
            </button>
          )}
          <input
            hidden
            type="file"
            accept="image/jpeg,image/png"
            ref={pick}
            onChange={(e) => choose(e.target.files?.[0])}
          />
        </div>
        <div className="pair">
          <label>
            Display name
            <input
              name="name"
              placeholder="First name or nickname"
              required
              maxLength={40}
              defaultValue={p.name || ""}
            />
          </label>
          <label>
            Age
            <input
              type="number"
              placeholder="18+"
              name="age"
              required
              min={18}
              max={110}
              defaultValue={p.age || ""}
            />
          </label>
          <label>
            City
            <input
              name="city"
              required
              maxLength={55}
              placeholder="Noida"
              defaultValue={p.city || ""}
            />
          </label>
          <label>
            Occupation (optional)
            <input
              name="occupation"
              maxLength={60}
              defaultValue={p.occupation || ""}
            />
          </label>
          <label>
            I am
            <select name="gender" required defaultValue={p.gender || ""}>
              <option disabled value="">
                Select
              </option>
              <option value="Woman">A woman</option>
              <option value="Man">A man</option>
              <option>Nonbinary</option>
            </select>
          </label>
          <label>
            Show me
            <select name="seeking" defaultValue={me.seeking}>
              <option>Everyone</option>
              <option value="Woman">Women</option>
              <option value="Man">Men</option>
              <option>Nonbinary</option>
            </select>
          </label>
        </div>
        <label>
          About me
          <textarea
            maxLength={360}
            name="bio"
            required
            rows={3}
            placeholder="A first date I’d love…"
            defaultValue={p.bio || ""}
          />
        </label>
        <fieldset>
          <legend>Interests · Pick up to six</legend>
          <div className="tags">
            {interests.map((t) => (
              <button
                type="button"
                key={t}
                aria-pressed={tags.includes(t)}
                disabled={tags.length >= 6 && !tags.includes(t)}
                onClick={() =>
                  select(
                    tags.includes(t)
                      ? tags.filter((j) => j !== t)
                      : [...tags, t],
                  )
                }
              >
                {t}
              </button>
            ))}
          </div>
        </fieldset>
        <label className="line verify">
          <input name="visible" type="checkbox" defaultChecked={me.visible} />
          Show me in Discover
        </label>
        <small>
          Other compatible members can see your profile and photo when this is
          on. Turning it off keeps your current matches. No identity checks. Use
          sample data only.
        </small>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <button className="primary wide" disabled={busy}>
          <Check />
          {p.name ? "Save changes" : "Save profile"}
        </button>
      </form>
      {confirm ? (
        <div className="box">
          <p>
            Delete your account, photo, matches and conversations permanently?
          </p>
          <div className="line">
            <button onClick={() => ask(false)}>Cancel</button>
            <button className="danger" onClick={() => exit(true)}>
              Delete permanently
            </button>
          </div>
        </div>
      ) : (
        <button className="link accent" onClick={() => ask(true)}>
          <Trash2 />
          Delete account
        </button>
      )}
    </section>
  );
}
export function Safety({
  p,
  paired,
  act,
  close,
}: {
  p: Person;
  paired: boolean;
  act: (kind: string, reason?: string) => void;
  close: () => void;
}) {
  const [reason, set] = useState("Spam");
  return (
    <div className="overlay">
      <div className="box" role="dialog" aria-modal="true">
        <div className="line">
          <Shield />
          <h3 className="grow">{p.name}</h3>
          <button aria-label="Close" className="small" onClick={close}>
            <X />
          </button>
        </div>
        <p>These actions remove this connection and its conversation.</p>
        {paired && (
          <button className="wide" onClick={() => act("unmatch")}>
            <HeartOff />
            Unmatch
          </button>
        )}
        <button className="wide" onClick={() => act("block")}>
          <Ban />
          Block
        </button>
        <label>
          Reason for reporting
          <select onChange={(e) => set(e.target.value)}>
            {[
              "Spam",
              "Harassment",
              "Underage",
              "Impersonation",
              "Unsafe behaviour",
            ].map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
        </label>
        <small>
          Reports are saved for the operator. This demo has no live moderation
          team.
        </small>
        <button className="wide danger" onClick={() => act("report", reason)}>
          <Flag />
          Report and block
        </button>
      </div>
    </div>
  );
}
export function Discover({
  me,
  choose,
  edit,
  notice,
}: {
  me: Me;
  choose: (p: Person) => void;
  edit: () => void;
  notice: (s: string) => void;
}) {
  const [deck, setDeck] = useState<Person[]>([]),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [menu, setMenu] = useState(false);
  const [filters, apply] = useState(""),
    [showFilters, toggle] = useState(false),
    [reload, refresh] = useState(0);
  const swipe = useRef(0);
  const p = deck[0];
  React.useEffect(() => {
    let ok = true;
    setLoading(true);
    setMenu(false);
    api<Person[]>("discover?" + filters)
      .then((r) => {
        if (ok) setDeck(r);
      })
      .catch((e) => notice(errorMessage(e)))
      .finally(() => {
        if (ok) setLoading(false);
      });
    return () => {
      ok = false;
    };
  }, [filters, reload]);
  async function act(kind: string, reason?: string) {
    if (!p || busy) return;
    setBusy(true);
    try {
      const r = await api<{ matched: boolean }>("people/" + p.id, {
        kind,
        reason,
      });
      setDeck(deck.slice(1));
      if (r.matched) choose(p);
      else if (kind !== "pass")
        notice(
          (
            {
              like: "Like sent",
              report: "Report saved and profile blocked.",
              block: "Profile blocked.",
            } as Record<string, string>
          )[kind],
        );
    } catch (e) {
      notice(errorMessage(e));
      refresh((r) => r + 1);
    } finally {
      setBusy(false);
      setMenu(false);
    }
  }
  const saved = new URLSearchParams(filters);
  return (
    <section className="discovery">
      <div className="line spread">
        <h2>Discover</h2>
        <button
          className={filters ? "selected" : ""}
          onClick={() => toggle(!showFilters)}
        >
          <SlidersHorizontal />
          Filters {filters ? "•" : ""}
        </button>
      </div>
      {showFilters && (
        <form
          className="box filterbox"
          onSubmit={(e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            if (Number(fd.get("min")) > Number(fd.get("max")))
              return notice("Minimum age must be below maximum age.");
            apply(
              new URLSearchParams(
                fd as unknown as Record<string, string>,
              ).toString(),
            );
            toggle(false);
          }}
        >
          <div className="pair">
            {["min", "max"].map((k, i) => (
              <label key={k}>
                {i ? "Maximum" : "Minimum"} age
                <input
                  type="number"
                  name={k}
                  min={18}
                  max={110}
                  defaultValue={saved.get(k) || (i ? 110 : 18)}
                  required
                />
              </label>
            ))}
            <label>
              City
              <input
                name="city"
                defaultValue={saved.get("city") || ""}
                maxLength={55}
                placeholder="Any city"
              />
            </label>
            <label>
              Interest
              <select name="tag" defaultValue={saved.get("tag") || ""}>
                <option value="">All interests</option>
                {interests.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>
          </div>
          <div className="line spread">
            <button
              type="button"
              className="link"
              onClick={() => {
                apply("");
                toggle(false);
              }}
            >
              Clear filters
            </button>
            <button className="primary">Apply filters</button>
          </div>
        </form>
      )}
      {!me.visible ? (
        <div className="box blank">
          <EyeOff />
          <h3>Discovery is paused</h3>
          <p>Enable “Show me in Discover” on your profile to meet people.</p>
          <button className="primary" onClick={edit}>
            Edit profile
          </button>
        </div>
      ) : loading ? (
        <div className="box blank">Finding people…</div>
      ) : p ? (
        <article className="deck box" key={p.id}>
          <div
            className="hero"
            onTouchStart={(e) => (swipe.current = e.touches[0].clientX)}
            onTouchEnd={(e) => {
              const dx = e.changedTouches[0].clientX - swipe.current;
              if (Math.abs(dx) > 100) act(dx > 0 ? "like" : "pass");
            }}
          >
            {imageUrl(p) ? (
              <img src={imageUrl(p)} alt={p.name} />
            ) : (
              <span className="letter">{p.name[0]}</span>
            )}
            <div className="shade" />
            <button
              aria-label="Safety options"
              className="small"
              onClick={() => setMenu(true)}
            >
              <Shield />
            </button>
            <div className="identity">
              <h2>
                {p.name}, {p.age}
              </h2>
              <div className="place">
                <MapPin />
                {p.city}
                {p.occupation ? " · " + p.occupation : ""}
              </div>
            </div>
          </div>
          <div className="summary">
            <p>{p.bio}</p>
            <div className="tags">
              {p.interests.map((t) => (
                <span
                  key={t}
                  className={me.profile.interests.includes(t) ? "shared" : ""}
                >
                  {t}
                </span>
              ))}
            </div>
          </div>
          <div className="decide">
            <button disabled={busy} onClick={() => act("pass")}>
              <X />
              Pass
            </button>
            <button
              disabled={busy}
              className="primary"
              onClick={() => act("like")}
            >
              <Heart fill="currentColor" />
              Like
            </button>
          </div>
          {menu && (
            <Safety
              p={p}
              paired={false}
              act={act}
              close={() => setMenu(false)}
            />
          )}
        </article>
      ) : (
        <div className="box blank">
          <User />
          <h3>You’re all caught up</h3>
          <p>
            {filters
              ? "Try another city or a wider age range."
              : "No new compatible profiles yet. Only registered members appear here. To try matching, create another account in a private window and enable discovery for both."}
          </p>
          <div className="line wrap">
            <button
              onClick={() => {
                apply("");
                refresh((n) => n + 1);
              }}
            >
              Refresh all
            </button>
            <button
              className="link accent"
              onClick={async () => {
                try {
                  await api("reset-passes", {});
                  refresh((n) => n + 1);
                } catch (e) {
                  notice(errorMessage(e));
                }
              }}
            >
              Revisit passes
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
