import "server-only";
import sharp from "sharp";

export const MAX_PDF_BYTES = 4_000_000;

/** Re-encodes an upload as a plain JPEG. Rejects anything that isn't an image, and drops location and camera metadata. */
export async function toJpeg(file: File, maxSize: number) {
  const input = Buffer.from(await file.arrayBuffer());
  return sharp(input, { limitInputPixels: 50_000_000 })
    .rotate()
    .resize(maxSize, maxSize, { fit: "inside", withoutEnlargement: true })
    .flatten({ background: "#fff" })
    .jpeg({ quality: 82 })
    .toBuffer();
}

export async function readPdf(file: File) {
  const bytes = Buffer.from(await file.arrayBuffer());
  return bytes.length <= MAX_PDF_BYTES && bytes.subarray(0, 5).toString("latin1") === "%PDF-" ? bytes : null;
}
