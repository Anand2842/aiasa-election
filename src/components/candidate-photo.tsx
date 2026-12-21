import { publicFile } from "@/lib/supabase";

export function CandidatePhoto({ path, name, className }: { path: string; name: string; className: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={publicFile(path)} alt={`Photograph of ${name}`} loading="lazy" className={`bg-wash object-cover ${className}`} />;
}
