import "server-only";
import { appendFile } from "node:fs/promises";
import { button, codeBox, escape, layout, paragraph } from "./email-template";
import { env } from "./supabase";

export type Email = { to: string; subject: string; heading: string; lines: string[]; code?: string; link?: { href: string; label: string } };

function render(e: Email) {
  const [first, ...rest] = e.lines;
  const body =
    paragraph(escape(first)) +
    (e.code ? codeBox(e.code) : "") +
    (e.link ? button(e.link.href, e.link.label) : "") +
    rest.map((line) => paragraph(escape(line))).join("");
  return {
    html: layout(escape(e.heading), body),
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
