import * as fs from "node:fs";
import * as path from "node:path";
import * as zlib from "node:zlib";

const W = 1024;
const SS = 2;
const SW = W * SS;
const buf = new Uint8ClampedArray(SW * SW * 4);

function hex(h) {
  return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
}
const C = {
  ink: hex("#3b2a26"),
  wall: hex("#fff1cf"),
  wall2: hex("#ffe3a8"),
  halo: hex("#fff8e2"),
  counter: hex("#e99b5f"),
  counterTop: hex("#f7bd7f"),
  counterLine: hex("#c9743a"),
  teal: hex("#63c7b8"),
  tealDark: hex("#3ea394"),
  tealLight: hex("#9fe3d8"),
  cream: hex("#fff8e7"),
  coral: hex("#ff7b6b"),
  coralDark: hex("#e85d4f"),
  pink: hex("#ffa3ad"),
  white: hex("#ffffff"),
  flour: hex("#ffffff"),
  hatShade: hex("#e8eef2"),
  crust: hex("#dd9436"),
  crustDark: hex("#b96a1f"),
  crustLight: hex("#f5bd5e"),
  crumb: hex("#ffe9b8"),
  gold: hex("#ffd23f"),
  goldDark: hex("#f0a832"),
  shadow: hex("#d98a4e"),
  sack: hex("#f3e2c2"),
  sackDark: hex("#d9b77c"),
};

