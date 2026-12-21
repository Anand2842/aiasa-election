"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { hashToken } from "@/lib/auth";
import { getElection } from "@/lib/election";
import { sendEmails } from "@/lib/email";
import { maskEmail } from "@/lib/format";
import { ipHash, logEvent, passesTurnstile, withinLimit } from "@/lib/security";
import { authClient, db, must } from "@/lib/supabase";

const CHALLENGE = "otp_challenge";

export type SendResult = { error: string } | { sentTo: string };

// Generous per-address limits: a whole hostel can share one public IP. The tight limits
// (60-second cooldown, 8 codes an hour, 5 guesses a code) are per member, in the database.
const checkRequest = async (turnstile: unknown) => {
  const [allowed, human] = await Promise.all([withinLimit(`send:${await ipHash()}`, 150, 600), passesTurnstile(turnstile)]);
  if (!allowed) return "Too many requests from this network. Please wait a few minutes.";
  if (!human) return "The security check didn't complete. Please try again.";
  return null;
};

async function deliverCode(email: string) {
  const { data, error } = await db().auth.admin.generateLink({ type: "magiclink", email });
  if (error) throw error;
  const code = data.properties.email_otp;
  await sendEmails([
    {
      to: email,
      subject: `${code} is your AIASA election code`,
      heading: "Your verification code",
      lines: [
        "Enter this code on the AIASA election website:",
        "It works for 10 minutes. Never share it: anyone who has it could vote as you. Election officials will never ask for it.",
        "If you didn't request this, you can ignore this email.",
      ],
      code,
    },
  ]);
}

async function issueCode(
  purpose: "invite" | "login" | "admin",
  email: string,
  ids: { voterId?: string; adminId?: string },
): Promise<SendResult> {
  const challenge = must(
    await db().rpc("create_otp_challenge", {
      p_purpose: purpose,
      p_email: email,
      p_voter_id: ids.voterId ?? null,
      p_admin_id: ids.adminId ?? null,
    }),
  );
  if (challenge.error === "cooldown") return { error: `A code was sent moments ago. You can request another in ${challenge.wait} seconds.` };
  if (challenge.error) return { error: "Too many codes requested. Please try again in an hour, or contact election support." };

  (await cookies()).set(CHALLENGE, challenge.id, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    maxAge: 600,
  });

  const send = async () => {
    try {
      await deliverCode(email);
      return true;
    } catch (e) {
      console.error("OTP delivery failed:", e instanceof Error ? e.message : e);
      await logEvent("code_send_failed", { voterId: ids.voterId });
      return false;
    }
  };

  if (purpose === "invite") {
    if (!(await send())) return { error: "We couldn't send the code. Please try again in a minute." };
    return { sentTo: maskEmail(email) };
  }
  // On the sign-in forms, respond the same way and in the same time whether or not the
  // address is registered.
  if (ids.voterId || ids.adminId) after(send);
  return { sentTo: email };
}

export async function sendInviteCode(token: string, turnstile: string): Promise<SendResult> {
  const blocked = await checkRequest(turnstile);
  if (blocked) return { error: blocked };
  if ((await getElection()).phase === "closed") return { error: "Voting has closed." };

  const { data: voter } = await db()
    .from("voters")
    .select("id, email, invite_used_at")
    .eq("invite_token_hash", hashToken(String(token)))
    .eq("is_active", true)
    .maybeSingle();
  if (!voter) {
    await logEvent("invite_invalid");
    return { error: "This invitation link isn't valid. Please use the link in your most recent invitation email." };
  }
  if (voter.invite_used_at) {
    await logEvent("invite_reused", { voterId: voter.id });
    return { error: "This invitation has already been used. Sign in with your registered email instead." };
  }
  return issueCode("invite", voter.email, { voterId: voter.id });
}

const normalizeEmail = (email: unknown) => String(email).trim().toLowerCase().slice(0, 254);

export async function sendLoginCode(email: string, turnstile: string): Promise<SendResult> {
  const blocked = await checkRequest(turnstile);
  if (blocked) return { error: blocked };
  const address = normalizeEmail(email);
  const { data } = await db()
    .from("voters")
    .select("id")
    .eq("email", address)
    .eq("is_active", true)
    .not("verified_at", "is", null)
    .maybeSingle();
  return issueCode("login", address, { voterId: data?.id });
}

export async function sendAdminCode(email: string, turnstile: string): Promise<SendResult> {
  const blocked = await checkRequest(turnstile);
  if (blocked) return { error: blocked };
  const address = normalizeEmail(email);
  const { data } = await db().from("admins").select("id").eq("email", address).maybeSingle();
  return issueCode("admin", address, { adminId: data?.id });
}

export async function verifyCode(code: string): Promise<{ error: string; restart?: boolean }> {
  if (!(await withinLimit(`verify:${await ipHash()}`, 400, 600)))
    return { error: "Too many attempts from this network. Please wait a few minutes." };
  const digits = String(code).replace(/\s/g, "");
  if (!/^\d{6,10}$/.test(digits)) return { error: "Enter the code from your email, numbers only." };

  const store = await cookies();
  const id = store.get(CHALLENGE)?.value;
  if (!id || !/^[0-9a-f-]{36}$/.test(id)) return { error: "This code has expired. Request a new one.", restart: true };

  const attempt = must(await db().rpc("use_otp_attempt", { p_id: id }));
  if (attempt.error === "locked") {
    await logEvent("code_locked", { voterId: attempt.voter_id });
    return { error: "Too many wrong codes. Request a new one.", restart: true };
  }
  if (attempt.error) return { error: "This code has expired. Request a new one.", restart: true };

  const wrong = async () => {
    await logEvent("code_wrong", { voterId: attempt.voter_id });
    return attempt.left
      ? { error: `That code isn't right. ${attempt.left} ${attempt.left === 1 ? "try" : "tries"} left.` }
      : { error: "Too many wrong codes. Request a new one.", restart: true };
  };
  if (!attempt.known) return wrong();

  const supabase = await authClient();
  const check = () => supabase.auth.verifyOtp({ email: attempt.email, token: digits, type: "email" });
  let { data, error } = await check();
  // Supabase refuses sudden bursts. Wait our turn rather than calling a correct code wrong.
  for (let i = 0; i < 5 && error?.status === 429; i++) {
    await new Promise((r) => setTimeout(r, 1000 + Math.random() * 1000));
    ({ data, error } = await check());
  }
  if (error?.status === 429) return { error: "The site is very busy. Please wait a few seconds and try again." };
  if (error || !data.user) return wrong();

  const linked = must(await db().rpc("complete_otp_challenge", { p_id: id, p_auth_user_id: data.user.id }));
  store.delete(CHALLENGE);
  if (!linked) {
    await supabase.auth.signOut({ scope: "local" });
    return { error: "This invitation is no longer valid. Contact election support.", restart: true };
  }
  if (attempt.purpose === "admin") redirect("/admin");
  after(() => logEvent("voter_verified", { voterId: attempt.voter_id }));
  redirect("/vote");
}

export async function signOut() {
  await (await authClient()).auth.signOut({ scope: "local" });
  redirect("/");
}
