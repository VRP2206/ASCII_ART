// Christmas night. Positions are in scene units (1 = the scene's height), with
// u rightwards from the tree and v downwards from its foot.

import { curve, script } from './lettering.js';

const RAMP = " .,:;-=+*oxO#%@";
const TAU = Math.PI * 2;
const rgb = h => [(h >> 16 & 255) / 255, (h >> 8 & 255) / 255, (h & 255) / 255];
const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;
const mix = (a, b, k) => a + (b - a) * k;
const mix3 = (a, b, k) => [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)];
const smooth = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
const ramp = k => RAMP[Math.floor(clamp(k, 0, 0.999) * RAMP.length)];

function hash(x, y = 0) {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) | 0;
  h = Math.imul(h ^ h >>> 13, 1274126177);
  return ((h ^ h >>> 16) >>> 0) / 4294967296;
}
function noise(x, y = 0) {
  const xi = Math.floor(x), yi = Math.floor(y);
  let a = x - xi, b = y - yi;
  a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b);
  return mix(mix(hash(xi, yi), hash(xi + 1, yi), a), mix(hash(xi, yi + 1), hash(xi + 1, yi + 1), a), b);
}

const SKY_TOP = rgb(0x040818), SKY_MID = rgb(0x0b1738), SKY_LOW = rgb(0x2b3264);
const SNOW = rgb(0xdce8ff), SNOW_SHADE = rgb(0x3558b0);
const NEEDLE_DARK = rgb(0x0a3a30), NEEDLE = rgb(0x2f9a5c), NEEDLE_TIP = rgb(0x8fe0a0);
const GOLD = rgb(0xffcf5c), AMBER = rgb(0xffa63d), CREAM = rgb(0xffedb0), HONEY = rgb(0xffb340), RED = rgb(0xff4038), WOOD = rgb(0x9a5f3c);
const BARK = rgb(0x7a4a30), COAL = rgb(0x1a1c2c), CARROT = rgb(0xff8a30);
const MOON = rgb(0xfff0cc), AURORA_A = rgb(0x3fe0a8), AURORA_B = rgb(0x7a6cff);

const LIGHT_SETS = [
  [0xff4a3d, 0xffc845, 0x4fd2ff, 0xff72b8, 0x7dff8a],
  [0xffc562, 0xffdf9a, 0xffb347],
  [0xff3b36, 0xfff1e6],
  [0x6fd6ff, 0xc9efff, 0x9a8cff],
].map(s => s.map(rgb));

const TREE = { foot: -0.035, height: 0.69, width: 0.265, tiers: 7 };
const LIGHTS = 720, TURNS = 8.5;
const STAR = { r: 0.058, lift: 0.02 };
const WRITE_AT = 3.7, WRITE_FOR = 4.4; // the greeting starts once the star is lit

let U, cx, base, half, sky, flakes, stars, moon, smoke, horizonRow, greeting;
let lightSet = 0, litAt = 0.6, clicks = 0;

const X = (g, u) => cx + u * U / g.cw;
const Y = (g, v) => base + v * U / g.ch;
const horizon = u => -0.105 + 0.03 * (noise(u * 2.2 + 9) - 0.5) - 0.02 * u * u;

// Visit every cell in a scene-unit box, passing the cell centre in scene units.
function region(g, u0, u1, v0, v1, fn) {
  const xa = Math.max(0, Math.floor(X(g, u0))), xb = Math.min(g.cols - 1, Math.ceil(X(g, u1)));
  const ya = Math.max(0, Math.floor(Y(g, v0))), yb = Math.min(g.rows - 1, Math.ceil(Y(g, v1)));
  for (let y = ya; y <= yb; y++) for (let x = xa; x <= xb; x++) {
    fn((x + 0.5 - cx) * g.cw / U, (y + 0.5 - base) * g.ch / U, x, y);
  }
}

/* ---------- still parts, painted once per resize ---------- */

export function layout(g) {
  cx = g.cols / 2;
  base = g.rows * 0.86;
  const words = placeGreeting(g); // decides the scale too
  half = g.width / U / 2;
  horizonRow = Y(g, -0.1);

  paintSky(g);
  paintHills(g);
  paintGround(g);
  if (half > 0.55) {
    const side = Math.min(0.62 + Math.max(0, half - 0.89) * 0.5, half - 0.2);
    pine(g, -side - 0.2, -0.05, 0.3, 0.8);
    pine(g, side + 0.17, -0.06, 0.34, 0.85);
    pine(g, side + 0.33, -0.03, 0.26, 0.9);
    cabin(g, -side, -0.045);
    snowman(g, side - 0.12, 0.0);
  }
  greeting = inkGreeting(g, words);
  g.save();

  const n = Math.round(g.cols * g.rows * 0.02);
  flakes = Array.from({ length: n }, (_, i) => ({
    x: hash(i, 1) * g.cols, y: hash(i, 2) * g.rows, z: hash(i, 3) ** 1.6, p: hash(i, 4) * TAU, vx: 0, vy: 0,
  }));
}

