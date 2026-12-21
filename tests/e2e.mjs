// A complete mock election in a real browser, against `supabase start` and a running site.
//   npm run build && npm start    (in another terminal, with .env.local pointing at the local Supabase)
//   npm run test:e2e
// Wipes the local database first. Refuses to run against anything but localhost.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { PDFDocument } from "pdf-lib";
import pg from "pg";
import { chromium } from "playwright-core";
import sharp from "sharp";

const SITE = "http://localhost:3000";
assert.match(process.env.SUPABASE_URL, /^http:\/\/127\.0\.0\.1:/, "Local Supabase only");
const OUT = process.env.SHOTS ?? "tests/.output";
mkdirSync(OUT, { recursive: true });
rmSync(".outbox.jsonl", { force: true });

const sql = new pg.Client("postgresql://supabase_admin:postgres@127.0.0.1:55422/postgres");
await sql.connect();
const q = async (text, args) => (await sql.query(text, args)).rows;
const force = async (text) => {
  await sql.query("set session_replication_role = replica");
  await sql.query(text);
  await sql.query("set session_replication_role = origin");
};
await force("truncate election, admins, voters, categories, candidates, vote_receipts, ballots, otp_challenges, rate_limits, security_events, audit_log restart identity cascade");
await sql.query("delete from auth.users");
await sql.query("insert into election (title, opens_at, closes_at) values ('AIASA Election 2026', '2026-12-24 10:00+05:30', '2026-12-24 16:00+05:30')");
await sql.query("insert into admins (email, full_name) values ('admin@test.local', 'Test Admin')");

const outbox = () => (existsSync(".outbox.jsonl") ? readFileSync(".outbox.jsonl", "utf8").trim().split("\n").map((l) => JSON.parse(l)) : []);
const lastTo = async (to, field) => {
  for (let i = 0; i < 50; i++) {
    const hit = outbox().filter((m) => m.to === to && m[field]).at(-1);
    if (hit) return hit;
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`No ${field} email to ${to}`);
};

const browser = await chromium.launch({ channel: "chrome", args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] });
const problems = [];
const open = async (viewport) => {
  const context = await browser.newContext({ viewport, permissions: ["camera"], acceptDownloads: true });
  const page = await context.newPage();
  page.setDefaultTimeout(20_000);
  page.on("pageerror", (e) => problems.push(`${page.url()}: ${e.message}`));
  page.on("console", (m) => m.type() === "error" && !/challenges\.cloudflare|Private Access Token/.test(m.text() + m.location().url) && problems.push(`${page.url()}: ${m.text()}`));
  return page;
};
const phone = { width: 375, height: 760 };
const desk = { width: 1280, height: 850 };
const shot = async (page, name) => {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert.ok(overflow <= 0, `${name} scrolls sideways by ${overflow}px`);
  await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: true });
};
const step = (s) => console.log("✓", s);
const click = (page, name) => page.getByRole("button", { name, exact: true }).click();
const enterCode = async (page, email) => {
  await page.getByLabel("Verification code").waitFor();
  const { code } = await lastTo(email, "code");
  await page.getByLabel("Verification code").fill(code);
  await click(page, "Verify");
};

// ── Administrator sets everything up ──
const admin = await open(desk);
await admin.goto(`${SITE}/admin/voters`);
await admin.waitForURL("**/admin/login");
await admin.getByLabel("Registered email").fill("admin@test.local");
await click(admin, "Email me a code");
await enterCode(admin, "admin@test.local");
await admin.waitForURL("**/admin");
step("admin pages redirect strangers; admin signs in with an emailed code");

const members = Array.from({ length: 535 }, (_, i) => `aiasa-${String(i + 1).padStart(4, "0")},Member ${i + 1},member${i + 1}@test.local,98${String(i).padStart(8, "0")},Agricultural College ${i % 9},active`);
writeFileSync(`${OUT}/members.csv`, ["membership_id,full_name,email,mobile,institution,membership_status", ...members, "aiasa-0001,Copy,copy@test.local,,,active", "aiasa-9000,Old,old@test.local,,,expired"].join("\n"));
await admin.goto(`${SITE}/admin/voters/import`);
await admin.locator("input[type=file]").setInputFiles(`${OUT}/members.csv`);
await click(admin, "Check file");
await admin.getByText("Same membership ID as row 2").waitFor();
await shot(admin, "admin-import");
await click(admin, "Add 535 members");
await admin.getByText("535 members added.").waitFor();
assert.equal((await q("select count(*)::int n from voters"))[0].n, 535);
step("535 members imported; duplicate and expired rows rejected");

