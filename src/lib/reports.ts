import "server-only";
import { PDFDocument, StandardFonts, rgb, type PDFFont } from "pdf-lib";

/** Quotes a CSV cell and disarms values a spreadsheet would run as a formula. */
const cell = (v: string | number) => {
  const s = String(v);
  return `"${(typeof v === "string" && /^[=+\-@\t\r]/.test(s) ? "'" + s : s).replace(/"/g, '""')}"`;
};

export const toCsv = (rows: (string | number)[][]) => "\uFEFF" + rows.map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";

export type Section = { heading?: string; note?: string; columns: string[]; widths: number[]; rows: (string | number)[][] };

/** Simple paginated A4 landscape report. `widths` are fractions of the page width. */
export async function toPdf(title: string, meta: string[], sections: Section[]) {
  const pdf = await PDFDocument.create();
  pdf.setTitle(title);
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const [W, H, M] = [841.89, 595.28, 40];
  const ink = rgb(0.09, 0.15, 0.11);
  const grey = rgb(0.4, 0.45, 0.42);
  let page = pdf.addPage([W, H]);
  let y = H - M;

  // Built-in PDF fonts cover Latin text only; the CSV keeps other scripts intact.
  const supported = new Set(regular.getCharacterSet());
  const clean = (s: string) => [...s].map((c) => (supported.has(c.codePointAt(0)!) ? c : "?")).join("");
  const fit = (s: string, font: PDFFont, size: number, max: number) => {
    let t = clean(s);
    if (font.widthOfTextAtSize(t, size) <= max) return t;
    while (t && font.widthOfTextAtSize(t + "...", size) > max) t = t.slice(0, -1);
    return t + "...";
  };
  const line = (s: string, size: number, font = regular, color = ink) => {
    y -= size + 5;
    page.drawText(fit(s, font, size, W - 2 * M), { x: M, y, size, font, color });
  };
  const room = (needed: number) => {
    if (y - needed > M + 10) return false;
    page = pdf.addPage([W, H]);
    y = H - M;
    return true;
  };

  line(title, 18, bold);
  for (const m of meta) line(m, 9.5, regular, grey);

  for (const s of sections) {
    room(80);
    y -= 14;
    if (s.heading) line(s.heading, 13, bold);
    if (s.note) line(s.note, 9.5, regular, grey);
    const row = (cells: (string | number)[], font: PDFFont) => {
      y -= 16;
      let x = M;
      cells.forEach((c, i) => {
        const w = s.widths[i] * (W - 2 * M);
        page.drawText(fit(String(c), font, 9, w - 8), { x, y, size: 9, font, color: ink });
        x += w;
      });
      page.drawLine({ start: { x: M, y: y - 4.5 }, end: { x: W - M, y: y - 4.5 }, thickness: 0.4, color: rgb(0.82, 0.85, 0.83) });
    };
    row(s.columns, bold);
    for (const r of s.rows) {
      if (room(20)) row(s.columns, bold);
      row(r, regular);
    }
  }
  pdf.getPages().forEach((p, i, all) =>
    p.drawText(`Page ${i + 1} of ${all.length}`, { x: W - M - 60, y: 20, size: 8, font: regular, color: grey }),
  );
  return pdf.save();
}
