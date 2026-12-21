import type { Metadata } from "next";
import { ResultsView } from "@/components/results-view";
import { SiteShell } from "@/components/site";
import { getElection, getResults } from "@/lib/election";
import { formatDateTime } from "@/lib/format";

export const metadata: Metadata = { title: "Results" };

export default async function ResultsPage() {
  const election = await getElection();
  if (!election.results_published_at)
    return (
      <SiteShell election={election}>
        <h1 className="text-3xl font-bold">Results aren&apos;t published yet</h1>
        <p className="mt-4 text-lg">They will appear here once voting has closed and the election committee has approved them.</p>
      </SiteShell>
    );
  return (
    <SiteShell election={election}>
      <h1 className="text-4xl font-bold tracking-tight">Results: {election.title}</h1>
      <p className="mt-3 mb-8 text-muted">
        Voting closed {formatDateTime(election.closed_at ?? election.closes_at)}. Published {formatDateTime(election.results_published_at)}.
      </p>
      <ResultsView results={await getResults()} />
    </SiteShell>
  );
}