function paintSky(g) {
  sky = new Uint8Array(g.cols * g.rows);
  stars = [];
  for (let y = 0; y < g.rows; y++) {
    const k = clamp(y / horizonRow);
    const c = k < 0.55 ? mix3(SKY_TOP, SKY_MID, k / 0.55) : mix3(SKY_MID, SKY_LOW, (k - 0.55) / 0.45);
    for (let x = 0; x < g.cols; x++) {
      const i = y * g.cols + x;
      sky[i] = 1;
      g.char[i] = 32;
      g.bg.set(c, i * 3);
      if (y < horizonRow && hash(x, y + 77) > 0.988 + k * 0.009) stars.push({ x, y, m: hash(x, y + 99), p: hash(x, y + 5) * TAU });
    }
  }
  moon = { u: Math.min(half * 0.66, 0.58), v: -0.69, r: half < 0.55 ? 0.055 : 0.072 };
  region(g, moon.u - moon.r, moon.u + moon.r, moon.v - moon.r, moon.v + moon.r, (u, v, x, y) => {
    const dx = (u - moon.u) / moon.r, dy = (v - moon.v) / moon.r, d = dx * dx + dy * dy;
    if (d > 1) return;
    const crater = smooth(0.5, 0.75, noise(dx * 2.6 + 4.3, dy * 2.6 + 8.4) * 0.75 + noise(dx * 7 + 1, dy * 7) * 0.25);
    const l = 0.98 - 0.32 * crater - 0.18 * d;
    g.set(x, y, ramp(0.45 + l * 0.5), MOON, l, 0.72);
    g.emit(x, y, MOON, 0.05);
    sky[y * g.cols + x] = 0;
  });
}

function paintHills(g) {
  // Mountains, far to near, then a line of forest.
  for (const [amp, lift, seed, col, cap] of [[0.2, 0.13, 3, 0x33437c, 0.75], [0.12, 0.05, 40, 0x26356a, 0.45]]) {
    const body = rgb(col);
    const ridge = u => -0.1 - lift - amp * (noise(u * 3.1 + seed) * 0.7 + noise(u * 8 + seed) * 0.23 + noise(u * 23 + seed) * 0.07 - 0.3);
    region(g, -half - 0.05, half + 0.05, -0.55, -0.05, (u, v, x, y) => {
      const top = ridge(u);
      if (v < top) return;
      const slope = ridge(u + 0.012) - ridge(u - 0.012), depth = v - top;
      const snow = depth < cap * 0.09 * (0.4 + noise(u * 45, v * 30));
      const lit = clamp(0.55 + slope * 14, 0.25, 1);
      if (snow) g.set(x, y, slope > 0 ? '\\' : '/', mix3(SNOW_SHADE, SNOW, lit * 0.65), 0.8, 0.45);
      else g.set(x, y, hash(x, y) > 0.62 ? (slope > 0 ? '\\' : '/') : hash(y, x) > 0.7 ? '.' : ' ', body, 0.65 + lit * 0.35, 0.5);
      sky[y * g.cols + x] = 0;
    });
  }
  const n = Math.ceil(half * 2 / 0.026);
  for (let i = 0; i <= n; i++) {
    const u = -half + i * 0.026 + (hash(i, 8) - 0.5) * 0.02;
    pine(g, u, horizon(u) + 0.02, 0.07 + hash(i, 9) * 0.09, 0.62);
  }
}

function paintGround(g) {
  region(g, -half - 0.05, half + 0.05, -0.16, 1, (u, v, x, y) => {
    const top = horizon(u);
    if (v < top) return;
    const drift = noise(u * 3 + v * 5, v * 16) * 0.65 + noise(u * 11, v * 34 + 7) * 0.35;
    const pool = Math.exp(-(u * u) / 0.11 - (v + 0.01) ** 2 / 0.006);
    const shadow = 0.5 * Math.exp(-(u * u) / 0.035 - (v + 0.025) ** 2 / 0.0006);
    let l = 0.34 + drift * 0.5 + 0.18 * smooth(0.02, 0, v - top) + pool * 0.25 - shadow;
    l *= 1 - 0.35 * smooth(0.04, 0.3, v);
    let c = mix3(SNOW_SHADE, SNOW, clamp(l));
    c = [c[0] * 0.8, c[1] * 0.92, c[2] * 1.1]; // moonlit blue
    c = mix3(c, [1, 0.74, 0.5], pool * 0.45);
    g.set(x, y, ramp(l * 0.62 + (hash(x, y) - 0.5) * 0.12), c, 0.42 + l * 0.6, 0.46);
    sky[y * g.cols + x] = 0;
  });
}

