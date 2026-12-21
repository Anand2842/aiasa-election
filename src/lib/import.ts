import Papa from "papaparse";
import { readSheet } from "read-excel-file/node";
import { z } from "zod";

export const HEADERS = ["membership_id", "full_name", "email", "mobile", "institution", "membership_status"] as const;
type Header = (typeof HEADERS)[number];
const REQUIRED: Header[] = ["membership_id", "full_name", "email", "membership_status"];

export type VoterRow = { membership_id: string; full_name: string; email: string; mobile: string | null; institution: string | null };
export type Issue = { row: number; id: string; problem: string };

export const normalizeId = (s: string) => s.replace(/\s/g, "").toUpperCase();

export async function readTable(name: string, bytes: Buffer): Promise<string[][]> {
  if (/\.xlsx$/i.test(name)) {
    const rows = await readSheet(bytes);
    return rows.map((r) => r.map((cell) => (cell == null ? "" : String(cell).trim())));
  }
  if (/\.csv$/i.test(name)) {
    const text = bytes.toString("utf8").replace(/^\uFEFF/, "");
    return Papa.parse<string[]>(text, { skipEmptyLines: "greedy" }).data.map((r) => r.map((c) => c.trim()));
  }
  throw new Error("Use a .csv or .xlsx file.");
}

export function validateTable(table: string[][]) {
  const header = (table[0] ?? []).map((h) => h.toLowerCase().replace(/[\s-]+/g, "_"));
  const missing = REQUIRED.filter((h) => !header.includes(h));
  if (missing.length) throw new Error(`Missing column${missing.length > 1 ? "s" : ""}: ${missing.join(", ")}.`);

  const rows: VoterRow[] = [];
  const issues: Issue[] = [];
  const ids = new Map<string, number>();
  const emails = new Map<string, number>();

  table.slice(1).forEach((cells, i) => {
    const line = i + 2;
    if (cells.every((c) => !c)) return;
    const get = (h: Header) => cells[header.indexOf(h)] ?? "";
    const id = normalizeId(get("membership_id"));
    const email = get("email").toLowerCase();
    const reject = (problem: string) => void issues.push({ row: line, id: id || "—", problem });

    if (!id) return reject("Membership ID is missing");
    if (!get("full_name")) return reject("Name is missing");
    if (!email) return reject("Email is missing");
    if (!z.email().safeParse(email).success) return reject(`Email "${email}" isn't valid`);
    if (get("membership_status").toLowerCase() !== "active") return reject(`Membership is "${get("membership_status") || "blank"}", not active`);
    if (ids.has(id)) return reject(`Same membership ID as row ${ids.get(id)}`);
    if (emails.has(email)) return reject(`Same email as row ${emails.get(email)}`);
    ids.set(id, line);
    emails.set(email, line);
    rows.push({ membership_id: id, full_name: get("full_name"), email, mobile: get("mobile") || null, institution: get("institution") || null });
  });
  return { rows, issues };
}
