/** Shared look of every email: AIASA banner, serif headings, one clear action. Inline styles only, because mail apps drop the rest. */
const serif = "Georgia,'Times New Roman',serif";
const BANNER = "https://aiasa-election.vercel.app/aiasa-banner.png";

export const escape = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export const paragraph = (html: string) =>
  `<p style="margin:0 0 18px;font-family:${serif};font-size:17px;line-height:1.6;color:#2b1f1b">${html}</p>`;

export const codeBox = (code: string) =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 20px"><tr><td align="center" style="background:#fdf6e6;border:1px solid #e0a526;border-radius:8px;padding:20px 12px;font-family:Arial,Helvetica,sans-serif;font-size:34px;font-weight:bold;letter-spacing:8px;color:#8a1218">${escape(code)}</td></tr></table>`;

export const button = (href: string, label: string) =>
  `<table role="presentation" cellpadding="0" cellspacing="0" align="center" style="margin:4px auto 24px"><tr><td style="background:#8a1218;border-radius:8px"><a href="${escape(href)}" style="display:inline-block;padding:16px 34px;font-family:${serif};font-size:18px;font-weight:bold;color:#ffffff;text-decoration:none">${escape(label)}</a></td></tr></table>`;

/** Facts in two columns, such as date and time. */
export const facts = (rows: [string, string][]) =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 22px;background:#fdf6e6;border:1px solid #eeddb4;border-radius:8px">${rows
    .map(
      ([k, v]) =>
        `<tr><td style="padding:10px 6px 10px 18px;font-family:${serif};font-size:16px;font-style:italic;color:#6e5a50;vertical-align:top;width:30%">${escape(k)}</td><td style="padding:10px 18px 10px 6px;font-family:${serif};font-size:17px;font-weight:bold;color:#2b1f1b">${escape(v)}</td></tr>`,
    )
    .join("")}</table>`;

export const layout = (heading: string, body: string) =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="color-scheme" content="light"></head><body style="margin:0;padding:0;background:#f6efe6"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f6efe6"><tr><td align="center" style="padding:20px 10px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:620px;background:#ffffff;border-radius:10px;overflow:hidden"><tr><td style="padding:14px 14px 10px;border-bottom:4px solid #e0a526"><img src="${BANNER}" alt="अखिल भारतीय कृषि छात्र संघ, All India Agricultural Students Association" width="592" style="display:block;width:100%;height:auto;border:0;font-family:${serif};font-size:18px;font-weight:bold;color:#8a1218"></td></tr><tr><td style="padding:30px 28px 14px"><h1 style="margin:0 0 20px;font-family:${serif};font-size:27px;line-height:1.25;font-weight:bold;font-style:italic;color:#8a1218">${heading}</h1>${body}</td></tr><tr><td align="center" style="padding:18px 28px 24px;border-top:1px solid #eee3d6;font-family:${serif};font-size:14px;line-height:1.6;font-style:italic;color:#6e5a50">All India Agricultural Students Association (AIASA)<br>A voice for Agriculture</td></tr></table></td></tr></table></body></html>`;