function pine(g, u0, foot, h, bright) {
  const w = h * 0.24, tiers = 5;
  region(g, u0 - w, u0 + w, foot - h, foot, (u, v, x, y) => {
    const f = 1 - (foot - v) / h, du = u - u0;
    if (f < 0) return;
    if (f > 0.93) {
      if (Math.abs(du) < h * 0.025) { g.set(x, y, '|', BARK, bright * 0.6); sky[y * g.cols + x] = 0; }
      return;
    }
    const t = f / 0.93 * tiers, i = Math.floor(t), l = t - i;
    const hw = w * (i + 0.5 + l * 1.15) / (tiers + 0.65) * (0.86 + hash(y, i + x) * 0.14);
    if (Math.abs(du) > Math.max(hw, 0.5 * g.cw / U)) return;
    const side = du / w, snow = l > 0.45 && noise(du * 90 + i * 9, v * 60) > 0.52;
    const c = snow ? mix3(SNOW_SHADE, SNOW, 0.45 + side * 0.5) : mix3(NEEDLE_DARK, rgb(0x2a6b62), 0.4 + side * 0.4 + l * 0.25);
    g.set(x, y, snow ? '*' : du < -hw * 0.3 ? '/' : du > hw * 0.3 ? '\\' : '^', c, bright * (0.65 + l * 0.35), 0.35);
    sky[y * g.cols + x] = 0;
  });
}

function cabin(g, u0, foot) {
  const w = 0.155, wall = 0.115, roof = 0.115, eave = 0.03;
  const top = foot - wall;
  // Chimney goes behind the roof.
  const ch = { u: u0 - 0.08, top: top - roof - 0.035 };
  region(g, ch.u - 0.017, ch.u + 0.017, ch.top, top - 0.02, (u, v, x, y) => {
    const cap = v < ch.top + 0.016;
    g.set(x, y, cap ? '@' : (x + y) % 2 ? '#' : '=', cap ? SNOW : rgb(0xa8574a), cap ? 0.95 : 0.7, 0.45);
    sky[y * g.cols + x] = 0;
  });
  smoke = { u: ch.u, v: ch.top };

  region(g, u0 - w, u0 + w, top, foot, (u, v, x, y) => {
    const edge = Math.abs(u - u0) > w - 0.012;
    const under = smooth(0, 0.05, v - top);
    g.set(x, y, edge ? 'O' : y % 2 ? '=' : hash(x >> 2, y) > 0.86 ? '-' : '_', WOOD, 0.45 + 0.4 * under, 0.36);
  });
  // Door and windows sit on whole cells so frames stay straight.
  const box = (du, dv, bw, bh, fn) => {
    const xa = Math.round(X(g, u0 + du - bw / 2)), xb = Math.round(X(g, u0 + du + bw / 2));
    const ya = Math.round(Y(g, foot + dv - bh)), yb = Math.round(Y(g, foot + dv));
    for (let y = ya; y < yb; y++) for (let x = xa; x <= xb; x++) fn(x, y, x - xa, y - ya, xb - xa, yb - ya - 1);
  };
  for (const du of [-0.096, 0.096]) box(du, -0.032, 0.062, 0.056, (x, y, i, j, w, h) => {
    const frame = i === 0 || i === w, bar = i === w >> 1, sill = j === h;
    g.set(x, y, sill ? '=' : frame || bar ? '|' : j === h >> 1 ? '-' : ':', sill ? SNOW : frame || bar ? rgb(0xd98a3a) : rgb(0xffd27a), 1, sill ? 0.5 : frame ? 0.4 : 0.85);
    if (!frame && !sill) g.emit(x, y, AMBER, 0.16);
  });
  box(0, 0, 0.05, 0.088, (x, y, i, j, w, h) => {
    const frame = i === 0 || i === w || j === 0;
    g.set(x, y, frame ? '#' : i === w - 1 && j === (h >> 1) + 1 ? 'o' : '|', frame ? rgb(0xc98a5c) : rgb(0xb5303a), frame ? 0.8 : 0.85, 0.45);
  });
  // Wreath on the door.
  const wx = Math.round(X(g, u0)), wy = Math.round(Y(g, foot - 0.058));
  '(@)'.split('').forEach((c, i) => g.set(wx - 1 + i, wy, c, i === 1 ? RED : NEEDLE, 1.1, 0.3));

  region(g, u0 - w - eave, u0 + w + eave, top - roof, top + 0.012, (u, v, x, y) => {
    const f = clamp((v - top + roof) / roof), hw = mix(w * 0.72, w + eave, f);
    if (Math.abs(u - u0) > hw) return;
    const lip = v > top - 0.008, l = 0.62 + 0.25 * noise(u * 30, v * 40) + 0.13 * (1 - f);
    if (lip && hash(x, 3) > 0.45) return g.set(x, y, hash(x, 4) > 0.5 ? '|' : "'", SNOW, 0.85, 0.3);
    g.set(x, y, ramp(l * 0.75), mix3(SNOW_SHADE, SNOW, l), 0.95, 0.6);
    sky[y * g.cols + x] = 0;
  });
  // Light falling on the snow in front.
  region(g, u0 - w, u0 + w, foot, foot + 0.05, (u, v, x, y) => {
    const d = Math.min(Math.abs(u - u0 - 0.096), Math.abs(u - u0 + 0.096));
    g.emit(x, y, AMBER, 0.05 * Math.exp(-d * d / 0.0012) * clamp(1 - (v - foot) / 0.055));
  });
}

