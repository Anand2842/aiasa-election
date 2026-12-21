// Usage: npm run add-admin -- "Full Name" person@example.org
// Reads SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY from .env.local.
import { createClient } from "@supabase/supabase-js";

const [name, email] = process.argv.slice(2);
if (!name || !/^\S+@\S+\.\S+$/.test(email ?? "")) {
  console.error('Usage: npm run add-admin -- "Full Name" person@example.org');
  process.exit(1);
}
const db = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const { error } = await db.from("admins").insert({ full_name: name, email: email.toLowerCase() });
if (error) {
  console.error(error.code === "23505" ? "That email is already an administrator." : error.message);
  process.exit(1);
}
await db.from("audit_log").insert({ admin_email: "command line", action: "admin.add", details: { email: email.toLowerCase() } });
console.log(`${email} can now sign in at /admin/login.`);
