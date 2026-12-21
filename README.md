# AIASA Election Portal

Voting site for registered AIASA members. Next.js on Vercel, Supabase for data and sign-in, Resend for email, Cloudflare Turnstile against bots.

## Put it online

You need accounts at Supabase, Vercel, Resend and Cloudflare.

1. **Supabase.** Create a project, then (put its nearest Vercel region in `vercel.json`; the current project is in Ireland, `dub1`):
   ```sh
   supabase link --project-ref <ref>
   supabase db push        # tables, rules, storage
   supabase config push    # sign-in settings; review the diff it shows
   ```
   Then check in the dashboard, under Authentication:
   - *Rate Limits*: token verifications and token refreshes are **3000**. All voters reach Supabase through our server, so the default of 30 per 5 minutes **would lock voters out on election day**.
   - *Email provider*: code expiry is 600 seconds. New sign-ups are off.
2. **Resend.** Verify AIASA's sending domain and create an API key. The free plan's daily limit is far below 535 invitations plus sign-in codes, so **use a paid plan for the election month**.
3. **Cloudflare Turnstile.** Add a widget for the site's domain. Copy the site key and secret key.
4. **Vercel.** Create the project and set every variable in `.env.example` for Production, with real values. `SITE_URL` is the public address and is used in invitation links. Production refuses Turnstile's test keys.
5. **First administrator.** With the production Supabase values in `.env.local`:
   ```sh
   npm run add-admin -- "Full Name" person@example.org
   ```
   They sign in at `/admin/login` with an emailed code. Administrators can only be added this way.

## Run the election

**Before**
1. Voters → Import members. Check the preview and the rejected rows.
2. Candidates → add each category, then its candidates.
3. Election → check the schedule, photo rule and support email, then **Approve election**. Candidates become public.
4. Voters → Send invitations. Do this at least a day ahead, so bounced addresses can be corrected.

**During**
- Voting opens and closes by itself, on the database's clock.
- A member says no email arrived: find them in Voters, correct the address if needed, and send a new invitation. The old link stops working.
- A member already used their link: they sign in at `/login` with their registered email.
- A problem: **Pause voting**. *Close voting now* is permanent. Pausing doesn't extend the closing time.

**After**
Results → check the integrity line → download the reports → **Publish results**. Publishing can't be undone.

## What is guaranteed, and what isn't

Enforced by the database, whatever the website does:
- One vote per member per category, even with simultaneous requests.
- Votes only while voting is open. No edits or deletions of ballots, ever.
- Candidates, schedule and the list of members are frozen once voting starts. A verified member's email can never be changed.
- Candidate totals can't be read through the site until voting closes.

The admin site also lets details be corrected during voting (name, contact, eligibility), but only with a reason, and records every administrator action in a log that can't be edited.

Limits to know about:
- **Secrecy.** A ballot has no voter, time or address on it, and no administrator screen can link the two. But someone with direct owner access to the Supabase database could try to match internal write order, and could also remove these protections. Give that access to as few people as possible, ideally not candidates or their supporters.
- **Identity is the registered email inbox.** Anyone who can read a member's inbox can vote as them.
- **Voter photos** are personal data. They stay in private storage until you delete the `voter-photos` bucket contents in Supabase. Decide when to do that and tell members.

## Develop

Needs Docker and the Supabase CLI.

```sh
npm install
supabase start          # then copy .env.example to .env.local and fill in the printed URL and keys
npm run dev             # emails are written to .outbox.jsonl
npm test                # database rules and import (wipes the local database)
npm run build && npm start
npm run test:e2e        # full mock election in Chrome (wipes the local database)
```

One database holds one election. For a rehearsal, use a separate Supabase project: ballots can't be deleted afterwards.