function snowman(g, u0, foot) {
  const balls = [[0.047, 0.056], [0.112, 0.041], [0.168, 0.03]];
  for (const [up, r] of balls) region(g, u0 - r, u0 + r, foot - up - r, foot - up + r, (u, v, x, y) => {
    const dx = (u - u0) / r, dy = (v - foot + up) / r, d = dx * dx + dy * dy;
    if (d > 1) return;
    const l = clamp(0.62 - dx * 0.25 - dy * 0.32 + Math.sqrt(1 - d) * 0.2);
    g.set(x, y, ramp(0.25 + l * 0.6), mix3(SNOW_SHADE, SNOW, l), 0.75 + l * 0.3, 0.55);
  });
  const px = u => Math.round(X(g, u0 + u)), py = v => Math.round(Y(g, foot - v));
  const put = (x, y, s, c, back) => [...s].forEach((ch, i) => g.set(x + i, y, ch, c, 1, back ?? 0.5));
  const mid = px(0), face = py(0.176);
  put(mid - 2, face, 'o', COAL, 1); put(mid + 1, face, 'o', COAL, 1);
  put(mid - 1, face + 1, '<=', CARROT, 0.6);
  const sw = Math.round(0.03 * U / g.cw);
  for (let x = -sw; x <= sw; x++) put(mid + x, py(0.142), x % 2 ? '#' : '%', RED, 0.5);
  put(mid + sw - 2, py(0.142) + 1, '%#', RED, 0.5); put(mid + sw - 2, py(0.142) + 2, '#%', RED, 0.5);
  put(mid, py(0.115), '*', COAL, 1); put(mid, py(0.115) + 2, '*', COAL, 1);
  const brim = Math.round(0.033 * U / g.cw), hat = Math.round(0.02 * U / g.cw), hy = py(0.194);
  const HAT = rgb(0x525a8c);
  for (let x = -brim; x <= brim; x++) put(mid + x, hy, '=', HAT);
  for (let y = 1; y <= 3; y++) for (let x = -hat; x <= hat; x++) put(mid + x, hy - y, y === 1 ? '~' : '#', y === 1 ? RED : HAT);
  // Twig arms.
  for (const s of [-1, 1]) for (let i = 0; i < 7; i++) {
    const x = px(s * 0.04) + s * i, y = py(0.12) - (i >> 1);
    g.over(x, y, i === 6 ? 'Y' : s > 0 ? '/' : '\\', rgb(0xb07a52));
  }
}

/* ---------- the greeting ---------- */

// Pen strokes in pixels, in writing order, then a flourish. Wide windows get a
// word on each side of the tree; tall ones have no room there, so the words
// stack above the star.
function placeGreeting(g) {
  const words = [script('Merry'), script('Christmas')], [merry, christmas] = words;
  const span = christmas.right - christmas.left;
  const mid = cx * g.cw, foot = base * g.ch;
  const starTop = TREE.height - TREE.foot + STAR.lift + STAR.r;
  const put = (word, unit, x, y) => word.strokes.map(s => s.map(([px, py]) => [x + px * unit, y - py * unit]));

  if (g.width > g.height * 1.15) {
    const gap = 0.125, line = foot - 0.43 * g.height;
    U = g.height;
    const unit = Math.min(0.1, (g.width / U / 2 - 0.03 - gap) / span) * U;
    const left = put(merry, unit, mid - gap * U - merry.right * unit, line);
    const right = put(christmas, unit, mid + gap * U - christmas.left * unit, line);
    // The tail of the y sweeps on behind the tree and out under the second word.
    const [tx, ty] = left.at(-1).at(-1), end = mid + gap * U + span * unit;
    const at = (x, y) => [x, line + y * unit];
    const flourish = curve([[tx, ty], at(tx + unit * 0.75, 0.3), at(mid, 0.62), at(mix(mid, end, 0.34), 0.92), at(mix(mid, end, 0.66), 0.62), at(mix(mid, end, 0.88), 0.36), at(end, 0.52)]);
    return { strokes: [...left, ...right], flourish, unit, tops: [line - 2 * unit] };
  }
  const unit = Math.min(g.width * 0.92 / span, g.height * 0.054), margin = g.height * 0.025;
  U = Math.min(g.width * 1.6, (foot - margin - unit * 5.2) / starTop);
  const first = (foot - starTop * U - unit * 5) / 2 + unit * 2, second = first + unit * 2.4;
  const centre = word => mid - (word.left + word.right) / 2 * unit;
  const reach = span * unit / 2;
  // A swag that dips behind the star.
  const flourish = curve([[-0.94, 0.3], [-0.5, 0.92], [0, 1.3], [0.5, 0.92], [0.94, 0.3]].map(([x, y]) => [mid + reach * x, second + unit * y]));
  return {
    strokes: [...put(merry, unit, centre(merry), first), ...put(christmas, unit, centre(christmas), second)],
    flourish, unit, tops: [first - 2 * unit, second - 2 * unit],
  };
}

