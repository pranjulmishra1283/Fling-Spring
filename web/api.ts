export type Person = {
  id: string;
  name: string;
  age: number;
  city: string;
  gender: string;
  bio: string;
  occupation: string;
  interests: string[];
  photo: string | null;
  unread: number;
};
export type Me = {
  handle: string;
  profile: Person;
  visible: boolean;
  seeking: string;
};
export type Msg = {
  seq: number;
  sender: string;
  sent: number;
  seen: boolean;
  body: string;
};
export type Signal = {
  from: string;
  type: string;
  data: string;
  sent: number;
  call: string;
};
export type Bootstrap = {
  temporaryStorage: boolean;
  maintenance: boolean;
  signedIn: boolean;
  csrf: string;
  google: string;
};
export const interests = [
  "Books",
  "Music",
  "Coffee",
  "Food",
  "Travel",
  "Art",
  "Cinema",
  "Cooking",
  "Fitness",
  "Photography",
  "Hiking",
  "Gaming",
  "Dogs",
  "Cats",
  "Dancing",
  "Cricket",
  "Tech",
  "Comedy",
  "Yoga",
  "Fashion",
];
let csrf = "";
export async function api<T = void>(
  url: string,
  body?: unknown,
  method?: string,
): Promise<T> {
  const form = body instanceof FormData;
  const res = await fetch("/api/" + url, {
    method: method ?? (body === undefined ? "GET" : "POST"),
    headers: {
      ...(csrf ? { "X-CSRF-TOKEN": csrf } : {}),
      ...(body !== undefined && !form
        ? { "Content-Type": "application/json" }
        : {}),
    },
    body: form ? body : JSON.stringify(body),
    cache: "no-store",
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    if (res.status === 401 && !url.startsWith("auth/"))
      window.dispatchEvent(new Event("session-ended"));
    throw Error(
      data.message ||
        (
          {
            400: "Check your details and try again.",
            401: "Please sign in again.",
            403: "Access expired. Refresh and try again.",
            413: "Photo is too large.",
            429: "Please slow down.",
          } as Record<number, string>
        )[res.status] ||
        "Could not complete that request. Try again.",
    );
  }
  const text = await res.text();
  return (text ? JSON.parse(text) : undefined) as T;
}
export async function boot() {
  const b = await api<Bootstrap>("bootstrap");
  csrf = b.csrf;
  return b;
}
export const imageUrl = (p: Person) =>
  p.photo ? "/api/photo/" + p.id + "/" + p.photo : "";
export const errorMessage = (e: unknown) =>
  e instanceof Error ? e.message : "Please try again.";
export function time(sent: number) {
  return new Date(sent).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
}
