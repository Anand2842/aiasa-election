import Link from "next/link";
import { deleteCategory, saveCategory } from "@/app/actions/admin";
import { ActionForm, ConfirmButton } from "@/components/admin-forms";
import { CandidatePhoto } from "@/components/candidate-photo";
import { requireAdmin } from "@/lib/auth";
import { getCategories, getElection, type Category } from "@/lib/election";

function CategoryForm({ category, next }: { category?: Category; next: number }) {
  return (
    <ActionForm action={saveCategory} submit={category ? "Save category" : "Add category"} className="mt-4 max-w-lg space-y-4">
      <input type="hidden" name="id" value={category?.id ?? ""} />
      <label className="label">Name<input name="name" className="field font-normal" defaultValue={category?.name} placeholder="National President" required /></label>
      <label className="label">Description (optional)<input name="description" className="field font-normal" defaultValue={category?.description ?? ""} /></label>
      <label className="label">Order on the ballot<input name="position" type="number" min={0} max={999} className="field max-w-28 font-normal" defaultValue={category?.position ?? next} required /></label>
    </ActionForm>
  );
}

export default async function CandidatesPage() {
  await requireAdmin();
  const [election, categories] = await Promise.all([getElection(), getCategories(true)]);
  const locked = election.started;
  return (
    <>
      <h1 className="text-3xl font-bold">Categories and candidates</h1>
      {locked && <p className="notice mt-4">Voting has started, so categories and candidates are locked.</p>}
      {categories.map((c) => (
        <section key={c.id} className="mt-10">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-xl font-bold">{c.name}</h2>
            {!locked && <Link className="btn-quiet btn-sm" href={`/admin/candidates/edit?category=${c.id}`}>Add candidate</Link>}
          </div>
          <ul className="mt-3 divide-y divide-line border-y border-line">
            {c.candidates.map((x) => (
              <li key={x.id} className="flex items-center gap-4 py-3">
                <CandidatePhoto path={x.photo_path} name={x.full_name} className="size-12 rounded-md" />
                <div className="min-w-0 flex-1">
                  <strong className="block">{x.full_name}</strong>
                  <span className="text-sm text-muted">{x.is_active ? x.institution : "Inactive: not on the ballot"}</span>
                </div>
                {!locked && <Link className="link" href={`/admin/candidates/edit?id=${x.id}`}>Edit<span className="sr-only"> {x.full_name}</span></Link>}
              </li>
            ))}
            {!c.candidates.length && <li className="py-4 text-muted">No candidates yet.</li>}
          </ul>
          {!locked && (
            <details className="mt-3">
              <summary className="link w-fit cursor-pointer py-1">Edit category</summary>
              <CategoryForm category={c} next={0} />
              {!c.candidates.length && (
                <div className="mt-4">
                  <ConfirmButton small action={deleteCategory} fields={{ id: c.id }} label="Delete category" title={`Delete ${c.name}?`} body="It has no candidates, so nothing else is affected." />
                </div>
              )}
            </details>
          )}
        </section>
      ))}
      {!locked && (
        <section className="panel mt-12">
          <h2 className="text-xl font-bold">Add a category</h2>
          <CategoryForm key={categories.length} next={categories.length + 1} />
        </section>
      )}
    </>
  );
}