// Work out which cells the pen covers, how fully, and when it reaches them.
function inkGreeting(g, { strokes, flourish, unit, tops }) {
  const { cw, ch, cols, rows } = g, found = new Map(), track = [];
  const thin = Math.max(unit * 0.1, ch * 0.6), thick = Math.max(unit * 0.21, cw * 1.7);
  let s = 0, last;
  for (const points of [...strokes, flourish]) {
    if (last) s += Math.hypot(points[0][0] - last[0], points[0][1] - last[1]) * 0.3;
    for (let n = 1; n < points.length; n++) {
      const [ax, ay] = points[n - 1], [bx, by] = points[n], dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy);
      // Heavier on downstrokes; a dot is a single press; the flourish swells and tapers.
      const press = points === flourish ? 0.7 * Math.sin(n / points.length * Math.PI) - 0.2 : Math.max(0, dy / len);
      const r = (len ? mix(thin, thick, press) : thick * 1.15) / 2, pad = r + ch;
      track.push([s, ax, ay]);
      const x0 = Math.max(0, Math.floor((Math.min(ax, bx) - pad) / cw)), x1 = Math.min(cols - 1, Math.floor((Math.max(ax, bx) + pad) / cw));
      const y0 = Math.max(0, Math.floor((Math.min(ay, by) - pad) / ch)), y1 = Math.min(rows - 1, Math.floor((Math.max(ay, by) + pad) / ch));
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const i = y * cols + x;
        if (!sky[i]) continue;
        const px = (x + 0.5) * cw, py = (y + 0.5) * ch;
        const k = len ? clamp(((px - ax) * dx + (py - ay) * dy) / (len * len)) : 0;
        const ex = px - ax - dx * k, ey = py - ay - dy * k, d = Math.hypot(ex, ey);
        const soft = d ? (Math.abs(ex) * cw + Math.abs(ey) * ch) / d : cw;
        const cover = clamp(0.5 + (r - d) / soft);
        if (!cover && d > pad) continue;
        const old = found.get(i), at = s + len * k;
        if (old && old.cover >= cover) { if (cover > 0.3) old.s = Math.min(old.s, at); continue; }
        found.set(i, { i, x: px, y: py, cover, s: old && old.cover > 0.3 ? Math.min(old.s, at) : at, ey, slope: Math.atan2(-dy, dx) });
      }
      s += len;
      last = points[n];
      track.push([s, bx, by]);
    }
  }
  const cells = [...found.values()].map(c => {
    const top = tops.findLast(v => c.y > v - unit * 0.1) ?? tops[0];
    return { i: c.i, x: c.x, s: c.s, cover: c.cover < 0.18 ? 0 : c.cover, char: penChar(c, ch).charCodeAt(0),
      color: mix3(CREAM, HONEY, smooth(0.15, 1, (c.y - top) / (unit * 2))) };
  });
  return { cells, track, length: s };
}

function penChar({ i, cover, slope, ey }, ch) {
  if (cover > 0.8) return '#%@&'[Math.floor(hash(i, 12) * 4)];
  const a = (slope + TAU) % Math.PI * 360 / TAU;
  if (a > 82 && a < 98) return '|';
  if (a > 32 && a < 148) return a < 90 ? '/' : '\\';
  return ey > ch * 0.2 ? '"' : ey < -ch * 0.2 ? '_' : '=';
}

/* ---------- moving parts ---------- */

export function draw(g, t, dt, pointer) {
  if (pointer.clicks !== clicks) {
    clicks = pointer.clicks;
    lightSet = (lightSet + 1) % LIGHT_SETS.length;
    litAt = dt === 0 ? 0 : t;
  }
  g.restore();
  aurora(g, t);
  for (const s of stars) {
    const i = s.y * g.cols + s.x;
    if (!sky[i]) continue;
    const k = 0.35 + s.m * 0.4 + 0.3 * Math.sin(t * (0.6 + s.m * 1.6) + s.p);
    g.over(s.x, s.y, s.m > 0.93 ? '*' : s.m > 0.75 ? '+' : '.', [0.85, 0.92, 1], k);
    if (s.m > 0.93) g.emit(s.x, s.y, [0.6, 0.75, 1], k * 0.35);
  }
  greet(g, t);
  sleigh(g, t);
  if (half > 0.55) chimneySmoke(g, t);
  snow(g, t, dt, pointer, false);
  tree(g, t);
  gifts(g);
  snow(g, t, dt, pointer, true);
}

function aurora(g, t) {
  const end = Math.floor(horizonRow * 0.8);
  for (let x = 0; x < g.cols; x++) {
    const u = (x - cx) * g.cw / U;
    const fold = noise(u * 2.1 + t * 0.03, t * 0.04) * 0.6 + noise(u * 5 - t * 0.05, 9) * 0.25;
    const foot = horizonRow * (0.32 + fold * 0.5);
    const ray = 0.35 + 0.65 * noise(u * 26 + t * 0.25, t * 0.18);
    const veil = smooth(0.28, 0.75, noise(u * 1.4 - t * 0.025, 30 + t * 0.03));
    if (veil < 0.02) continue;
    for (let y = 0; y < end; y++) {
      const i = y * g.cols + x;
      if (!sky[i]) continue;
      const d = (foot - y) / horizonRow;
      const k = (d < 0 ? Math.exp(-d * d * 1400) : Math.exp(-d * 5.5)) * ray * veil;
      if (k < 0.04) continue;
      const c = mix3(AURORA_A, AURORA_B, clamp(d * 3.2));
      for (let n = 0; n < 3; n++) g.bg[i * 3 + n] += c[n] * k * 0.34;
      if (k > 0.12) g.over(x, y, k > 0.5 ? '|' : k > 0.3 ? ':' : '.', c, k * 0.95);
    }
  }
}

