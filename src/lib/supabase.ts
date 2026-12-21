import "server-only";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { SESSION_COOKIE } from "./session-cookie";

export function env(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable ${name}`);
  return value;
}

/** Repeats reads that hit a momentary gateway failure. Writes are never repeated automatically. */
const steadyFetch: typeof fetch = async (input, init) => {
  const isRead = !init?.method || init.method === "GET" || init.method === "HEAD";
  for (let attempt = 0; ; attempt++) {
    const last = !isRead || attempt === 2;
    try {
      const res = await fetch(input, init);
      if (last || res.status < 502 || res.status > 504) return res;
    } catch (e) {
      if (last) throw e;
    }
    await new Promise((r) => setTimeout(r, 200 * (attempt + 1)));
  }
};

const connect = () =>
  createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: steadyFetch },
  });
let shared: ReturnType<typeof connect> | undefined;

/** Full-access client. Every caller must have checked authorization first. */
export const db = () => (shared ??= connect());

/** Client bound to the visitor's own session cookie. Used only to sign in, sign out and identify them. */
export async function authClient() {
  const store = await cookies();
  return createServerClient(env("SUPABASE_URL"), env("SUPABASE_ANON_KEY"), {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try {
          for (const { name, value, options } of list)
            store.set(name, value, { ...options, ...SESSION_COOKIE, maxAge: value ? SESSION_COOKIE.maxAge : 0 });
        } catch {
          // Pages can't set cookies while rendering; the proxy refreshes the session instead.
        }
      },
    },
  });
}

export function publicFile(path: string) {
  return `${env("SUPABASE_URL")}/storage/v1/object/public/candidates/${path}`;
}

/** Unwraps a Supabase response, throwing on error. */
export function must<T>({ data, error }: { data: T; error: { message: string } | null }): NonNullable<T> {
  if (error) throw new Error(error.message);
  return data as NonNullable<T>;
}
