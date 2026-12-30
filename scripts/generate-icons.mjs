import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const publicDir = path.resolve(process.cwd(), 'public');
const iconsDir = path.join(publicDir, 'icons');
fs.mkdirSync(iconsDir, { recursive: true });

// CRC32 table for PNG chunks
const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  crcTable[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  const crcInput = Buffer.concat([typeBuf, data]);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePNG(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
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
    raw[y * (stride + 1)] = 0; // filter none
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const compressed = zlib.deflateSync(raw, { level: 9 });

  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

function clamp(v, min = 0, max = 255) {
  return Math.max(min, Math.min(max, Math.round(v)));
}

function blendPixel(buf, idx, r, g, b, a) {
  const alpha = Math.max(0, Math.min(1, a));
  const inv = 1 - alpha;
  buf[idx] = clamp(buf[idx] * inv + r * alpha);
  buf[idx + 1] = clamp(buf[idx + 1] * inv + g * alpha);
  buf[idx + 2] = clamp(buf[idx + 2] * inv + b * alpha);
  buf[idx + 3] = 255;
}

function drawIcon(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const cx = size * 0.5;
  const cy = size * 0.44;
  const ballR = size * 0.285;
  const starCx = size * 0.72;
  const starCy = size * 0.26;
  const starR = size * 0.11;

  for (let y = 0; y < size; y++) {
    const ny = y / size;
    for (let x = 0; x < size; x++) {
      const nx = x / size;
      const idx = (y * size + x) * 4;

      // Vibrant sky-to-royal-blue gradient background
      let r = 34 + nx * 16 + ny * 10;
      let g = 135 + (1 - ny) * 85;
      let b = 235 + (1 - ny) * 20;

      // Subtle diagonal sunburst rays
      const angle = Math.atan2(y - cy, x - cx);
      const ray = Math.sin(angle * 10) > 0.3 ? 0.08 : 0;
      r += 255 * ray;
      g += 255 * ray;
      b += 255 * ray;

      rgba[idx] = clamp(r);
      rgba[idx + 1] = clamp(g);
      rgba[idx + 2] = clamp(b);
      rgba[idx + 3] = 255;

      // Perspective green track with yellow/white stripe
      if (ny > 0.61) {
        const t = (ny - 0.61) / 0.39;
        const halfW = 0.2 + t * 0.34;
        const dx = Math.abs(nx - 0.5);
        if (dx < halfW) {
          // Track body (alternating grass & checker hint)
          const isEdge = dx > halfW - 0.032;
          const isCenterDash = dx < 0.018 && Math.floor(t * 7) % 2 === 0;
          if (isEdge) {
            blendPixel(rgba, idx, 255, 255, 255, 0.92);
          } else if (isCenterDash) {
            blendPixel(rgba, idx, 255, 224, 71, 0.95);
          } else {
            const stripe = Math.floor(t * 8) % 2 === 0;
            blendPixel(rgba, idx, stripe ? 52 : 34, stripe ? 201 : 179, stripe ? 94 : 78, 1);
          }
        } else if (dx < halfW + 0.045) {
          // Track dirt side shadow
          blendPixel(rgba, idx, 20, 92, 60, 0.65);
        }
      }

      // Soft drop shadow beneath ball
      const sdx = (x - cx) / (ballR * 0.95);
      const sdy = (y - (cy + ballR * 1.02)) / (ballR * 0.24);
      const sd = sdx * sdx + sdy * sdy;
      if (sd < 1.1) {
        blendPixel(rgba, idx, 15, 35, 30, Math.max(0, (1.1 - sd) * 0.42));
      }

      // Bouncing bright orange-coral / sunny ball with shine
      const bx = x - cx;
      const by = y - cy;
      const bdist = Math.hypot(bx, by);
      if (bdist <= ballR + 1.5) {
        const edgeAA = Math.max(0, Math.min(1, ballR + 1 - bdist));
        const nz = Math.sqrt(Math.max(0, 1 - (bdist / ballR) ** 2));
        const nlx = bx / ballR;
        const nly = by / ballR;

        // Lighting vector from upper-left
        const lx = -0.45;
        const ly = -0.5;
        const lz = 0.74;
        const diff = Math.max(0, nlx * lx + nly * ly + nz * lz);
        const spec = Math.pow(Math.max(0, nlx * -0.35 + nly * -0.45 + nz * 0.82), 20);

        // Two-tone sporty stripe across ball
        const stripeVal = Math.abs(nlx * 0.55 - nly * 0.83);
        let br, bg, bb;
        if (stripeVal < 0.16) {
          br = 255;
          bg = 230;
          bb = 66;
        } else if (nlx * 0.55 - nly * 0.83 > 0) {
          br = 255;
          bg = 104;
          bb = 62;
        } else {
          br = 240;
          bg = 62;
          bb = 94;
        }

        const light = 0.42 + diff * 0.68;
        br = br * light + spec * 240;
        bg = bg * light + spec * 240;
        bb = bb * light + spec * 240;

        // Crisp dark outline
        if (bdist > ballR - size * 0.015) {
          blendPixel(rgba, idx, 255, 255, 255, edgeAA * 0.9);
        } else {
          blendPixel(rgba, idx, br, bg, bb, edgeAA);
        }
      }

      // Golden 5-point star badge top-right
      const stx = x - starCx;
      const sty = y - starCy;
      const stDist = Math.hypot(stx, sty);
      if (stDist < starR * 1.15) {
        const ang = Math.atan2(sty, stx) + Math.PI / 2;
        const sector = ((ang % ((Math.PI * 2) / 5)) + (Math.PI * 2) / 5) % ((Math.PI * 2) / 5);
        const half = Math.PI / 5;
        const dAng = Math.abs(sector - half);
        const rEdge = starR * (0.48 + 0.52 * Math.cos((dAng / half) * (Math.PI * 0.5)));
        if (stDist <= rEdge) {
          blendPixel(rgba, idx, 255, 215, 40, 1);
        } else if (stDist <= rEdge + size * 0.012) {
          blendPixel(rgba, idx, 255, 255, 255, 0.92);
        }
      }
    }
  }

  return encodePNG(size, size, rgba);
}

fs.writeFileSync(path.join(iconsDir, 'apple-touch-icon.png'), drawIcon(180));
fs.writeFileSync(path.join(iconsDir, 'icon-192.png'), drawIcon(192));
fs.writeFileSync(path.join(iconsDir, 'icon-512.png'), drawIcon(512));

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#38bdf8"/>
      <stop offset="100%" stop-color="#1d4ed8"/>
    </linearGradient>
    <radialGradient id="ball" cx="35%" cy="30%" r="70%">
      <stop offset="0%" stop-color="#ffe066"/>
      <stop offset="55%" stop-color="#fb7185"/>
      <stop offset="100%" stop-color="#e11d48"/>
    </radialGradient>
  </defs>
  <rect width="128" height="128" rx="28" fill="url(#bg)"/>
  <polygon points="36,78 92,78 120,128 8,128" fill="#22c55e" stroke="#fff" stroke-width="4"/>
  <line x1="64" y1="84" x2="64" y2="124" stroke="#fde047" stroke-width="5" stroke-dasharray="10 8"/>
  <ellipse cx="64" cy="92" rx="30" ry="7" fill="rgba(0,0,0,0.28)"/>
  <circle cx="64" cy="54" r="34" fill="url(#ball)" stroke="#fff" stroke-width="5"/>
  <text x="98" y="34" font-size="28" text-anchor="middle">⭐</text>
</svg>
`;
fs.writeFileSync(path.join(publicDir, 'favicon.svg'), svg);

console.log('Generated PNG icons and favicon.svg successfully.');
