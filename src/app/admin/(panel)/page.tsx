import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { getElection } from "@/lib/election";
import { formatDate, formatTime, percent } from "@/lib/format";
import { db, must } from "@/lib/supabase";

export type Overview = {
  registered: number; eligible: number; invited: number; verified: number; photos_pending: number; participated: number;
  categories: { id: string; name: string; candidates: number; votes: number }[];
};

export default async function AdminHome() {
  await requireAdmin();
  const [election, response] = await Promise.all([getElection(), db().rpc("admin_overview")]);
  const o = must(response) as Overview;
  const steps: [boolean, string, string][] = [
    [o.registered > 0, "Import the voter list", "/admin/voters/import"],
    [o.categories.length > 0 && o.categories.every((c) => c.candidates > 0), "Add categories and candidates", "/admin/candidates"],
    [election.status !== "draft", "Check the schedule and approve the election", "/admin/election"],
    [o.eligible > 0 && o.invited >= o.eligible, "Send invitations", "/admin/voters"],
  ];

  return (
    <>
      <h1 className="text-3xl font-bold">{election.title}</h1>
      <p className="mt-2 text-muted">
        {formatDate(election.opens_at)}, {formatTime(election.opens_at)} to {formatTime(election.closes_at)}
      </p>

      {!election.started && steps.some(([ok]) => !ok) && (
        <section className="panel mt-8">
          <h2 className="text-lg font-bold">Before voting opens</h2>
          <ul className="mt-3 space-y-2.5">
            {steps.map(([ok, label, href]) => (
              <li key={href}>
                {ok ? <span className="text-muted">Done: {label}</span> : <Link className="link" href={href}>{label}</Link>}
              </li>
            ))}
          </ul>
        </section>
      )}

      <dl className="mt-8 grid grid-cols-2 gap-x-8 gap-y-6 border-y border-line py-6 lg:grid-cols-5">
        {[
          ["Eligible voters", o.eligible, `${o.registered} registered`],
          ["Invited", o.invited, percent(o.invited, o.eligible)],
          ["Verified", o.verified, percent(o.verified, o.eligible)],
          ["Voted", o.participated, `${percent(o.participated, o.eligible)} turnout`],
          ["Yet to vote", o.eligible - o.participated, ""],
        ].map(([label, value, note]) => (
          <div key={label}>
            <dt className="text-muted">{label}</dt>
            <dd><span className="text-3xl font-bold tabular-nums">{value}</span><span className="block text-sm text-muted">{note}</span></dd>
          </div>
        ))}
      </dl>
      {o.photos_pending > 0 && (
        <p className="notice-warn mt-6">
          {o.photos_pending} verification {o.photos_pending === 1 ? "photo is" : "photos are"} waiting for review.{" "}
          <Link className="font-semibold underline" href="/admin/voters?show=photos">Review</Link>
        </p>
      )}

      <section className="mt-10">
        <h2 className="text-xl font-bold">Votes cast by category</h2>
        <p className="hint">Totals for each candidate stay sealed until voting closes.</p>
        <div className="mt-3 overflow-x-auto">
          <table className="table">
            <thead><tr><th>Category</th><th>Candidates</th><th>Votes cast</th><th>Turnout</th></tr></thead>
            <tbody>
              {o.categories.map((c) => (
                <tr key={c.id}><td className="font-semibold">{c.name}</td><td>{c.candidates}</td><td>{c.votes}</td><td>{percent(c.votes, o.eligible)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