const SLEIGH = ['  _ @<    ', ' (#)W\\__/ ', ' \\_____/  ', "`--'--'-' "];
const DEER = [['   \\|/', ',---o\'', '/\\ /\\ '], ['   \\|/', ',---o\'', '|\\ |\\ ']];
const SLEIGH_COLORS = { '@': rgb(0xffd2b0), '<': RED, W: RED, '#': rgb(0xd8a05a), '(': rgb(0xd8a05a), ')': rgb(0xd8a05a) };

// Written in light behind the tree, white-hot at the pen and cooling to gold.
function greet(g, t) {
  if (t < WRITE_AT) return;
  const { cells, track, length } = greeting, a = (t - WRITE_AT) / WRITE_FOR;
  const pen = length * mix(clamp(a), smooth(0, 1, a), 0.5) + (a > 1 ? (a - 1) * length : 0);
  const gleam = ((t - WRITE_AT - WRITE_FOR) % 12) / 2.6 * (g.width + 400) - 200;
  for (const c of cells) {
    const since = pen - c.s;
    if (since < 0) continue;
    if (!c.cover) { g.char[c.i] = 32; continue; }
    const hot = Math.exp(-since / 150), shine = Math.exp(-(((c.x - gleam) / 60) ** 2));
    const white = Math.min(1, hot + shine * 0.6), j = c.i * 3, k = 0.45 + 0.55 * c.cover;
    g.char[c.i] = c.char;
    for (let n = 0; n < 3; n++) {
      const v = mix(c.color[n], 1, white);
      g.fg[j + n] = v * k;
      g.bg[j + n] = mix(g.bg[j + n], v * 0.6, c.cover);
      g.em[j + n] += GOLD[n] * c.cover * (0.065 + hot * 0.25 + shine * 0.07);
    }
  }
  if (a >= 1) return;
  const [, px, py] = track.find(p => p[0] >= pen) ?? track.at(-1);
  g.emit(px / g.cw, py / g.ch, GOLD, 2.5);
  for (let i = 0; i < 12; i++) {
    const ang = hash(i, Math.floor(t * 14)) * TAU, d = hash(i + 40, Math.floor(t * 14)) * 26;
    g.over((px + Math.cos(ang) * d) / g.cw, (py + Math.sin(ang) * d) / g.ch, '*+.'[i % 3], [1, 0.95, 0.75], 1.1 - d / 40);
  }
}

// A pass every 45 seconds, crossing in front of the moon.
function sleigh(g, t) {
  const p = ((t - 9 + 4500) % 45) / 13;
  if (p > 1 || t < 9) return;
  const team = half < 0.55 ? 2 : 4, length = 12 + team * 8;
  const at = x => Y(g, moon.v) + 4 - 5 * Math.sin(clamp(x / g.cols) * Math.PI) + Math.sin(x * 0.05) * 1.2;
  const x0 = Math.floor(mix(-length - 4, g.cols + 40, p));
  const stamp = (rows, x, y, color) => rows.forEach((r, j) => [...r].forEach((c, i) => {
    if (c !== ' ') g.over(x + i, y + j, c, color(c));
  }));
  for (let i = 0; i < 46; i++) {
    const x = x0 - i, k = (1 - i / 46) * (0.4 + 0.6 * hash(x, Math.floor(t * 8)));
    if (hash(x, 61) > 0.62) continue;
    const y = at(x) + 2.5 + (hash(x, 62) - 0.5) * (1 + i * 0.1);
    g.over(x, y, k > 0.6 ? '*' : k > 0.3 ? '+' : '.', GOLD, k * 1.2);
    g.emit(x, y, GOLD, k * 0.22);
  }
  stamp(SLEIGH, x0, Math.floor(at(x0)), c => SLEIGH_COLORS[c] || GOLD);
  for (let i = 0; i < team; i++) {
    const x = x0 + 11 + i * 8, y = Math.floor(at(x));
    stamp(DEER[Math.floor(t * 6 + i) % 2], x, y, () => rgb(0xe0b48a));
    if (i < team - 1) g.over(x + 6, y + 1, '-', GOLD, 0.7);
    else { g.over(x + 5, y + 1, 'o', RED); g.emit(x + 5, y + 1, RED, 1); }
  }
}

function chimneySmoke(g, t) {
  for (let i = 0; i < 34; i++) {
    const a = (t * 0.07 + i / 34) % 1;
    const u = smoke.u - a * a * 0.1 + Math.sin(a * 9 + i * 2.4 + t * 0.3) * 0.022 * a;
    const v = smoke.v - 0.008 - a * 0.26;
    const s = 0.004 + a * 0.02;
    const k = (1 - a) * smooth(0, 0.06, a) * 0.6;
    region(g, u - s, u + s, v - s * 0.8, v + s * 0.8, (cu, cv, x, y) => {
      if (hash(x + i * 7, y) > 0.35 + a * 0.5) g.over(x, y, a < 0.3 ? 'o' : a < 0.65 ? '~' : '.', [0.68, 0.72, 0.88], k + 0.1);
    });
  }
}

