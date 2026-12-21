import Link from "next/link";
import { ImportForm } from "@/components/admin-forms";
import { requireAdmin } from "@/lib/auth";
import { getElection } from "@/lib/election";

export default async function ImportPage() {
  await requireAdmin();
  const { started } = await getElection();
  return (
    <div className="max-w-3xl">
      <Link href="/admin/voters" className="link">All voters</Link>
      <h1 className="mt-4 text-3xl font-bold">Import members</h1>
      {started ? (
        <p className="notice mt-6">Voting has started, so the voter list is frozen.</p>
      ) : (
        <>
          <p className="mt-4">
            The first row must contain these column names: <strong>membership_id, full_name, email, membership_status</strong>. The columns <strong>mobile</strong> and <strong>institution</strong> are optional. Only rows with status &ldquo;active&rdquo; are added.
          </p>
          <p className="mt-3 mb-6 text-muted">You&apos;ll see a preview first. Importing never changes or removes members who are already registered.</p>
          <ImportForm />
        </>
      )}
    </div>
  );
}
