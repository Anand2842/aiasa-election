import type { Results } from "@/lib/election";
import { leaders, percent } from "@/lib/format";
import { CandidatePhoto } from "./candidate-photo";

export function ResultsView({ results }: { results: Results }) {
  return (
    <>
      <dl className="grid gap-x-10 gap-y-4 border-y border-line py-5 sm:grid-cols-3">
        {[
          ["Eligible voters", results.eligible],
          ["Members who voted", results.participated],
          ["Turnout", percent(results.participated, results.eligible)],
        ].map(([label, value]) => (
          <div key={label}>
            <dt className="text-muted">{label}</dt>
            <dd className="text-3xl font-bold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      {results.categories.map((category) => {
        const top = leaders(category.candidates);
        return (
          <section key={category.id} className="mt-10">
            <h2 className="text-2xl font-bold">{category.name}</h2>
            <p className="mt-1 text-muted">{category.ballots} {category.ballots === 1 ? "vote" : "votes"} cast</p>
            {top.length > 1 && <p className="notice-warn mt-4">Tie between {top.map((c) => c.name).join(" and ")}. The election committee decides how it is resolved.</p>}
            <ul className="mt-4 divide-y divide-line border-y border-line">
              {category.candidates.map((c) => (
                <li key={c.id} className="flex items-center gap-4 py-4">
                  <CandidatePhoto path={c.photo_path} name={c.name} className="size-14 shrink-0 rounded-md" />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-4">
                      <strong className="text-lg">
                        {c.name}
                        {top.length === 1 && top[0].id === c.id && (
                          <span className="ml-2 rounded bg-leaf px-2 py-0.5 text-sm font-semibold text-white">Winner</span>
                        )}
                      </strong>
                      <span className="tabular-nums">
                        <strong>{c.votes}</strong> <span className="text-muted">({percent(c.votes, category.ballots)})</span>
                      </span>
                    </div>
                    <div className="mt-2 h-2 rounded-full bg-line" aria-hidden="true">
                      <div className="h-2 rounded-full bg-brand" style={{ width: percent(c.votes, category.ballots) }} />
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </>
  );
}
