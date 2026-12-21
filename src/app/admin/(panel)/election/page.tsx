import { saveElection, setStatus } from "@/app/actions/admin";
import { ActionForm, ConfirmButton } from "@/components/admin-forms";
import { PhaseBadge } from "@/components/site";
import { requireAdmin } from "@/lib/auth";
import { getElection } from "@/lib/election";
import { formatDate, formatTime, toLocalInput } from "@/lib/format";

export default async function ElectionPage() {
  await requireAdmin();
  const e = await getElection();
  const window = `${formatDate(e.opens_at)}, ${formatTime(e.opens_at)} to ${formatTime(e.closes_at)}`;
  return (
    <div className="max-w-2xl">
      <h1 className="text-3xl font-bold">Election</h1>
      <section className="panel mt-6">
        <PhaseBadge phase={e.phase} />
        <p className="mt-3">
          {e.phase === "draft" && "Nothing is public yet. Approve the election when the voter list, candidates and schedule are final. Voting then opens and closes by itself."}
          {e.phase === "upcoming" && `Approved. Voting opens by itself: ${window}.`}
          {e.phase === "live" && `Voting closes by itself at ${formatTime(e.closes_at)}.`}
          {e.phase === "paused" && `No votes are accepted while paused. The closing time doesn't move: ${formatTime(e.closes_at)}.`}
          {e.phase === "closed" && "Voting is over. This is permanent."}
        </p>
        <div className="mt-5 flex flex-wrap gap-3">
          {e.phase === "draft" && (
            <ConfirmButton action={setStatus} fields={{ status: "scheduled" }} label="Approve election" title="Approve this election?" body={`Candidates become public now, and voting opens automatically: ${window}.`} />
          )}
          {e.phase === "upcoming" && (
            <ConfirmButton action={setStatus} fields={{ status: "draft" }} label="Return to draft" title="Return to draft?" body="Candidates are hidden again, and voting won't open until you approve the election again." />
          )}
          {(e.phase === "live" || e.phase === "upcoming") && (
            <ConfirmButton action={setStatus} fields={{ status: "paused" }} label="Pause voting" title="Pause voting?" body="Members can't vote until you resume. Votes already cast are safe." />
          )}
          {e.phase === "paused" && (
            <ConfirmButton action={setStatus} fields={{ status: "scheduled" }} label="Resume voting" title="Resume voting?" body={`Voting continues on schedule until ${formatTime(e.closes_at)}.`} />
          )}
          {(e.phase === "live" || e.phase === "paused") && (
            <ConfirmButton danger phrase="CLOSE" action={setStatus} fields={{ status: "closed" }} label="Close voting now" title="Close voting permanently?" body="Voting ends immediately for everyone and can't be reopened. To stop only for a while, pause instead." />
          )}
        </div>
      </section>

      <h2 className="mt-10 text-xl font-bold">Settings</h2>
      {e.started && <p className="notice mt-3">Voting has started, so only the support email can change.</p>}
      <ActionForm action={saveElection} submit="Save settings" className="mt-4 space-y-5">
        <fieldset disabled={e.started} className="space-y-5">
          <label className="label">Title<input name="title" className="field font-normal" defaultValue={e.title} required /></label>
          <div className="grid gap-5 sm:grid-cols-2">
            <label className="label">Opens (IST)<input name="opens_at" type="datetime-local" className="field font-normal" defaultValue={toLocalInput(e.opens_at)} required /></label>
            <label className="label">Closes (IST)<input name="closes_at" type="datetime-local" className="field font-normal" defaultValue={toLocalInput(e.closes_at)} required /></label>
          </div>
          <label className="label">
            Voter photo
            <select name="photo_policy" className="field font-normal" defaultValue={e.photo_policy}>
              <option value="off">Not collected</option>
              <option value="optional">Optional</option>
              <option value="required">Required before voting</option>
            </select>
            <span className="hint block font-normal">When required, a member can vote as soon as the photo is submitted. Rejecting it stops them voting further until they send another.</span>
          </label>
        </fieldset>
        <label className="label">Support email<input name="support_email" type="email" className="field font-normal" defaultValue={e.support_email ?? ""} /></label>
      </ActionForm>
    </div>
  );
}
