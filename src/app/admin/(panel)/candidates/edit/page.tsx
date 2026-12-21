import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { saveCandidate } from "@/app/actions/admin";
import { ActionForm } from "@/components/admin-forms";
import { CandidatePhoto } from "@/components/candidate-photo";
import { PhotoInput } from "@/components/photo-input";
import { requireAdmin } from "@/lib/auth";
import { getCategories, getElection } from "@/lib/election";
import { publicFile } from "@/lib/supabase";

export default async function EditCandidate({ searchParams }: { searchParams: Promise<{ id?: string; category?: string }> }) {
  await requireAdmin();
  const { id, category } = await searchParams;
  const [election, categories] = await Promise.all([getElection(), getCategories(true)]);
  if (election.started) redirect("/admin/candidates");
  const c = id ? categories.flatMap((x) => x.candidates).find((x) => x.id === id) : undefined;
  if (id && !c) notFound();

  return (
    <div className="max-w-2xl">
      <Link href="/admin/candidates" className="link">All candidates</Link>
      <h1 className="mt-4 text-3xl font-bold">{c ? c.full_name : "Add candidate"}</h1>
      <ActionForm action={saveCandidate} submit="Save candidate" className="mt-6 space-y-5">
        <input type="hidden" name="id" value={c?.id ?? ""} />
        <label className="label">
          Category
          <select name="category_id" className="field font-normal" defaultValue={c?.category_id ?? category}>
            {categories.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
        </label>
        <label className="label">Full name<input name="full_name" className="field font-normal" defaultValue={c?.full_name} required /></label>
        <label className="label">Institution (optional)<input name="institution" className="field font-normal" defaultValue={c?.institution ?? ""} /></label>
        <div>
          <span className="label mb-1.5">Photograph</span>
          {c && <CandidatePhoto path={c.photo_path} name={c.full_name} className="mb-3 size-28 rounded-md" />}
          <PhotoInput name="photo" required={!c} />
          {c && <p className="hint">Leave empty to keep the current photograph.</p>}
        </div>
        <label className="label">Vision<textarea name="vision" rows={4} className="field font-normal" defaultValue={c?.vision} required /></label>
        <label className="label">Mission<textarea name="mission" rows={4} className="field font-normal" defaultValue={c?.mission} required /></label>
        <label className="label">Goals and objectives<textarea name="goals" rows={6} className="field font-normal" defaultValue={c?.goals} required /></label>
        <label className="label">
          Manifesto (PDF, up to 4 MB)
          <input type="file" name="manifesto" accept="application/pdf" className="field font-normal" required={!c} />
          {c && <span className="hint block font-normal">Leave empty to keep the <a className="link" href={publicFile(c.manifesto_path)} target="_blank" rel="noopener">current manifesto</a>.</span>}
        </label>
        <label className="label">Order in the category<input name="position" type="number" min={0} max={999} className="field max-w-28 font-normal" defaultValue={c?.position ?? 0} required /><span className="hint block font-normal">Candidates with the same number are listed alphabetically.</span></label>
        <label className="flex min-h-11 items-center gap-3">
          <input type="checkbox" name="is_active" defaultChecked={c?.is_active ?? true} className="size-5 accent-brand" /> On the ballot
        </label>
      </ActionForm>
    </div>
  );
}