function blend(x, y, c, a) {
  if (x < 0 || y < 0 || x >= SW || y >= SW) return;
  const i = (y * SW + x) * 4;
  if (a >= 255) {
    buf[i] = c[0]; buf[i + 1] = c[1]; buf[i + 2] = c[2]; buf[i + 3] = 255;
  } else if (a > 0) {
    const t = a / 255;
    buf[i] = Math.round(buf[i] * (1 - t) + c[0] * t);
    buf[i + 1] = Math.round(buf[i + 1] * (1 - t) + c[1] * t);
    buf[i + 2] = Math.round(buf[i + 2] * (1 - t) + c[2] * t);
    buf[i + 3] = 255;
  }
}
function fillRect(x, y, w, h, c, a = 255) {
  const x0 = Math.round(x * SS), y0 = Math.round(y * SS);
  const x1 = Math.round((x + w) * SS), y1 = Math.round((y + h) * SS);
  for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) blend(xx, yy, c, a);
}
function fillCircle(cx, cy, r, c, a = 255) {
  fillEllipse(cx, cy, r, r, c, a);
}
function fillEllipse(cx, cy, rx, ry, c, a = 255) {
  const x0 = Math.floor((cx - rx) * SS), x1 = Math.ceil((cx + rx) * SS);
  const y0 = Math.floor((cy - ry) * SS), y1 = Math.ceil((cy + ry) * SS);
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const dx = (x / SS - cx) / rx, dy = (y / SS - cy) / ry;
      if (dx * dx + dy * dy <= 1) blend(x, y, c, a);
    }
  }
}
function fillEllipseRot(cx, cy, rx, ry, ang, c, a = 255) {
  const cos = Math.cos(ang), sin = Math.sin(ang);
  const R = Math.max(rx, ry);
  const x0 = Math.floor((cx - R) * SS), x1 = Math.ceil((cx + R) * SS);
  const y0 = Math.floor((cy - R) * SS), y1 = Math.ceil((cy + R) * SS);
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const px = x / SS - cx, py = y / SS - cy;
      const u = (px * cos + py * sin) / rx, v = (-px * sin + py * cos) / ry;
      if (u * u + v * v <= 1) blend(x, y, c, a);
    }
  }
}
function fillRoundRect(x, y, w, h, rad, c, a = 255) {
  const x0 = Math.floor(x * SS), x1 = Math.ceil((x + w) * SS);
  const y0 = Math.floor(y * SS), y1 = Math.ceil((y + h) * SS);
  for (let yy = y0; yy <= y1; yy++) {
    for (let xx = x0; xx <= x1; xx++) {
      const px = xx / SS, py = yy / SS;
      const qx = Math.max(x + rad - px, 0, px - (x + w - rad));
      const qy = Math.max(y + rad - py, 0, py - (y + h - rad));
      if (qx * qx + qy * qy <= rad * rad) blend(xx, yy, c, a);
    }
  }
}
function fillPoly(pts, c, a = 255) {
  let minY = Infinity, maxY = -Infinity;
  for (const p of pts) { minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1]); }
  const y0 = Math.floor(minY * SS), y1 = Math.ceil(maxY * SS);
  for (let y = y0; y <= y1; y++) {
    const py = y / SS;
    const xs = [];
    for (let i = 0; i < pts.length; i++) {
      const p1 = pts[i], p2 = pts[(i + 1) % pts.length];
      if ((p1[1] <= py && p2[1] > py) || (p2[1] <= py && p1[1] > py)) {
        xs.push(p1[0] + ((py - p1[1]) / (p2[1] - p1[1])) * (p2[0] - p1[0]));
      }
    }
    xs.sort((m, n) => m - n);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const xa = Math.round(xs[k] * SS), xb = Math.round(xs[k + 1] * SS);
      for (let x = xa; x <= xb; x++) blend(x, y, c, a);
    }
  }
}
function thickLine(x1, y1, x2, y2, w, c, a = 255) {
  const r = w / 2;
  const x0 = Math.floor((Math.min(x1, x2) - r) * SS), x1b = Math.ceil((Math.max(x1, x2) + r) * SS);
  const y0 = Math.floor((Math.min(y1, y2) - r) * SS), y1b = Math.ceil((Math.max(y1, y2) + r) * SS);
  const dx = x2 - x1, dy = y2 - y1;
  const len2 = dx * dx + dy * dy || 1;
  for (let y = y0; y <= y1b; y++) {
    for (let x = x0; x <= x1b; x++) {
      const px = x / SS, py = y / SS;
      let t = ((px - x1) * dx + (py - y1) * dy) / len2;
      t = Math.max(0, Math.min(1, t));
      const qx = x1 + t * dx, qy = y1 + t * dy;
      if ((px - qx) * (px - qx) + (py - qy) * (py - qy) <= r * r) blend(x, y, c, a);
    }
  }
}
function strokePoly(pts, w, c, a = 255) {
  for (let i = 0; i < pts.length; i++) {
    const p1 = pts[i], p2 = pts[(i + 1) % pts.length];
    thickLine(p1[0], p1[1], p2[0], p2[1], w, c, a);
  }
}
function arcStroke(cx, cy, r, a0, a1, w, c, a = 255) {
  const R = r + w;
  const x0 = Math.floor((cx - R) * SS), x1 = Math.ceil((cx + R) * SS);
  const y0 = Math.floor((cy - R) * SS), y1 = Math.ceil((cy + R) * SS);
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const px = x / SS - cx, py = y / SS - cy;
      const d = Math.sqrt(px * px + py * py);
      if (Math.abs(d - r) > w / 2) continue;
      let ang = Math.atan2(py, px);
      let s = a0, e = a1;
      while (ang < s) ang += Math.PI * 2;
      if (ang >= s && ang <= e) blend(x, y, c, a);
    }
  }
}
function star(cx, cy, r, c) {
  const pts = [];
  for (let i = 0; i < 8; i++) {
    const ang = (i / 8) * Math.PI * 2 - Math.PI / 2;
    const rr = i % 2 === 0 ? r : r * 0.32;
    pts.push([cx + Math.cos(ang) * rr, cy + Math.sin(ang) * rr]);
  }
  fillPoly(pts, c);
}
function mulberry(seed) {
  let t = seed >>> 0;
  return function () {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = mulberry(68817);

// ---- background ----
fillRect(0, 0, 1024, 1024, C.wall);
fillCircle(512, 470, 430, C.halo, 255);
fillCircle(512, 470, 430, C.wall2, 70);
fillRect(0, 700, 1024, 324, C.counter);
fillRect(0, 700, 1024, 26, C.counterTop);
fillRect(0, 726, 1024, 8, C.counterLine);
for (let i = 0; i < 6; i++) fillRect(70 + i * 170, 760, 5, 240, C.counterLine, 90);
fillEllipse(512, 905, 300, 42, C.shadow, 150);
// hanging dots on wall, very faint
for (let i = 0; i < 5; i++) fillCircle(120 + i * 200, 120, 7, C.wall2, 180);

// ---- flour sack (left prop) ----
fillRoundRect(96, 760, 150, 150, 26, C.ink);
fillRoundRect(102, 766, 138, 138, 22, C.sack);
fillEllipse(171, 770, 62, 24, C.white);
fillEllipse(171, 770, 62, 24, C.ink, 0);
thickLine(112, 812, 230, 812, 7, C.sackDark);
fillCircle(171, 855, 20, C.coral);
fillCircle(171, 855, 11, C.cream);
// small wheat sprig (right prop, keeps counter uncluttered)
thickLine(880, 905, 880, 815, 8, C.goldDark);
fillEllipseRot(862, 838, 12, 24, -0.5, C.gold);
fillEllipseRot(898, 838, 12, 24, 0.5, C.gold);
fillEllipseRot(862, 868, 12, 24, -0.5, C.goldDark);
fillEllipseRot(898, 868, 12, 24, 0.5, C.goldDark);
fillEllipse(880, 812, 12, 24, C.gold);

// ---- robot legs + shoes ----
fillRoundRect(430, 800, 52, 92, 18, C.ink);
fillRoundRect(435, 805, 42, 82, 15, C.tealDark);
fillRoundRect(542, 800, 52, 92, 18, C.ink);
fillRoundRect(547, 805, 42, 82, 15, C.tealDark);
fillRoundRect(408, 878, 96, 38, 18, C.ink);
fillRoundRect(414, 883, 84, 28, 14, C.coral);
fillRoundRect(520, 878, 96, 38, 18, C.ink);
fillRoundRect(526, 883, 84, 28, 14, C.coral);
fillRect(414, 900, 84, 6, C.white, 160);
fillRect(526, 900, 84, 6, C.white, 160);

// ---- robot body ----
fillRoundRect(356, 500, 312, 330, 70, C.ink);
fillRoundRect(363, 507, 298, 316, 64, C.teal);
fillRoundRect(363, 507, 298, 90, 64, C.tealLight, 120);
// apron
fillRoundRect(408, 560, 208, 250, 36, C.ink);
fillRoundRect(414, 566, 196, 238, 32, C.cream);
fillRect(414, 620, 196, 20, C.coral);
fillRoundRect(472, 700, 80, 62, 14, C.coral, 255);
fillRoundRect(478, 706, 68, 50, 11, C.cream);
fillCircle(512, 590, 13, C.gold);
fillCircle(512, 590, 13, C.ink, 0);

// ---- arms (behind loaf) ----
// left arm reaching to loaf left underside
thickLine(372, 590, 310, 700, 52, C.ink);
thickLine(372, 590, 310, 700, 40, C.teal);
thickLine(310, 700, 348, 786, 52, C.ink);
thickLine(310, 700, 348, 786, 40, C.teal);
// right arm reaching under the sagging side
thickLine(652, 590, 700, 700, 52, C.ink);
thickLine(652, 590, 700, 700, 40, C.teal);
thickLine(700, 700, 600, 792, 52, C.ink);
thickLine(700, 700, 600, 792, 40, C.teal);

// ---- head ----
fillCircle(340, 365, 34, C.ink);
fillCircle(340, 365, 26, C.coral);
fillCircle(684, 365, 34, C.ink);
fillCircle(684, 365, 26, C.coral);
fillRoundRect(336, 215, 352, 300, 86, C.ink);
fillRoundRect(343, 222, 338, 286, 80, C.teal);
fillRoundRect(372, 250, 280, 218, 62, C.cream);
// antenna
thickLine(512, 222, 512, 168, 12, C.ink);
fillCircle(512, 150, 24, C.ink);
fillCircle(512, 150, 17, C.gold);
fillCircle(506, 144, 6, C.white);
// chef hat, tilted proudly
fillEllipseRot(470, 205, 118, 52, -0.14, C.ink);
fillEllipseRot(470, 202, 110, 45, -0.14, C.white);
fillEllipseRot(415, 168, 62, 48, -0.14, C.ink);
fillEllipseRot(415, 165, 54, 41, -0.14, C.white);
fillEllipseRot(490, 155, 68, 52, -0.14, C.ink);
fillEllipseRot(490, 152, 60, 45, -0.14, C.white);
fillEllipseRot(555, 170, 52, 42, -0.14, C.ink);
fillEllipseRot(555, 167, 45, 36, -0.14, C.hatShade);
fillRoundRect(368, 196, 240, 34, 16, C.ink);
fillRoundRect(373, 200, 230, 26, 13, C.white);

// ---- face: earnest, proud, blissful ----
fillEllipse(430, 398, 34, 20, C.pink, 220);
fillEllipse(594, 398, 34, 20, C.pink, 220);
// happy closed eyes (inverted-U arcs) = proud bliss
arcStroke(452, 352, 26, Math.PI, Math.PI * 2, 11, C.ink);
arcStroke(572, 352, 26, Math.PI, Math.PI * 2, 11, C.ink);
// raised proud eyebrows
arcStroke(452, 318, 30, Math.PI * 1.15, Math.PI * 1.85, 8, C.ink);
arcStroke(572, 318, 30, Math.PI * 1.15, Math.PI * 1.85, 8, C.ink);
// nose
fillCircle(512, 378, 9, C.coralDark);
// big proud open smile
arcStroke(512, 392, 38, Math.PI * 0.15, Math.PI * 0.85, 11, C.ink);
fillEllipse(512, 432, 22, 10, C.coral, 200);
// chin-up sparkle cheeks flour
fillCircle(398, 300, 10, C.white, 230);
fillCircle(628, 318, 8, C.white, 230);

// ---- THE LOPSIDED LOAF ----
// polygon: tall left dome, sagging right droop with drip (exaggerated for glance-read)
const loaf = [
  [282, 712], [288, 640], [318, 578], [366, 532], [420, 508], [478, 500],
  [535, 514], [592, 545], [642, 592], [684, 652], [706, 712], [694, 762],
  [652, 788], [674, 824], [646, 848], [616, 816], [552, 790], [472, 784],
  [396, 780], [334, 758], [296, 736],
];
fillPoly(loaf, C.crust);
strokePoly(loaf, 13, C.ink);
// shading: darker bottom, light top-left
fillEllipseRot(495, 762, 190, 38, 0, C.crustDark, 110);
fillEllipseRot(415, 548, 100, 44, -0.25, C.crustLight, 150);
// flour dusting on top (light, slashes stay visible)
fillEllipseRot(425, 528, 80, 24, -0.2, C.white, 140);
fillEllipseRot(525, 550, 58, 18, 0.15, C.white, 110);
fillCircle(365, 562, 12, C.white, 130);
// scoring slashes (sourdough cuts) on tall dome: dark rim + pale crumb
arcStroke(408, 572, 56, Math.PI * 1.05, Math.PI * 1.65, 19, C.crustDark);
arcStroke(408, 572, 56, Math.PI * 1.05, Math.PI * 1.65, 12, C.crumb);
arcStroke(458, 596, 56, Math.PI * 1.05, Math.PI * 1.65, 19, C.crustDark);
arcStroke(458, 596, 56, Math.PI * 1.05, Math.PI * 1.65, 12, C.crumb);
arcStroke(506, 618, 52, Math.PI * 1.05, Math.PI * 1.6, 17, C.crustDark);
arcStroke(506, 618, 52, Math.PI * 1.05, Math.PI * 1.6, 11, C.crumb);
// droop crease lines on sagging side
arcStroke(636, 700, 42, Math.PI * 0.1, Math.PI * 0.7, 9, C.crustDark);
arcStroke(600, 728, 36, Math.PI * 0.1, Math.PI * 0.7, 8, C.crustDark);
// drip highlight
fillEllipse(646, 824, 13, 19, C.crustLight, 200);
// sag motion arcs hugging the droop tip: still sinking, robot obliviously proud
arcStroke(700, 800, 26, Math.PI * 0.15, Math.PI * 0.75, 7, C.ink);
arcStroke(714, 800, 42, Math.PI * 0.15, Math.PI * 0.75, 6, C.ink);
// flour puff stuck on hat
fillCircle(430, 150, 16, C.white, 235);
fillCircle(448, 142, 11, C.white, 235);
fillCircle(414, 142, 10, C.white, 220);

// hands gripping loaf underside at the bottom edge (arms visible at sides)
fillCircle(348, 786, 30, C.ink);
fillCircle(348, 786, 22, C.tealLight);
fillCircle(600, 792, 30, C.ink);
fillCircle(600, 792, 22, C.tealLight);
fillCircle(340, 778, 7, C.white, 200);
fillCircle(592, 784, 7, C.white, 200);

// ---- flour dust on robot + counter (seeded, deterministic, subtle) ----
for (let i = 0; i < 42; i++) {
  const x = 340 + rand() * 350;
  const y = 235 + rand() * 270;
  const r = 2 + rand() * 6;
  fillCircle(x, y, r, C.flour, 70 + Math.floor(rand() * 90));
}
for (let i = 0; i < 30; i++) {
  const x = 200 + rand() * 620;
  const y = 740 + rand() * 160;
  const r = 2 + rand() * 6;
  fillCircle(x, y, r, C.flour, 100 + Math.floor(rand() * 90));
}
// flour smear low on the loaf + dusted hands (no print on the crumb face)
fillEllipseRot(380, 735, 42, 14, 0.2, C.white, 130);
fillCircle(348, 780, 9, C.white, 180);
fillCircle(600, 786, 9, C.white, 180);
// earnest effort: one sweat drop flying off, robot still beaming
fillPoly([[700, 250], [714, 282], [686, 282]], hex("#7ec8e3"));
fillCircle(700, 282, 14, hex("#7ec8e3"));
fillCircle(695, 277, 5, C.white, 220);
// flour footprints
fillEllipse(450, 940, 26, 12, C.white, 170);
fillEllipse(585, 952, 26, 12, C.white, 150);

// ---- ta-da sparkles ----
star(210, 470, 34, C.gold);
star(812, 460, 40, C.gold);
star(770, 300, 26, C.gold);
star(250, 300, 24, C.goldDark);
star(512, 420, 0, C.gold);
fillCircle(180, 580, 9, C.gold);
fillCircle(845, 590, 11, C.gold);
fillCircle(800, 180, 8, C.goldDark);
fillCircle(225, 175, 8, C.goldDark);

// ---- downsample to 1024 RGB ----
const rgb = new Uint8Array(W * W * 3);
for (let y = 0; y < W; y++) {
  for (let x = 0; x < W; x++) {
    let r = 0, g = 0, b = 0;
    for (let dy = 0; dy < SS; dy++) {
      for (let dx = 0; dx < SS; dx++) {
        const i = ((y * SS + dy) * SW + (x * SS + dx)) * 4;
        r += buf[i]; g += buf[i + 1]; b += buf[i + 2];
      }
    }
    const o = (y * W + x) * 3;
    rgb[o] = Math.round(r / (SS * SS));
    rgb[o + 1] = Math.round(g / (SS * SS));
    rgb[o + 2] = Math.round(b / (SS * SS));
  }
}

// ---- PNG encode (RGB, adaptive filter, zlib level 9) ----
const crcTable = new Int32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  crcTable[n] = c;
}
function crc32(data) {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = crcTable[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const td = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td), 0);
  return Buffer.concat([len, td, crc]);
}
function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}
const stride = W * 3;
const raw = Buffer.alloc((stride + 1) * W);
for (let y = 0; y < W; y++) {
  const rowOff = y * stride;
  const prevOff = (y - 1) * stride;
  let bestFilter = 0, bestScore = Infinity, bestRow = null;
  for (let f = 0; f <= 4; f++) {
    const row = Buffer.alloc(stride);
    let score = 0;
    for (let i = 0; i < stride; i++) {
      const cur = rgb[rowOff + i];
      const left = i >= 3 ? rgb[rowOff + i - 3] : 0;
      const up = y > 0 ? rgb[prevOff + i] : 0;
      const upLeft = y > 0 && i >= 3 ? rgb[prevOff + i - 3] : 0;
      let v;
      if (f === 0) v = cur;
      else if (f === 1) v = (cur - left) & 0xff;
      else if (f === 2) v = (cur - up) & 0xff;
      else if (f === 3) v = (cur - Math.floor((left + up) / 2)) & 0xff;
      else v = (cur - paeth(left, up, upLeft)) & 0xff;
      row[i] = v;
      score += v < 128 ? v : 256 - v;
    }
    if (score < bestScore) { bestScore = score; bestFilter = f; bestRow = row; }
  }
  raw[y * (stride + 1)] = bestFilter;
  bestRow.copy(raw, y * (stride + 1) + 1);
}
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(W, 0);
ihdr.writeUInt32BE(W, 4);
ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
const png = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  chunk("IHDR", ihdr),
  chunk("IDAT", zlib.deflateSync(raw, { level: 9 })),
  chunk("IEND", Buffer.alloc(0)),
]);
const outDir = process.env.MAKEFUN_OUTPUT_DIR || "/output";
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, "entry.png"), png);