const WIND = t => 2.2 * Math.sin(t * 0.13) + 1.2 * Math.sin(t * 0.37 + 1);

function snow(g, t, dt, pointer, front) {
  const reach = 90;
  for (const f of flakes) {
    if (f.z > 0.55 !== front) continue;
    if (pointer.active && dt) {
      const dx = (f.x - pointer.x) * g.cw, dy = (f.y - pointer.y) * g.ch, d = Math.hypot(dx, dy);
      if (d < reach && d > 1) {
        const push = (1 - d / reach) * 420 * dt / d;
        f.vx += dx * push / g.cw; f.vy += dy * push / g.ch;
      }
    }
    const drag = Math.exp(-dt * 2.2);
    f.vx *= drag; f.vy *= drag;
    f.x += (WIND(t) * (0.4 + f.z) + Math.sin(t * (0.6 + f.z) + f.p) * 1.6 + f.vx) * dt;
    f.y += (2.4 + f.z * 7 + f.vy) * dt;
    if (f.y > g.rows) { f.y -= g.rows; f.x = Math.random() * g.cols; f.vx = f.vy = 0; }
    if (f.y < 0) f.y = 0;
    f.x = (f.x % g.cols + g.cols) % g.cols;
    g.over(f.x, f.y, f.z > 0.8 ? '*' : f.z > 0.45 ? '+' : f.z > 0.2 ? "'" : '.', SNOW, 0.4 + f.z * 0.65);
  }
}

// Outline of the whole tree at height fraction f (0 = tip, 1 = lowest boughs).
const envelope = f => TREE.width * (0.05 + 0.95 * f);

function tree(g, t) {
  const spin = t * 0.16, { foot, height, width, tiers } = TREE;
  const tip = foot - height;

  region(g, -0.022, 0.022, foot - 0.07, foot + 0.022, (u, v, x, y) => {
    g.set(x, y, hash(x, y) > 0.5 ? '|' : 'H', BARK, 0.9 - Math.abs(u) * 14, 0.45);
  });

  region(g, -width, width, tip, foot, (u, v, x, y) => {
    const f = (v - tip) / height;
    for (let i = 0; i < tiers; i++) {
      const a = i / tiers * 0.9, b = (i + 1.36) / (tiers + 0.36);
      if (f < a || f > b) continue;
      const l = (f - a) / (b - a);
      const hw = envelope(b) * (0.22 + 0.78 * l ** 0.95) * (0.93 + 0.07 * hash(y, i));
      const s = u / hw;
      if (Math.abs(s) >= 1) continue;
      const ang = Math.asin(s) + spin;
      // Front boughs hang lower than those at the sides; scallops split them.
      const bough = Math.abs(Math.sin(ang * (3 + i * 0.7) + i * 1.9));
      const rim = 1 - 0.24 * s * s - 0.16 * (1 - bough) - 0.05 * hash(x, i);
      if (l > rim) continue;
      const q = l / rim, grain = noise(ang * 7 + i * 5, l * 5 + i * 3);
      const light = clamp(0.12 + 0.62 * smooth(0.3, 1, q) + 0.32 * (grain - 0.4) + 0.14 * s + 0.12 * bough);
      const snowy = q > 0.6 && noise(ang * 5 + i * 11, l * 6) + (q - 0.6) * 0.35 > 0.8;
      const r = hash(x, y);
      if (snowy) {
        g.set(x, y, r > 0.6 ? '*' : r > 0.3 ? 'o' : '%', mix3(SNOW_SHADE, SNOW, 0.35 + light * 0.65), 0.95, 0.32);
      } else {
        const c = light < 0.6 ? mix3(NEEDLE_DARK, NEEDLE, light / 0.6) : mix3(NEEDLE, NEEDLE_TIP, (light - 0.6) * 1.6);
        const lean = s < -0.22 ? '/' : s > 0.22 ? '\\' : '|';
        g.set(x, y, r > 0.52 ? lean : r > 0.36 ? '%' : r > 0.2 ? '&' : r > 0.1 ? 'Y' : 'v', c, 0.55 + light * 0.6, 0.3);
      }
      return;
    }
  });

  // Lights climb the tree from the bottom when switched on.
  const since = t - litAt;
  const lit = f => smooth(0, 0.35, since - (1 - f) * 2.6);
  const colors = LIGHT_SETS[lightSet];
  const place = (f, ang, swell) => {
    const z = Math.cos(ang);
    return { z, u: envelope(f) * swell * Math.sin(ang), v: tip + height * f + 0.022 * z * f };
  };
  for (let i = 0; i < LIGHTS; i++) {
    const f = 0.07 + 0.88 * Math.sqrt(i / LIGHTS);
    const p = place(f, f * TURNS * TAU + spin, 0.8);
    if (p.z < 0.05) continue;
    const x = X(g, p.u), y = Y(g, p.v), on = lit(f);
    if (i % 3) { g.over(x, y, '~', GOLD, 0.35 + 0.45 * on); continue; }
    const c = colors[(i / 3) % colors.length];
    const tw = 0.62 + 0.38 * Math.sin(t * (1.3 + hash(i, 6) * 1.8) + hash(i, 7) * TAU);
    const k = on * tw;
    g.over(x, y, k > 0.75 ? '@' : k > 0.4 ? 'O' : 'o', mix3(c, [1, 1, 1], k * 0.35), 0.3 + k * 0.9);
    g.emit(x, y, c, k * 1.5 * (0.4 + 0.6 * p.z));
  }

  const BALLS = [RED, GOLD, rgb(0x5fb8ff), rgb(0xe85ab0)], r = 0.0145;
  for (let i = 0; i < 34; i++) {
    const f = 0.2 + 0.74 * Math.sqrt((i + 0.5) / 34);
    const p = place(f, i * 2.39996 + spin, 0.76);
    if (p.z < 0.12) continue;
    const c = BALLS[i % BALLS.length];
    region(g, p.u - r, p.u + r, p.v - r, p.v + r, (u, v, x, y) => {
      const dx = (u - p.u) / r, dy = (v - p.v) / r, d = dx * dx + dy * dy;
      if (d > 1.05) return;
      const shine = Math.exp(-((dx + 0.35) ** 2 + (dy + 0.4) ** 2) * 5);
      g.set(x, y, shine > 0.5 ? 'o' : d > 0.6 ? '0' : '@', mix3(c, [1, 1, 1], shine * 0.7), 0.95 - d * 0.25, 0.55);
    });
  }

  star(g, t, tip, smooth(2.6, 3.4, since));
}

