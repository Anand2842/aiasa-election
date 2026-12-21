import { audit, getAdmin } from "@/lib/auth";
import { db } from "@/lib/supabase";

/** The only way to see a voter's photo. The storage bucket is private. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const admin = await getAdmin();
  if (!admin) return new Response("Not found", { status: 404 });
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return new Response("Not found", { status: 404 });
  const { data } = await db().storage.from("voter-photos").download(`${id}.jpg`);
  if (!data) return new Response("Not found", { status: 404 });
  await audit(admin.email, "photo.view", { voter_id: id });
  return new Response(data, { headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, no-store" } });
}
