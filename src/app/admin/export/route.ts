import type { NextRequest } from "next/server";
import { audit, getAdmin } from "@/lib/auth";
import { getCategories, getElection, getResults } from "@/lib/election";
import { formatDateTime, leaders, percent } from "@/lib/format";
import { toCsv, toPdf, type Section } from "@/lib/reports";
import { db, must } from "@/lib/supabase";

type Person = { membership_id: string; full_name: string; institution: string | null; active: boolean; invited: boolean; verified: boolean; photo_status: string; voted: string[] };
const yes = (b: boolean) => (b ? "Yes" : "No");

export async function GET(request: NextRequest) {
  const admin = await getAdmin();
  if (!admin) return new Response("Not found", { status: 404 });
  const type = request.nextUrl.searchParams.get("type") === "results" ? "results" : "participation";
  const format = request.nextUrl.searchParams.get("format") === "csv" ? "csv" : "pdf";
  const election = await getElection();
  const meta = [`Voting: ${formatDateTime(election.opens_at)} to ${formatDateTime(election.closed_at ?? election.closes_at)}`, `Generated ${formatDateTime(new Date().toISOString())}`];

  let csv: (string | number)[][];
  let sections: Section[];
  if (type === "participation") {
    const categories = await getCategories(true);
    const people = must(await db().rpc("participation_report")) as Person[];
    const columns = ["Membership ID", "Name", "Institution", "Eligible", "Invited", "Verified", "Photo", ...categories.map((c) => c.name)];
    const rows = people.map((p) => [p.membership_id, p.full_name, p.institution ?? "", yes(p.active), yes(p.invited), yes(p.verified), p.photo_status, ...categories.map((c) => yes(p.voted.includes(c.id)))]);
    csv = [columns, ...rows];
    const fixed = [0.11, 0.17, 0.17, 0.06, 0.06, 0.06, 0.08];
    const rest = 1 - fixed.reduce((a, b) => a + b, 0);
    const voted = people.filter((p) => p.voted.length).length;
    const eligible = people.filter((p) => p.active || p.voted.length).length;
    sections = [{ note: `${eligible} eligible. ${people.filter((p) => p.active && p.verified).length} verified. ${voted} voted (${percent(voted, eligible)} turnout).`, columns, widths: [...fixed, ...categories.map(() => rest / categories.length)], rows }];
  } else {
    if (election.phase !== "closed") return new Response("Results are sealed until voting closes.", { status: 403 });
    const results = await getResults();
    meta.push(
      `${results.eligible} eligible voters. ${results.participated} voted (${percent(results.participated, results.eligible)} turnout).`,
      election.results_published_at ? `Published ${formatDateTime(election.results_published_at)}` : "PROVISIONAL: not yet published",
    );
    const table = results.categories.map((c) => {
      const top = leaders(c.candidates);
      return { c, rows: c.candidates.map((x) => [x.name, x.institution ?? "", x.votes, percent(x.votes, c.ballots), top.includes(x) ? (top.length === 1 ? "Winner" : "Tied") : ""]) };
    });
    csv = [
      ["Category", "Candidate", "Institution", "Votes", "Percentage", "Outcome"],
      ...table.flatMap(({ c, rows }) => rows.map((r) => [c.name, ...r])),
      [],
      ["Eligible voters", results.eligible],
      ["Members who voted", results.participated],
      ["Turnout", percent(results.participated, results.eligible)],
    ];
    sections = table.map(({ c, rows }) => ({ heading: c.name, note: `${c.ballots} votes cast (${percent(c.ballots, results.eligible)} of eligible voters)`, columns: ["Candidate", "Institution", "Votes", "Percentage", "Outcome"], widths: [0.34, 0.34, 0.1, 0.11, 0.11], rows }));
  }

  await audit(admin.email, "report.export", { type, format });
  const title = `${election.title}: ${type === "results" ? "Results" : "Participation"}`;
  const body = format === "csv" ? toCsv(csv) : Buffer.from(await toPdf(title, meta, sections));
  return new Response(body, {
    headers: {
      "Content-Type": format === "csv" ? "text/csv; charset=utf-8" : "application/pdf",
      "Content-Disposition": `attachment; filename="aiasa-${type}.${format}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
