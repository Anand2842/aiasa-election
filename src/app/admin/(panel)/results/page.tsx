import { publishResults } from "@/app/actions/admin";
import { ConfirmButton } from "@/components/admin-forms";
import { ResultsView } from "@/components/results-view";
import { requireAdmin } from "@/lib/auth";
import { getElection, getResults } from "@/lib/election";
import { formatDateTime } from "@/lib/format";

const Download = ({ type, format, children }: { type: string; format: string; children: React.ReactNode }) => (
  <a className="btn-quiet btn-sm" href={`/admin/export?type=${type}&format=${format}`}>{children}</a>
);

export default async function AdminResults() {
  await requireAdmin();
  const election = await getElection();
  const closed = election.phase === "closed";
  const results = closed ? await getResults() : null;
  const mismatch = results?.categories.filter((c) => c.ballots !== c.receipts) ?? [];

  return (
    <>
      <h1 className="text-3xl font-bold">Results and reports</h1>
      <section className="mt-6">
        <h2 className="text-lg font-bold">Participation report</h2>
        <p className="hint">Who was invited, verified and voted in each category. Never how they voted.</p>
        <div className="mt-3 flex gap-3">
          <Download type="participation" format="pdf">PDF</Download>
          <Download type="participation" format="csv">CSV</Download>
        </div>
      </section>
      <section className="mt-8">
        <h2 className="text-lg font-bold">Election results</h2>
        {!results ? (
          <p className="notice mt-3">Sealed until voting closes. The database refuses to count ballots before then.</p>
        ) : (
          <>
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <Download type="results" format="pdf">PDF</Download>
              <Download type="results" format="csv">CSV</Download>
              {!election.results_published_at && (
                <ConfirmButton action={publishResults} small label="Publish results" title="Publish these results?" body="Everyone will be able to see the totals and winners. Publishing can't be undone." disabled={mismatch.length > 0} />
              )}
            </div>
            <p className={`mt-4 ${mismatch.length ? "notice-error" : "text-muted"}`}>
              {mismatch.length
                ? `Ballots and voter receipts don't match in ${mismatch.map((c) => c.name).join(", ")}. Don't publish; investigate first.`
                : "Integrity check passed: every category has exactly one ballot per voter receipt."}
              {election.results_published_at && ` Published ${formatDateTime(election.results_published_at)}.`}
            </p>
            <div className="mt-6"><ResultsView results={results} /></div>
          </>
        )}
      </section>
    </>
  );
}
