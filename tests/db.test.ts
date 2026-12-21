// Runs against the local Supabase database only (`supabase start`). Wipes it between tests.
import { randomUUID } from "node:crypto";
import { Client, Pool } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const at = (user: string) => `postgresql://${user}:postgres@127.0.0.1:55422/postgres`;
const root = new Client(at("supabase_admin")); // superuser, for fixtures and wiping
const app = new Pool({ connectionString: at("postgres"), max: 25 });
app.on("connect", (c) => void c.query("set role service_role")); // what the website runs as

let category: string, other: string, asha: string, ravi: string, elsewhere: string, voter: string, user: string;

const one = async (sql: string, args: unknown[] = []) => Object.values((await root.query(sql, args)).rows[0] ?? {})[0] as never;
const vote = async (u = user, cat = category, cand = asha) =>
  (await app.query("select cast_vote($1,$2,$3) r", [u, cat, cand])).rows[0].r as string;
/** Moves the clock window without tripping the guards, as only a superuser can. */
const force = async (sql: string) => {
  await root.query("set session_replication_role = replica");
  await root.query(sql);
  await root.query("set session_replication_role = origin");
};
const goLive = () => force("update election set status='scheduled', opens_at=now()-interval '1 hour', closes_at=now()+interval '1 hour'");
const addVoter = async (n: string) => {
  const u = randomUUID();
  await root.query("insert into auth.users (id, email) values ($1,$2)", [u, `${n}@test.local`]);
  await force(`insert into voters (membership_id, email, full_name, auth_user_id, verified_at) values ('${n.toUpperCase()}','${n}@test.local','${n}','${u}', now())`);
  return u;
};

beforeAll(() => root.connect());
afterAll(async () => { await root.end(); await app.end(); });

beforeEach(async () => {
  await force("truncate election, admins, voters, categories, candidates, vote_receipts, ballots, otp_challenges, rate_limits, security_events, audit_log restart identity cascade");
  await root.query("delete from auth.users");
  await root.query("insert into election (title, opens_at, closes_at) values ('T', now()+interval '1 day', now()+interval '2 days')");
  category = await one("insert into categories (name) values ('President') returning id");
  other = await one("insert into categories (name) values ('Secretary') returning id");
  const cand = (c: string, n: string) =>
    one("insert into candidates (category_id, full_name, vision, mission, goals, photo_path, manifesto_path) values ($1,$2,'v','m','g','p','p') returning id", [c, n]);
  asha = await cand(category, "Asha");
  ravi = await cand(category, "Ravi");
  elsewhere = await cand(other, "Meena");
  user = await addVoter("a1");
  voter = await one("select id from voters");
});

describe("casting a vote", () => {
  it("records one ballot and refuses a second in the same category", async () => {
    await goLive();
    expect(await vote()).toBe("ok");
    expect(await vote(user, category, ravi)).toBe("already_voted");
    expect(await one("select count(*)::int from ballots")).toBe(1);
    expect(await one("select candidate_id from ballots")).toBe(asha);
  });
  it("lets a voter finish other categories later", async () => {
    await goLive();
    await vote();
    expect(await vote(user, other, elsewhere)).toBe("ok");
  });
  it("creates exactly one ballot from 25 simultaneous submissions", async () => {
    await goLive();
    const all = await Promise.all(Array.from({ length: 25 }, (_, i) => vote(user, category, i % 2 ? asha : ravi)));
    expect(all.filter((r) => r === "ok")).toHaveLength(1);
    expect(await one("select count(*)::int from ballots")).toBe(1);
  });
  it("counts many voters voting at once", async () => {
    await goLive();
    const users = [];
    for (let i = 0; i < 40; i++) users.push(await addVoter(`m${i}`));
    expect(new Set(await Promise.all(users.map((u) => vote(u))))).toEqual(new Set(["ok"]));
    expect(await one("select count(*)::int from ballots")).toBe(40);
  });
  it("rolls the receipt back if the ballot can't be written", async () => {
    await goLive();
    await root.query("alter table ballots add constraint boom check (false) not valid");
    try {
      await expect(vote()).rejects.toThrow(/boom/);
    } finally {
      await root.query("alter table ballots drop constraint boom");
    }
    expect(await one("select count(*)::int from vote_receipts")).toBe(0);
    expect(await vote()).toBe("ok");
  });
  it("is refused before opening, after closing, while paused and in draft", async () => {
    expect(await vote()).toBe("not_open");
    await force("update election set status='scheduled'");
    expect(await vote()).toBe("not_open");
    await goLive();
    await force("update election set status='paused'");
    expect(await vote()).toBe("not_open");
    await force("update election set status='scheduled', closes_at=now()-interval '1 second'");
    expect(await vote()).toBe("not_open");
    expect(await one("select count(*)::int from ballots")).toBe(0);
  });
  it("refuses strangers, deactivated and unverified members", async () => {
    await goLive();
    expect(await vote(randomUUID())).toBe("not_eligible");
    await force("update voters set is_active=false");
    expect(await vote()).toBe("not_eligible");
    await force("update voters set is_active=true, verified_at=null");
    expect(await vote()).toBe("not_eligible");
  });
  it("refuses inactive candidates and candidates from another category", async () => {
    await goLive();
    await force(`update candidates set is_active=false where id='${asha}'`);
    expect(await vote()).toBe("invalid_candidate");
    expect(await vote(user, category, elsewhere)).toBe("invalid_candidate");
  });
  it("enforces the photo only when required", async () => {
    await goLive();
    await force("update election set photo_policy='required'");
    expect(await vote()).toBe("photo_required");
    await root.query("update voters set photo_status='rejected'");
    expect(await vote()).toBe("photo_required");
    await root.query("update voters set photo_status='submitted'");
    expect(await vote()).toBe("ok");
  });
});

