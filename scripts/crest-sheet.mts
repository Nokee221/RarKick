/**
 * Turns raw crest images (black on white) into masks and a review sheet.
 *   mask: black becomes opaque, white transparent; trimmed, square, 256 px WebP
 *   sheet: every mask painted in an app colour on the app background, numbered
 *
 * Usage: npx tsx scripts/crest-sheet.mts <raw-dir> <out-dir>
 */

import { mkdirSync, readdirSync } from "node:fs";
import { basename, join } from "node:path";
import sharp, { type OverlayOptions } from "sharp";

const [rawDir, outDir] = process.argv.slice(2);
if (!rawDir || !outDir) {
  console.error("Usage: npx tsx scripts/crest-sheet.mts <raw-dir> <out-dir>");
  process.exit(1);
}
mkdirSync(join(outDir, "masks"), { recursive: true });

const COLORS = ["#C8322B", "#7A1E35", "#E06A1B", "#D9A100", "#3A8FD1", "#1F4E9C", "#6B3FA0", "#2B2F33"];
const BG = "#0E1A14";
const CELL = 200;
const SIZE = 256;

/** Alpha from darkness: black → 255, white → 0, with a soft edge. */
export async function toMask(file: string): Promise<Buffer> {
  const { data, info } = await sharp(file).greyscale().raw().toBuffer({ resolveWithObject: true });
  const alpha = Buffer.alloc(data.length);
  for (let i = 0; i < data.length; i++) {
    const v = data[i];
    alpha[i] = v < 80 ? 255 : v > 200 ? 0 : Math.round(((200 - v) / 120) * 255);
  }
  const rgba = await sharp(Buffer.alloc(info.width * info.height * 3, 0), { raw: { width: info.width, height: info.height, channels: 3 } })
    .joinChannel(alpha, { raw: { width: info.width, height: info.height, channels: 1 } })
    .png()
    .toBuffer();
  const trimmed = await sharp(rgba).trim({ threshold: 1 }).toBuffer();
  const pad = Math.round(SIZE * 0.06);
  return sharp(trimmed)
    .resize(SIZE - 2 * pad, SIZE - 2 * pad, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .extend({ top: pad, bottom: pad, left: pad, right: pad, background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .webp({ quality: 90, alphaQuality: 100 })
    .toBuffer();
}

async function paint(mask: Buffer, color: string, size: number): Promise<Buffer> {
  const m = await sharp(mask).resize(size, size).ensureAlpha().extractChannel(3).raw().toBuffer();
  return sharp({ create: { width: size, height: size, channels: 3, background: color } })
    .joinChannel(m, { raw: { width: size, height: size, channels: 1 } })
    .png()
    .toBuffer();
}

const files = readdirSync(rawDir).filter((f) => f.endsWith(".png")).sort();
const cols = Math.min(8, files.length);
const rows = Math.ceil(files.length / cols);
const layers: OverlayOptions[] = [];

for (const [i, f] of files.entries()) {
  const mask = await toMask(join(rawDir, f));
  await sharp(mask).toFile(join(outDir, "masks", basename(f, ".png") + ".webp"));
  const x = (i % cols) * CELL;
  const y = Math.floor(i / cols) * CELL;
  layers.push({ input: await paint(mask, COLORS[i % COLORS.length], 140), left: x + 30, top: y + 14 });
  layers.push({ input: await paint(mask, COLORS[(i + 3) % COLORS.length], 32), left: x + 8, top: y + 160 });
  const label = Buffer.from(
    `<svg width="${CELL - 50}" height="30"><text x="0" y="20" font-family="Arial" font-size="17" fill="#E7C873">${i + 1}. ${basename(f, ".png")}</text></svg>`,
  );
  layers.push({ input: label, left: x + 48, top: y + 162 });
}

await sharp({ create: { width: cols * CELL, height: rows * CELL, channels: 3, background: BG } })
  .composite(layers)
  .png()
  .toFile(join(outDir, "sheet.png"));
console.log(`${files.length} maski, pregled: ${join(outDir, "sheet.png")}`);
