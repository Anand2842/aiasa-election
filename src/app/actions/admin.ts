"use server";

import { randomBytes, randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { audit, hashToken, requireAdmin } from "@/lib/auth";
import { getElection } from "@/lib/election";
import { sendEmails } from "@/lib/email";
import { readPdf, toJpeg } from "@/lib/files";
import { formatDate, formatTime } from "@/lib/format";
import { readTable, validateTable, type Issue, type VoterRow } from "@/lib/import";
import { db, env, must } from "@/lib/supabase";

export type Result = { error?: string; ok?: string } | null;

const text = (max: number) => z.string().trim().min(1).max(max);
const optional = (max: number) => z.string().trim().max(max).transform((s) => s || null);
const fail = (e: z.ZodError): Result => ({ error: `Check the ${String(e.issues[0].path[0] ?? "form").replace(/_/g, " ")} field.` });
const done = (ok: string): Result => {
  revalidatePath("/", "layout");
  return { ok };
};

/** Database guards raise readable messages; pass those on. */
const problem = (error: { code?: string; message: string }): Result => {
  if (error.code === "P0001") return { error: error.message };
  if (error.code === "23505") return { error: "Another record already uses that name or email." };
  if (error.code === "23503") return { error: "This is still in use, so it can't be deleted. Remove its candidates first." };
  if (error.code === "23514") return { error: "Closing time must be after opening time." };
  console.error("Database error:", error.code, error.message);
  return { error: "Something went wrong. Nothing was saved." };
};

// ── Election ─────────────────────────────────────────────

export async function saveElection(_: Result, form: FormData): Promise<Result> {
  const admin = await requireAdmin();
  const local = z.string().regex(/^\d{4}-\d\d-\d\dT\d\d:\d\d$/).transform((s) => `${s}:00+05:30`);
  const support = z.union([z.literal(""), z.email()]).transform((s) => s || null);
  const election = await getElection();

  const schema = election.started
    ? z.object({ support_email: support })
    : z.object({
        title: text(120),
        opens_at: local,
        closes_at: local,
        photo_policy: z.enum(["off", "optional", "required"]),
        support_email: support,
      });
  const input = schema.safeParse(Object.fromEntries(form));
  if (!input.success) return fail(input.error);
  const { error } = await db().from("election").update(input.data).eq("id", 1);
  if (error) return problem(error);
  await audit(admin.email, "election.settings", input.data);
  return done("Settings saved.");
}

export async function setStatus(_: Result, form: FormData): Promise<Result> {
  const admin = await requireAdmin();
  const status = z.enum(["draft", "scheduled", "paused", "closed"]).safeParse(form.get("status"));
  if (!status.success) return fail(status.error);
  const { error } = await db().rpc("set_election_status", { p_status: status.data, p_admin_email: admin.email });
  if (error) return problem(error);
  return done(
    { draft: "Returned to draft.", scheduled: "Voting follows the schedule.", paused: "Voting is paused.", closed: "Voting is closed." }[status.data],
  );
}

export async function publishResults(): Promise<Result> {
  const admin = await requireAdmin();
  const { error } = await db().rpc("publish_results", { p_admin_email: admin.email });
  if (error) return problem(error);
  return done("Results are published.");
}

// ── Categories and candidates ────────────────────────────

export async function saveCategory(_: Result, form: FormData): Promise<Result> {
  const admin = await requireAdmin();
  const input = z
    .object({ id: z.union([z.literal(""), z.uuid()]), name: text(80), description: optional(300), position: z.coerce.number().int().min(0).max(999) })
    .safeParse(Object.fromEntries(form));
  if (!input.success) return fail(input.error);
  const { id, ...fields } = input.data;
  const table = db().from("categories");
  const { error } = id ? await table.update(fields).eq("id", id) : await table.insert(fields);
  if (error) return problem(error);
  await audit(admin.email, id ? "category.update" : "category.create", { name: fields.name });
  return done("Category saved.");
}

export async function deleteCategory(_: Result, form: FormData): Promise<Result> {
  const admin = await requireAdmin();
  const id = z.uuid().safeParse(form.get("id"));
  if (!id.success) return fail(id.error);
  const { data, error } = await db().from("categories").delete().eq("id", id.data).select("name");
  if (error) return problem(error);
  await audit(admin.email, "category.delete", { name: data[0]?.name });
  return done("Category deleted.");
}

export async function saveCandidate(_: Result, form: FormData): Promise<Result> {
  const admin = await requireAdmin();
  const input = z
    .object({
      id: z.union([z.literal(""), z.uuid()]),
      category_id: z.uuid(),
      full_name: text(120),
      institution: optional(160),
      vision: text(4000),
      mission: text(4000),
      goals: text(6000),
      position: z.coerce.number().int().min(0).max(999),
      is_active: z.literal("on").optional().transform(Boolean),
    })
    .safeParse(Object.fromEntries([...form].filter(([k]) => k !== "photo" && k !== "manifesto")));
  if (!input.success) return fail(input.error);
  const { id, ...fields } = input.data;

  const photo = form.get("photo");
  const manifesto = form.get("manifesto");
  const files: { photo_path?: string; manifesto_path?: string } = {};
  const bucket = db().storage.from("candidates");

  let jpeg: Buffer | null = null;
  if (photo instanceof File && photo.size) {
    try {
      jpeg = await toJpeg(photo, 640);
    } catch {
      return { error: "The photograph couldn't be read. Use a JPG or PNG." };
    }
  } else if (!id) return { error: "Add a photograph." };

  let pdf: Buffer | null = null;
  if (manifesto instanceof File && manifesto.size) {
    pdf = await readPdf(manifesto);
    if (!pdf) return { error: "The manifesto must be a PDF of 4 MB or less." };
  } else if (!id) return { error: "Add the manifesto PDF." };

  // New names every time, so a file already shown to voters is never silently swapped.
  if (jpeg) {
    files.photo_path = `${randomUUID()}.jpg`;
    must(await bucket.upload(files.photo_path, jpeg, { contentType: "image/jpeg" }));
  }
  if (pdf) {
    files.manifesto_path = `${randomUUID()}.pdf`;
    must(await bucket.upload(files.manifesto_path, pdf, { contentType: "application/pdf" }));
  }

  const row = { ...fields, ...files };
  const table = db().from("candidates");
  const { error } = id ? await table.update(row).eq("id", id) : await table.insert(row);
  if (error) return problem(error);
  await audit(admin.email, id ? "candidate.update" : "candidate.create", { name: fields.full_name, active: fields.is_active });
  revalidatePath("/", "layout");
  redirect("/admin/candidates");
}

// ── Voters ───────────────────────────────────────────────

export type ImportState =
  | { error: string }
  | { added: number; skipped: number }
  | { ready: number; existing: number; sample: VoterRow[]; issues: Issue[] }
  | null;

/** Runs twice: once to preview, then again on the same file with confirm=yes. */
export async function importVoters(_: ImportState, form: FormData): Promise<ImportState> {
  const admin = await requireAdmin();
  if ((await getElection()).started) return { error: "Voting has started, so the voter list is frozen." };
  const file = form.get("file");
  if (!(file instanceof File) || !file.size) return { error: "Choose a CSV or Excel file." };

  let parsed: ReturnType<typeof validateTable>;
  try {
    parsed = validateTable(await readTable(file.name, Buffer.from(await file.arrayBuffer())));
  } catch (e) {
    return { error: e instanceof Error ? e.message : "That file couldn't be read." };
  }

  const current = must(await db().rpc("participation_report")) as { membership_id: string }[];
  const registered = new Set(current.map((v) => v.membership_id));
  const fresh = parsed.rows.filter((r) => !registered.has(r.membership_id));

  if (form.get("confirm") === "yes") {
    const { data, error } = await db().rpc("import_voters", { p_rows: fresh, p_admin_email: admin.email });
    if (error) return { error: problem(error)!.error! };
    revalidatePath("/admin", "layout");
    return { added: data, skipped: fresh.length - data };
  }
  return { ready: fresh.length, existing: parsed.rows.length - fresh.length, sample: fresh.slice(0, 5), issues: parsed.issues };
}

export async function updateVoter(_: Result, form: FormData): Promise<Result> {
  const admin = await requireAdmin();
  const input = z
    .object({
      id: z.uuid(),
      full_name: text(120),
      email: z.string().trim().toLowerCase().pipe(z.email()),
      mobile: optional(20),
      institution: optional(160),
      is_active: z.literal("on").optional().transform(Boolean),
      reason: optional(300),
    })
    .safeParse(Object.fromEntries(form));
  if (!input.success) return fail(input.error);
  const { id, reason, ...fields } = input.data;
  if ((await getElection()).started && !reason) return { error: "Voting has started. Give a reason for this correction; it is kept in the audit log." };

  const client = db();
  const before = must(await client.from("voters").select("membership_id, full_name, email, mobile, institution, is_active").eq("id", id).single());
  const { error } = await client.from("voters").update(fields).eq("id", id);
  if (error) return problem(error);
  const changed = Object.fromEntries(
    Object.entries(fields)
      .filter(([k, v]) => before[k as keyof typeof before] !== v)
      .map(([k, v]) => [k, { from: before[k as keyof typeof before], to: v }]),
  );
  await audit(admin.email, "voter.update", { membership_id: before.membership_id, changed, reason });
  return done(changed.email ? "Saved. Send this member a new invitation: the old link no longer works." : "Saved.");
}

export async function reviewPhoto(_: Result, form: FormData): Promise<Result> {
  const admin = await requireAdmin();
  const input = z.object({ id: z.uuid(), decision: z.enum(["approved", "rejected"]) }).safeParse(Object.fromEntries(form));
  if (!input.success) return fail(input.error);
  const { data, error } = await db()
    .from("voters")
    .update({ photo_status: input.data.decision })
    .eq("id", input.data.id)
    .neq("photo_status", "none")
    .select("membership_id");
  if (error) return problem(error);
  await audit(admin.email, `photo.${input.data.decision}`, { membership_id: data[0]?.membership_id });
  return done(input.data.decision === "approved" ? "Photo approved." : "Photo rejected. The member will be asked for a new one.");
}

/**
 * Sends one batch of invitations: a single voter, or the next 100 who haven't had one.
 * Only a hash of each link is stored, so nobody can read working links from the database.
 */
export async function sendInvitations(voterId?: string): Promise<{ error: string } | { sent: number; remaining: number }> {
  const admin = await requireAdmin();
  const election = await getElection();
  if (election.phase === "draft") return { error: "Approve the election first, so the schedule in the email is final." };
  if (election.phase === "closed") return { error: "Voting has closed." };

  const client = db();
  let query = client.from("voters").select("id, email, full_name", { count: "exact" }).eq("is_active", true).is("invite_used_at", null);
  query = voterId ? query.eq("id", z.uuid().parse(voterId)) : query.is("invite_sent_at", null);
  const { data, count, error } = await query.order("membership_id").limit(100);
  if (error) return { error: "Couldn't load the voter list." };
  if (!data.length) return voterId ? { error: "This member has already used their invitation." } : { sent: 0, remaining: 0 };

  const batch = data.map((v) => ({ ...v, token: randomBytes(32).toString("base64url") }));
  must({ ...(await client.rpc("set_invite_tokens", { p_rows: batch.map((v) => ({ id: v.id, hash: hashToken(v.token) })) })), data: true });

  try {
    await sendEmails(
      batch.map((v) => ({
        to: v.email,
        subject: `Your invitation to vote: ${election.title}`,
        heading: election.title,
        lines: [
          `Dear ${v.full_name}, you are registered to vote. Voting is open on ${formatDate(election.opens_at)} from ${formatTime(election.opens_at)} to ${formatTime(election.closes_at)}.`,
          "You can verify now and read each candidate's proposals before voting opens.",
          "This link is personal and works once. We will also send a code to this email address, so forwarding the link won't let anyone else vote.",
          ...(election.support_email ? [`Need help? Write to ${election.support_email}.`] : []),
        ],
        link: { href: `${env("SITE_URL")}/invite/${v.token}`, label: "Verify and vote" },
      })),
      randomUUID(),
    );
  } catch (e) {
    console.error("Invitation batch failed:", e instanceof Error ? e.message : e);
    return { error: "The email provider rejected this batch, so these members were not marked as invited. Check the Resend dashboard, then try again." };
  }
  // The emails are out. Try hard to record that, or the next click would send this batch again.
  for (let attempt = 0; ; attempt++) {
    const { error } = await client.from("voters").update({ invite_sent_at: new Date().toISOString() }).in("id", batch.map((v) => v.id));
    if (!error) break;
    if (attempt === 4) return { error: "This batch was emailed but couldn't be marked as sent. Continuing will email these members a second, replacement link." };
    await new Promise((r) => setTimeout(r, 500 * (attempt + 1)));
  }
  await audit(admin.email, "invitations.send", { count: batch.length, ...(voterId && { voter_id: voterId }) });
  revalidatePath("/admin", "layout");
  return { sent: batch.length, remaining: (count ?? 0) - batch.length };
}
