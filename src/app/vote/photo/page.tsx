import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { PhotoForm } from "@/components/photo-form";
import { SiteShell } from "@/components/site";
import { requireVoter } from "@/lib/auth";
import { getElection } from "@/lib/election";

export const metadata: Metadata = { title: "Verification photo" };

export default async function PhotoPage() {
  const [voter, election] = await Promise.all([requireVoter(), getElection()]);
  if (election.photo_policy === "off" || election.phase === "closed" || voter.photo_status === "approved") redirect("/vote");
  return (
    <SiteShell election={election}>
      <div className="mx-auto max-w-md">
        <Link href="/vote" className="link">Back to my ballot</Link>
        <h1 className="mt-5 text-3xl font-bold">Verification photo</h1>
        <p className="mt-4 mb-6">
          Take a selfie or upload a clear photo of your face. Only election administrators can see it, and only to confirm your membership. It is never linked to how you vote.
        </p>
        <PhotoForm />
      </div>
    </SiteShell>
  );
}
