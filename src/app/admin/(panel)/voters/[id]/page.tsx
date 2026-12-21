import Link from "next/link";
import { notFound } from "next/navigation";
import { reviewPhoto, updateVoter } from "@/app/actions/admin";
import { ActionForm, InviteButton, QuickAction } from "@/components/admin-forms";
import { requireAdmin } from "@/lib/auth";
import { getElection } from "@/lib/election";
import { formatDateTime } from "@/lib/format";
import { db } from "@/lib/supabase";

export default async function VoterPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  const [election, { data: v }] = await Promise.all([
    getElection(),
    db().from("voters").select("*, vote_receipts(categories(name))").eq("id", id).maybeSingle(),
  ]);
  if (!v) notFound();
  const votedIn = (v.vote_receipts as { categories: { name: string } }[]).map((r) => r.categories.name);

  return (
    <div className="max-w-3xl">
      <Link href="/admin/voters" className="link">All voters</Link>
      <h1 className="mt-4 text-3xl font-bold">{v.full_name}</h1>
      <p className="mt-1 text-muted">Membership {v.membership_id}</p>

      <dl className="mt-6 grid gap-x-8 gap-y-3 border-y border-line py-5 sm:grid-cols-[10rem_1fr]">
        <dt className="text-muted">Invitation</dt>
        <dd>{v.invite_used_at ? `Used ${formatDateTime(v.invite_used_at)}` : v.invite_sent_at ? `Sent ${formatDateTime(v.invite_sent_at)}` : "Not sent"}</dd>
        <dt className="text-muted">Email verified</dt>
        <dd>{v.verified_at ? formatDateTime(v.verified_at) : "Not yet"}</dd>
        <dt className="text-muted">Has voted in</dt>
        <dd>{votedIn.join(", ") || "Nothing yet"}</dd>
      </dl>
      {v.is_active && !v.invite_used_at && <div className="mt-6"><InviteButton voterId={v.id} /></div>}

      {v.photo_status !== "none" && (
        <section className="mt-10">
          <h2 className="text-xl font-bold">Verification photo ({v.photo_status})</h2>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`/admin/voter-photo/${v.id}`} alt={`Verification photo of ${v.full_name}`} className="mt-4 max-h-96 rounded-lg" />
          <div className="mt-4 flex gap-3">
            {v.photo_status !== "approved" && <QuickAction action={reviewPhoto} fields={{ id: v.id, decision: "approved" }} label="Approve" />}
            {v.photo_status !== "rejected" && <QuickAction action={reviewPhoto} fields={{ id: v.id, decision: "rejected" }} label="Reject" />}
          </div>
        </section>
      )}

      <section className="mt-10">
        <h2 className="text-xl font-bold">Details</h2>
        <ActionForm action={updateVoter} submit="Save details" className="mt-4 space-y-4">
          <input type="hidden" name="id" value={v.id} />
          <label className="label">Full name<input name="full_name" className="field font-normal" defaultValue={v.full_name} required /></label>
          <label className="label">
            Email<input name="email" type="email" className="field font-normal" defaultValue={v.email} readOnly={!!v.verified_at} required />
            {v.verified_at && <span className="hint block font-normal">Locked because this member has verified it.</span>}
          </label>
          <label className="label">Mobile<input name="mobile" className="field font-normal" defaultValue={v.mobile ?? ""} /></label>
          <label className="label">Institution<input name="institution" className="field font-normal" defaultValue={v.institution ?? ""} /></label>
          <label className="flex min-h-11 items-center gap-3">
            <input type="checkbox" name="is_active" defaultChecked={v.is_active} className="size-5 accent-brand" /> Eligible to vote
          </label>
          {election.started && (
            <label className="label">Reason for this correction<input name="reason" className="field font-normal" required /></label>
          )}
        </ActionForm>
      </section>
    </div>
  );
}