const pdf = await PDFDocument.create();
pdf.addPage().drawText("Manifesto");
writeFileSync(`${OUT}/manifesto.pdf`, await pdf.save());
const roster = { "National President": ["Asha Kulkarni", "Ravi Teja Naidu", "Imran Sheikh"], "Vice President": ["Meena Thakur", "Joseph Lalrinmawia"], "General Secretary": ["Kavya Reddy", "Suresh Patil"] };
let hue = 20;
for (const [category, names] of Object.entries(roster)) {
  await admin.goto(`${SITE}/admin/candidates`);
  const form = admin.locator("section.panel");
  await form.getByLabel("Name").fill(category);
  await click(admin, "Add category");
  await admin.getByRole("heading", { name: category }).waitFor();
  for (const name of names) {
    hue += 47;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1600"><rect width="100%" height="100%" fill="hsl(${hue % 360} 30% 78%)"/><circle cx="800" cy="620" r="290" fill="hsl(${hue % 360} 25% 45%)"/><ellipse cx="800" cy="1500" rx="560" ry="520" fill="hsl(${hue % 360} 25% 45%)"/></svg>`;
    writeFileSync(`${OUT}/face.png`, await sharp(Buffer.from(svg)).png().toBuffer());
    await admin.goto(`${SITE}/admin/candidates`);
    await admin.locator("section", { has: admin.getByRole("heading", { name: category }) }).getByRole("link", { name: "Add candidate" }).click();
    await admin.waitForURL("**/candidates/edit**");
    await admin.getByLabel("Full name").fill(name);
    await admin.getByLabel("Institution (optional)").fill("University of Agricultural Sciences");
    await admin.getByLabel("Photo file").setInputFiles(`${OUT}/face.png`);
    await admin.getByAltText("Your selected photo").waitFor();
    await admin.getByLabel("Vision").fill("A student body heard in every agricultural policy decision.");
    await admin.getByLabel("Mission").fill("Connect members across states and give each college a direct line to the national team.");
    await admin.getByLabel("Goals and objectives").fill("Publish accounts every quarter.\nRun an internship exchange.\nHold open meetings each month.");
    await admin.getByLabel("Manifesto (PDF, up to 4 MB)").setInputFiles(`${OUT}/manifesto.pdf`);
    if (name === "Asha Kulkarni") await shot(admin, "admin-candidate-form");
    await click(admin, "Save candidate");
    await admin.waitForURL("**/admin/candidates");
  }
}
step("three categories and seven candidates added, with photos and manifestos");

const visitor = await open(phone);
await visitor.goto(SITE);
assert.equal(await visitor.getByText("Asha Kulkarni").count(), 0, "candidates are hidden in draft");
await admin.goto(`${SITE}/admin/election`);
await shot(admin, "admin-election");
await click(admin, "Approve election");
await admin.locator("dialog[open]").getByRole("button", { name: "Approve election" }).click();
await admin.getByText("Approved. Voting opens by itself").waitFor();
await admin.goto(`${SITE}/admin/voters`);
admin.on("dialog", (d) => d.accept());
await click(admin, "Send 535 invitations");
await admin.getByText("535 sent.").waitFor({ timeout: 60_000 });
const invites = outbox().filter((m) => m.link);
assert.equal(new Set(invites.map((m) => m.link.href)).size, 535);
const [{ n: leaked }] = await q("select count(*)::int n from voters where invite_token_hash = any($1)", [invites.map((m) => m.link.href.split("/").pop())]);
assert.equal(leaked, 0);
await shot(admin, "admin-voters");
step("election approved; 535 unique invitations sent; only hashes are stored");

await visitor.goto(SITE);
await shot(visitor, "home-phone");
const wide = await open(desk);
await wide.goto(SITE);
await shot(wide, "home-desktop");
await visitor.getByRole("link", { name: /Asha Kulkarni/ }).click();
await visitor.getByRole("heading", { name: "Vision" }).waitFor();
const manifesto = await visitor.request.get(await visitor.getByRole("link", { name: /full manifesto/ }).getAttribute("href"));
assert.equal(manifesto.headers()["content-type"], "application/pdf");
await shot(visitor, "candidate-phone");

