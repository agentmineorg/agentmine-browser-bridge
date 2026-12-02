import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ICONS_DIR = path.resolve(__dirname, '../extension/icons');

// Minimal pure-Node PNG encoder (RGBA)
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // filter None
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    sig,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', idat),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

function renderIcon(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const rCorner = size * 0.22;

  function setPixel(x, y, r, g, b, a = 255) {
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    const idx = (y * size + x) * 4;
    const alpha = a / 255;
    const inv = 1 - alpha;
    rgba[idx] = Math.round(r * alpha + rgba[idx] * inv);
    rgba[idx + 1] = Math.round(g * alpha + rgba[idx + 1] * inv);
    rgba[idx + 2] = Math.round(b * alpha + rgba[idx + 2] * inv);
    rgba[idx + 3] = Math.min(255, Math.round(a + rgba[idx + 3] * inv));
  }

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // Rounded square mask
      const dx = Math.max(rCorner - x, 0, x - (size - 1 - rCorner));
      const dy = Math.max(rCorner - y, 0, y - (size - 1 - rCorner));
      const dist = Math.hypot(dx, dy);
      if (dist > rCorner + 0.5) continue;
      const edgeAlpha = dist > rCorner - 0.5 ? Math.round((rCorner + 0.5 - dist) * 255) : 255;

      // Dark slate gradient background
      const t = (x + y) / (2 * size);
      const bgR = Math.round(15 + t * 15);
      const bgG = Math.round(23 + t * 18);
      const bgB = Math.round(42 + t * 20);
      setPixel(x, y, bgR, bgG, bgB, edgeAlpha);

      // Inner frame border
      const pad = size * 0.16;
      const stroke = Math.max(1.2, size * 0.055);
      const inOuter = x >= pad && x <= size - 1 - pad && y >= pad && y <= size - 1 - pad;
      const inInner =
        x >= pad + stroke &&
        x <= size - 1 - pad - stroke &&
        y >= pad + stroke &&
        y <= size - 1 - pad - stroke;

      if (inOuter && !inInner) {
        // Cyan -> Emerald gradient border
        const gx = (x - pad) / (size - 2 * pad);
        const br = Math.round(56 * (1 - gx) + 34 * gx);
        const bg = Math.round(189 * (1 - gx) + 197 * gx);
        const bb = Math.round(248 * (1 - gx) + 94 * gx);
        setPixel(x, y, br, bg, bb, 255);
      }

      // Bridge arc inside window
      const cx = size * 0.5;
      const cy = size * 0.72;
      const arcR = size * 0.24;
      const dArc = Math.abs(Math.hypot(x - cx, y - cy) - arcR);
      if (y <= cy && dArc <= stroke * 0.75 && x >= size * 0.25 && x <= size * 0.75) {
        const gx = (x - size * 0.25) / (size * 0.5);
        setPixel(
          x,
          y,
          Math.round(56 * (1 - gx) + 34 * gx),
          Math.round(189 * (1 - gx) + 197 * gx),
          Math.round(248 * (1 - gx) + 94 * gx),
          255
        );
      }

      // Top bar dots (for >= 48)
      if (size >= 32) {
        const dotY = Math.round(size * 0.29);
        const dotR = Math.max(1.5, size * 0.032);
        const dots = [
          [size * 0.28, 239, 68, 68],
          [size * 0.37, 245, 158, 11],
          [size * 0.46, 34, 197, 94],
        ];
        for (const [dotX, dr, dg, db] of dots) {
          if (Math.hypot(x - dotX, y - dotY) <= dotR) {
            setPixel(x, y, dr, dg, db, 255);
          }
        }
      }
    }
  }

  return encodePng(size, size, rgba);
}

fs.mkdirSync(ICONS_DIR, { recursive: true });
for (const size of [16, 48, 128]) {
  const png = renderIcon(size);
  const out = path.join(ICONS_DIR, `icon${size}.png`);
  fs.writeFileSync(out, png);
  console.log(`Generated ${out} (${png.length} bytes)`);
}
