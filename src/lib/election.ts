import "server-only";
import { cache } from "react";
import { db, must } from "./supabase";

export type Phase = "draft" | "upcoming" | "live" | "paused" | "closed";

export type Election = {
  title: string;
  opens_at: string;
  closes_at: string;
  status: "draft" | "scheduled" | "paused" | "closed";
  photo_policy: "off" | "optional" | "required";
  support_email: string | null;
  closed_at: string | null;
  results_published_at: string | null;
  phase: Phase;
  started: boolean;
};

/** The database clock decides the phase, never this server's or the voter's. */
export const getElection = cache(async (): Promise<Election> => must(await db().rpc("election_state")));

export type Candidate = {
  id: string;
  category_id: string;
  full_name: string;
  institution: string | null;
  vision: string;
  mission: string;
  goals: string;
  photo_path: string;
  manifesto_path: string;
  is_active: boolean;
  position: number;
};
export type Category = { id: string; name: string; description: string | null; position: number; candidates: Candidate[] };

export const getCategories = cache(async (includeInactive = false): Promise<Category[]> => {
  const data = must(
    await db().from("categories").select("*, candidates(*)").order("position").order("name"),
  ) as Category[];
  return data.map((c) => ({
    ...c,
    candidates: c.candidates
      .filter((x) => includeInactive || x.is_active)
      .sort((a, b) => a.position - b.position || a.full_name.localeCompare(b.full_name)),
  }));
});

export type Results = {
  eligible: number;
  participated: number;
  categories: {
    id: string;
    name: string;
    ballots: number;
    receipts: number;
    candidates: { id: string; name: string; institution: string | null; photo_path: string; votes: number }[];
  }[];
};

/** The database refuses this until voting has closed. */
export async function getResults(): Promise<Results> {
  return must(await db().rpc("election_results"));
}