// ── A voter uses their invitation ──
const invite1 = (await lastTo("member1@test.local", "link")).link.href;
const voter = await open(phone);
await voter.goto(invite1);
await voter.getByText("me•••••@test.local").waitFor();
await voter.getByRole("button", { name: "Email me a code" }).isEnabled();
await click(voter, "Email me a code");
await voter.getByLabel("Verification code").fill("000000");
await shot(voter, "invite-code-phone");
await click(voter, "Verify");
await voter.getByText("That code isn't right. 4 tries left.").waitFor();
await enterCode(voter, "member1@test.local");
await voter.waitForURL("**/vote");
await voter.getByText("Voting opens on 24 December 2026").waitFor();
assert.equal(await voter.getByRole("link", { name: /^Vote/ }).count(), 0);
step("invitation verified by emailed code; wrong code refused; no voting before opening");

await visitor.goto(invite1);
await visitor.getByText("You've already used this link").waitFor();
await visitor.goto(`${SITE}/invite/not-a-real-token`);
await visitor.getByText("This link isn't valid").waitFor();
step("a forwarded, used link and a made-up link are both dead");

await voter.goto(`${SITE}/vote/photo`);
await click(voter, "Use camera");
await voter.waitForFunction(() => document.querySelector("video")?.videoWidth > 0);
await click(voter, "Take photo");
await voter.getByAltText("Your selected photo").waitFor();
await shot(voter, "photo-phone");
await click(voter, "Submit photo");
await voter.waitForURL("**/vote");
await voter.getByText("Your verification photo is submitted.").waitFor();
const [{ id: member1 }] = await q("select id from voters where membership_id='AIASA-0001'");
assert.equal((await voter.request.get(`${SITE}/admin/voter-photo/${member1}`)).status(), 404, "voters can't see photos");
assert.equal((await fetch(`${process.env.SUPABASE_URL}/storage/v1/object/public/voter-photos/${member1}.jpg`)).ok, false, "bucket is private");
assert.equal((await admin.request.get(`${SITE}/admin/voter-photo/${member1}`)).headers()["content-type"], "image/jpeg");
await admin.goto(`${SITE}/admin/voters/${member1}`);
await click(admin, "Approve");
await admin.getByText("Verification photo (approved)").waitFor();
step("selfie taken with the camera, private to administrators, and approved");

// ── Voting ──
await force("update election set opens_at = now() - interval '1 hour', closes_at = now() + interval '3 hours'");
await voter.goto(`${SITE}/vote`);
await shot(voter, "ballot-list-phone");
await voter.getByRole("link", { name: "Vote for National President" }).click();
await voter.getByText("Choose one candidate.").waitFor();
const stale = await voter.context().newPage(); // same ballot open in a second tab
await stale.goto(voter.url());
await voter.getByText("Asha Kulkarni").click();
await shot(voter, "ballot-phone");
await click(voter, "Review my vote");
await voter.screenshot({ path: `${OUT}/ballot-confirm-phone.png` });
await click(voter, "Submit my vote");
await voter.getByText("Your vote for National President is recorded.").waitFor();
await shot(voter, "recorded-phone");
await stale.getByText("Imran Sheikh").click();
await click(stale, "Review my vote");
await click(stale, "Submit my vote");
await stale.getByText("You have already voted in this category.").waitFor();
assert.equal((await q("select count(*)::int n from ballots"))[0].n, 1);
step("vote recorded; a second vote from another tab is refused");

await click(voter, "Sign out");
await voter.waitForURL(SITE + "/");
await force("update otp_challenges set created_at = created_at - interval '2 minutes'");
await voter.goto(`${SITE}/login`);
await voter.getByLabel("Registered email").fill("Member1@test.local");
await click(voter, "Email me a code");
await voter.getByLabel("Verification code").waitFor();
await new Promise((r) => setTimeout(r, 1500));
await enterCode(voter, "member1@test.local");
await voter.waitForURL("**/vote");
await voter.getByRole("link", { name: "Vote for Vice President" }).click();
await voter.getByText("Meena Thakur").click();
await click(voter, "Review my vote");
await click(voter, "Submit my vote");
await voter.getByText("Your vote for Vice President is recorded.").waitFor();
step("voter signs back in later and votes in another category");

