import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CandidatePhoto } from "@/components/candidate-photo";
import { SiteShell } from "@/components/site";
import { getCategories, getElection } from "@/lib/election";
import { publicFile } from "@/lib/supabase";

type Props = { params: Promise<{ id: string }> };

async function load({ params }: Props) {
  const { id } = await params;
  const election = await getElection();
  if (election.phase === "draft") notFound();
  for (const category of await getCategories()) {
    const candidate = category.candidates.find((c) => c.id === id);
    if (candidate) return { election, category, candidate };
  }
  notFound();
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  return { title: (await load(props)).candidate.full_name };
}

export default async function CandidatePage(props: Props) {
  const { election, category, candidate } = await load(props);
  return (
    <SiteShell election={election}>
      <Link href="/#candidates" className="link">All candidates</Link>
      <div className="mt-6 flex flex-col gap-6 sm:flex-row sm:items-end">
        <CandidatePhoto path={candidate.photo_path} name={candidate.full_name} className="aspect-square w-40 rounded-lg" />
        <div>
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{candidate.full_name}</h1>
          <p className="mt-2 text-lg">Candidate for {category.name}</p>
          {candidate.institution && <p className="text-muted">{candidate.institution}</p>}
        </div>
      </div>
      <div className="mt-10 max-w-2xl space-y-8">
        {([["Vision", candidate.vision], ["Mission", candidate.mission], ["Goals and objectives", candidate.goals]] as const).map(([title, body]) => (
          <section key={title}>
            <h2 className="text-xl font-bold">{title}</h2>
            <p className="mt-2 text-lg leading-relaxed whitespace-pre-line">{body}</p>
          </section>
        ))}
        <a href={publicFile(candidate.manifesto_path)} target="_blank" rel="noopener" className="btn-quiet">
          Read the full manifesto (PDF)
        </a>
      </div>
    </SiteShell>
  );
}
