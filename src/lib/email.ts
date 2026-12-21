import "server-only";
import { appendFile } from "node:fs/promises";
import { env } from "./supabase";

export type Email = { to: string; subject: string; heading: string; lines: string[]; code?: string; link?: { href: string; label: string } };

const escape = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

function render(e: Email) {
  const p = (s: string) => `<p style="margin:0 0 16px;font-size:16px;line-height:1.5;color:#241a17">${escape(s)}</p>`;
  const code = e.code
    ? `<p style="margin:0 0 20px;font-size:32px;font-weight:700;letter-spacing:6px;color:#8a1218">${e.code}</p>`
    : "";
  const link = e.link
    ? `<p style="margin:0 0 20px"><a href="${e.link.href}" style="display:inline-block;background:#8a1218;color:#fff;text-decoration:none;font-weight:600;font-size:16px;padding:14px 22px;border-radius:6px">${escape(e.link.label)}</a></p>`
    : "";
  const [first, ...rest] = e.lines;
  return {
    html: `<div style="font-family:Arial,sans-serif;max-width:520px;margin:0 auto;padding:24px"><p style="margin:0 0 20px;padding-bottom:12px;border-bottom:3px solid #e0a526;font-weight:700;color:#8a1218">All India Agricultural Students Association</p><h1 style="font-size:20px;margin:0 0 16px;color:#241a17">${escape(e.heading)}</h1>${p(first)}${code}${link}${rest.map(p).join("")}</div>`,
    text: [e.heading, first, e.code, e.link && `${e.link.label}: ${e.link.href}`, ...rest].filter(Boolean).join("\n\n"),
  };
}

/** Sends up to 100 emails in one request. Throws if the provider rejects them. */
export async function sendEmails(emails: Email[], idempotencyKey?: string) {
  const key = process.env.RESEND_API_KEY;
  if (!key && !process.env.VERCEL) {
    await appendFile(".outbox.jsonl", emails.map((e) => JSON.stringify(e) + "\n").join(""));
    return;
  }
  const res = await fetch("https://api.resend.com/emails/batch", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env("RESEND_API_KEY")}`,
      "Content-Type": "application/json",
      ...(idempotencyKey && { "Idempotency-Key": idempotencyKey }),
    },
    body: JSON.stringify(emails.map((e) => ({ from: env("EMAIL_FROM"), reply_to: process.env.EMAIL_REPLY_TO || undefined, to: [e.to], subject: e.subject, ...render(e) }))),
  });
  if (!res.ok) throw new Error(`Email provider returned ${res.status}: ${(await res.text()).slice(0, 200)}`);
}
