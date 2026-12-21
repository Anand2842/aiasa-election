import "server-only";
import { createHmac } from "node:crypto";
import { headers } from "next/headers";
import { db, env, must } from "./supabase";

export type SecurityEvent =
  | "turnstile_failed"
  | "rate_limited"
  | "code_wrong"
  | "code_locked"
  | "code_send_failed"
  | "invite_invalid"
  | "invite_reused"
  | "duplicate_vote"
  | "voter_verified";

/** Client address as seen by Vercel's edge, which overwrites anything the client sends. */
async function clientIp() {
  const h = await headers();
  return h.get("x-vercel-forwarded-for") ?? h.get("x-forwarded-for")?.split(",")[0].trim() ?? "unknown";
}

/** Keyed hash, so stored values can't be reversed into addresses. */
export async function ipHash() {
  return createHmac("sha256", env("SUPABASE_SERVICE_ROLE_KEY")).update(await clientIp()).digest("hex").slice(0, 16);
}

export async function logEvent(type: SecurityEvent, info: { voterId?: string | null; detail?: string } = {}) {
  const { error } = await db()
    .from("security_events")
    .insert({ type, voter_id: info.voterId ?? null, detail: info.detail ?? null, ip_hash: await ipHash() });
  if (error) console.error("security_events insert failed:", error.message);
}

/** True when the caller is within the limit. */
export async function withinLimit(key: string, max: number, windowSeconds: number) {
  const ok = must(await db().rpc("hit_rate_limit", { p_key: key, p_max: max, p_window_seconds: windowSeconds }));
  if (!ok) await logEvent("rate_limited", { detail: key.split(":")[0] });
  return ok as boolean;
}

export async function passesTurnstile(token: unknown) {
  const secret = env("TURNSTILE_SECRET_KEY");
  if (process.env.VERCEL_ENV === "production" && /^[123]x0/.test(secret)) {
    throw new Error("Turnstile test keys are configured in production.");
  }
  let success = false;
  if (typeof token === "string" && token) {
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body: new URLSearchParams({ secret, response: token, remoteip: await clientIp() }),
    });
    success = (await res.json()).success === true;
  }
  if (!success) await logEvent("turnstile_failed");
  return success;
}
