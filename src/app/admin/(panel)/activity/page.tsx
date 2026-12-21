import { requireAdmin } from "@/lib/auth";
import { formatDateTime } from "@/lib/format";
import { db, must } from "@/lib/supabase";

const labels: Record<string, string> = {
  turnstile_failed: "Failed bot check",
  rate_limited: "Too many requests",
  code_wrong: "Wrong code entered",
  code_locked: "Code locked after 5 wrong tries",
  code_send_failed: "Code email failed to send",
  invite_invalid: "Unknown invitation link",
  invite_reused: "Used invitation opened again",
  duplicate_vote: "Tried to vote twice",
  voter_verified: "Member verified",
};
type Event = { id: number; type: string; ip_hash: string | null; detail: string | null; created_at: string; voters: { membership_id: string } | null };
type Log = { id: number; admin_email: string; action: string; details: object; created_at: string };

export default async function ActivityPage() {
  await requireAdmin();
  const client = db();
  const [events, shared, log] = await Promise.all([
    client.from("security_events").select("*, voters(membership_id)").neq("type", "voter_verified").order("id", { ascending: false }).limit(100),
    client.rpc("shared_connections"),
    client.from("audit_log").select().order("id", { ascending: false }).limit(200),
  ]);
  const connections = must(shared) as { ip_hash: string; members: number; last_seen: string }[];

  return (
    <>
      <h1 className="text-3xl font-bold">Activity</h1>
      {connections.length > 0 && (
        <section className="mt-8">
          <h2 className="text-xl font-bold">Many members on one connection</h2>
          <p className="hint">Usually a campus or hostel network. Look closer if the members are unrelated.</p>
          <div className="mt-3 overflow-x-auto">
            <table className="table">
              <thead><tr><th>Connection</th><th>Members verified</th><th>Latest</th></tr></thead>
              <tbody>{connections.map((c) => <tr key={c.ip_hash}><td className="font-mono">{c.ip_hash}</td><td>{c.members}</td><td>{formatDateTime(c.last_seen)}</td></tr>)}</tbody>
            </table>
          </div>
        </section>
      )}
      <section className="mt-8">
        <h2 className="text-xl font-bold">Suspicious activity</h2>
        <p className="hint">Latest 100. Connections are shown as codes, not addresses.</p>
        <div className="mt-3 max-h-[28rem] overflow-auto">
          <table className="table">
            <thead><tr><th>Time</th><th>Event</th><th>Member</th><th>Connection</th></tr></thead>
            <tbody>
              {(must(events) as Event[]).map((e) => (
                <tr key={e.id}>
                  <td className="whitespace-nowrap">{formatDateTime(e.created_at)}</td>
                  <td>{labels[e.type] ?? e.type}{e.detail && ` (${e.detail})`}</td>
                  <td>{e.voters?.membership_id ?? "–"}</td>
                  <td className="font-mono">{e.ip_hash}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <section className="mt-10">
        <h2 className="text-xl font-bold">Administrator actions</h2>
        <p className="hint">Latest 200. This log can&apos;t be edited or deleted.</p>
        <div className="mt-3 overflow-x-auto">
          <table className="table">
            <thead><tr><th>Time</th><th>Administrator</th><th>Action</th><th>Details</th></tr></thead>
            <tbody>
              {(must(log) as Log[]).map((l) => (
                <tr key={l.id}>
                  <td className="whitespace-nowrap">{formatDateTime(l.created_at)}</td>
                  <td>{l.admin_email}</td>
                  <td>{l.action}</td>
                  <td className="max-w-md font-mono text-xs break-words">{Object.keys(l.details).length ? JSON.stringify(l.details) : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
