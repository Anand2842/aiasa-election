import type { Metadata } from "next";
import { signOut } from "@/app/actions/auth";
import { AdminNav } from "@/components/admin-nav";
import { PhaseBadge, Wordmark } from "@/components/site";
import { requireAdmin } from "@/lib/auth";
import { getElection } from "@/lib/election";

export const metadata: Metadata = { title: "Admin", robots: { index: false } };

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireAdmin();
  const { phase } = await getElection();
  return (
    <>
      <header className="border-b border-line">
        <div className="h-1 bg-gold" />
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
          <Wordmark href="/admin" sub="Election administration" />
          <div className="flex items-center gap-3">
            <PhaseBadge phase={phase} />
            <form action={signOut}><button className="btn-quiet btn-sm">Sign out</button></form>
          </div>
        </div>
        <AdminNav />
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">{children}</main>
    </>
  );
}
