import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { CodeSignIn } from "@/components/code-sign-in";
import { SiteShell } from "@/components/site";
import { getVoter } from "@/lib/auth";
import { getElection } from "@/lib/election";
import { env } from "@/lib/supabase";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage() {
  if (await getVoter()) redirect("/vote");
  const election = await getElection();
  return (
    <SiteShell election={election}>
      <div className="mx-auto max-w-md">
        <h1 className="text-3xl font-bold">Sign in to vote</h1>
        <p className="mt-4 mb-6">
          First time here? Open the personal link in your invitation email instead. After that, you can sign in from any device with a code.
        </p>
        <CodeSignIn mode="login" siteKey={env("TURNSTILE_SITE_KEY")} />
      </div>
    </SiteShell>
  );
}
