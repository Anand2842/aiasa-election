import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { CodeSignIn } from "@/components/code-sign-in";
import { SiteShell } from "@/components/site";
import { getAdmin } from "@/lib/auth";
import { env } from "@/lib/supabase";

export const metadata: Metadata = { title: "Admin sign in", robots: { index: false } };

export default async function AdminLogin() {
  if (await getAdmin()) redirect("/admin");
  return (
    <SiteShell>
      <div className="mx-auto max-w-md">
        <h1 className="mb-6 text-3xl font-bold">Administrator sign in</h1>
        <CodeSignIn mode="admin" siteKey={env("TURNSTILE_SITE_KEY")} />
      </div>
    </SiteShell>
  );
}
