import "server-only";
import { createHash } from "node:crypto";
import { redirect } from "next/navigation";
import { cache } from "react";
import { authClient, db, must } from "./supabase";

export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

const getUserId = cache(async () => {
  const { data } = await (await authClient()).auth.getUser();
  return data.user?.id ?? null;
});

export type Voter = { id: string; auth_user_id: string; full_name: string; membership_id: string; photo_status: "none" | "submitted" | "approved" | "rejected" };

export const getVoter = cache(async (): Promise<Voter | null> => {
  const userId = await getUserId();
  if (!userId) return null;
  const { data, error } = await db()
    .from("voters")
    .select("id, auth_user_id, full_name, membership_id, photo_status")
    .eq("auth_user_id", userId)
    .eq("is_active", true)
    .not("verified_at", "is", null)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data;
});

export async function requireVoter() {
  return (await getVoter()) ?? redirect("/login");
}

export const getAdmin = cache(async (): Promise<{ id: string; email: string; full_name: string } | null> => {
  const userId = await getUserId();
  if (!userId) return null;
  const { data, error } = await db().from("admins").select("id, email, full_name").eq("auth_user_id", userId).maybeSingle();
  if (error) throw new Error(error.message);
  return data;
});

/** Called by every admin page, action and route. The layout alone would not protect them. */
export async function requireAdmin() {
  return (await getAdmin()) ?? redirect("/admin/login");
}

export async function audit(email: string, action: string, details: Record<string, unknown> = {}) {
  must(await db().from("audit_log").insert({ admin_email: email, action, details }).select("id"));
}