function star(g, t, tip, on) {
  const R = STAR.r, v0 = tip - STAR.lift, pulse = 0.88 + 0.12 * Math.sin(t * 1.7);
  if (on > 0) for (let a = 0; a < 8; a++) {
    const ang = a * TAU / 8, long = a % 2 ? 0.075 : 0.115 + 0.015 * Math.sin(t * 2 + a);
    for (let d = R * 0.9; d < long; d += 0.006) {
      const x = X(g, Math.cos(ang) * d), y = Y(g, v0 + Math.sin(ang) * d);
      const k = on * (1 - d / long) * 1.3;
      if (k > 0.12) g.over(x, y, '-\\|/'[a % 4], GOLD, k);
    }
  }
  region(g, -R, R, v0 - R, v0 + R, (u, v, x, y) => {
    const dx = u, dy = v - v0, d = Math.hypot(dx, dy);
    // Five points: distance to the edge between an outer and an inner corner.
    const step = TAU / 5, a = Math.abs(((Math.atan2(dx, -dy) % step) + step * 1.5) % step - step / 2);
    const inner = R * 0.4, ix = inner * Math.cos(step / 2), iy = inner * Math.sin(step / 2);
    const px = d * Math.cos(a), py = d * Math.sin(a);
    if ((px - R) * iy - py * (ix - R) > 0) return;
    const l = 1 - d / R * 0.5;
    g.set(x, y, d < R * 0.35 ? '@' : d < R * 0.6 ? '#' : '*', mix3(GOLD, [1, 1, 0.9], l * 0.5 * on), (0.45 + 0.65 * on) * pulse, 0.65);
    g.emit(x, y, GOLD, 0.2 * on * pulse);
  });
}

const GIFTS = [
  [-0.17, 0.004, 0.075, 0.06, 0xd8363f, 0xffdf8a], [0.155, 0.002, 0.085, 0.052, 0x2f7fd0, 0xf2f6ff],
  [-0.093, 0.022, 0.06, 0.044, 0x2f9a68, 0xff6a5c], [0.082, 0.026, 0.062, 0.056, 0xe0a83a, 0xc8323c],
  [-0.012, 0.036, 0.08, 0.04, 0x9a5fd0, 0xffe6a0],
];

function gifts(g) {
  for (const [u, foot, w, h, box, tie] of GIFTS) {
    const x0 = Math.round(X(g, u)), n = Math.max(2, Math.round(w / 2 * U / g.cw));
    const y1 = Math.round(Y(g, foot)), m = Math.max(2, Math.round(h * U / g.ch));
    const c = rgb(box), r = rgb(tie);
    for (let y = 0; y < m; y++) for (let x = -n; x <= n; x++) {
      const lid = y === m - 1, ribbon = x === 0 || Math.abs(x) === 1 && n > 4;
      g.set(x0 + x, y1 - y, ribbon ? '|' : lid ? '=' : Math.abs(x) === n ? '|' : (x + y) % 4 ? ':' : '*',
        ribbon ? r : c, (lid ? 1.15 : 0.9) - (x + n) / n * 0.12, 0.6);
    }
    '(\\o/)'.split('').forEach((ch, i) => g.set(x0 - 2 + i, y1 - m, ch, r, 1, 0.35));
  }
}
