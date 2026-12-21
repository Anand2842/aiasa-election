import Link from "next/link";
import { CandidatePhoto } from "@/components/candidate-photo";
import { PhaseBadge, SiteShell } from "@/components/site";
import { getVoter } from "@/lib/auth";
import { getCategories, getElection } from "@/lib/election";
import { formatDate, formatTime } from "@/lib/format";

export default async function Home() {
  const [election, all, voter] = await Promise.all([getElection(), getCategories(), getVoter()]);
  const categories = election.phase === "draft" ? [] : all;
  const vote = voter ? { href: "/vote", label: "Go to my ballot" } : { href: "/login", label: "Sign in" };

  return (
    <SiteShell election={election} action={<Link href={vote.href} className="btn-quiet btn-sm">{vote.label}</Link>}>
      <section>
        <PhaseBadge phase={election.phase} />
        <h1 className="mt-4 text-4xl font-bold tracking-tight sm:text-5xl">{election.title}</h1>
        <p className="mt-4 text-xl">
          {formatDate(election.opens_at)}, {formatTime(election.opens_at)} to {formatTime(election.closes_at)}
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          {election.results_published_at ? (
            <Link href="/results" className="btn-primary">See the results</Link>
          ) : election.phase === "closed" ? (
            <p className="notice">Results will appear here once the election committee publishes them.</p>
          ) : (
            <Link href={vote.href} className="btn-primary">{election.phase === "live" ? "Vote now" : vote.label}</Link>
          )}
        </div>
      </section>

      {election.phase !== "closed" && (
        <section className="mt-12 border-t border-line pt-8">
          <h2 className="text-2xl font-bold">How to vote</h2>
          <ol className="mt-5 grid gap-5 sm:grid-cols-3">
            {[
              ["Open your invitation", "Every registered member gets a personal link by email."],
              ["Verify your email", "We send a one-time code to the address on your membership record."],
              ["Cast your votes", "Choose one candidate per category. You can return for the rest until voting closes."],
            ].map(([title, body], i) => (
              <li key={title} className="flex gap-3">
                <span className="text-2xl font-bold text-brand tabular-nums">{i + 1}</span>
                <span>
                  <strong className="block">{title}</strong>
                  <span className="text-muted">{body}</span>
                </span>
              </li>
            ))}
          </ol>
          <p className="mt-6 text-muted">
            Already used your invitation link? <Link className="link" href="/login">Sign in with your registered email</Link>.
          </p>
        </section>
      )}

      <section id="candidates" className="mt-12 border-t border-line pt-8">
        <h2 className="text-2xl font-bold">Candidates</h2>
        {!categories.length && <p className="mt-3 text-muted">Candidates will be listed here once nominations are final.</p>}
        {categories.map((category) => (
          <div key={category.id} className="mt-8">
            <h3 className="text-lg font-bold">{category.name}</h3>
            {category.description && <p className="mt-1 text-muted">{category.description}</p>}
            <ul className="mt-3 divide-y divide-line border-y border-line">
              {category.candidates.map((c) => (
                <li key={c.id}>
                  <Link href={`/candidates/${c.id}`} className="flex items-center gap-4 py-4 hover:bg-wash">
                    <CandidatePhoto path={c.photo_path} name={c.full_name} className="size-16 shrink-0 rounded-md" />
                    <span className="min-w-0 flex-1">
                      <strong className="block text-lg">{c.full_name}</strong>
                      {c.institution && <span className="block text-muted">{c.institution}</span>}
                    </span>
                    <span className="link shrink-0 pr-2">Proposals</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </section>
    </SiteShell>
  );
}