describe("ballot secrecy and permanence", () => {
  it("keeps nothing on a ballot that identifies the voter or the time", async () => {
    const cols = (await root.query("select column_name from information_schema.columns where table_schema='public' and table_name='ballots' order by 1")).rows.map((r) => r.column_name);
    expect(cols).toEqual(["candidate_id", "category_id", "id"]);
  });
  it("gives the website no direct access to ballots", async () => {
    for (const sql of ["select * from ballots", `insert into ballots (category_id, candidate_id) values ('${category}','${asha}')`, "delete from ballots", "insert into vote_receipts values (gen_random_uuid(), gen_random_uuid())"])
      await expect(app.query(sql)).rejects.toThrow(/permission denied/);
  });
  it("blocks changes to ballots, receipts and the audit log even for the database owner", async () => {
    await goLive();
    await vote();
    await root.query("insert into audit_log (admin_email, action) values ('x','y')");
    for (const sql of ["update ballots set candidate_id=candidate_id", "delete from ballots", "truncate ballots", "delete from vote_receipts", "update audit_log set action='z'", "delete from audit_log"])
      await expect(root.query(sql)).rejects.toThrow(/permanent/);
  });
  it("gives anonymous and signed-in browser roles nothing at all", async () => {
    for (const role of ["anon", "authenticated"]) {
      const tables = await one("select count(*)::int from pg_tables where schemaname='public' and (has_table_privilege($1, quote_ident(schemaname)||'.'||quote_ident(tablename), 'select,insert,update,delete') or not rowsecurity)", [role]);
      const fns = await one("select count(*)::int from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and has_function_privilege($1, p.oid, 'execute')", [role]);
      expect([role, tables, fns]).toEqual([role, 0, 0]);
    }
  });
});

