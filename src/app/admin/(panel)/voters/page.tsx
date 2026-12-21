import Link from "next/link";
import { InviteButton } from "@/components/admin-forms";
import { requireAdmin } from "@/lib/auth";
import { getElection } from "@/lib/election";
import { db } from "@/lib/supabase";

const PAGE = 50;
const filters = { all: "All", uninvited: "Not invited", unverified: "Not verified", verified: "Verified", photos: "Photos to review", inactive: "Deactivated" };
type Row = { id: string; membership_id: string; full_name: string; email: string; is_active: boolean; invite_sent_at: string | null; verified_at: string | null; photo_status: string; vote_receipts: { category_id: string }[] };

export default async function VotersPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireAdmin();
  const params = await searchParams;
  const show = params.show && params.show in filters ? params.show : "all";
  const q = (params.q ?? "").replace(/[^\p{L}\p{N}\s@.+_-]/gu, "").trim().slice(0, 80);
  const page = Math.max(1, Number(params.page) || 1);

  const client = db();
  let query = client
    .from("voters")
    .select("id, membership_id, full_name, email, is_active, invite_sent_at, verified_at, photo_status, vote_receipts(category_id)", { count: "exact" });
  if (q) query = query.or(`full_name.ilike."%${q}%",membership_id.ilike."%${q}%",email.ilike."%${q}%"`);
  if (show === "uninvited") query = query.is("invite_sent_at", null).eq("is_active", true);
  if (show === "unverified") query = query.is("verified_at", null).eq("is_active", true);
  if (show === "verified") query = query.not("verified_at", "is", null);
  if (show === "photos") query = query.eq("photo_status", "submitted");
  if (show === "inactive") query = query.eq("is_active", false);

  const [election, list, categories, waiting] = await Promise.all([
    getElection(),
    query.order("membership_id").range((page - 1) * PAGE, page * PAGE - 1),
    client.from("categories").select("id", { count: "exact", head: true }),
    client.from("voters").select("id", { count: "exact", head: true }).eq("is_active", true).is("invite_sent_at", null).is("invite_used_at", null),
  ]);
  const rows = (list.data ?? []) as Row[];
  const total = list.count ?? 0;
  const href = (p: Record<string, string | number>) => `/admin/voters?${new URLSearchParams({ show, q, ...Object.fromEntries(Object.entries(p).map(([k, v]) => [k, String(v)])) })}`;

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <h1 className="text-3xl font-bold">Voters</h1>
        <div className="flex flex-wrap gap-3">
          {!election.started && <Link href="/admin/voters/import" className="btn-quiet">Import members</Link>}
          <InviteButton waiting={waiting.count ?? 0} />
        </div>
      </div>
      <form className="mt-6 flex max-w-lg gap-3" role="search">
        <input type="hidden" name="show" value={show} />
        <input name="q" type="search" defaultValue={q} aria-label="Search voters" placeholder="Name, membership ID or email" className="field mt-0" />
        <button className="btn-quiet">Search</button>
      </form>
      <div className="mt-4 flex flex-wrap gap-x-5 gap-y-1">
        {Object.entries(filters).map(([key, label]) => (
          <Link key={key} href={href({ show: key, page: 1 })} aria-current={key === show ? "true" : undefined}
            className={`py-2 ${key === show ? "font-bold text-ink underline decoration-2 underline-offset-8" : "text-muted hover:text-ink"}`}>
            {label}
          </Link>
        ))}
      </div>
      <p className="mt-4 text-sm text-muted">{total} {total === 1 ? "member" : "members"}</p>
      <div className="mt-2 overflow-x-auto">
        <table className="table">
          <thead><tr><th>ID</th><th>Name</th><th>Email</th><th>Invited</th><th>Verified</th><th>Photo</th><th>Voted</th></tr></thead>
          <tbody>
            {rows.map((v) => (
              <tr key={v.id} className={v.is_active ? "" : "text-muted"}>
                <td className="whitespace-nowrap">{v.membership_id}</td>
                <td><Link className="link" href={`/admin/voters/${v.id}`}>{v.full_name}</Link>{!v.is_active && " (deactivated)"}</td>
                <td>{v.email}</td>
                <td>{v.invite_sent_at ? "Yes" : "No"}</td>
                <td>{v.verified_at ? "Yes" : "No"}</td>
                <td>{v.photo_status === "none" ? "–" : v.photo_status}</td>
                <td>{v.vote_receipts.length} of {categories.count ?? 0}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!rows.length && <p className="mt-6 text-muted">No members match.</p>}
      {total > PAGE && (
        <div className="mt-6 flex items-center gap-4">
          {page > 1 && <Link className="btn-quiet btn-sm" href={href({ page: page - 1 })}>Previous</Link>}
          <span className="text-sm text-muted">Page {page} of {Math.ceil(total / PAGE)}</span>
          {page * PAGE < total && <Link className="btn-quiet btn-sm" href={href({ page: page + 1 })}>Next</Link>}
        </div>
      )}
    </>
  );
}
