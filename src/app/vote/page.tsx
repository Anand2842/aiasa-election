import type { Metadata } from "next";
import Link from "next/link";
import { signOut } from "@/app/actions/auth";
import { PhaseBadge, SiteShell, Tick } from "@/components/site";
import { requireVoter } from "@/lib/auth";
import { getCategories, getElection } from "@/lib/election";
import { formatDate, formatTime } from "@/lib/format";
import { db, must } from "@/lib/supabase";

export const metadata: Metadata = { title: "My ballot" };

export default async function BallotPage({ searchParams }: { searchParams: Promise<{ recorded?: string }> }) {
  const voter = await requireVoter();
  const [election, categories, receipts, { recorded }] = await Promise.all([
    getElection(),
    getCategories(),
    db().from("vote_receipts").select("category_id").eq("voter_id", voter.id),
    searchParams,
  ]);
  const voted = new Set((must(receipts) as { category_id: string }[]).map((r) => r.category_id));
  const left = categories.filter((c) => !voted.has(c.id)).length;
  const justRecorded = categories.find((c) => c.id === recorded && voted.has(c.id));
  const needsPhoto = election.photo_policy !== "off" && ["none", "rejected"].includes(voter.photo_status);
  const photoBlocks = needsPhoto && election.photo_policy === "required";

  return (
    <SiteShell
      election={election}
      action={
        <form action={signOut}>
          <button className="btn-quiet btn-sm">Sign out</button>
        </form>
      }
    >
      <div className="mx-auto max-w-2xl">
        {justRecorded && (
          <p role="status" className="mb-8 flex items-center gap-3 rounded-md bg-leaf px-4 py-3.5 text-lg font-semibold text-white">
            <Tick className="size-6 shrink-0" /> Your vote for {justRecorded.name} is recorded.
          </p>
        )}
        <PhaseBadge phase={election.phase} />
        <h1 className="mt-3 text-3xl font-bold">{voter.full_name}</h1>
        <p className="mt-1 text-muted">Membership {voter.membership_id}</p>

        <p className="mt-6 text-lg">
          {election.phase === "live" &&
            (left
              ? `${left} of ${categories.length} ${categories.length === 1 ? "category" : "categories"} left to vote in. Voting closes at ${formatTime(election.closes_at)}.`
              : "You have voted in every category. Thank you.")}
          {election.phase === "upcoming" && `You're verified. Voting opens on ${formatDate(election.opens_at)} at ${formatTime(election.opens_at)}.`}
          {election.phase === "paused" && "Voting is paused by the election committee. Votes already cast are safe. Please check back soon."}
          {election.phase === "closed" && "Voting has closed."}
          {election.phase === "draft" && "You're verified. The election is still being prepared."}
        </p>

        {election.phase !== "closed" && election.photo_policy !== "off" && voter.photo_status !== "approved" && (
          <div className={`mt-6 flex flex-wrap items-center justify-between gap-3 ${photoBlocks ? "notice-warn" : "notice"}`}>
            <span>
              {voter.photo_status === "submitted" && "Your verification photo is submitted."}
              {voter.photo_status === "rejected" && "Your photo wasn't accepted. Please submit a clearer one."}
              {voter.photo_status === "none" &&
                (photoBlocks ? "Submit a verification photo to unlock voting." : "You can add a verification photo. It's optional.")}
            </span>
            <Link href="/vote/photo" className="link">{voter.photo_status === "submitted" ? "Replace photo" : "Add photo"}</Link>
          </div>
        )}

        {election.phase !== "draft" && (
          <ul className="mt-8 divide-y divide-line border-y border-line">
            {categories.map((c) => (
              <li key={c.id} className="flex min-h-20 items-center justify-between gap-4 py-4">
                <div>
                  <h2 className="text-lg font-bold">{c.name}</h2>
                  <p className="text-muted">
                    {c.candidates.length} {c.candidates.length === 1 ? "candidate" : "candidates"}
                  </p>
                </div>
                {voted.has(c.id) ? (
                  <span className="flex items-center gap-1.5 font-semibold text-leaf"><Tick /> Voted</span>
                ) : election.phase === "live" && !photoBlocks ? (
                  <Link href={`/vote/${c.id}`} className="btn-primary">Vote<span className="sr-only"> for {c.name}</span></Link>
                ) : (
                  <span className="text-muted">{election.phase === "closed" ? "Not voted" : "Not yet"}</span>
                )}
              </li>
            ))}
          </ul>
        )}
        {election.results_published_at && <Link href="/results" className="btn-primary mt-8">See the results</Link>}
      </div>
    </SiteShell>
  );
}