describe("running the election", () => {
  const status = (s: string) => app.query("select set_election_status($1,'admin@test.local')", [s]);
  it("needs voters and a candidate in every category before approval", async () => {
    await force(`delete from candidates where id='${elsewhere}'`);
    await expect(status("scheduled")).rejects.toThrow(/Every category/);
    await root.query("delete from categories where name='Secretary'");
    await status("scheduled");
    expect(await one("select election_phase()")).toBe("upcoming");
    expect(await one("select details->>'to' from audit_log")).toBe("scheduled");
  });
  it("pauses and resumes, but never reopens once closed", async () => {
    await goLive();
    await status("paused");
    await status("scheduled");
    expect(await vote()).toBe("ok");
    await status("closed");
    await expect(status("scheduled")).rejects.toThrow(/cannot be reopened/);
    expect(await vote(user, other, elsewhere)).toBe("not_open");
  });
  it("freezes settings, candidates and the voter list once voting starts", async () => {
    await goLive();
    await expect(app.query("update election set closes_at = closes_at + interval '1 day'")).rejects.toThrow(/locked/);
    await expect(app.query("update candidates set full_name='X'")).rejects.toThrow(/no longer be changed/);
    await expect(app.query("insert into categories (name) values ('New')")).rejects.toThrow(/no longer be changed/);
    await expect(app.query("select import_voters('[{\"membership_id\":\"Z9\",\"full_name\":\"Z\",\"email\":\"z@test.local\"}]','a')")).rejects.toThrow(/voter list/);
    await expect(status("draft")).rejects.toThrow(/cannot return/);
  });
  it("never lets a verified member's email be changed", async () => {
    await expect(app.query("update voters set email='thief@test.local'")).rejects.toThrow(/already verified/);
  });
  it("seals results until close, then counts correctly and publishes once", async () => {
    await goLive();
    await vote();
    for (const n of ["b1", "b2"]) await vote(await addVoter(n), category, ravi);
    await addVoter("b3");
    await expect(app.query("select election_results()")).rejects.toThrow(/sealed/);
    await expect(app.query("select publish_results('a')")).rejects.toThrow(/only after voting has closed/);
    await status("closed");
    const r = (await app.query("select election_results() r")).rows[0].r;
    expect([r.eligible, r.participated]).toEqual([4, 3]);
    expect(r.categories[0].candidates.map((c: { name: string; votes: number }) => [c.name, c.votes])).toEqual([["Ravi", 2], ["Asha", 1]]);
    await app.query("select publish_results('a')");
    await expect(app.query("select publish_results('a')")).rejects.toThrow(/already been published/);
  });
  it("refuses to publish if ballots and receipts disagree", async () => {
    await goLive();
    await root.query("insert into ballots (category_id, candidate_id) values ($1,$2)", [category, asha]);
    await status("closed");
    await expect(app.query("select publish_results('a')")).rejects.toThrow(/Integrity check/);
  });
  it("imports without touching existing members", async () => {
    const n = (await app.query("select import_voters($1,'a') n", [JSON.stringify([
      { membership_id: "A1", full_name: "Changed", email: "new@test.local" },
      { membership_id: "C1", full_name: "Cee", email: "c1@test.local" },
    ])])).rows[0].n;
    expect(n).toBe(1);
    expect(await one("select full_name from voters where membership_id='A1'")).toBe("a1");
  });
});

describe("sign-in codes and invitations", () => {
  const request = async (purpose = "login", email = "a1@test.local", v: string | null = voter) =>
    (await app.query("select create_otp_challenge($1,$2,$3,null) r", [purpose, email, v])).rows[0].r;
  const attempt = async (id: string) => (await app.query("select use_otp_attempt($1) r", [id])).rows[0].r;
  const complete = async (id: string, u = user) => (await app.query("select complete_otp_challenge($1,$2) r", [id, u])).rows[0].r;
  const age = (interval: string) => root.query(`update otp_challenges set created_at = created_at - interval '${interval}'`);

  it("has a 60-second cooldown and an hourly cap, the same for unknown addresses", async () => {
    for (const [email, v] of [["a1@test.local", voter], ["nobody@test.local", null]] as const) {
      for (let i = 0; i < 8; i++) {
        expect((await request("login", email, v)).id).toBeTruthy();
        if (!i) expect((await request("login", email, v)).error).toBe("cooldown");
        await age("61 seconds");
      }
      expect((await request("login", email, v)).error).toBe("too_many");
    }
  });
  it("allows five guesses, even when made in parallel", async () => {
    const { id } = await request();
    const r = await Promise.all(Array.from({ length: 20 }, () => attempt(id)));
    expect(r.filter((x) => !x.error)).toHaveLength(5);
    expect(r.filter((x) => x.error === "locked")).toHaveLength(15);
  });
  it("expires", async () => {
    const { id } = await request();
    await root.query("update otp_challenges set expires_at = now()");
    expect((await attempt(id)).error).toBe("expired");
  });
  it("uses an invitation once", async () => {
    await force("update voters set verified_at=null, auth_user_id=null, invite_token_hash='h'");
    const a = await request("invite");
    await age("2 minutes");
    const b = await request("invite");
    expect(await complete(a.id)).toBe(true);
    expect(await complete(a.id)).toBe(false);
    expect(await complete(b.id)).toBe(false);
    expect(await one("select invite_used_at is not null and verified_at is not null from voters")).toBe(true);
  });
  it("does not let a login code activate someone who never used their invitation", async () => {
    await force("update voters set verified_at=null, auth_user_id=null");
    const { id } = await request("login");
    expect(await complete(id)).toBe(false);
  });
  it("voids the old invitation when an unverified member's email is corrected", async () => {
    await force("update voters set verified_at=null, auth_user_id=null, invite_token_hash='h'");
    const { id } = await request("invite");
    await app.query("update voters set email='fixed@test.local'");
    expect(await one("select invite_token_hash from voters")).toBeNull();
    expect(await complete(id)).toBe(false);
  });
  it("rate limits by key", async () => {
    const r = await Promise.all(Array.from({ length: 12 }, async () => (await app.query("select hit_rate_limit('k',10,60) r")).rows[0].r));
    expect(r.filter(Boolean)).toHaveLength(10);
  });
});
