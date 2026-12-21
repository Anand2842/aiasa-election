import type { Metadata } from "next";
import Link from "next/link";
import { CodeSignIn } from "@/components/code-sign-in";
import { SiteShell } from "@/components/site";
import { hashToken } from "@/lib/auth";
import { getElection } from "@/lib/election";
import { maskEmail } from "@/lib/format";
import { db, env } from "@/lib/supabase";

export const metadata: Metadata = { title: "Your invitation", robots: { index: false } };

// Opening the link never uses it up, because mail scanners open links too. It is spent only
// when the emailed code is confirmed.
export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const [election, { data: voter }] = await Promise.all([
    getElection(),
    db().from("voters").select("email, invite_used_at").eq("invite_token_hash", hashToken(token)).eq("is_active", true).maybeSingle(),
  ]);

  let body: React.ReactNode;
  if (!voter)
    body = (
      <>
        <h1 className="text-3xl font-bold">This link isn&apos;t valid</h1>
        <p className="mt-4">If you received more than one invitation, only the most recent link works. Open the latest email and try again.</p>
      </>
    );
  else if (voter.invite_used_at)
    body = (
      <>
        <h1 className="text-3xl font-bold">You&apos;ve already used this link</h1>
        <p className="mt-4 mb-6">Each invitation works once. To return to your ballot, sign in with your registered email.</p>
        <Link href="/login" className="btn-primary">Sign in</Link>
      </>
    );
  else if (election.phase === "closed")
    body = <h1 className="text-3xl font-bold">Voting has closed</h1>;
  else
    body = (
      <>
        <h1 className="text-3xl font-bold">Verify it&apos;s you</h1>
        <div className="mt-4">
          <CodeSignIn mode="invite" token={token} siteKey={env("TURNSTILE_SITE_KEY")}>
            <p className="mb-6">
              We&apos;ll email a one-time code to <strong className="break-words">{maskEmail(voter.email)}</strong>, the address on your membership record.
            </p>
          </CodeSignIn>
        </div>
      </>
    );
  return (
    <SiteShell election={election}>
      <div className="mx-auto max-w-md">{body}</div>
    </SiteShell>
  );
}