await visitor.goto(`${SITE}/login`);
await visitor.getByLabel("Registered email").fill("member2@test.local");
await click(visitor, "Email me a code");
await visitor.getByLabel("Verification code").fill("123456");
await click(visitor, "Verify");
await visitor.getByText("That code isn't right").waitFor();
assert.equal(outbox().filter((m) => m.to === "member2@test.local" && m.code).length, 0);
step("a member who hasn't used their invitation can't get in through sign-in");

// The rest of the electorate, straight through the database function the site uses.
await force(`
  with u as (insert into auth.users (id, email) select gen_random_uuid(), email from voters where membership_id between 'AIASA-0002' and 'AIASA-0400' returning id, email)
  update voters v set auth_user_id = u.id, verified_at = now(), invite_used_at = now() from u where u.email = v.email`);
await q(`select cast_vote(v.auth_user_id, c.id, (select id from candidates k where k.category_id = c.id order by hashtext(v.id::text || k.id::text) limit 1))
  from voters v cross join categories c where v.verified_at is not null and v.membership_id <> 'AIASA-0001'`);

assert.equal((await admin.request.get(`${SITE}/admin/export?type=results&format=csv`)).status(), 403);
await admin.goto(`${SITE}/admin`);
await shot(admin, "admin-overview");
await admin.goto(`${SITE}/admin/results`);
await admin.getByText("Sealed until voting closes.").waitFor();
await admin.goto(`${SITE}/admin/candidates`);
await admin.getByText("categories and candidates are locked").waitFor();
await admin.goto(`${SITE}/admin/election`);
await click(admin, "Pause voting");
await admin.locator("dialog[open]").getByRole("button", { name: "Pause voting" }).click();
await admin.getByText("No votes are accepted while paused").waitFor();
await click(admin, "Resume voting");
await admin.locator("dialog[open]").getByRole("button", { name: "Resume voting" }).click();
await admin.getByText("Voting closes by itself").waitFor();
await click(admin, "Close voting now");
const closing = admin.locator("dialog[open]");
assert.ok(await closing.getByRole("button", { name: "Close voting now" }).isDisabled());
await closing.getByLabel("Type CLOSE to confirm").fill("CLOSE");
await closing.getByRole("button", { name: "Close voting now" }).click();
await admin.getByText("Voting is over. This is permanent.").waitFor();
step("results sealed and candidates locked during voting; pause, resume and close work");

await visitor.goto(`${SITE}/results`);
await visitor.getByText("Results aren't published yet").waitFor();
await admin.goto(`${SITE}/admin/results`);
await admin.getByText("Integrity check passed").waitFor();
for (const type of ["participation", "results"])
  for (const format of ["pdf", "csv"]) {
    const res = await admin.request.get(`${SITE}/admin/export?type=${type}&format=${format}`);
    assert.equal(res.status(), 200);
    writeFileSync(`${OUT}/${type}.${format}`, await res.body());
    assert.equal((await visitor.request.get(`${SITE}/admin/export?type=${type}&format=${format}`)).status(), 404);
  }
assert.equal(readFileSync(`${OUT}/participation.csv`, "utf8").trim().split("\r\n").length, 536);
await click(admin, "Publish results");
await admin.locator("dialog[open]").getByRole("button", { name: "Publish results" }).click();
await admin.getByText(/Published \d/).waitFor();
await visitor.goto(`${SITE}/results`);
await visitor.getByText("Winner").first().waitFor();
await shot(visitor, "results-phone");
for (const { full_name, n } of await q("select full_name, (select count(*)::int from ballots b where b.candidate_id = c.id) n from candidates c"))
  assert.match(await visitor.locator("li", { hasText: full_name }).innerText(), new RegExp(`\\b${n} \\(`));
await admin.goto(`${SITE}/admin/activity`);
await admin.getByText("Tried to vote twice").first().waitFor();
await shot(admin, "admin-activity");
step("results published and match the ballots; reports exported; activity logged");

const recorded = JSON.stringify(await q("select * from audit_log")) + JSON.stringify(await q("select * from security_events"));
for (const { id } of await q("select id from candidates")) assert.ok(!recorded.includes(id), "no log mentions a ballot choice");
assert.deepEqual(problems.filter((p) => !/404|403/.test(p)), []);
step("no ballot choices in any log; no browser errors");

await browser.close();
await sql.end();
