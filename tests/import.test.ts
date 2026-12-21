import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { leaders, maskEmail, toLocalInput } from "@/lib/format";
import { readTable, validateTable } from "@/lib/import";

const csv = async (s: string) => validateTable(await readTable("m.csv", Buffer.from(s)));
const head = "Membership ID,full_name,Email,mobile,institution,membership_status\n";

describe("membership import", () => {
  it("normalizes IDs and emails, and accepts Excel's byte-order mark", async () => {
    const { rows, issues } = await csv("\uFEFF" + head + " ai 001 ,Asha Rao,ASHA@Example.org,98,\"Univ, Pune\",Active\n");
    expect(issues).toEqual([]);
    expect(rows).toEqual([{ membership_id: "AI001", full_name: "Asha Rao", email: "asha@example.org", mobile: "98", institution: "Univ, Pune" }]);
  });
  it("rejects duplicates, bad emails, missing details and inactive members, with row numbers", async () => {
    const { rows, issues } = await csv(
      head + "A1,A,a@x.org,,,active\na1,B,b@x.org,,,active\nA3,C,A@x.org,,,active\nA4,D,nope,,,active\nA5,E,,,,active\nA6,F,f@x.org,,,lapsed\n,G,g@x.org,,,active\n",
    );
    expect(rows).toHaveLength(1);
    expect(issues.map((i) => i.row)).toEqual([3, 4, 5, 6, 7, 8]);
  });
  it("reads Excel files, including IDs and phone numbers stored as numbers", async () => {
    const { rows, issues } = validateTable(await readTable("Members.XLSX", readFileSync("tests/members.xlsx")));
    expect(issues.map((i) => i.row)).toEqual([4]);
    expect(rows.map((r) => [r.membership_id, r.email, r.mobile])).toEqual([["1001", "asha@example.org", "9876543210"], ["AI002", "ravi@example.org", null]]);
  });
  it("names missing columns", async () => {
    await expect(csv("membership_id,full_name\nA,B\n")).rejects.toThrow("Missing columns: email, membership_status.");
  });
});

describe("formatting", () => {
  it("finds a winner, a tie, or nobody", () => {
    const c = (...v: number[]) => v.map((votes, i) => ({ id: i, votes }));
    expect(leaders(c(3, 1)).map((x) => x.id)).toEqual([0]);
    expect(leaders(c(2, 2, 1))).toHaveLength(2);
    expect(leaders(c(0, 0))).toEqual([]);
  });
  it("shows IST in form fields and hides most of an email", () => {
    expect(toLocalInput("2026-12-24T04:30:00Z")).toBe("2026-12-24T10:00");
    expect(maskEmail("asharao@x.org")).toBe("as•••••@x.org");
  });
});
