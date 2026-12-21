import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { BallotPaper } from "@/components/ballot-paper";
import { SiteShell } from "@/components/site";
import { requireVoter } from "@/lib/auth";
import { getCategories, getElection } from "@/lib/election";
import { db, must, publicFile } from "@/lib/supabase";

export const metadata: Metadata = { title: "Vote" };

export default async function CategoryPage({ params }: { params: Promise<{ categoryId: string }> }) {
  const voter = await requireVoter();
  const { categoryId } = await params;
  const [election, categories] = await Promise.all([getElection(), getCategories()]);
  const category = categories.find((c) => c.id === categoryId);
  if (!category) notFound();
  const receipt = must(await db().from("vote_receipts").select("category_id").eq("voter_id", voter.id).eq("category_id", categoryId)) as unknown[];
  if (election.phase !== "live" || receipt.length) redirect("/vote");

  return (
    <SiteShell election={election}>
      <div className="mx-auto max-w-2xl">
        <Link href="/vote" className="link">Back to my ballot</Link>
        <h1 className="mt-5 text-3xl font-bold">{category.name}</h1>
        <p className="mt-2 text-lg">Choose one candidate.</p>
        <BallotPaper
          category={{ id: category.id, name: category.name }}
          candidates={category.candidates.map((c) => ({
            id: c.id,
            name: c.full_name,
            institution: c.institution,
            photo: publicFile(c.photo_path),
          }))}
        />
      </div>
    </SiteShell>
  );
}
