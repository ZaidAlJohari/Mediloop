#!/usr/bin/env node
// Generates app icon, Android adaptive icon layers, splash mark, favicon and the in-app mark
// from assets/brand/mediloop-mark-on-black.png.  Usage: node scripts/build-brand-assets.mjs
//
// Quality limits: the source is a 1080 px raster (the ribbon itself is ~712 px wide), so the
// 1024 px icon is a slight upscale and edges come from a soft key, not vector outlines.
// Replace with an SVG/PDF master when available and re-run.
import sharp from 'sharp';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const src = resolve(root, 'assets/brand/mediloop-mark-on-black.png');
const out = p => resolve(root, 'assets/images', p);
export const NAVY = '#13294B';      // wordmark "Medi" ink, sampled from the logo
export const NAVY_DEEP = '#0C1C35'; // edge of the icon background

// Soft luminance key: pure black -> transparent; ribbon pixels (max channel >= 76) stay opaque.
// Edge pixels are un-premultiplied from black so they keep the ribbon's hue instead of going grey.
export async function cutMark() {
  const { data, info } = await sharp(src).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const rgba = Buffer.alloc(info.width * info.height * 4);
  const LO = 6, HI = 76;
  let minX = info.width, minY = info.height, maxX = 0, maxY = 0;
  for (let i = 0, j = 0; i < data.length; i += 3, j += 4) {
    const m = Math.max(data[i], data[i + 1], data[i + 2]);
    const a = Math.min(1, Math.max(0, (m - LO) / (HI - LO)));
    if (a > 0) {
      // Edge pixels were blended with black: lift them to a typical ribbon brightness (~150).
      const k = a < 1 ? Math.min(4, 150 / Math.max(m, 1)) : 1;
      rgba[j] = Math.min(255, data[i] * k); rgba[j + 1] = Math.min(255, data[i + 1] * k); rgba[j + 2] = Math.min(255, data[i + 2] * k);
      const p = i / 3, x = p % info.width, y = Math.floor(p / info.width);
      if (a > 0.05) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y); }
    }
    rgba[j + 3] = Math.round(a * 255);
  }
  const cut = sharp(rgba, { raw: { width: info.width, height: info.height, channels: 4 } });
  // Trim to the ribbon with a small margin.
  const pad = 6, left = Math.max(0, minX - pad), top = Math.max(0, minY - pad);
  const width = Math.min(info.width - left, maxX - minX + 1 + pad * 2), height = Math.min(info.height - top, maxY - minY + 1 + pad * 2);
  return sharp(await cut.extract({ left, top, width, height }).png().toBuffer());
}

const background = size => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">
  <defs><radialGradient id="g" cx="50%" cy="42%" r="75%"><stop offset="0" stop-color="#1B3A63"/><stop offset="0.6" stop-color="${NAVY}"/><stop offset="1" stop-color="${NAVY_DEEP}"/></radialGradient></defs>
  <rect width="100%" height="100%" fill="url(#g)"/></svg>`);

async function markAt(mark, width) {
  return mark.clone().resize({ width, kernel: 'lanczos3' }).png().toBuffer();
}
async function onCanvas(markPng, size, { bg = null, rounded = 0 } = {}) {
  const meta = await sharp(markPng).metadata();
  const base = bg ? sharp(bg).resize(size, size) : sharp({ create: { width: size, height: size, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } });
  let img = base.composite([{ input: markPng, left: Math.round((size - meta.width) / 2), top: Math.round((size - meta.height) / 2) }]);
  if (rounded) {
    const mask = Buffer.from(`<svg width="${size}" height="${size}"><rect width="${size}" height="${size}" rx="${rounded}" fill="#fff"/></svg>`);
    img = sharp(await img.png().toBuffer()).composite([{ input: mask, blend: 'dest-in' }]);
  }
  return img.png({ compressionLevel: 9 });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  mkdirSync(out(''), { recursive: true });
  const mark = await cutMark();
  // iOS / universal icon: opaque, no transparency, mark ~74% of the width.
  await (await onCanvas(await markAt(mark, 760), 1024, { bg: background(1024) })).flatten({ background: NAVY }).removeAlpha().toFile(out('icon.png'));
  // Android adaptive icon: 108dp canvas; the wide mark must sit inside the 66dp safe circle (~52% width).
  await (await onCanvas(await markAt(mark, 540), 1024)).toFile(out('android-icon-foreground.png'));
  await sharp(background(1024)).png().toFile(out('android-icon-background.png'));
  const silhouette = await mark.clone().resize({ width: 540 }).ensureAlpha().extractChannel('alpha').toBuffer();
  const meta = await sharp(silhouette).metadata();
  const white = await sharp({ create: { width: meta.width, height: meta.height, channels: 3, background: '#ffffff' } }).joinChannel(silhouette).png().toBuffer();
  await (await onCanvas(white, 1024)).toFile(out('android-icon-monochrome.png'));
  // Splash: transparent mark; background colour comes from app.json.
  await mark.clone().resize({ width: 600, kernel: 'lanczos3' }).png({ compressionLevel: 9 }).toFile(out('splash-icon.png'));
  // In-app mark (shown at up to ~120 pt wide, 3x).
  await mark.clone().resize({ width: 360, kernel: 'lanczos3' }).png({ compressionLevel: 9 }).toFile(out('mediloop-mark.png'));
  // Favicon: navy rounded tile so the mark reads on light and dark browser tabs.
  await (await onCanvas(await markAt(mark, 40), 48, { bg: background(48), rounded: 10 })).toFile(out('favicon.png'));
  await (await onCanvas(await markAt(mark, 150), 192, { bg: background(192), rounded: 40 })).toFile(out('favicon-192.png'));
  console.log('Brand assets written to assets/images');
}
