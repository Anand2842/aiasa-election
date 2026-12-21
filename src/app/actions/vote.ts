"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireVoter } from "@/lib/auth";
import { getElection } from "@/lib/election";
import { toJpeg } from "@/lib/files";
import { logEvent, withinLimit } from "@/lib/security";
import { db, must } from "@/lib/supabase";

const messages: Record<string, string> = {
  not_open: "Voting isn't open right now, so your vote was not recorded.",
  not_eligible: "Your membership isn't eligible to vote. Please contact election support.",
  photo_required: "Please submit your verification photo before voting.",
  invalid_candidate: "That candidate isn't available in this category.",
  already_voted: "You have already voted in this category. Your first vote stands.",
};

export async function castVote(categoryId: string, candidateId: string): Promise<{ error: string }> {
  const voter = await requireVoter();
  const ids = z.object({ categoryId: z.uuid(), candidateId: z.uuid() }).safeParse({ categoryId, candidateId });
  if (!ids.success) return { error: messages.invalid_candidate };
  if (!(await withinLimit(`vote:${voter.id}`, 40, 600)))
    return { error: "Too many attempts. Please wait a few minutes and try again." };

  const outcome = must(
    await db().rpc("cast_vote", {
      p_auth_user_id: voter.auth_user_id,
      p_category_id: ids.data.categoryId,
      p_candidate_id: ids.data.candidateId,
    }),
  ) as string;
  if (outcome === "already_voted") await logEvent("duplicate_vote", { voterId: voter.id });
  if (outcome !== "ok") return { error: messages[outcome] };
  redirect(`/vote?recorded=${ids.data.categoryId}`);
}

export async function uploadPhoto(_: unknown, form: FormData): Promise<{ error: string }> {
  const voter = await requireVoter();
  const election = await getElection();
  if (election.photo_policy === "off" || election.phase === "closed") return { error: "Photos are not being accepted." };
  if (voter.photo_status === "approved") return { error: "Your photo has already been approved." };
  if (!(await withinLimit(`photo:${voter.id}`, 15, 3600))) return { error: "Too many uploads. Please try again later." };

  const file = form.get("photo");
  if (!(file instanceof File) || !file.size) return { error: "Take or choose a photo first." };
  let jpeg: Buffer;
  try {
    jpeg = await toJpeg(file, 1024);
  } catch {
    return { error: "We couldn't read that file. Please use a JPG or PNG photo." };
  }
  const client = db();
  must(
    await client.storage
      .from("voter-photos")
      .upload(`${voter.id}.jpg`, jpeg, { contentType: "image/jpeg", upsert: true, cacheControl: "0" }),
  );
  must(await client.from("voters").update({ photo_status: "submitted" }).eq("id", voter.id).select("id"));
  revalidatePath("/vote");
  redirect("/vote");
}
