// Fundboot, the game for the time Claude works (spec 0050). It paints into one canvas of 480 by
// 270 pixels and knows nothing of Tower: what it needs comes from its host, see fundboot.d.ts.
// It is a picture painted in code, so its colours and words stand here and not in the theme and
// the catalogs (FB12). What can be found, built and sailed stands in items.js and boats.js.
import { BOATS } from './boats.js';
import { ITEMS } from './items.js';
import { createSound } from './sound.js';

export async function startFundboot(canvas, host) {
  let stopped = false;
  const listening = new AbortController();
  let ready = false;
  const on = (target, name, run) =>
    target.addEventListener(name, (e) => ready && run(e), { signal: listening.signal });
  // The world is painted before the first picture, about a second of work. It is done in slices
  // short enough for the window to go on: `if (due()) await air();`. A start that was called off
  // is left lying at the next of these places.
  const SLICE = 10;
  const sound = createSound();
  let sliceEnd = performance.now() + SLICE;
  const due = () => performance.now() > sliceEnd;
  const air = () =>
    new Promise((goOn) =>
      setTimeout(() => {
        if (host.calledOff()) return;
        sliceEnd = performance.now() + SLICE;
        goOn();
      }),
    );
  // Work written as a generator can be done at once or in slices.
  const atOnce = (work) => {
    for (;;) {
      const { done, value } = work.next();
      if (done) return value;
    }
  };
  const inSlices = async (work) => {
    for (;;) {
      const { done, value } = work.next();
      if (done) return value;
      if (due()) await air();
    }
  };
  // What the game starts with, by name: what is known of Claude, and for tests a certain moment.
  const q = new URLSearchParams(host.start);

  const W = 480,
    H = 270,
    WL = 150; // Wasserlinie hoch: die Spiegelung bekommt fast die Hälfte
  const X = 160,
    XL = 960,
    XO = 660,
    PIVOT = 0.18,
    M = 32; // Fahrweg nach rechts und nach links (XO: bis hierher reichte der erste Anbau), stillstehende Ebene, Rand links
  const GLOW = 0x9cf2b0; // die eine Farbe, die es nur unten gibt

  function rng(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function hash(x, y) {
    let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }
  function noise(x, s) {
    const i = Math.floor(x),
      f = x - i,
      u = f * f * (3 - 2 * f);
    return hash(i, s) * (1 - u) + hash(i + 1, s) * u;
  }
  function noise2(x, y, s) {
    const xi = Math.floor(x),
      yi = Math.floor(y),
      fx = x - xi,
      fy = y - yi,
      u = fx * fx * (3 - 2 * fx),
      v = fy * fy * (3 - 2 * fy),
      o = s * 131;
    return (
      (hash(xi + o, yi) * (1 - u) + hash(xi + 1 + o, yi) * u) * (1 - v) +
      (hash(xi + o, yi + 1) * (1 - u) + hash(xi + 1 + o, yi + 1) * u) * v
    );
  }
  function mix(a, b, t) {
    const ar = a >> 16,
      ag = (a >> 8) & 255,
      ab = a & 255,
      br = b >> 16,
      bg = (b >> 8) & 255,
      bb = b & 255;
    return (
      (Math.round(ar + (br - ar) * t) << 16) |
      (Math.round(ag + (bg - ag) * t) << 8) |
      Math.round(ab + (bb - ab) * t)
    );
  }
  const mix2 = (a, b, t) => a + (b - a) * t;
  const css = (c) => '#' + c.toString(16).padStart(6, '0');
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const smooth = (t) => {
    t = clamp(t, 0, 1);
    return t * t * (3 - 2 * t);
  };

  class Layer {
    constructor(f) {
      this.f = f;
      this.w = Math.ceil(W + M + Math.max(0, (f - PIVOT) * X) + 6);
      this.l = Math.ceil(Math.max(0, (f - PIVOT) * XL)) + 2;
      this.e = this.w + Math.ceil(Math.max(0, (PIVOT - f) * XL)) + 2;
      this.tw = this.l + this.e;
      this.buf = new Uint32Array(this.tw * H);
    } // l: Anbau links (negative Stellen), e: Ende rechts
    at(sx) {
      return sx + M + (this.f - PIVOT) * (X / 2);
    } // Stelle im Fenster bei halber Fahrt -> Stelle in der Ebene
    set(x, y, c) {
      x = Math.round(x);
      y = Math.round(y);
      if (x < -this.l || y < 0 || x >= this.e || y >= H) return;
      this.buf[y * this.tw + x + this.l] =
        0xff000000 | ((c & 255) << 16) | (c & 0xff00) | (c >> 16);
    }
    get(x, y) {
      x = Math.round(x);
      y = Math.round(y);
      if (x < -this.l || y < 0 || x >= this.e || y >= H) return -1;
      const v = this.buf[y * this.tw + x + this.l];
      if (!v) return -1;
      return ((v & 255) << 16) | (v & 0xff00) | ((v >> 16) & 255);
    }
    blend(x, y, c, a) {
      const o = this.get(x, y);
      if (o < 0) return;
      this.set(x, y, mix(o, c, a));
    }
    rect(x, y, w, h, c) {
      x = Math.round(x);
      y = Math.round(y);
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, c);
    }
    line(x0, y0, x1, y1, c, th = 1) {
      x0 = Math.round(x0);
      y0 = Math.round(y0);
      x1 = Math.round(x1);
      y1 = Math.round(y1);
      const dx = Math.abs(x1 - x0),
        dy = -Math.abs(y1 - y0),
        sx = x0 < x1 ? 1 : -1,
        sy = y0 < y1 ? 1 : -1;
      let e = dx + dy;
      for (;;) {
        this.rect(x0, y0, th, th, c);
        if (x0 === x1 && y0 === y1) break;
        const e2 = 2 * e;
        if (e2 >= dy) {
          e += dy;
          x0 += sx;
        }
        if (e2 <= dx) {
          e += dx;
          y0 += sy;
        }
      }
    }
    disc(cx, cy, r, c) {
      for (let y = Math.floor(cy - r); y <= cy + r; y++)
        for (let x = Math.floor(cx - r); x <= cx + r; x++)
          if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r) this.set(x, y, c);
    }
    glow(cx, cy, r, c, a) {
      for (let y = Math.floor(cy - r); y <= cy + r; y++)
        for (let x = Math.floor(cx - r); x <= cx + r; x++) {
          const d = Math.hypot(x - cx, y - cy) / r;
          if (d < 1) this.blend(x, y, c, a * (d < 0.4 ? 1 : d < 0.7 ? 0.6 : 0.3));
        }
    }
    copy() {
      const l = new Layer(this.f);
      l.buf.set(this.buf);
      return l;
    }
    *bake() {
      const cv = document.createElement('canvas');
      cv.width = this.tw;
      cv.height = H;
      const g = cv.getContext('2d'),
        id = new ImageData(new Uint8ClampedArray(this.buf.buffer), this.tw, H);
      for (let y = 0; y < H; y += 54) {
        g.putImageData(id, 0, 0, 0, y, this.tw, 54);
        yield;
      }
      this.cv = cv;
    }
  }

  const seq = (L, pad, step) => {
    const r = [];
    for (let v = pad; v < L.w - pad; v += step(v)) r.push(v);
    const lo = Math.ceil(Math.max(0, (L.f - PIVOT) * XO)) + 2;
    for (let v = pad - lo; v < pad; v += step(v)) r.push(v);
    for (let v = pad - L.l; v < pad - lo; v += step(v)) r.push(v);
    return r;
  }; // Streustellen: erst die alten, dann beide Anbauten links, damit Altes an seinem Platz bleibt
  const steps = (L, o, step) => {
    const r = [],
      lo = Math.ceil(Math.max(0, (L.f - PIVOT) * XO)) + 2;
    for (let v = o - lo; v < L.e; v += step(v)) r.push(v);
    for (let v = o - L.l; v < o - lo; v += step(v)) r.push(v);
    return r;
  };

  // Laub im Mondlicht: tief, Schatten, Grundton, Licht. Das Licht kommt von rechts oben.
  const LEAF = {
    wine: [0x1c1230, 0x3a1a3a, 0x6a2a44, 0x9a4a50],
    rust: [0x221630, 0x4a2636, 0x7e4638, 0xb47046],
    gold: [0x282032, 0x5a4634, 0x8e763c, 0xc8aa58],
  };
  function clump(L, cx, cy, rx, ry, shade, base, light, seed, lit = 0.5) {
    for (let y = Math.floor(cy - ry - 2); y <= cy + ry + 2; y++)
      for (let x = Math.floor(cx - rx - 2); x <= cx + rx + 2; x++) {
        const dx = (x - cx) / rx,
          dy = (y - cy) / ry,
          d = Math.hypot(dx, dy);
        if (d > 1.35) continue;
        const a = Math.atan2(dy, dx);
        let rad =
          0.72 +
          0.34 *
            (noise(Math.cos(a) * 1.8 + 9, seed) * 0.5 +
              noise(Math.sin(a) * 1.8 + 9, seed + 1) * 0.5) +
          (hash((x + seed) >> 1, (y + seed * 3) >> 1) - 0.5) * 0.3;
        if (dy > 0) rad *= 0.8 + 0.2 * Math.abs(Math.sin(dx * 4.2 + seed));
        if (d > rad) continue;
        const t = (dy * 0.85 - dx * 0.4) / rad,
          hc = hash((x + seed) >> 1, y);
        let c = t < -0.5 + (lit - 0.5) * 0.7 ? light : t < 0.3 + (lit - 0.5) * 0.5 ? base : shade;
        if (c === base && hc < 0.16) c = t < 0 ? light : shade;
        else if (c === light && hc < 0.14) c = base;
        L.set(x, y, c);
      }
  }
  function tree(L, x, gy, h, kind, r, lean = 0, wide = 0.33) {
    const T = LEAF[kind],
      bk = 0x14101f,
      th = h * 0.44,
      w0 = Math.max(2, Math.round(h / 11)),
      tx = (t) => x + lean * th * t * t;
    for (const d of [-1, 1]) L.line(x + d * (w0 >> 1), gy - 3, x + d * ((w0 >> 1) + 3), gy, bk);
    for (let j = 0; j <= th; j++) {
      const t = j / th,
        w = Math.max(1, Math.round(w0 * (1 - 0.5 * t) + (j < 4 ? (4 - j) * 0.7 : 0))),
        cx = Math.round(tx(t));
      for (let i = 0; i < w; i++)
        L.set(cx - (w >> 1) + i, gy - j, i === w - 1 && w > 2 ? 0x3a3050 : bk);
    }
    const bx = tx(1),
      by = gy - th,
      cw = h * wide,
      ch = h - th + h * 0.08,
      yb = by + h * 0.05,
      cr = Math.max(3, h * 0.105),
      rows = Math.max(2, Math.round(ch / (cr * 0.95))),
      cl = [],
      seed = (r() * 1000) | 0;
    for (let i = 0; i < rows; i++) {
      const v = rows > 1 ? i / (rows - 1) : 1,
        half =
          cw *
          Math.pow(Math.sin(Math.PI * clamp(0.2 + 0.8 * v, 0, 1)), 0.75) *
          (0.82 + noise(i * 1.7, seed) * 0.4),
        sh = (noise(i * 0.9, seed + 4) - 0.5) * cw * 0.5 * (1 - v * 0.7),
        n = Math.max(1, Math.round((half * 2) / (cr * 1.25)));
      for (let k = 0; k < n; k++) {
        if (v < 0.75 && n > 2 && r() < 0.12) continue;
        const u = n > 1 ? (k + 0.5) / n - 0.5 : 0,
          rx = cr * (1.12 - 0.42 * v) * (0.8 + r() * 0.5);
        cl.push({
          x: bx + sh + u * 2 * half + (r() - 0.5) * cr * 0.7,
          y: yb - v * ch * 0.8 + (r() - 0.5) * cr * 0.5,
          rx,
          ry: rx * (0.55 + r() * 0.2),
          s: (r() * 1000) | 0,
          u: u * 2,
          v,
        });
      }
    }
    for (const c of cl)
      clump(L, c.x - cr * 0.3, c.y + cr * 0.45, c.rx, c.ry, T[0], T[0], T[1], c.s + 5, 0.3);
    L.line(bx, by, bx, by - ch * 0.45, bk, h > 44 ? 2 : 1);
    cl.sort((a, b) => b.y - a.y);
    for (const c of cl)
      clump(
        L,
        c.x,
        c.y,
        c.rx,
        c.ry,
        T[1],
        T[2],
        T[3],
        c.s,
        clamp(0.5 + c.u * 0.3 + (c.v - 0.5) * 0.55, 0.05, 1),
      );
  }
  function deadTree(L, x, y, ang, len, th, c, r) {
    const ex = x + Math.cos(ang) * len,
      ey = y + Math.sin(ang) * len;
    L.line(x, y, ex, ey, c, th);
    if (len < 5) return;
    const n = len > 14 ? 3 : 2;
    for (let i = 0; i < n; i++)
      deadTree(
        L,
        x + (ex - x) * (0.55 + 0.45 * (i / n)),
        y + (ey - y) * (0.55 + 0.45 * (i / n)),
        ang + (r() - 0.5) * 1.5,
        len * (0.5 + r() * 0.22),
        Math.max(1, th - 1),
        c,
        r,
      );
  }
  function rock(L, x, y, w, h, seed) {
    const p = [0x1c1a36, 0x33335a, 0x565c86, 0x8a95be];
    for (let i = 0; i < w; i++) {
      const u = (i / (w - 1)) * 2 - 1,
        top = Math.round(
          h *
            Math.pow(Math.max(0, 1 - Math.abs(u) ** 2.4), 0.6) *
            (0.7 + noise(i / 5 + seed, seed) * 0.4),
        );
      for (let j = 0; j < top; j++) {
        const v = j / Math.max(1, top);
        L.set(
          x + i,
          y - j,
          v > 0.72 && u > -0.5
            ? v > 0.88 && u > 0
              ? p[3]
              : p[2]
            : u < -0.3 - v * 0.3 || v < 0.2
              ? p[0]
              : p[1],
        );
      }
    }
  }
  function menhir(L, x, y, w, h, seed, runes = true) {
    for (let j = 0; j < h; j++) {
      const t = j / h,
        ww = Math.round(w * (1 - 0.35 * t * t) + noise(j / 3, seed)),
        ox = Math.round(Math.sin(j / 5 + seed) * 1);
      for (let i = 0; i < ww; i++)
        L.set(
          x + ox + i - (ww >> 1),
          y - j,
          i >= ww - 2 ? 0x565c86 : i === 0 ? 0x16142c : 0x2a2a4e,
        );
    }
    if (runes)
      for (let k = 0; k < 3; k++) {
        const ry = y - 4 - k * Math.floor(h / 3.4);
        L.rect(x - 1, ry, 2, 1, GLOW);
        L.set(x - 1 + (k % 2) * 2, ry - 1, GLOW);
        L.set(x, ry + 1, GLOW);
      }
    if (runes) L.glow(x, y - h / 2, 9, GLOW, 0.16);
  }

  // ---------- Ebenen: je eine Fassung für oben (A) und eine für das Spiegelbild (B) ----------
  const R = rng(1928);
  const A = {},
    B = {},
    marks = [];
  const mark = (L, sx, y, r = 9) => marks.push({ f: L.f, lx: L.at(sx), y, r });

  {
    if (due()) await air();
    const L = new Layer(0); // Himmel, Sterne, Mond
    const stops = [
      [0, 0x121129],
      [0.34, 0x282250],
      [0.6, 0x39406e],
      [0.82, 0x3d6c78],
      [1, 0x8cc0a0],
    ];
    for (let y = 0; y <= WL; y++) {
      if (due()) await air();
      for (let x = -L.l; x < L.e; x++) {
        let t = clamp(y / WL + (hash(x >> 3, y) - 0.5) * 0.04, 0, 1);
        t = Math.round(t * 11) / 11;
        let k = 0;
        while (k < stops.length - 2 && t > stops[k + 1][0]) k++;
        L.set(
          x,
          y,
          mix(stops[k][1], stops[k + 1][1], (t - stops[k][0]) / (stops[k + 1][0] - stops[k][0])),
        );
      }
    }
    const stars = [];
    for (let i = 0; i < 80; i++) {
      if (due()) await air();
      const x = R() * L.w,
        y = R() * 96,
        big = R() < 0.12;
      stars.push([x | 0, y | 0]);
      L.set(x, y, big ? 0xeef2ff : R() < 0.5 ? 0xb9c0ee : 0x7f86bc);
      if (big) {
        L.set(x - 1, y, 0x9aa2d8);
        L.set(x + 1, y, 0x9aa2d8);
        L.set(x, y - 1, 0x9aa2d8);
        L.set(x, y + 1, 0x9aa2d8);
      }
    }
    for (let i = 0; i < 6; i++) {
      if (due()) await air();
      const x = R() * L.w,
        y = 20 + R() * 80,
        w = 30 + R() * 80;
      for (let j = 0; j < 3; j++)
        for (let k = 0; k < w * (j === 1 ? 1 : 0.7); k++)
          L.blend(x + k + j * 6, y + j, j === 0 ? 0x6a6aa4 : 0x45407a, 0.6);
    }

    {
      const r2 = rng(77);
      for (let i = 0; i < 22; i++) {
        if (due()) await air();
        const sx = L.w + r2() * (L.e - L.w),
          sy = r2() * 96;
        L.set(sx, sy, r2() < 0.5 ? 0xb9c0ee : 0x7f86bc);
      }
    } // Sterne im Anbau
    A.sky = L;
    const L2 = (B.sky = L.copy());
  }
  {
    if (due()) await air();
    const L = new Layer(0.1); // Berge
    const range = (T, base, amp, seed, snowT, line, peaks) => {
      for (const T2 of [L]) {
        const ry = (x) => {
          let m = 0;
          for (const p of peaks) {
            const d = x - p.x;
            m = Math.max(m, p.h - Math.abs(d) * (d < 0 ? p.sl : p.sr));
          }
          return base - m - noise(x / 19, seed) * amp - noise(x / 5, seed + 1) * 3;
        };
        for (let x = -T2.l; x < T2.e; x++) {
          const top = Math.round(ry(x));
          for (let y = top; y <= WL; y++) {
            const dep = y - top,
              xs = x + dep * 0.5,
              lit = ry(xs - 3) > ry(xs + 3) + 0.6,
              rib = noise2((lit ? x - dep * 0.7 : x + dep * 0.7) / 7, dep / 24, seed + 9),
              lv = clamp((lit ? 2 : 0) + (rib > 0.6 ? 1 : rib < 0.4 ? -1 : 0), 0, 3),
              sl = line + noise(x / 11, seed + 5) * 16 + (lit ? 5 : -7) + (rib < 0.38 ? 13 : 0);
            T2.set(x, y, y < sl ? snowT[lv] : T[lv]);
          }
        }
      }
    };
    const pk = (n, a, b, s) =>
      Array.from({ length: n }, (_, i) => ({
        x: (i + 0.25 + R() * 0.55) * (L.w / n),
        h: a + R() * (b - a),
        sl: s * (0.7 + R() * 0.7),
        sr: s * (0.7 + R() * 0.7),
      }));
    range(
      [0x2b2b58, 0x333466, 0x3d4276, 0x4a5286],
      138,
      9,
      11,
      [0x5a6298, 0x7480b4, 0x94a4d2, 0xc0cdec],
      104,
      pk(4, 30, 62, 0.9),
    );
    range(
      [0x1f1f44, 0x272850, 0x30345e, 0x3b426e],
      150,
      9,
      23,
      [0x464c7e, 0x5e6a9c, 0x7c8cbc, 0xa9b9dc],
      116,
      pk(3, 34, 70, 1.05),
    );
    for (const T2 of [L]) {
      if (due()) await air();
      for (let x = -T2.l; x < T2.e; x++)
        for (let y = 118; y <= WL; y++) {
          const a =
            clamp((y - (126 + noise(x / 34, 61) * 12 + noise(x / 9, 62) * 3)) / 16, 0, 1) +
            (hash(x >> 1, y) - 0.5) * 0.12;
          if (a > 0.15) T2.blend(x, y, 0x5f9a92, a > 0.75 ? 0.55 : a > 0.45 ? 0.38 : 0.2);
        }
    }
    A.mount = B.mount = L;
  }
  // kleine Tanne im Mondlicht (Licht von rechts): Stufen, unten breiter, unregelmäßig
  function fir(L, x, gy, h, T, seed) {
    const n = Math.max(2, Math.round(h / 5));
    let pw = 0.6;
    for (let i = 0; i < n; i++) {
      const v = (i + 1) / n,
        w = (1 + h * 0.26 * Math.pow(v, 0.85)) * (0.8 + hash(seed, i) * 0.45),
        y0 = gy - h + (i / n) * h * 0.92,
        tall = (h * 0.92) / n + 1.6;
      for (let j = 0; j < tall; j++) {
        const f = j / tall,
          hw = pw * 0.4 + (w - pw * 0.4) * Math.pow(f, 0.6),
          l = Math.round(hw + (hash(seed + j, i) - 0.5) * 1.2),
          r = Math.round(hw + (hash(seed + j, i + 9) - 0.5) * 1.2);
        for (let dx = -l; dx <= r; dx++) {
          if (f > 0.7 && hash(dx + seed, i * 5 + j) < 0.3) continue;
          const u = hw > 0.5 ? dx / hw : 0,
            q = u * 0.9 + (f - 0.4) * 0.7 - (i > 0 && f < 0.3 ? 0.7 : 0);
          L.set(
            x + dx,
            y0 + j + Math.round(Math.abs(u) * 1.4),
            q > 0.6 ? T[3] : q > 0.05 ? T[2] : q > -0.6 ? T[1] : T[0],
          );
        }
      }
      pw = w;
    }
    L.rect(x, gy - h - 2, 1, 3, T[1]);
    L.rect(x, gy - 1, 1, 2, T[0]);
  }
  {
    if (due()) await air();
    const L = new Layer(0.2); // fernes Ufer: zwei Reihen Wald, davor ein Streifen fernes Wasser
    const HZ = 0x5f9a92,
      hill = (x) => 132 - noise(x / 70, 31) * 13 - noise(x / 23, 32) * 5,
      shoreY = (x) => WL - 5 - noise(x / 28, 33) * 4 - noise(x / 7, 34) * 1.5;
    const mixT = (T, a) => T.map((c) => mix(c, HZ, a));
    const FIR = [0x0d1222, 0x162036, 0x23344c, 0x3a5670],
      RUST = [0x1c1626, 0x3a2430, 0x5a3a38, 0x7e5a44];
    for (let x = -L.l; x < L.e; x++) {
      if (due()) await air();
      const top = Math.round(hill(x)),
        sh = Math.round(shoreY(x));
      for (let y = top; y <= sh; y++)
        L.set(x, y, mix(0x121a2e, HZ, 0.3 + 0.1 * noise2(x / 12, y / 4, 5)));
      for (let y = sh + 1; y <= WL; y++) {
        const t = (y - sh) / Math.max(1, WL - sh);
        let c = t < 0.35 ? 0x1c2a40 : t < 0.7 ? 0x4f8a86 : 0x77ada0;
        if (hash(x >> 2, y) < 0.22) c = t < 0.5 ? 0x4f8a86 : 0x9fd0bc;
        if (t < 0.35 && hash(x >> 1, y) < 0.3) c = 0x2c4458;
        L.set(x, y, c);
      }
    }
    for (const [row, haze, hmin, hvar] of [
      [0, 0.42, 6, 12],
      [1, 0.2, 8, 20],
    ]) {
      if (due()) await air();
      const trees = [];
      for (const x of seq(L, 2, (x) => 2 + Math.floor(hash(x, 40 + row) * 5))) trees.push(x);
      trees.sort((p, q) => hash(p, 41) - hash(q, 41));
      for (const x of trees) {
        const dens = noise(x / 44, 50 + row);
        if (dens < 0.22 && row === 1) continue; // Lichtungen
        const base =
            row === 0
              ? hill(x) + 6 + hash(x, 42) * 6
              : shoreY(x) - hash(x, 43) * Math.max(2, (shoreY(x) - hill(x)) * 0.5),
          h = hmin + hvar * Math.pow(dens, 1.4) + hash(x, 44) * 5,
          kind = hash(x, 45);
        if (kind < 0.1) {
          const T = mixT(RUST, haze),
            r = 3 + h * 0.22;
          L.rect(x, base - h * 0.5, 1, h * 0.5, T[0]);
          clump(L, x, base - h * 0.62, r * 1.3, r, T[1], T[2], T[3], x, 0.5);
        } else if (kind < 0.14) {
          const c = mix(0x0d1222, HZ, haze);
          L.line(x, base, x + 1, base - h * 0.9, c);
          L.line(x + 1, base - h * 0.5, x + 4, base - h * 0.7, c);
          L.line(x, base - h * 0.35, x - 3, base - h * 0.55, c);
        } else fir(L, x, base, h, mixT(FIR, haze), x * 7 + row);
      }
    }
    // Uferkante: Steine, Schilf, dunkle Spiegelung des Waldes im fernen Wasser
    for (let x = -L.l; x < L.e; x++) {
      if (due()) await air();
      const sh = Math.round(shoreY(x));
      if (hash(x, 46) < 0.14) {
        L.rect(x, sh - 1, 2 + ((hash(x, 47) * 2) | 0), 2, 0x2c3a56);
        L.set(x + 1, sh - 2, 0x4a5e7e);
      }
      if (hash(x, 48) < 0.1)
        L.line(x, sh, x + (hash(x, 49) < 0.5 ? 1 : -1), sh - 3 - hash(x, 50) * 3, 0x1a2a3a);
    }
    A.far = B.far = L;
  }
  // Landzungen davor: brechen die gerade Uferlinie
  const midTop = {};
  {
    if (due()) await air();
    const L = new Layer(0.45),
      FIR = [0x090d1a, 0x111a2c, 0x1b2a40, 0x2c4660];
    const spit = (sx0, sx1, hgt, seed) => {
      const x0 = Math.round(L.at(sx0)),
        x1 = Math.round(L.at(sx1)),
        top = (x) => {
          const t = (x - x0) / (x1 - x0);
          return (
            WL -
            Math.pow(Math.sin(Math.PI * clamp(t, 0, 1)), 0.55) *
              hgt *
              (0.7 + noise(x / 16, seed) * 0.5) -
            noise(x / 5, seed + 1) * 1.5
          );
        };
      for (let x = x0; x < x1; x++) {
        const tp = Math.round(top(x));
        midTop[x] = tp;
        for (let y = tp; y <= WL; y++)
          L.set(x, y, y === tp ? 0x34405a : noise2(x / 9, y / 3, seed) > 0.6 ? 0x1a2236 : 0x121a2c);
      }
      const xs = [];
      for (let x = x0 + 5; x < x1 - 5; x += 4 + Math.floor(hash(x, seed) * 7)) xs.push(x);
      xs.sort((p, q) => hash(p, seed + 3) - hash(q, seed + 3));
      for (const x of xs) {
        const d = noise(x / 30, seed + 4);
        if (d < 0.3) continue;
        fir(L, x, top(x) + 2, 12 + 22 * d * d + hash(x, seed + 5) * 6, FIR, x * 3 + seed);
      }
      for (let x = x0; x < x1; x += 3) {
        if (hash(x, seed + 6) < 0.3) {
          const w = 3 + ((hash(x, seed + 7) * 4) | 0);
          L.rect(x, WL - 1, w, 2, 0x1c2640);
          L.rect(x + 1, WL - 2, w - 2, 1, 0x3a4a6a);
        }
        if (hash(x, seed + 8) < 0.25)
          L.line(
            x,
            WL,
            x + (hash(x, seed + 9) - 0.5) * 3,
            WL - 4 - hash(x, seed + 10) * 5,
            0x16202e,
          );
      }
    };
    spit(-40, 34, 9, 81);
    spit(128, 196, 6, 85);
    spit(248, 520, 15, 91);
    spit(-232, -150, 12, 95);
    spit(-330, -262, 8, 97);
    for (let n = 0; n < 4; n++) {
      if (due()) await air();
      const x0 = Math.round(L.at(-148 + n * 27)),
        hh = [36, 34, 35, 24][n]; // eine Bogenbrücke, die ins Wasser führt und abbricht
      for (let i = 0; i < 27; i++)
        for (let y = WL - hh; y <= WL; y++) {
          const u = (i - 16.5) / 10,
            open = i >= 7 && (y > WL - hh + 16 || u * u + ((y - (WL - hh + 16)) / 11) ** 2 < 1);
          if (open || (n === 3 && i > 9 + noise(y / 4, 96) * 9)) continue;
          const d = y - (WL - hh);
          let c =
            d === 0
              ? 0x4a5a7a
              : d < 3
                ? 0x2a3854
                : d % 5 === 0 || (i + (Math.floor(d / 5) % 2) * 4) % 8 === 0
                  ? 0x141c2e
                  : hash(x0 + i, y) < 0.15
                    ? 0x26344e
                    : 0x1c2840;
          if (i === 6) c = 0x34466a;
          L.set(x0 + i, y, c);
        }
      for (let i = 0; i < 26; i += 2)
        if (hash(i, n + 98) < 0.45) {
          const len = 3 + hash(i, n + 99) * 9;
          for (let k = 0; k < len; k++)
            if (L.get(x0 + i, WL - hh + k) >= 0)
              L.set(x0 + i, WL - hh + k, k % 3 ? 0x1e3a38 : 0x2c5048);
        }
    }
    A.mid = B.mid = L;
  }
  const boat = {};
  {
    if (due()) await air();
    const L = new Layer(1); // Ufer rechts, Insel links
    const gTop = (x) => {
      const s = x - L.at(292);
      return WL - smooth(s / 46) * (12 + noise(x / 40, 51) * 8 + noise(x / 11, 52) * 2);
    };
    const isl = (x) => {
      const c = L.at(74),
        d = (x - c) / 44;
      return WL - Math.max(0, 1 - d * d) * (7 + noise(x / 9, 53) * 2);
    };
    const fill = (f, x0, x1, s) => {
      for (let x = Math.round(x0); x < x1; x++) {
        const t = Math.round(f(x));
        for (let y = t; y <= WL; y++) {
          const n = noise2(x / 18, y / 4, s);
          let c = n < 0.35 ? 0x2a2038 : n < 0.62 ? 0x3a2c46 : n < 0.84 ? 0x4a3444 : 0x343a4a;
          if (y === t) c = 0x6a5a78;
          if (hash(x >> 1, y) < 0.07) c = hash(x, y) < 0.5 ? 0x9a5a3e : 0x7a3a40;
          L.set(x, y, c);
        }
      }
    };
    fill(isl, L.at(26), L.at(122), 61);
    fill(gTop, L.at(286), L.w, 71);
    const y0 = (x) => Math.round(gTop(L.at(x))),
      yi = (x) => Math.round(isl(L.at(x)));
    tree(L, L.at(92), yi(92) + 1, 50, 'rust', R, -0.8, 0.4);
    for (let i = 0; i < 9; i++) {
      if (due()) await air();
      const x = L.at(40 + i * 3 + ((hash(i, 3) * 3) | 0)),
        hgt = 7 + hash(i, 4) * 9;
      L.line(x, WL, x + (hash(i, 5) - 0.5) * 4, WL - hgt, 0x2a3440);
      if (i % 3 === 0) L.rect(x + (hash(i, 5) - 0.5) * 4, WL - hgt - 2, 1, 3, 0x161226);
    }
    deadTree(L, L.at(322), y0(322), -1.45, 22, 3, 0x120f20, rng(7));
    tree(L, L.at(356), y0(356) + 1, 74, 'rust', R, 0.2, 0.34);
    tree(L, L.at(432), y0(432) + 1, 92, 'wine', R, -0.2, 0.34);
    tree(L, L.at(474), y0(474) + 1, 62, 'gold', R, 0.1, 0.24);
    for (const [sx, w, s] of [
      [344, 12, 3],
      [462, 15, 9],
    ]) {
      if (due()) await air();
      for (let i = 0; i < w; i += 4)
        clump(
          L,
          L.at(sx) + i,
          y0(sx + i) - 3,
          6,
          4,
          LEAF.wine[1],
          LEAF.wine[2],
          LEAF.wine[3],
          s + i,
          0.4,
        );
    }
    // Hütte: Giebel links im Mondschatten, Front nach rechts ins Licht
    const hx = L.at(388),
      hw = 34,
      sw = 12,
      hh = 15,
      wb = y0(402) - 1,
      eave = wb - hh,
      ry = eave - 11;
    for (let i = -sw; i < hw + 1; i++) {
      if (due()) await air();
      for (let y = wb; y <= Math.max(wb + 2, gTop(hx + i)); y++)
        L.set(hx + i, y, (i + y) % 3 === 0 ? 0x565c86 : 0x33335a);
    }
    for (let j = 0; j < hh; j++) {
      if (due()) await air();
      for (let i = 0; i < hw; i++)
        L.set(hx + i, eave + j, j % 4 === 3 ? 0x241828 : j % 4 === 0 ? 0x5a3c48 : 0x44293a);
    }
    for (let i = 0; i <= sw; i++) {
      if (due()) await air();
      const top = Math.round(ry + Math.abs(i - sw / 2) * (11 / (sw / 2)));
      for (let y = top; y < wb; y++)
        L.set(
          hx - sw + i,
          y,
          y < eave
            ? i % 3 === 0
              ? 0x1c1326
              : 0x271a30
            : (y - wb + 400) % 4 === 3
              ? 0x181020
              : 0x2a1c30,
        );
    }
    {
      const aw = 32,
        ae = eave + 1,
        ar = ae - 8,
        a0 = hx + hw; // Anbau fürs Holz, vor dem Hüttendach gezeichnet, damit es darunter verschwindet
      for (let i = 1; i < aw + 1; i++) {
        if (due()) await air();
        for (let y = wb; y <= Math.max(wb + 2, gTop(a0 + i)); y++)
          L.set(a0 + i, y, (hw + i + y) % 3 === 0 ? 0x565c86 : 0x33335a);
      }
      for (let y = ae; y < wb; y++) {
        if (due()) await air();
        for (let i = 0; i < aw; i++) L.set(a0 + i, y, (y - eave) % 4 === 3 ? 0x100b18 : 0x1c1326);
      }
      for (const i of [aw - 2]) {
        if (due()) await air();
        L.rect(a0 + i, ae, 2, wb - ae, 0x44293a);
        L.rect(a0 + i, ae, 1, wb - ae, 0x5a3c48);
      }
      L.line(a0 + aw - 3, ae + 1, a0 + aw - 6, ae + 1, 0x44293a, 1);
      L.set(a0 + aw - 3, ae + 2, 0x44293a);
      for (let j = 0; j <= 9; j++) {
        if (due()) await air();
        for (let i = -4; i <= aw + 2; i++) {
          const xx = a0 + i - Math.round(((8 - Math.min(j, 8)) * 6) / 11);
          let c = j % 4 === 3 ? 0x17142a : (i + j) % 6 === 0 ? 0x34325a : 0x26244a;
          if (j === 0) c = 0x6470a0;
          if (j === 9) {
            if (hash(i, 5) < 0.3) continue;
            c = 0x100e1c;
          }
          if (hash((i + 90) >> 1, j >> 1) < 0.08) c = 0x7a4a3a;
          L.set(xx, ar + j, c);
        }
      }
      boat.wood = [a0 + 1, wb];
      boat.eave2 = ae + 2;
    }
    for (let j = 0; j <= 12; j++) {
      if (due()) await air();
      for (let i = -1; i <= hw + 4; i++) {
        const xx = hx + i - Math.round(((11 - Math.min(j, 11)) * (sw / 2)) / 11);
        let c = j % 4 === 3 ? 0x17142a : (i + j) % 6 === 0 ? 0x34325a : 0x26244a;
        if (j === 0) c = 0x6470a0;
        if (j === 12) {
          if (hash(i, 2) < 0.3) continue;
          c = 0x100e1c;
        }
        if (hash(i >> 1, j >> 1) < 0.08) c = 0x7a4a3a;
        L.set(xx, ry + j, c);
      }
    }
    L.line(hx - sw - 1, eave, hx - sw / 2, ry, 0x100e1c, 2);
    L.line(hx - sw / 2, ry, hx + 1, eave, 0x34325a, 2);
    boat.win = [hx + 18, wb - 10];
    L.rect(hx + 20, ry - 6, 5, 9, 0x33335a);
    L.rect(hx + 19, ry - 7, 7, 2, 0x565c86);
    boat.chim = [hx + 22, ry - 8];
    L.rect(hx + 5, wb - 11, 7, 11, 0x1c1326);
    L.rect(hx + 3, wb, 11, 1, 0x565c86);
    {
      let ex = Math.round(L.at(230));
      while (ex < L.w - 1 && L.get(ex, WL - 2) < 0) ex++; // linke Kante des Hüttenufers
      const jx0 = ex - 18,
        jx1 = Math.round(L.at(366)),
        jy = WL - 6;
      boat.jetty = [jx0, jx1];
      const dyOf = (x) => jy + (hash(x >> 2, 77) < 0.3 ? 1 : 0);
      for (let px = jx0 + 1, n = 0; px < jx1; px += 13, n++) {
        if (due()) await air();
        const up = n === 0 ? 4 : n % 3 === 2 ? 1 : 0;
        L.rect(px, jy - up, 2, WL - jy + up + 1, 0x241a2c);
        L.set(px + 1, jy - up, 0x5a4a62);
        if (up > 2) L.rect(px - 1, jy - up + 1, 4, 1, 0x8a7a64);
      } // Pfosten, am Ende ein Poller mit Tau
      for (let x = jx0; x < jx1; x++) {
        if (due()) await air();
        const y = dyOf(x);
        L.rect(x, y, 1, 2, (x >> 2) % 2 ? 0x5a4a52 : 0x4a3c46);
        L.set(x, y, 0x8f7f88);
        if (x % 4 === 3) L.set(x, y + 1, 0x2a2030);
      }
      for (let i = 0; i < 4; i++) {
        if (due()) await air();
        L.rect(jx1 + i * 2, jy - 1 - i, 3, 2, i % 2 ? 0x5a4a52 : 0x4a3c46);
      } // drei Stufen zum Haus hinauf
      for (let x = jx0 + 4; x < jx1; x += 3) {
        if (due()) await air();
        if (hash(x, 79) < 0.25) L.set(x, dyOf(x) - 1, hash(x, 80) < 0.5 ? 0xd8792e : 0xb8442e);
      }
    } // Laub auf den Bohlen
    const statue = (T2, dark) => {
      const cx = Math.round(T2.at(512)),
        b = Math.round(y0(512)) + 4,
        C = dark
          ? [0x0a0914, 0x12101e, 0x1a1830, 0x24223e]
          : [0x2a2a40, 0x3c3c56, 0x4c4e6a, 0x6c6e8e]; // Statue ganz rechts: jemand im Umhang hält eine Schale. Stein im Ton der Felsen, halb eingewachsen
      const row = (y, x0, w) => {
        for (let i = 0; i < w; i++)
          T2.set(
            x0 + i,
            y,
            i >= w - 2 ? C[3] : i < 2 ? C[0] : hash(x0 + i, y) < 0.22 ? C[1] : C[2],
          );
      };
      if (!dark)
        for (let i = 0; i < 16; i++)
          for (let k = 0; k < 2; k++)
            T2.blend(cx - 9 - i, b + 1 - k - Math.round(i * 0.1), 0x0a0814, 0.35 - i * 0.02); // Schatten nach links, der Mond steht rechts
      for (let k = 0; k < 4; k++) row(b - k, cx - 7 + (k > 2 ? 1 : 0), 15 - (k > 2 ? 2 : 0));
      for (let k = 0; k < 2; k++) row(b - 4 - k, cx - 5, 11); // Sockel, steht schief im Boden
      for (let k = 0; k < 17; k++) {
        const half = Math.round(4 + (16 - k) * 0.12 + (k < 2 ? -1 : 0));
        row(b - 6 - (16 - k), cx - half + (k < 6 ? 1 : 0), half * 2 + 1);
      } // Umhang, leicht geneigt
      for (let k = 0; k < 7; k++) {
        const half = k === 0 ? 1 : k < 3 ? 2 : 3;
        row(b - 29 + k, cx - half + 1, half * 2 + 1);
      }
      T2.rect(cx, b - 26, 3, 3, C[0]); // Kapuze, darunter ist es dunkel
      T2.rect(cx - 4, b - 16, 3, 2, C[3]);
      T2.rect(cx + 4, b - 16, 2, 2, C[3]);
      T2.rect(cx - 2, b - 15, 7, 2, C[1]);
      T2.rect(cx - 2, b - 16, 7, 1, C[3]); // Arme und Schale
      if (dark) {
        T2.rect(cx - 1, b - 17, 5, 1, GLOW);
        T2.set(cx + 1, b - 18, 0xdffbe4);
        T2.glow(cx + 1, b - 17, 9, GLOW, 0.3);
        T2.set(cx, b - 25, GLOW);
        T2.set(cx + 2, b - 25, GLOW);
        mark(T2, 512, b - 16, 18);
      }
      const G = dark ? [0x0c1410, 0x14241a, 0x1c3424] : [0x1e3a2c, 0x2c5a3c, 0x4a7a4a];
      for (let k = 0; k < 24; k++) {
        const yy = b - 1 - k,
          xx = cx - 6 + Math.round(Math.sin(k * 0.5) * 1.6 + k * 0.12);
        T2.set(xx, yy, G[1]);
        if (k % 2) T2.set(xx + (k % 4 === 1 ? 1 : -1), yy, G[2]);
        if (k % 5 === 3) T2.rect(xx - 1, yy, 2, 2, G[0]);
      } // Efeu wächst an der linken Seite hinauf
      for (const [mx, my] of [
        [3, -5],
        [4, -5],
        [5, -4],
        [-1, -21],
        [0, -22],
        [5, -1],
        [6, -2],
        [2, -29],
        [3, -28],
      ])
        T2.set(cx + mx, b + my, G[2]); // Moos auf Sockel, Schulter, Kapuze
      for (let i = -13; i <= 13; i++)
        if (hash(i, 87) < 0.55) {
          const h = 2 + Math.floor(hash(i, 88) * 4);
          T2.line(
            cx + i,
            b + 1,
            cx + i + (hash(i, 89) < 0.5 ? 1 : -1),
            b + 1 - h,
            hash(i, 90) < 0.5 ? G[0] : G[1],
          );
        } // Gras am Fuß
      if (dark) clump(T2, cx + 11, b - 4, 7, 5, 0x1a1222, 0x241a2c, 0x34243a, 31, 0.5);
      else {
        clump(T2, cx + 11, b - 4, 7, 5, 0x5a2030, 0x8a3038, 0xb8443c, 31, 0.5);
        clump(T2, cx - 12, b - 2, 5, 3, 0x6a3a1c, 0xa85a24, 0xd8792e, 33, 0.5);
        for (const [mx, my, col] of [
          [-3, -6, 0xd8792e],
          [1, -17, 0xd8a83a],
          [-8, 0, 0xb8442e],
          [7, 1, 0xd8792e],
          [-1, 1, 0xd8a83a],
          [2, -7, 0xb8442e],
        ])
          T2.set(cx + mx, b + my, col);
      }
    }; // ein Busch daneben, Laub auf Sockel und in der Schale
    // ===== Neu links: die Insel mit dem Laternenbaum und die Insel mit dem versunkenen Turm =====
    const islA = (x) => {
        const d = (x - L.at(-130)) / 66;
        return (
          WL -
          Math.pow(Math.max(0, 1 - d * d), 0.7) *
            (11 + noise(x / 13, 501) * 5 + noise(x / 4, 502) * 1.5)
        );
      },
      islB = (x) => {
        const d = (x - L.at(-500)) / 78;
        return (
          WL -
          Math.pow(Math.max(0, 1 - d * d), 0.6) *
            (8 + noise(x / 17, 503) * 7 + noise(x / 5, 504) * 1.5)
        );
      };
    fill(islA, L.at(-197), L.at(-63), 505);
    fill(islB, L.at(-579), L.at(-421), 506);
    const ya = (sx) => Math.round(islA(L.at(sx))),
      yb = (sx) => Math.round(islB(L.at(sx)));
    const grass = (a, b, f, s) => {
      for (let sx = a; sx < b; sx += 2)
        if (hash(sx, s) < 0.5) {
          const y = f(sx),
            h = 2 + hash(sx, s + 1) * 4;
          L.line(
            L.at(sx),
            y,
            L.at(sx) + (hash(sx, s + 2) - 0.5) * 3,
            y - h,
            hash(sx, s + 3) < 0.5 ? 0x2c4a44 : 0x3c3450,
          );
        }
    };
    const tips = [],
      gnarl = (x, y, a, len, w, dep, sd) => {
        for (let k = 0; k < len; k++) {
          x += Math.cos(a);
          y += Math.sin(a);
          a += (noise(k / 6, sd) - 0.5) * 0.22;
          const ww = Math.max(1, Math.round(w * (1 - (0.45 * k) / len)));
          for (let i = 0; i < ww; i++)
            for (let j = 0; j < Math.min(2, ww); j++)
              L.set(
                x - ww / 2 + i,
                y + j,
                ww < 3
                  ? 0x4e4a6c
                  : i >= ww - 1
                    ? 0x9a9cc0
                    : i >= ww - 3
                      ? 0x6c6a90
                      : i === 0
                        ? 0x1e1a30
                        : hash(Math.round(x) + i, Math.round(y) >> 2) < 0.3
                          ? 0x2c2744
                          : 0x423d60,
              );
        }
        if (dep === 0) {
          tips.push([Math.round(x), Math.round(y)]);
          return;
        }
        const n = dep > 2 ? 3 : 2;
        for (let i = 0; i < n; i++)
          gnarl(
            x,
            y,
            clamp(
              a + (i - (n - 1) / 2) * (0.95 - dep * 0.06) + (hash(sd, i) - 0.5) * 0.4,
              -3.3,
              0.16,
            ),
            len * (0.62 + hash(sd, i + 5) * 0.2),
            w * 0.62,
            dep - 1,
            sd * 3 + i + 1,
          );
      };
    const lx0 = L.at(-140),
      ly0 = ya(-140) + 2;
    for (const [d, h] of [
      [-9, 5],
      [-6, 9],
      [6, 8],
      [10, 4],
    ]) {
      if (due()) await air();
      L.line(lx0 + d, ya(-140 + d) + 1, lx0 + d * 0.3, ly0 - h, d < 0 ? 0x2c2744 : 0x6c6a90, 2);
    } // Wurzelanläufe
    gnarl(lx0, ly0, -1.5, 27, 10, 4, 511); // blasser Baum ohne Laub, daran hängen Laternen
    const lamps = [];
    tips.forEach(([tx, ty], i) => {
      if (
        hash(i, 512) < 0.52 &&
        ty < WL - 34 &&
        !lamps.some((q2) => Math.abs(q2[0] - tx) < 6 && Math.abs(q2[1] - ty) < 9)
      )
        lamps.push([tx, ty + 3 + Math.floor(hash(i, 513) * 9), ty]);
    });
    const lamp = (T2, x, y, y0, lit, c1, c2) => {
      T2.rect(x, y0, 1, y - y0, 0x1c182c);
      T2.rect(x - 1, y, 3, 1, 0x14101f);
      T2.rect(x - 1, y + 1, 3, 3, lit ? c1 : 0x26223a);
      if (lit) T2.set(x, y + 2, c2);
      T2.rect(x - 1, y + 4, 3, 1, 0x14101f);
    };
    grass(-190, -70, ya, 520);
    grass(-572, -428, yb, 530);
    for (const [sx, w, c] of [
      [-178, 6, 'wine'],
      [-168, 5, 'rust'],
      [-76, 5, 'gold'],
    ]) {
      if (due()) await air();
      clump(L, L.at(sx), ya(sx) - 2, w, w * 0.6, LEAF[c][1], LEAF[c][2], LEAF[c][3], w + sx, 0.4);
    }
    rock(L, L.at(-118), ya(-114) + 2, 9, 5, 21);
    rock(L, L.at(-196), WL, 12, 6, 23);
    rock(L, L.at(-584), WL, 15, 8, 25);
    rock(L, L.at(-434), WL, 14, 6, 27);
    // versunkener Turm: schief, oben ausgebrochen, daneben die Mauer eines Schiffs mit leeren Fenstern
    const ST = [0x1c1a30, 0x2c2b48, 0x3e3e60, 0x5c5f88],
      tb = yb(-522) + 5,
      tcx = Math.round(L.at(-522)),
      tl = (y) => Math.round((tb - y) * 0.09);
    const brick = (x, y, i, w, d) =>
      i >= w - 2
        ? ST[3]
        : i < 3
          ? ST[0]
          : d % 4 === 3 || (i + (Math.floor(d / 4) % 2) * 3) % 7 === 0
            ? ST[0]
            : hash(x, y >> 1) < 0.25
              ? ST[1]
              : ST[2];
    for (let i = 0; i < 46; i++) {
      if (due()) await air();
      const tpw = 15 + noise(i / 6, 541) * 9 - i * 0.16,
        x = tcx + 9 + i,
        bb = yb(-513 + i) + 3;
      for (let d = 0; d < tpw; d++) {
        const y = bb - d,
          u = (i % 15) - 7,
          hole = i > 3 && Math.abs(u) < 3 && d > 3 && d < 13 - Math.abs(u);
        if (hole) continue;
        L.set(x, y, d > tpw - 1.5 ? ST[3] : brick(x, y, 5, 46, d + i * 0));
        if (Math.abs(u) === 3 && d > 3 && d < 11) L.set(x, y, ST[0]);
        if ((i + d * 2) % 9 === 0) L.set(x, y, ST[0]);
      }
    }
    for (let y = tb; y > tb - 66; y--) {
      if (due()) await air();
      const d = tb - y,
        w = 21 - Math.floor(d / 24);
      for (let i = 0; i < w; i++) {
        const x = tcx - 10 + i + tl(y),
          brk = 60 - noise(i / 3, 542) * 9 - (i < 8 ? (8 - i) * 1.6 : 0);
        if (d > brk) continue;
        const u = i - (w - 1) / 2;
        let c = brick(x, y, i, w, d);
        if (Math.abs(u) <= 4 && d > 36 && d < 50 - (Math.abs(u) > 2 ? (Math.abs(u) - 2) * 1.6 : 0))
          c = 0x100e1e;
        if (d === 33 || d === 34) c = i >= w - 2 ? 0x8a90b8 : d === 34 ? ST[3] : ST[0];
        if (Math.abs(u) <= 1 && d > 15 && d < 25) c = 0x100e1e;
        if (d > brk - 1.2 && c !== 0x100e1e) c = ST[3];
        L.set(x, y, c);
      }
    }
    for (let k = 0; k < 17; k++) {
      if (due()) await air();
      const y = tb - 53 - k,
        w = Math.round(9 - k * 0.5);
      for (let i = 0; i < w; i++)
        if (hash(i, k + 543) > 0.12)
          L.set(tcx + 10 + tl(y) - i, y, i === 0 ? 0x5c6a9c : k % 3 === 0 ? 0x17142a : 0x2a2a4e);
    } // ein Rest vom Helm
    boat.bell = [tcx + tl(tb - 45), tb - 48];
    for (let k = 0; k < 40; k++) {
      if (due()) await air();
      const y = tb - 2 - k,
        x = tcx - 9 + tl(y) + Math.round(Math.sin(k * 0.45) * 2 + k * 0.05);
      L.set(x, y, 0x2c5a4c);
      if (k % 2) L.set(x + (k % 4 === 1 ? 1 : -1), y, 0x44806a);
      if (k % 6 === 2) L.rect(x - 2, y, 2, 2, 0x1c3a38);
    } // Efeu
    const MEN = [
      [-460, 5, 17, 3],
      [-449, 6, 22, 5],
      [-438, 5, 14, 9],
      [-566, 5, 15, 11],
      [-556, 6, 20, 13],
    ];
    for (const [sx, w, h, sd] of MEN) {
      if (due()) await air();
      menhir(L, Math.round(L.at(sx)), yb(sx) + 1, w, h, sd, false);
    }
    clump(L, L.at(-546), yb(-546) - 1, 6, 4, LEAF.wine[1], LEAF.wine[2], LEAF.wine[3], 71, 0.4);
    clump(L, L.at(-470), yb(-470) - 1, 5, 3, LEAF.rust[1], LEAF.rust[2], LEAF.rust[3], 73, 0.4);
    // der Lichterpfad: schiefe Pfähle im Wasser, dazwischen durchhängende Seile; dazu ein Tor, das einfach im Wasser steht
    const POST = [
        [-404, 19, 2],
        [-376, 16, -2],
        [-346, 21, 1],
        [-256, 18, -2],
        [-228, 21, 2],
        [-42, 17, -1],
        [-14, 20, 2],
      ],
      tops = POST.map(([sx, h, le]) => {
        const x = Math.round(L.at(sx));
        for (let k = 0; k <= h; k++) {
          const xx = x + Math.round((le * k) / h);
          L.rect(xx, WL - k, 2, 1, k < 4 ? 0x141a26 : 0x241c2e);
          if (k > 4) L.set(xx + 1, WL - k, 0x54486a);
        }
        return [x + le, WL - h];
      });
    for (const [a, b] of [
      [0, 1],
      [1, 2],
      [3, 4],
      [5, 6],
    ]) {
      if (due()) await air();
      const [x0, y00] = tops[a],
        [x1, y1] = tops[b];
      for (let xx = x0; xx <= x1; xx++) {
        const u = (xx - x0) / (x1 - x0);
        L.set(xx, y00 + (y1 - y00) * u + Math.sin(Math.PI * u) * 7, 0x3a3048);
      }
    }
    {
      const gx = Math.round(L.at(-302)),
        C = [0x1c1a30, 0x2e2d4c, 0x44466c, 0x6a7098];
      for (const [dx, h, le] of [
        [-17, 40, 0.05],
        [15, 38, -0.04],
      ]) {
        if (due()) await air();
        for (let k = 0; k <= h; k++) {
          const w = 6 + (k < 5 ? 1 : 0),
            xx = gx + dx + Math.round(k * le + noise(k / 5, 551 + dx) * 1.4);
          for (let i = 0; i < w; i++)
            L.set(
              xx + i,
              WL - k,
              i === w - 1
                ? C[3]
                : i === 0
                  ? C[0]
                  : k < 4
                    ? C[0]
                    : hash(xx + i, (WL - k) >> 1) < 0.25
                      ? C[1]
                      : C[2],
            );
        }
      }
      for (let i = -21; i <= 25; i++) {
        if (due()) await air();
        const y = WL - 42 + Math.round(i * 0.05 + noise(i / 7, 553) * 1.5);
        for (let j = 0; j < 6; j++)
          L.set(
            gx + i,
            y + j,
            j === 0 ? C[3] : j === 5 ? C[0] : hash(gx + i, j) < 0.2 ? C[1] : C[2],
          );
        if (hash(i, 554) < 0.3)
          for (let k = 0; k < 3 + hash(i, 555) * 9; k++)
            L.set(gx + i, y + 6 + k, k % 3 ? 0x2c5a4c : 0x44806a);
      }
      boat.gate = gx;
    }
    // ===== Ganz links: die Klippe mit dem erloschenen Leuchtturm =====
    const islC = (x) => {
        const d = (x - L.at(-716)) / 88;
        return (
          WL -
          Math.pow(Math.max(0, 1 - d * d), 0.55) *
            (13 + noise(x / 15, 601) * 9 + noise(x / 4, 602) * 2.5)
        );
      },
      yc = (sx) => Math.round(islC(L.at(sx)));
    fill(islC, L.at(-804), L.at(-628), 603);
    grass(-796, -640, yc, 610);
    for (const [sx, w, h, sd] of [
      [-806, 17, 10, 41],
      [-786, 13, 15, 43],
      [-668, 15, 12, 45],
      [-645, 18, 7, 47],
      [-822, 9, 5, 49],
    ]) {
      if (due()) await air();
      rock(L, L.at(sx), sx > -800 && sx < -650 ? yc(sx + 6) + 5 : WL, w, h, sd);
    }
    const LTW = [0x1a1830, 0x2e2d4c, 0x48486e, 0x7478a4],
      LTR = [0x22142a, 0x3a1e34, 0x5a2c40, 0x8a4c54],
      lb = yc(-726) + 6,
      lcx = Math.round(L.at(-726)),
      ll = (d) => Math.round(d * 0.045),
      LH = 78;
    for (let d = 0; d < LH; d++) {
      if (due()) await air();
      const half = 11.5 - d * 0.072 + (d < 5 ? (5 - d) * 0.7 : 0),
        y = lb - d,
        cx = lcx + ll(d);
      for (let i = -Math.round(half); i <= half; i++) {
        const u = i / half,
          band2 = (d > 20 && d < 38) || (d > 55 && d < 70),
          C = band2 ? LTR : LTW,
          n = noise2((i + 40) / 5, d / 6, 605);
        if (
          d > 24 &&
          d < 52 &&
          noise(d / 4, 606) * 8 - 9 + (d - 24) * 0.12 > i &&
          i < -4 &&
          hash(i, d >> 1) < 0.5
        )
          continue;
        let k = u > 0.72 ? 3 : u > 0.05 ? 2 : u > -0.6 ? 1 : 0;
        if (n > 0.7) k = Math.max(0, k - 1);
        if (d % 6 === 0 && hash(i >> 2, d) < 0.5) k = Math.max(0, k - 1);
        L.set(cx + i, y, band2 && n > 0.62 ? LTW[k] : C[k]);
      }
    } // Farbe blättert ab, links fehlt ein Stück Mauer
    for (const [d, dx] of [
      [30, 2],
      [48, -1],
      [62, 2],
    ]) {
      if (due()) await air();
      L.rect(lcx + ll(d) + dx - 1, lb - d - 4, 3, 5, 0x0c0a18);
      L.set(lcx + ll(d) + dx + 2, lb - d - 3, LTW[3]);
    }
    L.rect(lcx - 3, lb - 12, 7, 12, 0x0a0816);
    L.rect(lcx - 2, lb - 13, 5, 1, 0x0a0816);
    L.rect(lcx + 4, lb - 12, 1, 12, LTW[3]); // die Tür steht offen
    const lt = lb - LH,
      lcx2 = lcx + ll(LH);
    boat.beacon = [lcx2, lt - 7];
    L.rect(lcx2 - 11, lt, 22, 2, LTW[1]);
    L.rect(lcx2 - 11, lt, 22, 1, LTW[3]);
    for (let i = -10; i <= 10; i += 3) {
      if (due()) await air();
      if (i !== -4) L.rect(lcx2 + i, lt - 4, 1, 4, 0x2e2d4c);
    }
    L.line(lcx2 - 11, lt - 4, lcx2 + 1, lt - 4, 0x48486e);
    L.line(lcx2 + 4, lt - 4, lcx2 + 12, lt - 2, 0x48486e); // Umgang, das Geländer hängt
    L.rect(lcx2 - 5, lt - 13, 11, 13, 0x15203a);
    for (const i of [-5, -1, 3, 5]) {
      if (due()) await air();
      L.rect(lcx2 + i, lt - 13, 1, 13, 0x2e2d4c);
    }
    L.rect(lcx2 - 1, lt - 9, 3, 5, 0x3a8a70);
    L.set(lcx2, lt - 7, GLOW);
    for (let k = 0; k < 7; k++) {
      if (due()) await air();
      L.rect(
        lcx2 - 7 + k,
        lt - 14 - k,
        15 - k * 2,
        1,
        k === 0 ? 0x100e1c : k % 2 ? 0x26244a : 0x34325a,
      );
    }
    L.rect(lcx2, lt - 25, 1, 5, 0x34325a);
    L.rect(lcx2 - 2, lt - 23, 5, 1, 0x34325a);
    for (let k = 0; k < 52; k++) {
      if (due()) await air();
      const y = lb - 2 - k,
        x = lcx + 7 + ll(k) - Math.round(k * 0.06) + Math.round(Math.sin(k * 0.4) * 2);
      L.set(x, y, 0x2c5a4c);
      if (k % 2) L.set(x + (k % 4 === 1 ? 1 : -1), y, 0x44806a);
      if (k % 6 === 2) L.rect(x - 1, y, 2, 2, 0x1c3a38);
    }
    {
      const hx3 = Math.round(L.at(-762)),
        hb = yc(-755) + 3;
      for (let i = 0; i < 24; i++) {
        if (due()) await air();
        const tp = i < 9 ? 15 - Math.abs(i - 4) * 0.4 : 12 - (i - 9) * 0.8 + noise(i / 3, 607) * 4;
        for (let d = 0; d < tp; d++) {
          if (i > 11 && i < 16 && d < 8) continue;
          L.set(
            hx3 + i,
            hb - d,
            d > tp - 1.5 || i === 23
              ? LTW[3]
              : d % 4 === 3 || (i + (Math.floor(d / 4) % 2) * 3) % 6 === 0
                ? LTW[0]
                : LTW[1],
          );
        }
      }
      for (let k = 0; k < 9; k++) {
        if (due()) await air();
        L.rect(hx3 - 2 + k, hb - 15 - k * 0.6, 13 - k, 1, k % 3 ? 0x26244a : 0x34325a);
      }
    } // das Haus des Wärters, eingefallen
    for (const [sx, h, le] of [
      [-612, 19, 3],
      [-598, 13, -2],
      [-838, 22, -3],
    ]) {
      if (due()) await air();
      for (let k = 0; k <= h; k++) {
        const xx = Math.round(L.at(sx) + (le * k) / h);
        L.rect(xx, WL - k, 2, 1, k < 4 ? 0x141a26 : 0x241c2e);
        if (k > 4) L.set(xx + 1, WL - k, 0x54486a);
      }
    }
    statue(L, false);
    A.shore = L;
    const Lb = (B.shore = L.copy());
    statue(Lb, true);
    {
      const [bx4, by4] = boat.beacon;
      Lb.rect(bx4 - 4, by4 - 6, 9, 12, 0x7fd8a4);
      Lb.rect(bx4 - 2, by4 - 4, 5, 8, 0xe6ffee);
      Lb.glow(bx4, by4, 24, GLOW, 0.4);
      for (const [d, dx] of [
        [30, 2],
        [48, -1],
        [62, 2],
      ]) {
        if (due()) await air();
        Lb.rect(bx4 - 3 - Math.round((78 - d) * 0.045) + dx + 2, by4 + 7 + 78 - d - 4, 3, 5, GLOW);
      }
    } // im Spiegelbild brennt er noch
    // links, oben: warme Laternen am Baum und am Weg, ein heller Hirsch. Auf der letzten Insel leuchtet schon oben etwas grün: hier sickert das Spiegelbild durch
    lamps.forEach(([x, y, y0], i) => {
      const lit = i % 5 !== 3;
      lamp(L, x, y, y0, lit, 0xffb85a, 0xfff0c0);
      if (lit) L.glow(x, y + 2, 7, 0xffb060, 0.3);
      lamp(Lb, x, y, y0, true, GLOW, 0xe6ffee);
      Lb.glow(x, y + 2, 7, GLOW, 0.3);
    });
    tops.forEach(([x, y], i) => {
      const up2 = i < 3;
      lamp(L, x + 3, y + 2, y + 1, i !== 4, up2 ? GLOW : 0xffb85a, up2 ? 0xe6ffee : 0xfff0c0);
      lamp(Lb, x + 3, y + 2, y + 1, true, GLOW, 0xe6ffee);
    });
    const STAG = [
        '......a...a...a.a...',
        '......a.a.a...a.a...',
        '.......aa.a..aa.a...',
        '........aaa..aaa....',
        '..........a..a......',
        '..........bbb.......',
        '.........bbbeb......',
        '.........bbbbbbd....',
        '.........bbb........',
        '........cbbb........',
        '.......ccbbb........',
        '.bbbbbbbbbbb........',
        'bbbbbbbbbbbb........',
        'dcbbbbbbbbbb........',
        '.ccbbbbbbbb.........',
        '.ccccccccbb.........',
        '..cb.....cb.........',
        '..cb.....cb.........',
        '..c.b....c.b........',
        '..c.b....c.b........',
        '..c.b....c.b........',
        '..d.d....d.d........',
      ],
      SC = { a: 0xd8d2c0, b: 0xc8cce0, c: 0x8488ac, d: 0x3a3854, e: 0x14101f };
    {
      const x = Math.round(L.at(-104)),
        y = ya(-98) - STAG.length + 2;
      STAG.forEach((r2, j) => {
        for (let i = 0; i < r2.length; i++) if (r2[i] !== '.') L.set(x + i, y + j, SC[r2[i]]);
      });
    }
    {
      const x = Math.round(Lb.at(-104)),
        y = ya(-98) - STAG.length + 2,
        GC = { a: 0xb8f4cc, b: 0x6cc4a0, c: 0x37806f, d: 0x1c4048, e: 0xf4fff6 };
      Lb.glow(x + 11, y + 7, 13, GLOW, 0.2);
      STAG.forEach((r2, j) => {
        for (let i = 0; i < r2.length; i++) if (r2[i] !== '.') Lb.set(x + i, y + j, GC[r2[i]]);
      });
    } // im Spiegelbild leuchtet derselbe Hirsch als Geist
    for (const [T2, on] of [
      [L, false],
      [Lb, true],
    ]) {
      if (due()) await air();
      for (let y = tb - 24; y < tb - 15; y++)
        T2.rect(tcx - 1 + tl(y), y, 3, 1, on ? GLOW : 0x4f9a76);
      T2.glow(tcx + tl(tb - 20), tb - 20, on ? 13 : 8, GLOW, on ? 0.35 : 0.18);
    }
    MEN.forEach(([sx, w, h, sd], i) => {
      const x = Math.round(L.at(sx)),
        y = yb(sx) + 1;
      menhir(Lb, x, y, w, h, sd, true);
      if (i % 2) {
        L.set(x - 1, y - 6, 0x4f9a76);
        L.set(x, y - 7, GLOW);
        L.set(x, y - 10, 0x4f9a76);
        L.set(x - 1, y - 11, GLOW);
        L.glow(x, y - 8, 6, GLOW, 0.14);
      }
    });
    boat.gateIn = [];
    for (let y = WL - 38; y <= WL; y++) {
      if (due()) await air();
      for (let i = -10; i < 16; i++)
        if (Lb.get(boat.gate + i, y) < 0) boat.gateIn.push([i, WL - y]);
    } // Öffnung des Tors, das Portal darin wird je Bild gezeichnet
    for (let y = WL - 40; y <= WL - 6; y++) {
      if (due()) await air();
      const k = 0.5 * smooth((WL - y - 6) / 18);
      for (const d of [-1, 1]) {
        let i = 2;
        while (Math.abs(i - 2) < 16 && Lb.get(boat.gate + i, y) < 0) i += d;
        for (let n = 0; n < 2; n++) {
          const c = Lb.get(boat.gate + i + d * n, y);
          if (c >= 0) Lb.set(boat.gate + i + d * n, y, mix(c, 0x7fd8a4, k * (n ? 0.4 : 1)));
        }
      }
    } // Schein auf den Innenkanten der Pfosten
    // oben: warmes Fenster, Felsen
    L.rect(hx + 17, wb - 11, 11, 8, 0x1c1326);
    L.rect(hx + 18, wb - 10, 9, 6, 0xffd27a);
    L.rect(hx + 22, wb - 10, 1, 6, 0x7a4a2c);
    L.rect(hx + 18, wb - 7, 9, 1, 0x7a4a2c);
    L.glow(hx + 22, wb - 7, 16, 0xffc070, 0.3);
    rock(L, L.at(300), WL, 15, 8, 3);
    rock(L, L.at(330), y0(336) + 2, 12, 7, 8);
    // unten: grünes Fenster, offene Tür, stehende Steine, jemand am Ufer, ein Tor auf der Insel
    Lb.rect(hx + 17, wb - 11, 11, 8, 0x0e0c1c);
    Lb.rect(hx + 18, wb - 10, 9, 6, GLOW);
    Lb.rect(hx + 22, wb - 10, 1, 6, 0x1c3a2a);
    Lb.glow(hx + 22, wb - 7, 16, GLOW, 0.32);
    Lb.rect(hx + 5, wb - 11, 7, 11, 0x0a0914);
    Lb.rect(hx + 9, wb - 10, 3, 10, GLOW);
    Lb.glow(hx + 10, wb - 4, 9, GLOW, 0.25);
    mark(Lb, 404, wb - 7, 20);
    const fx = Lb.at(372),
      fy = y0(372);
    for (let j = 0; j < 15; j++) {
      if (due()) await air();
      const w = j < 4 ? 2 : 2 + Math.round((j - 4) * 0.22);
      for (let i = -w; i <= w; i++) Lb.set(fx + i, fy - 15 + j, 0x0b0a16);
    }
    Lb.set(fx - 1, fy - 12, GLOW);
    Lb.set(fx + 1, fy - 12, GLOW);
    mark(Lb, 372, fy - 8, 10);
    mark(Lb, 372, fy - 8, 12);
  }
  // ---------- Vordergrund: zwei Tiefen (1,9 und 3), dazu einzelne Stämme (3). Rechts Herbst, nach links wird alles fremder ----------
  const fGl = [],
    fEye = []; // Lichter und Augenpaare im Vordergrund, werden je Frame gezeichnet
  {
    if (due()) await air();
    const LA = (A.foreA = new Layer(1.9)),
      LB = (A.foreB = new Layer(3)),
      LT = (A.foreT = new Layer(3));
    const zone = (L, lx) => smooth((260 - (lx - M - (L.f - PIVOT) * 80)) / ((L.f - PIVOT) * 660)); // 0 an der Hütte, 1 ganz links
    const mixP = (P, Q, t) => P.map((c, k) => mix(c, Q[k], t));
    const near = (L) => (L === LA ? 0 : 1),
      INK = [
        [0x0a0b1c, 0x121830, 0x222e4a, 0x344866],
        [0x04040c, 0x080a18, 0x10162a, 0x1e2a44],
      ],
      INK2 = [
        [0x061016, 0x0c1e26, 0x173438, 0x2c5c54],
        [0x02070b, 0x051015, 0x0b1e24, 0x183c3c],
      ];
    const LF = [
        [0x180f1e, 0x33182a, 0x5c2832, 0x96483a],
        [0x07050e, 0x120a18, 0x241222, 0x44202a],
      ],
      LF2 = [
        [0x08141a, 0x10292e, 0x1e4a48, 0x488a76],
        [0x03080c, 0x07141a, 0x0e2629, 0x1c4642],
      ];
    const ink = (L, x) => mixP(INK[near(L)], INK2[near(L)], zone(L, x)),
      leafC = (L, x) => mixP(LF[near(L)], LF2[near(L)], zone(L, x));
    // --- Bausteine ---
    const stalk = (C) => [C[1], C[2], C[3], C[3]],
      blade = (L, x, y, h, lean, w, C) => {
        let ox = x,
          oy = y;
        for (let k = 0; k <= h; k++) {
          const t = k / h,
            px = x + lean * t * t,
            py = y - k + Math.abs(lean) * 0.45 * t ** 4,
            ww = Math.max(1, Math.round(w * (1 - t * t)));
          if (ww === 1) L.line(ox, oy, px, py, t > 0.55 ? C[2] : C[1]);
          else
            for (let n = 0; n < ww; n++)
              L.set(px - ww / 2 + n, py, n === ww - 1 && t > 0.25 ? C[2] : n === 0 ? C[0] : C[1]);
          ox = px;
          oy = py;
        }
        if (hash(Math.round(x), 701) < 0.3) L.set(ox, oy, C[3]);
      }; // Halm: unten breit, biegt sich, Mondkante rechts
    const tuft = (L, x, y, h, sd) => {
      const C = ink(L, x),
        n = 5 + Math.floor(hash(sd, 702) * 7),
        b = L === LB ? 3 : 2;
      for (let k = 0; k < n; k++) {
        const u = (k + 0.5) / n - 0.5 + (hash(sd, k) - 0.5) * 0.2;
        blade(
          L,
          x + u * h * 0.4,
          y,
          h * (1 - Math.abs(u) * 0.9) * (0.6 + hash(k, sd) * 0.5),
          u * h * (0.8 + hash(sd + 1, k) * 0.9),
          1 + hash(sd + 2, k) * b,
          C,
        );
      }
    };
    const cattail = (L, x, y, h, sd) => {
      const C = ink(L, x),
        le = (hash(sd, 703) - 0.5) * h * 0.3,
        k0 = L === LB ? 4 : 3;
      blade(L, x, y, h, le, 2, stalk(C));
      const tx = Math.round(x + le * 0.9),
        ty = Math.round(y - h * 0.94);
      for (let q2 = 0; q2 < 9 + k0; q2++)
        for (let n = 0; n < k0; n++)
          L.set(tx + n - 1, ty + q2, n === k0 - 1 ? C[3] : n === 0 ? C[0] : 0x1c1420);
      L.rect(tx, ty - 5, 1, 5, C[2]);
      blade(L, x + 2, y, h * 0.7, h * 0.3, 2, C);
      blade(L, x - 2, y, h * 0.55, -h * 0.35, 2, C);
    };
    const fern = (L, x, y, h, sd) => {
      const C = ink(L, x);
      for (const d of [-1, 1, 0.35]) {
        const le = d * h * (0.7 + hash(sd, 704) * 0.4);
        for (let k = 0; k <= h; k += 1) {
          const t = k / h,
            px = x + le * t * t,
            py = y - k * (1 - 0.25 * t) + Math.abs(le) * 0.5 * t ** 4;
          L.set(px, py, C[1]);
          if (k % 3 === 0 && t > 0.12) {
            const r = h * 0.24 * Math.sin(Math.PI * Math.min(1, 0.15 + t * 0.9));
            for (const e of [-1, 1])
              for (let q2 = 1; q2 < r; q2++)
                L.set(
                  px + e * q2 * 0.85 + (d > 0 ? 1 : -1) * q2 * 0.25,
                  py - q2 * 0.3 + q2 * q2 * 0.06,
                  q2 > r - 2 ? C[3] : e > 0 ? C[2] : C[0],
                );
          }
        }
      }
    }; // Farn: Wedel mit Fiedern, hängt am Ende über
    const umbel = (L, x, y, h, sd) => {
      const C = ink(L, x),
        le = (hash(sd, 705) - 0.5) * h * 0.4;
      blade(L, x, y, h, le, 2, stalk(C));
      const tx = x + le,
        ty = Math.round(y - h + Math.abs(le) * 0.45),
        r = 6 + hash(sd, 706) * 6;
      for (let a = -1.35; a <= 1.36; a += 0.45) {
        const ex = tx + Math.sin(a) * r,
          ey = ty - Math.cos(a) * r * 0.6;
        L.line(tx, ty, ex, ey, C[2]);
        L.rect(ex - 1, ey - 1, 3, 1, C[3]);
        L.rect(ex - 1, ey, 3, 1, C[2]);
      }
    }; // Dolde
    const shroom = (L, x, y, h, w, sd) => {
      const C = ink(L, x),
        z = zone(L, x),
        cx = Math.round(x),
        le = (hash(sd, 707) - 0.5) * 4;
      for (let k = 0; k < h; k++)
        L.rect(
          cx + le * (k / h) ** 2 - 1,
          y - k,
          k < 3 ? 3 : 2,
          1,
          k % 4 === 3 ? C[2] : mix(C[3], 0x7a8a80, 0.25),
        );
      const tx = Math.round(cx + le),
        ty = y - h,
        hh = Math.ceil(w / 2.4);
      for (let q2 = 0; q2 < hh; q2++) {
        const half = Math.round((w / 2) * Math.sqrt(1 - (1 - (q2 + 0.6) / hh) ** 2));
        for (let n = -half; n <= half; n++)
          L.set(
            tx + n,
            ty - hh + q2 + 1,
            q2 === 0 || n > half - 2 ? C[3] : n < -half * 0.3 ? C[0] : C[1],
          );
      }
      if (z > 0.35) {
        for (let n = -Math.round(w / 2) + 1; n < w / 2; n += 2)
          L.set(tx + n, ty + 1, mix(C[2], GLOW, z * 0.8));
        fGl.push([L, tx, ty + 1, w * 1.2, 0.09 * z, 1]);
      }
    };
    const curl = (L, x, y, h, sd) => {
      const C = ink(L, x),
        d = hash(sd, 708) < 0.5 ? -1 : 1,
        wd = L === LB ? 3 : 2;
      let px = x,
        py = y,
        a = -1.57;
      for (let k = 0; k < h; k++) {
        px += Math.cos(a);
        py += Math.sin(a);
        a += (noise(k / 9, sd) - 0.5) * 0.09;
        const ww = Math.max(1, Math.round(wd * (1 - k / h) + 1));
        for (let n = 0; n < ww; n++) L.set(px + n, py, n === ww - 1 ? C[3] : C[1]);
        if (k % 6 === 3 && ww > 1) L.set(px - 1, py, C[2]);
      }
      let r = 0.13;
      for (let k = 0; k < 42; k++) {
        a += d * r;
        r *= 1.045;
        px += Math.cos(a) * 0.9;
        py += Math.sin(a) * 0.9;
        L.set(px, py, k > 20 ? C[3] : C[2]);
        if (r > 0.62) break;
      }
      const z = zone(L, x);
      if (z > 0.3) {
        L.rect(px - 1, py - 1, 2, 2, mix(C[3], GLOW, z));
        fGl.push([L, Math.round(px), Math.round(py), 7, 0.13 * z, 1]);
      }
    }; // Ranke, die sich einrollt
    const leaf = (L, x, y, d, C, sd) => {
      const c = C[hash(sd, 709) < 0.16 ? 3 : hash(sd, 710) < 0.45 ? 2 : 1];
      x = Math.round(x);
      y = Math.round(y);
      if (L === LB) {
        L.rect(x, y, 3, 2, C[1]);
        L.rect(x + (d > 0 ? 1 : -1), y + 2, 3, 2, C[1]);
        L.set(x + (d > 0 ? 3 : -2), y + 4, C[0]);
        L.rect(x + 1, y, 2, 1, c);
      } else {
        L.rect(x, y, 2, 1, c);
        L.rect(x + (d > 0 ? 1 : -1), y + 1, 2, 1, C[1]);
        L.set(x + (d > 0 ? 2 : -1), y + 2, C[0]);
      }
    };
    const vine = (L, x, y0, len, sd) => {
      const C = leafC(L, x),
        I = ink(L, x),
        z = zone(L, x);
      let px = x;
      for (let k = 0; k < len; k++) {
        px = x + Math.sin(k * 0.09 + sd) * 2.2 + Math.sin(k * 0.23 + sd * 2) * 0.8;
        L.set(px, y0 + k, I[1]);
        if (L === LB) L.set(px + 1, y0 + k, I[0]);
        if (k > 3 && k % (z > 0.55 ? 7 : 4) === 0)
          leaf(L, px + (k % 8 ? 1 : -2), y0 + k, k % 8 ? 1 : -1, C, sd + k);
      }
      if (z > 0.4 && hash(sd, 711) < 0.6) {
        L.rect(px - 1, y0 + len, 3, 3, mix(I[2], GLOW, z * 0.75));
        L.set(px, y0 + len + 3, I[3]);
        fGl.push([L, Math.round(px), y0 + len + 1, 8, 0.12 * z, 0]);
      }
    };
    const beard = (L, x, y0, w, len, sd) => {
      const I = ink(L, x);
      for (let n = 0; n < w; n++) {
        const h = len * Math.sin((Math.PI * (n + 0.5)) / w) * (0.5 + hash(sd + n, 712) * 0.6);
        for (let k = 0; k < h; k++)
          if (hash(n, (k >> 1) + sd) > 0.12 * (k / h) * 4)
            L.set(
              x + n + Math.sin(k * 0.2 + n * 0.5) * 0.7,
              y0 + k,
              k > h - 3 ? I[3] : (n + sd) % 3 === 0 ? I[2] : I[1],
            );
      }
    }; // Bartflechte
    const twig = (L, x, y, a, len, w, dep, sd, lv) => {
      const I = ink(L, x),
        C = leafC(L, x);
      for (let k = 0; k < len; k++) {
        x += Math.cos(a);
        y += Math.sin(a);
        a += (noise(k / 7, sd) - 0.5) * 0.3 + Math.cos(a) * 0.004;
        if (y > 46 && Math.sin(a) > 0) a += (Math.cos(a) >= 0 ? -1 : 1) * 0.16;
        if (y > 84) break;
        const ww = Math.max(1, Math.round(w * (1 - (0.6 * k) / len)));
        for (let n = 0; n < ww; n++)
          for (let q2 = 0; q2 < Math.min(ww, 3); q2++)
            L.set(x + q2, y - ww / 2 + n, n === 0 ? I[3] : n >= ww - 1 && ww > 2 ? I[0] : I[1]);
        if (dep < 2 && hash(sd + k, 713) < lv)
          leaf(
            L,
            x + (hash(k, sd) - 0.5) * 7,
            y + hash(sd, k) * 5,
            hash(k, sd + 1) < 0.5 ? 1 : -1,
            C,
            sd * 7 + k,
          );
        if (dep > 0 && k > len * 0.25 && hash(sd * 3 + k, 714) < 0.07 + 0.04 * dep) {
          const d = hash(k, sd + 2) < 0.5 ? -1 : 1;
          twig(
            L,
            x,
            y,
            a + d * (0.5 + hash(sd, k + 3) * 0.5),
            len * (0.35 + hash(k, sd + 4) * 0.25),
            w * 0.55,
            dep - 1,
            sd * 2 + k + 1,
            lv,
          );
        }
      }
      if (dep === 0)
        for (let n = 0; n < 4 * lv * 3; n++)
          leaf(
            L,
            x + (hash(n, sd + 5) - 0.5) * 9,
            y + (hash(sd + 6, n) - 0.4) * 8,
            n % 2 ? 1 : -1,
            C,
            sd + n,
          );
      return [x, y];
    };
    // --- Boden vorn: eine unruhige Böschung, darauf Gewächse in Horsten; dazwischen bleibt es frei ---
    for (const L of [LA, LB]) {
      if (due()) await air();
      const n0 = near(L),
        dens = (lx) =>
          noise(lx / (n0 ? 150 : 96), 720 + n0) * 0.75 + noise(lx / 37, 722 + n0) * 0.25,
        top = (lx) =>
          H +
          3 -
          Math.max(0, dens(lx) - 0.36) * (n0 ? 52 : 44) -
          noise(lx / 11, 724 + n0) * 3 -
          noise(lx / 4, 726 + n0) * 1.5;
      const spots = [];
      for (const lx of steps(
        L,
        0,
        (lx) => (n0 ? 7 : 4) + Math.floor(hash(lx, 728 + n0) * (n0 ? 13 : 8)),
      ))
        spots.push(lx);
      spots.sort((a, b) => hash(a, 730) - hash(b, 730));
      for (const lx of spots) {
        const d = dens(lx);
        if (d < 0.4) continue;
        const y = Math.round(top(lx)) + 2,
          v = (0.45 + (d - 0.4) * 2) * (0.7 + hash(lx, 731) * 0.6),
          z = zone(L, lx),
          k = hash(lx, 732),
          S = n0 ? 1.45 : 1,
          sd = Math.abs(lx) + 7;
        if (k < 0.5) tuft(L, lx, y, 26 * v * S, sd);
        else if (k < 0.62) fern(L, lx, y, 24 * v * S, sd);
        else if (k < 0.72) umbel(L, lx, y, 36 * v * S, sd);
        else if (k < 0.72 + 0.16 * (1 - z)) cattail(L, lx, y, 42 * v * S, sd);
        else if (k < 0.72 + 0.16 * (1 - z) + 0.12 * z + 0.03) {
          if (d > 0.45) shroom(L, lx, y, 12 * v * S + 5, 8 * S + hash(lx, 733) * 5, sd);
        } else if (z > 0.22) curl(L, lx, y, 30 * v * S, sd);
        else tuft(L, lx, y, 20 * v * S, sd);
      }
      for (let lx = -L.l; lx < L.e; lx++) {
        const I = ink(L, lx),
          tp = Math.round(top(lx));
        for (let y = tp; y < H; y++)
          L.set(
            lx,
            y,
            y === tp
              ? hash(lx, 734) < 0.4
                ? I[3]
                : I[2]
              : y < tp + 3 && hash(lx, y) < 0.4
                ? I[2]
                : I[y < tp + 5 ? 1 : 0],
          );
      }
      for (const lx of steps(L, 30, (lx) => 60 + Math.floor(hash(lx, 736) * 90)))
        if (dens(lx) > 0.5 && zone(L, lx) > 0.2 + hash(lx, 737) * 0.3)
          fEye.push([
            L,
            lx,
            Math.round(top(lx)) - 5 - Math.floor(hash(lx, 738) * 9),
            n0 ? 5 : 3,
            hash(lx, 739) * 9,
          ]);
    } // Augen im Gras
    // --- Geäst oben: Zweige, die von außerhalb hereinragen, mit Ranken und Flechten ---
    for (const L of [LA, LB]) {
      if (due()) await air();
      const n0 = near(L),
        S = n0 ? 1.4 : 1;
      for (const lx of steps(
        L,
        -20,
        (lx) => (n0 ? 190 : 84) + Math.floor(hash(lx, 740 + n0) * (n0 ? 210 : 110)),
      )) {
        const z = zone(L, lx),
          d = hash(lx, 742) < 0.5 ? -1 : 1,
          sd = Math.abs(lx) + 11,
          lv = 0.75 - 0.6 * z,
          a = d > 0 ? 0.25 + hash(lx, 743) * 0.4 : Math.PI - 0.25 - hash(lx, 743) * 0.4;
        const [ex, ey] = twig(
          L,
          lx,
          -5 - hash(lx, 744) * 6,
          a,
          (52 + hash(lx, 745) * 44) * S,
          (5 + hash(lx, 746) * 3) * S,
          2,
          sd,
          lv,
        );
        for (let n = 0; n < 5; n++) {
          const u = 0.1 + n * 0.2 + hash(sd, n + 747) * 0.12,
            vx = lx + (ex - lx) * u,
            vy = Math.max(0, (ey + 5) * u - 3);
          if (hash(sd, n + 750) < 0.55)
            vine(L, vx, vy, (14 + hash(sd, n + 755) ** 2 * 52) * (n0 ? 1.1 : 1), sd + n * 13);
          else if (hash(sd, n + 760) < 0.25 + 0.6 * z)
            beard(L, vx, vy, 5 + hash(sd, n) * 8, (12 + hash(n, sd) * 22) * S, sd + n);
        }
      }
    }
    // --- was jemand in die Zweige gehängt hat ---
    const CH = {
      cage: [
        '...a...',
        '..aaa..',
        '.a.b.a.',
        '.a.b.a.',
        '.abgba.',
        '.aggga.',
        '.a.g.a.',
        '.aaaaa.',
        '...a...',
      ],
      chime: [
        'aaaaaaa',
        'c.c.c.c',
        'c.c.c.c',
        'd.c.c.d',
        'c.d.c.c',
        '..c.d..',
        '..d.c..',
        '....d..',
      ],
      mask: [
        '.aaaaa.',
        'abcccba',
        'abcccca',
        'agcccga',
        'aggcgga',
        'accbcca',
        '.acbca.',
        '.accca.',
        '..aaa..',
        '..d.d..',
        '.d...d.',
      ],
      ring: [
        '..aaa..',
        '.a.c.a.',
        'a.c.c.a',
        'ac...ca',
        'a.c.c.a',
        '.a.c.a.',
        '..aaa..',
        '..d.d..',
        '..d.d..',
        '.....d.',
      ],
    };
    for (const [sx, kind, y] of [
      [150, 'ring', 40],
      [-95, 'cage', 52],
      [-290, 'chime', 36],
      [-455, 'ring', 50],
      [-600, 'mask', 40],
      [-770, 'cage', 46],
      [-905, 'chime', 42],
      [-1030, 'mask', 54],
      [-1170, 'cage', 38],
      [-1330, 'mask', 44],
      [-1475, 'ring', 38],
      [-1640, 'cage', 50],
    ]) {
      if (due()) await air();
      const x = Math.round(LA.at(sx)),
        z = zone(LA, x),
        I = ink(LA, x),
        col = {
          a: mix(I[3], 0x8a8478, 0.35),
          b: I[1],
          c: mix(I[3], 0xc8c0a8, 0.6),
          d: mix(I[3], 0x8a8478, 0.5),
          g: z < 0.35 ? 0xffc070 : GLOW,
        };
      for (let k = 0; k < y; k++) LA.set(x + 3, k, I[2]);
      CH[kind].forEach((r, n) => {
        for (let q2 = 0; q2 < r.length; q2++) if (r[q2] !== '.') LA.set(x + q2, y + n, col[r[q2]]);
      });
      if (kind === 'cage') fGl.push([LA, x + 3, y + 5, 13, 0.16, 0, z < 0.35]);
      if (kind === 'mask') fGl.push([LA, x + 3, y + 4, 7, 0.1, 0]);
    }
    // --- drei große Stämme, an denen man vorbeifährt ---
    for (const [sx, wd, kind] of [
      [-130, 23, 0],
      [-1085, 29, 1],
      [-1630, 27, 2],
      [-2230, 31, 3],
    ]) {
      if (due()) await air();
      const L = LT,
        x0 = L.at(sx),
        I = ink(L, x0),
        sd = 760 + kind * 17,
        edge = (y, e) =>
          (noise(y / 23, sd + e) - 0.5) * 9 +
          (noise(y / 7, sd + e + 2) - 0.5) * 3 +
          e * (wd / 2 + Math.max(0, y - 205) ** 1.55 * 0.075 + Math.max(0, 34 - y) ** 1.4 * 0.09),
        cxAt = (y) => x0 + Math.sin(y / 58 + kind) * 7 + (y - 135) * 0.05 * (kind - 1);
      for (let y = 0; y < H; y++) {
        const c = cxAt(y),
          l = Math.round(c + edge(y, -1)),
          r = Math.round(c + edge(y, 1));
        for (let x = l; x <= r; x++) {
          const u = (x - l) / Math.max(1, r - l),
            rib = noise2(u * 7 + Math.sin(y / 31) * 0.8, y / 27, sd + 5);
          L.set(
            x,
            y,
            x >= r - 1
              ? I[3]
              : u > 0.82 && rib > 0.4
                ? I[2]
                : rib > 0.66
                  ? I[2]
                  : rib < 0.36
                    ? I[0]
                    : I[1],
          );
        }
        if (hash(y, sd) < 0.1) L.rect(r + 1, y, 2, 1, I[2]);
      }
      for (const [d, y, len] of [
        [-1, 30, 80],
        [1, 22, 92],
        [-1, 62, 44],
        [1, 74, 38],
      ]) {
        const sx2 = cxAt(y) + edge(y, d) - d * 4,
          [ex] = twig(
            L,
            sx2,
            y,
            d > 0 ? -0.35 : Math.PI + 0.35,
            len,
            8 - y / 16,
            2,
            sd + y,
            0.6 - 0.5 * zone(L, x0),
          );
        for (let n = 0; n < 3; n++)
          vine(
            LB,
            LB.at(L.f === LB.f ? sx : sx) + (sx2 - x0) + (ex - sx2) * (0.3 + n * 0.25),
            Math.max(0, y - 14),
            26 + hash(sd, n + y) * 34,
            sd + n * 7 + y,
          );
      }
      const hy = 118,
        hx = Math.round(cxAt(hy));
      if (kind > 0)
        for (let q2 = -13; q2 <= 13; q2++) {
          const half = Math.round(
            (kind === 1 ? 6 : 5) * Math.sqrt(1 - (q2 / 13.5) ** 2) + noise(q2 / 3 + 20, sd) * 1.5,
          );
          L.rect(hx - half - 1, hy + q2, half * 2 + 3, 1, I[2]);
          L.rect(hx - half, hy + q2, half * 2 + 1, 1, 0x010206);
        } // Astloch
      if (kind === 1) {
        fEye.push([L, hx - 2, hy + 1, 4, 2.2]);
        fGl.push([L, hx, hy + 1, 11, 0.07, 2]);
      }
      if (kind === 2) {
        for (let q2 = 0; q2 < 3; q2++) {
          L.rect(hx - 1, hy + 5 - q2 * 5, 3, 2, 0x7fd8a4);
          L.set(hx, hy + 5 - q2 * 5, 0xe6ffee);
        }
        fGl.push([L, hx, hy, 17, 0.12, 2]);
      }
      if (kind === 0)
        for (const [dx, dy] of [
          [0, 0],
          [1, 1],
          [2, 2],
          [3, 3],
          [4, 2],
          [5, 1],
          [6, 0],
          [3, 4],
          [3, 5],
          [3, 6],
          [3, 7],
          [1, 7],
          [5, 7],
          [0, 8],
          [6, 8],
        ]) {
          L.set(hx - 4 + dx, hy + dy, I[3]);
          L.set(hx - 3 + dx, hy + dy, I[0]);
        } // ein eingeritztes Zeichen
      for (let k = 0; k < 9; k++)
        tuft(LB, x0 + (hash(k, sd) - 0.5) * 74, H + 1, 20 + hash(sd, k) * 24, sd + k);
      for (let k = 0; k < 4; k++) {
        const y = 150 + k * 21,
          d = k % 2 ? 1 : -1,
          bx0 = Math.round(cxAt(y) + edge(y, d));
        for (let q2 = 0; q2 < 3; q2++)
          L.rect(d > 0 ? bx0 - 1 : bx0 - 7 + q2, y + q2, 8 - q2, 1, q2 === 0 ? I[3] : I[1]);
      }
    } // Gras am Fuß, Baumpilze
  }
  // ---------- Unterwasser: das untere Drittel im Schnitt, in sechs Ebenen ----------
  const UY = 180,
    UH = H - UY,
    UW = {},
    gy = [],
    uGl = []; // Linie am Ende des Abtauchens, Höhe, Ebenen, Grund je Spalte (Faktor 1), Lichter
  {
    if (due()) await air();
    const G = (UW.ground = new Layer(1.3)),
      P = (UW.plants = new Layer(1.3)),
      sxOf = (lx) => lx - M - (1.3 - PIVOT) * (X / 2),
      LX = (sx) => Math.round(G.at(sx));
    let PL = P,
      GR = [0x0c2a22, 0x143c2e, 0x1e5238, 0x2c6a46],
      RED = [0x4a2e30, 0x5a3836]; // Zielebene und Töne der Pflanzen, je Ebene umgestellt
    // --- Grund vorn: tief in der Mitte, flacher zu beiden Ufern, mit Kuhle, Buckel und Rauschen in vier Größen ---
    for (let lx = -G.l; lx < G.e; lx++) {
      if (due()) await air();
      const sx = sxOf(lx);
      let d = 66 - smooth((sx - 300) / 90) * 6 - smooth((120 - sx) / 80) * 22;
      d +=
        (noise(lx / 61, 200) - 0.5) * 12 +
        (noise(lx / 29, 201) - 0.5) * 14 +
        (noise(lx / 11, 202) - 0.5) * 7 +
        (noise(lx / 4, 203) - 0.5) * 2.4;
      d +=
        9 * Math.exp(-(((sx - 214) / 16) ** 2)) -
        12 * Math.exp(-(((sx - 150) / 22) ** 2)) -
        5 * Math.exp(-(((sx - 420) / 14) ** 2)) +
        6 * Math.exp(-(((sx - 460) / 18) ** 2));
      if (sx < -60) d += smooth((-60 - sx) / 70) * 17;
      gy[lx] = Math.round(clamp(d + 7, 32, 86));
    }
    const stone = (cx, b, w, h, seed, moss) => {
      for (let j = 0; j < h; j++) {
        const f = (j + 0.5) / h,
          half = (w / 2) * Math.sqrt(1 - (1 - f) ** 2) + (noise(j / 2, seed) - 0.5) * 1.8,
          skew = (hash(seed, 9) - 0.5) * 3 * (1 - f);
        for (let i = -Math.round(half); i <= half; i++) {
          const u = i / (half + 0.5);
          G.set(
            cx + i + skew,
            b - h + j,
            u > 0.45 - f * 0.3
              ? 0x1e2e3a
              : u < -0.5
                ? 0x0a121a
                : hash(cx + i, j + seed) < 0.2
                  ? 0x101a24
                  : 0x15212c,
          );
        }
        if (moss && j === 0)
          for (let i = -Math.round(half); i <= half; i++)
            if (hash(i, seed) < 0.7) P.set(cx + i + skew, b - h - 1, GR[1]);
      }
    };
    const limb = (x0, y0, a, len, w, dep, seed) => {
      let px = x0,
        py = y0;
      for (let st = 0; st < len; st++) {
        px += Math.cos(a);
        py += Math.sin(a);
        a += (noise(st / 5, seed + dep) - 0.5) * 0.16;
        const ww = Math.max(1, Math.round(w * (1 - (st / len) * 0.5)));
        G.rect(px, py, ww, ww, 0x181218);
        G.rect(px, py, ww, 1, 0x30262c);
        if (dep < 2 && hash(seed + st, dep) < 0.14)
          for (let k = 1; k < 3 + hash(st, seed) * 8; k++)
            P.set(px + (hash(st, k) < 0.2 ? 1 : 0), py + ww + k, k % 3 ? GR[1] : GR[2]);
      } // Algen hängen an den Ästen
      if (dep > 0) {
        limb(
          px,
          py,
          a - 0.5 - hash(seed, dep) * 0.4,
          len * 0.6,
          Math.max(1, w - 1),
          dep - 1,
          seed + 3,
        );
        limb(
          px,
          py,
          a + 0.35 + hash(dep, seed) * 0.4,
          len * 0.5,
          Math.max(1, w - 1),
          dep - 1,
          seed + 7,
        );
        if (dep > 1)
          limb(
            x0 + Math.cos(a) * len * 0.5,
            y0 + Math.sin(a) * len * 0.5,
            a - 0.9,
            len * 0.45,
            Math.max(1, w - 1),
            dep - 2,
            seed + 11,
          );
      }
      return [px, py];
    };
    {
      const x0 = LX(92),
        b = gy[x0] - 1,
        an = -0.36;
      limb(x0, b, an, 60, 6, 3, 31);
      for (const [da, l] of [
        [2.3, 9],
        [3.5, 10],
        [1.7, 7],
        [4.3, 8],
        [2.9, 6],
      ]) {
        if (due()) await air();
        limb(x0, b, da, l, 2, 0, 37);
      } // ertrunkener Baum: liegt schräg am Hang, mit Wurzelteller
      const hx2 = Math.round(x0 + Math.cos(an) * 34),
        hy2 = Math.round(b + Math.sin(an) * 34) + 5;
      G.rect(hx2, hy2, 1, 5, 0x30262c);
      G.rect(hx2 - 1, hy2 + 5, 3, 1, 0x07090e);
      G.rect(hx2 - 1, hy2 + 6, 3, 4, 0x9cf2b0);
      G.set(hx2, hy2 + 7, 0xdffbe4);
      G.rect(hx2 - 1, hy2 + 10, 3, 1, 0x07090e);
      uGl.push([hx2, hy2 + 8, 13, 0.11]);
    } // die Laterne daran brennt noch
    {
      const x0 = LX(176),
        b = gy[x0] - 2;
      limb(x0, b, -0.13, 60, 6, 3, 61);
      for (const [da, l] of [
        [2.2, 8],
        [3.6, 9],
        [1.6, 6],
        [4.2, 7],
      ]) {
        if (due()) await air();
        limb(x0, b, da, l, 2, 0, 67);
      }
    } // umgestürzter Stamm
    for (let lx = -G.l; lx < G.e; lx++) {
      if (due()) await air();
      const tp = gy[lx],
        rim = noise(lx / 7, 206);
      for (let y = tp; y < UH; y++) {
        const dd = y - tp,
          n = noise2(lx / 13, y / 5, 204);
        let c =
          dd === 0
            ? rim > 0.6
              ? 0x1e3a36
              : rim < 0.35
                ? 0x12262a
                : 0x182e2e
            : dd === 1
              ? hash(lx, 205) < 0.5
                ? 0x122628
                : 0x0e1e22
              : n > 0.64
                ? 0x0c1a20
                : n < 0.3
                  ? 0x060e12
                  : 0x091418;
        if (dd > 3 && hash(lx, y) < 0.02) c = 0x162c30;
        G.set(lx, y, c);
      }
    }
    for (const lx of seq(G, 8, (lx) => 9 + Math.floor(hash(lx, 207) * 30))) {
      if (due()) await air();
      if (hash(lx, 208) < 0.6) {
        const w = 6 + hash(lx, 209) * 14;
        for (let i = -w; i <= w; i++) {
          const hh = Math.round(2.4 * Math.sqrt(1 - (i / w) ** 2));
          for (let k = 0; k < hh; k++)
            G.set(
              lx + i,
              gy[clamp(lx + i, -G.l, G.w - 1)] - 1 - k + (k === 0 ? 0 : 0),
              k === hh - 1 ? 0x1a3230 : 0x10222a,
            );
        }
      }
    } // Schlammlinsen brechen die Kante des Grunds
    for (const lx of seq(G, 6, (lx) => 4 + Math.floor(hash(lx, 211) * 9))) {
      if (due()) await air();
      if (noise(lx / 29, 210) > 0.6)
        stone(
          lx,
          gy[lx] + 2,
          4 + hash(lx, 212) ** 2 * 16,
          2 + hash(lx, 213) * 7,
          lx,
          hash(lx, 214) < 0.6,
        );
    } // Steine liegen in Gruppen
    stone(LX(252), gy[LX(252)] + 3, 26, 15, 5, true);
    stone(LX(240), gy[LX(240)] + 2, 12, 7, 6, false);
    stone(LX(438), gy[LX(438)] + 3, 18, 10, 8, true);
    {
      const cx = LX(274),
        b = gy[cx] + 4;
      for (let j = 0; j < 16; j++) {
        if (due()) await air();
        const half = j < 3 ? 3 + j : 6 + Math.round(j * 0.15);
        for (let i = -half; i <= half; i++)
          G.set(
            cx + i + Math.round(j * 0.25),
            b - 16 + j,
            i > half - 2
              ? 0x1e2e3a
              : i < -half + 2
                ? 0x0a121a
                : hash(i, j + 9) < 0.2
                  ? 0x101a24
                  : 0x15212c,
          );
      }
      G.rect(cx - 2, b - 11, 6, 5, 0x04080c);
      G.set(cx - 1, b - 9, 0x9cf2b0);
      G.set(cx + 2, b - 9, 0x9cf2b0);
      uGl.push([cx + 1, b - 9, 8, 0.1]);
      for (const [mx, my] of [
        [-5, -15],
        [-4, -16],
        [3, -16],
        [6, -12],
      ]) {
        if (due()) await air();
        P.set(cx + mx, b + my, GR[1]);
      }
    } // ein Kopf aus Stein, schief im Grund
    {
      const x0 = LX(318),
        b = gy[x0] + 3;
      for (let j = 0; j < 9; j++) {
        if (due()) await air();
        G.rect(
          x0 + j * 1.6,
          b - 9 + j + Math.round(j * 0.2),
          34 - j * 3.4,
          1,
          j < 1 ? 0x2c2832 : 0x100c14,
        );
      }
      for (let i = 0; i < 5; i++) {
        if (due()) await air();
        G.rect(x0 + 5 + i * 6, b - 8, 1, 6, 0x2c2832);
      }
      G.rect(x0 + 2, b - 12, 2, 4, 0x100c14);
    } // gesunkener Kahn
    for (let i = 0; i < 6; i++) {
      if (due()) await air();
      const x0 = LX(392) - i * 8 + Math.round((hash(i, 215) - 0.5) * 3),
        b = gy[LX(392)] - 2 + i * 4;
      G.rect(x0, b, 9, 5, 0x15212c);
      G.rect(x0, b, 9 - (i % 3 === 1 ? 3 : 0), 1, 0x283a4a);
      G.rect(x0, b + 1, 1, 4, 0x0a121a);
    } // Stufen führen vom Ufer hinab, eine ist ausgebrochen
    {
      const x0 = LX(58),
        b = gy[x0] + 2;
      G.rect(x0, b - 22, 4, 22, 0x15212c);
      G.rect(x0 + 3, b - 22, 1, 22, 0x283a4a);
      G.rect(x0 + 17, b - 15, 4, 15, 0x15212c);
      G.rect(x0 + 20, b - 15, 1, 15, 0x283a4a);
      for (let k = 0; k < 13; k++) {
        if (due()) await air();
        G.rect(
          x0 - 1 + k,
          b - 25 + Math.round(k * k * 0.03),
          2,
          3,
          k % 5 === 4 ? 0x0a121a : 0x1a2836,
        );
      }
      G.rect(x0 + 15, b - 3, 6, 3, 0x1a2836);
      G.set(x0 + 1, b - 12, 0x9cf2b0);
      G.set(x0 + 2, b - 13, 0x9cf2b0);
      G.set(x0 + 1, b - 14, 0x9cf2b0);
      uGl.push([x0 + 1, b - 13, 7, 0.08]);
    } // zerbrochener Bogen mit einem Zeichen
    {
      const cx = LX(207),
        b = gy[cx] + 1;
      for (let j = 0; j < 8; j++) {
        if (due()) await air();
        const half = [1, 1, 2, 3, 3, 3, 2, 1][j];
        G.rect(cx - half + Math.round(j * 0.4), b - 8 + j, half * 2 + 1, 1, 0x3a2a2a);
        G.set(cx + half + Math.round(j * 0.4), b - 8 + j, 0x624a44);
      }
    } // ein Krug
    // --- Pflanzen: neun Arten, jede mit eigenem Rauschen und eigener Tiefe; die stärkste gewinnt, Höhe schwankt stark ---
    const pondweed = (x, b, h, seed, dk) => {
      let px = x;
      for (let k = 0; k < h; k++) {
        px += Math.sin(k * 0.14 + seed) * 0.4;
        PL.set(px, b - k, GR[dk ? 0 : 1]);
        if (k > 3 && k % 4 === seed % 4) {
          const sd = (k >> 2) % 2 ? 1 : -1;
          PL.rect(px + (sd > 0 ? 1 : -3), b - k - 1, 3, 2, GR[dk ? 1 : 2]);
          PL.set(px + sd * 3, b - k - 1, GR[dk ? 1 : 3]);
        }
      }
      PL.rect(px - 1, b - h - 1, 2, 2, GR[dk ? 1 : 3]);
    };
    const milfoil = (x, b, h, seed, dk) => {
      let px = x;
      for (let k = 0; k < h; k++) {
        px += Math.sin(k * 0.2 + seed) * 0.35;
        const t = k / h,
          half =
            k % 3 === 0 ? Math.round(3.4 * Math.sin(Math.PI * Math.min(1, t * 1.15 + 0.12))) : 0;
        PL.set(px, b - k, GR[dk ? 0 : 1]);
        for (let i = 1; i <= half; i++) {
          PL.set(px - i, b - k - (i > 2 ? 1 : 0), t > 0.85 ? RED[0] : GR[dk ? 0 : i > 1 ? 2 : 1]);
          PL.set(px + i, b - k - (i > 2 ? 1 : 0), t > 0.85 ? RED[1] : GR[dk ? 1 : i > 1 ? 3 : 2]);
        }
      }
    };
    const eelgrass = (x, b, h, seed, dk) => {
      const n = 2 + (seed % 3);
      for (let s2 = 0; s2 < n; s2++) {
        let px = x + s2 * 2 - n;
        const hh = h * (0.45 + hash(seed, s2) * 0.55);
        for (let k = 0; k < hh; k++) {
          px += Math.sin(k * 0.1 + seed + s2 * 2) * 0.5;
          PL.set(px, b - k, GR[dk ? 0 : s2 === 1 ? 2 : 1]);
          if (k < hh * 0.5) PL.set(px + 1, b - k, GR[dk ? 0 : 1]);
        }
      }
    };
    const reed = (x, b, seed) => {
      const lean = (hash(seed, 2) - 0.5) * 0.12,
        cutAt = hash(seed, 4) < 0.45 ? Math.round(b * (0.25 + hash(seed, 5) * 0.5)) : 0;
      for (let y = b; y >= cutAt; y--) {
        const xx = x + (b - y) * lean + Math.sin((b - y) * 0.06 + seed) * 1.3;
        PL.set(xx, y, hash(seed, 1) < 0.5 ? 0x222e22 : 0x2e3a28);
        if ((b - y) % 9 === 4) PL.set(xx + 1, y, 0x161f18);
      }
    };
    const lily = (x, b, seed) => {
      for (let s2 = 0; s2 < 2 + (seed % 3); s2++) {
        const tx = x + (hash(seed, s2) - 0.5) * 44;
        for (let k = 0; k <= b; k++) {
          const t = k / b;
          PL.set(
            x + (tx - x) * (t * t * (3 - 2 * t)) + Math.sin(k * 0.2 + s2) * 0.9,
            b - k,
            0x1c3830,
          );
        }
        PL.rect(tx - 4, 0, 9, 1, 0x224a30);
        PL.rect(tx - 3, 1, 7, 1, 0x163426);
        if (hash(seed, s2 + 5) < 0.4) PL.rect(tx, 2, 2, 2, 0x6a5068);
      }
      PL.rect(x - 2, b - 1, 5, 2, 0x221c1a);
    };
    const chara = (x, b, seed) => {
      const hh = 2 + Math.floor(hash(seed, 1) ** 2 * 6);
      for (let k = 0; k < hh; k++) {
        PL.set(x, b - k, k === hh - 1 ? GR[2] : GR[0]);
        if (k % 2) {
          PL.set(x - 1, b - k, GR[1]);
          PL.set(x + 1, b - k, GR[1]);
        }
      }
    };
    const bush = (x, b, r, seed, dk) => {
      for (let a = -1.45; a <= 1.45; a += 0.2 + hash(seed, Math.round(a * 9)) * 0.1) {
        const len = r * (0.55 + hash(seed, Math.round(a * 31)) * 0.55);
        for (let j = 1; j < len; j++)
          PL.set(
            x + Math.sin(a) * j + Math.sin(j * 0.4 + seed) * 0.6,
            b - Math.cos(a) * j,
            j > len - 2 ? GR[dk ? 1 : 3] : GR[dk ? 0 : j % 3 ? 1 : 2],
          );
      }
    };
    const broad = (x, b, seed, dk) => {
      const n = 2 + (seed % 3);
      for (let s2 = 0; s2 < n; s2++) {
        const hh = 3 + Math.floor(hash(seed, s2) * 9),
          tx = x + (s2 - n / 2) * 4 + (hash(seed, s2 + 3) - 0.5) * 3;
        for (let k = 0; k < hh; k++) PL.set(x + (tx - x) * (k / hh), b - k, GR[0]);
        PL.rect(tx - 2, b - hh - 2, 5, 3, GR[dk ? 0 : 1]);
        PL.rect(tx - 1, b - hh - 3, 3, 1, GR[dk ? 0 : 1]);
        PL.rect(tx - 1, b - hh - 1, 3, 1, GR[dk ? 1 : 2]);
        PL.set(tx + 2, b - hh - 2, GR[dk ? 1 : 3]);
      }
    };
    const fern = (x, b, h, seed) => {
      let px = x;
      for (let k = 0; k < h; k++) {
        px += Math.sin(k * 0.12 + seed) * 0.3;
        PL.set(px, b - k, 0x1a4a40);
        if (k % 3 === 1) {
          PL.set(px - 1, b - k, 0x12362e);
          PL.set(px + 1, b - k, 0x12362e);
        }
      }
      for (let a = 0; a < 7.5; a += 0.3) {
        const r = 3.4 * (1 - a / 7.5);
        PL.set(
          px + 3 - Math.cos(a) * r - 0.5 * (3.4 - r),
          b - h - Math.sin(a) * r,
          a > 6 ? 0x9cf2b0 : 0x2a6a58,
        );
      }
    };
    const bulb = (x, b, h, seed) => {
      const lean = (hash(seed, 3) - 0.5) * 6;
      for (let k = 0; k < h; k++) PL.set(x + lean * (k / h) ** 2, b - k, 0x16302e);
      const tx = Math.round(x + lean);
      PL.rect(tx - 1, b - h - 2, 3, 3, 0x4f9a76);
      PL.set(tx, b - h - 1, 0xc8f8d0);
      uGl.push([tx, b - h - 1, 6, 0.09]);
    };
    const band = (d, mid, hw) => clamp(1 - Math.abs(d - mid) / hw, 0, 1);
    const populate = (L, gyA, so, dens, glow) => {
      PL = L;
      const todo = [];
      for (const lx of seq(L, 3, (lx) => 1 + Math.floor(hash(lx, 230 + so) * 3))) todo.push(lx);
      todo.sort((a, b2) => hash(a, 231 + so) - hash(b2, 231 + so));
      todo.forEach((lx, n) => {
        if (!(gyA[lx] > 3)) return;
        const d = gyA[lx],
          b = d,
          dk = n < todo.length * 0.45,
          r = hash(lx, 232 + so),
          N = (sc, sd) => noise(lx / sc, sd + so);
        if (N(57, 222) > 0.36 && d > 44 && r < 0.9) chara(lx, b, lx + so); // Teppich in der Tiefe
        if (N(19, 224) < 0.2) return; // Lichtung
        const hm =
          (0.45 + N(15, 227) * 1.1) *
          (hash(lx, 234 + so) < 0.07 ? 1.8 : hash(lx, 234 + so) > 0.88 ? 0.4 : 1); // Höhe: Flecken, dazu einzelne Riesen und Zwerge
        const sc = [
          N(23, 225) * band(d, 30, 14),
          N(31, 226) * band(d, 38, 14) * 0.9,
          N(27, 223) * band(d, 46, 26),
          N(17, 228) * band(d, 52, 30),
          N(21, 229) * band(d, 42, 18),
          N(41, 220) * band(d, 58, 20),
          N(33, 221) * band(d, 60, 26),
        ]; // Schilf, Seerose, Bandgras, Busch, Breitblatt, Laichkraut, Tausendblatt
        let best = 0;
        for (let i = 1; i < sc.length; i++) if (sc[i] > sc[best]) best = i;
        if (sc[best] < 0.3) {
          if (glow && r > 0.985) bulb(lx, b, 5 + hash(lx, 233) * 9, lx);
          else if (r > 0.975 && r <= 0.985) fern(lx, b, 6 + hash(lx, 235) * 12, lx);
          return;
        }
        const q2 = r / dens;
        if (best === 0) {
          if (q2 < 0.26) reed(lx, b, lx + so);
        } else if (best === 1) {
          if (q2 < 0.06) lily(lx, b, lx + so);
        } else if (best === 2) {
          if (q2 < 0.36) eelgrass(lx, b, (8 + 22 * sc[2]) * hm, lx + so, dk);
        } else if (best === 3) {
          if (q2 < 0.2) bush(lx, b, (5 + 9 * sc[3]) * hm, lx + so, dk);
        } else if (best === 4) {
          if (q2 < 0.22) broad(lx, b, lx + so, dk);
        } else if (best === 5) {
          if (q2 < 0.38) pondweed(lx, b, Math.min(d - 5, (10 + 34 * sc[5]) * hm), lx + so, dk);
        } else if (q2 < 0.42) milfoil(lx, b, Math.min(d - 5, (7 + 26 * sc[6]) * hm), lx + so, dk);
      });
    };
    populate(P, gy, 0, 1, true);
    // --- Sockel der Inseln (Faktor 1, wie die Inseln selbst): ein Hang aus demselben Grund, steil am Ufer, läuft nach unten aus; eigener Bewuchs ---
    {
      const Bs = (UW.base = new Layer(1)),
        Bp = (UW.bplants = new Layer(1)),
        land = [],
        dist = [],
        bt = (boat.bt = []);
      let run = 0;
      for (let lx = -Bs.l; lx < Bs.e; lx++) {
        if (due()) await air();
        land[lx] = A.shore.get(lx, WL - 2) >= 0;
      }
      for (let lx = -Bs.l; lx <= Bs.e; lx++) {
        if (due()) await air();
        if (lx < Bs.e && land[lx]) run++;
        else {
          if (run && run < 8) for (let k = 1; k <= run; k++) land[lx - k] = false;
          run = 0;
        }
      } // einzelne Pfosten sind kein Land
      let d0 = 999;
      for (let lx = -Bs.l; lx < Bs.e; lx++) {
        if (due()) await air();
        d0 = land[lx] ? 0 : d0 + 1;
        dist[lx] = d0;
      }
      d0 = 999;
      for (let lx = Bs.e - 1; lx >= -Bs.l; lx--) {
        if (due()) await air();
        d0 = land[lx] ? 0 : d0 + 1;
        dist[lx] = Math.min(dist[lx], d0);
      }
      for (let lx = -Bs.l; lx < Bs.e; lx++) {
        if (due()) await air();
        const dd = dist[lx];
        if (dd > 80) continue;
        let tp = 0;
        if (dd > 0) {
          tp = 2 + 92 * (1 - Math.exp(-dd / (22 + 20 * noise(lx / 50, 259))));
          tp =
            mix2(tp, Math.round(tp / 12) * 12, 0.45) +
            (noise(lx / 9, 260) - 0.5) * 9 * Math.min(1, dd / 8) +
            (noise(lx / 3, 261) - 0.5) * 2.5;
        } // steil, mit Absätzen
        tp = Math.round(clamp(tp, 0, UH));
        if (dd > 0 && tp < UH - 3) bt[lx] = tp;
        for (let y = tp; y < UH; y++) {
          const k = y - tp,
            n = noise2(lx / 13, y / 5, 263);
          let c =
            k === 0
              ? noise(lx / 7, 264) > 0.5
                ? 0x1e4248
                : 0x183a40
              : k === 1
                ? 0x143036
                : n > 0.64
                  ? 0x112a32
                  : n < 0.3
                    ? 0x0c2028
                    : 0x0f252d;
          if (k > 2 && hash(lx, y + 7) < 0.018) c = 0x183840;
          if (dd === 0 && y < 3) c = hash(lx, y) < 0.4 ? 0x241a1c : 0x16101a;
          Bs.set(lx, y, c);
        }
      }
      for (let lx = 2 - Bs.l; lx < Bs.w - 2; lx++) {
        if (due()) await air();
        if (dist[lx] > 0 && dist[lx] < 5 && hash(lx, 265) < 0.5) {
          let px = lx;
          const len = 4 + hash(lx, 266) * 13;
          for (let k = 0; k < len; k++) {
            px += Math.sin(k * 0.4 + lx) * 0.5 + (land[lx - 5] ? 0.25 : -0.25);
            Bs.set(px, k, k % 4 === 3 ? 0x2c2226 : 0x1a1418);
          }
        }
      } // Wurzeln hängen an der Uferkante ins Wasser
      for (const lx of seq(Bs, 6, (lx) => 5 + Math.floor(hash(lx, 267) * 14))) {
        if (due()) await air();
        if (bt[lx] > 6 && hash(lx, 268) < 0.45) {
          const w = 2 + hash(lx, 269) * 5,
            h = 2 + hash(lx, 258) * 4;
          for (let j = 0; j < h; j++) {
            const half = Math.round(w * Math.sqrt(1 - (1 - (j + 0.5) / h) ** 2));
            for (let i = -half; i <= half; i++)
              Bs.set(
                lx + i,
                bt[lx] + 1 - h + j,
                i > half * 0.3 ? 0x1e3a44 : j === 0 ? 0x183038 : 0x0e2028,
              );
          }
        }
      } // Brocken auf den Absätzen
      for (let px = boat.jetty[0] + 1; px < boat.jetty[1]; px += 13) {
        if (due()) await air();
        for (let k = 0; k < 60; k++) {
          if (Bs.get(px, k + 2) >= 0 && k > 4) break;
          Bs.rect(px, k, 2, 1, 0x161018);
          if (k % 6 === 5) Bs.set(px + 2, k, 0x143c2e);
        }
      } // die Pfosten des Stegs
      GR = [0x0c2628, 0x10322e, 0x163e34, 0x1c4a3a];
      populate(Bp, bt, 900, 0.8, false);
    }
    // --- neue Ebene zwischen Sockel und vorderem Grund (Faktor 1,15): eigener Rücken, der den Fuß des Sockels verdeckt, mit Bewuchs und Fundstücken ---
    {
      const N = (UW.near = new Layer(1.15)),
        Np = (UW.nplants = new Layer(1.15)),
        nb = (boat.nb = []),
        NX = (sx) => Math.round(N.at(sx));
      for (let lx = -N.l; lx < N.e; lx++) {
        if (due()) await air();
        nb[lx] = Math.round(
          clamp(
            53 +
              (noise(lx / 71, 400) - 0.5) * 26 +
              (noise(lx / 27, 401) - 0.5) * 16 +
              (noise(lx / 10, 402) - 0.5) * 6 +
              (noise(lx / 4, 403) - 0.5) * 2,
            36,
            76,
          ),
        );
        for (let y = nb[lx]; y < UH; y++) {
          const k = y - nb[lx],
            n = noise2(lx / 13, y / 5, 404);
          let c =
            k === 0
              ? noise(lx / 7, 405) > 0.55
                ? 0x1c3836
                : 0x162e30
              : k === 1
                ? 0x11262a
                : n > 0.64
                  ? 0x0d1d23
                  : n < 0.3
                    ? 0x08121a
                    : 0x0a171c;
          if (k > 3 && hash(lx, y + 3) < 0.02) c = 0x162c30;
          N.set(lx, y, c);
        }
      }
      for (const lx of seq(N, 8, (lx) => 6 + Math.floor(hash(lx, 406) * 16))) {
        if (due()) await air();
        if (noise(lx / 31, 407) > 0.5) {
          const w = 2 + hash(lx, 408) ** 2 * 8,
            h = 2 + hash(lx, 409) * 5;
          for (let j = 0; j < h; j++) {
            const half = Math.round(w * Math.sqrt(1 - (1 - (j + 0.5) / h) ** 2));
            for (let i = -half; i <= half; i++)
              N.set(
                lx + i,
                nb[lx] + 2 - h + j,
                i > half * 0.3 ? 0x1c2c38 : i < -half * 0.5 ? 0x0a121a : 0x131f2a,
              );
          }
        }
      }
      {
        const cx = NX(150);
        [
          [0, 14, 0.12],
          [9, 20, -0.06],
          [19, 11, 0.2],
        ].forEach(([dx, h, lean], i) => {
          const b = nb[cx + dx] + 2;
          for (let j = 0; j < h; j++) {
            const xx = cx + dx + Math.round((h - j) * lean);
            N.rect(xx, b - h + j, 4, 1, 0x16242e);
            N.set(xx + 3, b - h + j, 0x263a48);
            N.set(xx, b - h + j, 0x0c141c);
          }
          N.rect(cx + dx + Math.round(h * lean), b - h, 3, 1, 0x263a48);
          if (i === 1) {
            const rx = cx + dx + 1 + Math.round(8 * lean),
              ry = b - 12;
            N.set(rx, ry, GLOW);
            N.set(rx + 1, ry + 1, GLOW);
            N.set(rx, ry + 2, GLOW);
            N.set(rx, ry + 3, GLOW);
            uGl.push([rx, ry + 1, 7, 0.07, 'near']);
          }
        });
      } // drei stehende Steine, einer trägt ein Zeichen
      {
        const cx = NX(318),
          b = nb[cx] + 1;
        for (let j = 0; j < 15; j++) {
          if (due()) await air();
          const xx = cx + Math.round(j * 0.3);
          N.rect(xx, b - 15 + j, 2, 1, 0x1e2a30);
          N.set(xx + 1, b - 15 + j, 0x34464c);
        }
        N.rect(cx - 1, b - 18, 4, 1, 0x1e2a30);
        N.rect(cx - 1, b - 16, 4, 1, 0x1e2a30);
        N.set(cx - 1, b - 17, 0x1e2a30);
        N.set(cx + 2, b - 17, 0x1e2a30);
        N.rect(cx - 3, b - 12, 9, 1, 0x2a2026);
        for (let i = -6; i <= 6; i++) {
          if (due()) await air();
          const yy = b - 1 - Math.round(i * i * 0.11);
          N.rect(cx + 5 + i, yy, 1, 2, 0x1e2a30);
        }
        N.rect(cx - 2, b - 7, 2, 2, 0x34464c);
        N.rect(cx + 11, b - 7, 2, 2, 0x34464c);
        for (let k = 0; k < 16; k++) {
          if (due()) await air();
          const xx = cx - 4 - k * 2;
          if (k % 2 === 0) N.rect(xx, nb[clamp(xx, 0, N.w - 1)] - 1, 2, 1, 0x26343a);
        }
      } // ein Anker mit einem Stück Kette
      {
        const cx = NX(420),
          b = nb[cx] + 3;
        for (let a = Math.PI; a <= 2 * Math.PI; a += 0.08) {
          if (due()) await air();
          N.set(cx + Math.cos(a) * 8, b + Math.sin(a) * 8, 0x2e2228);
          N.set(cx + Math.cos(a) * 7, b + Math.sin(a) * 7, 0x1c1418);
        }
        for (const a of [3.5, 4.1, 4.7, 5.3, 5.9]) {
          if (due()) await air();
          for (let r = 1; r < 7; r++) N.set(cx + Math.cos(a) * r, b + Math.sin(a) * r, 0x241a20);
        }
        N.rect(cx - 1, b - 1, 2, 2, 0x3a2c30);
      } // ein Wagenrad, halb im Grund
      {
        const cx = NX(64),
          b = nb[cx] + 1;
        N.rect(cx, b - 6, 10, 6, 0x2a1e1e);
        N.rect(cx, b - 6, 10, 1, 0x44322a);
        N.rect(cx, b - 4, 10, 1, 0x1a1214);
        N.rect(cx + 4, b - 4, 2, 2, 0x8a7a40);
        N.set(cx + 9, b - 5, 0x44322a);
      } // eine Truhe
      for (const sx of [228, 236, 243, 250, 372, 378]) {
        if (due()) await air();
        const cx = NX(sx),
          b = nb[cx];
        N.rect(cx, b - 1, 2, 1, 0x2a3440);
        N.set(cx + 1, b - 2, 0x4a5a64);
      } // Muscheln
      GR = [0x0c2a24, 0x13382d, 0x1c4c36, 0x286242];
      populate(Np, nb, 1300, 0.85, false);
    }
    // ===== Neu links: das Gerippe, der Garten, die Tür, die Hand; auf der Ebene dahinter ein versunkenes Dorf =====
    {
      const BN = [0x2e4246, 0x54706e, 0x8aa89c],
        x0 = LX(-196),
        g0 = gy[LX(-150)] + 2,
        spine = (u) => g0 - 14 - Math.sin(Math.PI * clamp(u * 0.92 + 0.06, 0, 1)) * 22;
      for (let n = 0; n < 12; n++) {
        if (due()) await air();
        const u = 0.2 + n * 0.062,
          bx0 = x0 + u * 112,
          y0 = spine(u),
          len = (n === 7 ? 0.4 : n === 10 ? 0.55 : 1) * (g0 + 3 - y0);
        for (let k = 0; k < len; k++) {
          const v = k / (g0 + 3 - y0),
            xx = bx0 - Math.sin(v * Math.PI * 0.85) * 7 + v * 3;
          G.set(xx, y0 + k, BN[1]);
          G.set(xx + 1, y0 + k, v < 0.45 ? BN[2] : BN[0]);
          if (k % 7 === 5 && hash(n, k) < 0.6)
            for (let h = 0; h < 5; h++) P.set(xx, y0 + k + h, GR[1 + (h % 2)]);
        }
      } // Rippen
      for (let k = 0; k < 112; k++) {
        if (due()) await air();
        const u = k / 112;
        if (u < 0.17) continue;
        const y = u > 0.9 ? g0 - 14 + (u - 0.9) * 90 : spine(u);
        G.rect(x0 + k, y, 1, u > 0.8 ? 2 : 3, k % 4 === 0 ? BN[0] : BN[1]);
        G.set(x0 + k, y - 1, k % 4 === 2 ? BN[2] : BN[1]);
        if (k % 4 === 2 && u < 0.8) G.set(x0 + k, y - 2, BN[2]);
      }
      for (let i = -2; i < 27; i++) {
        if (due()) await air();
        const u = (i + 2) / 29,
          tp = g0 - 13 - Math.sin(Math.pow(u, 1.5) * Math.PI) * 9 + (1 - u) * 5,
          bt2 = g0 - 5 + (1 - u) * 3;
        for (let y = Math.round(tp); y < bt2; y++)
          G.set(x0 - 4 + i, y, y < tp + 1.2 ? BN[2] : y > bt2 - 2 ? BN[0] : BN[1]);
        if (i < 19) G.rect(x0 - 3 + i, g0 - 1 + Math.round((1 - u) * 2), 1, 2, BN[1]);
      } // Schädel und Unterkiefer
      G.disc(x0 + 13, g0 - 11, 2.6, 0x050b10);
      G.set(x0 + 13, g0 - 11, GLOW);
      uGl.push([x0 + 13, g0 - 11, 9, 0.1]);
    }
    {
      const cap = (sx, h, w, k) => {
        const cx = LX(sx),
          b = gy[cx] + 1,
          le = (hash(k, 571) - 0.5) * 6;
        for (let j = 0; j < h; j++) {
          const xx = cx + le * (j / h) ** 2;
          G.rect(xx, b - j, w > 7 ? 2 : 1, 1, j % 4 === 3 ? 0x5a7a74 : 0x86a89c);
        }
        const tx = Math.round(cx + le),
          ty = b - h;
        for (let j = 0; j < Math.ceil(w / 2.2); j++) {
          const half = Math.round((w / 2) * Math.sqrt(1 - (1 - (j + 0.6) / (w / 2.2)) ** 2));
          for (let i = -half; i <= half; i++)
            G.set(
              tx + i,
              ty - Math.ceil(w / 2.2) + j + 1,
              j === 0
                ? 0x9ae8d0
                : i > half * 0.4
                  ? 0x5ab8a0
                  : i < -half * 0.4
                    ? 0x1c4a4c
                    : 0x2f7a74,
            );
        }
        for (let i = -Math.round(w / 2) + 1; i < w / 2; i += 2) G.set(tx + i, ty + 1, 0xc8f8d8);
        if (w > 7) {
          G.set(tx - 2, ty - 2, 0xc8f8d8);
          G.set(tx + 2, ty - 1, 0xc8f8d8);
        }
        uGl.push([tx, ty + 1, w * 1.3, 0.09]);
      };
      [
        [-588, 11, 8],
        [-578, 21, 13],
        [-569, 8, 6],
        [-558, 15, 10],
        [-549, 6, 5],
        [-536, 25, 15],
        [-524, 10, 7],
        [-515, 17, 11],
        [-503, 7, 5],
        [-494, 13, 9],
        [-240, 9, 7],
        [-233, 5, 5],
        [-838, 9, 7],
        [-829, 19, 12],
        [-818, 12, 8],
        [-972, 8, 6],
        [-964, 16, 10],
      ].forEach(([sx, h, w], k) => cap(sx, h, w, k));
    } // Garten aus leuchtenden Pilzen
    {
      const x = LX(-452),
        b = gy[x] + 2;
      G.rect(x - 8, b - 27, 17, 27, 0x1e2a34);
      G.rect(x - 8, b - 27, 17, 1, 0x4a6470);
      G.rect(x + 8, b - 27, 1, 27, 0x3a525e);
      G.rect(x - 6, b - 25, 13, 25, 0xaef4c4);
      G.rect(x - 6, b - 25, 9, 25, 0x2c1e22);
      for (const j of [3, 13]) {
        if (due()) await air();
        G.rect(x - 4, b - 25 + j, 5, 8, 0x3e2c2c);
        G.rect(x - 4, b - 25 + j, 5, 1, 0x181014);
      }
      G.set(x + 1, b - 12, 0xc8b060);
      for (let i = 0; i < 26; i++) {
        if (due()) await air();
        for (let k = 0; k < 2; k++)
          if (hash(i, k + 575) < 0.85 - i * 0.03)
            G.set(x + 6 + i, gy[x + 6 + i] + k, i < 12 ? 0x4f9a76 : 0x2a5a4c);
      }
      uGl.push([x + 5, b - 12, 17, 0.12]);
    } // eine Tür ohne Haus, einen Spalt offen
    {
      const cx = LX(-642),
        b = gy[cx] + 4,
        S2 = [0x0e1820, 0x1c2c36, 0x2a3e4a, 0x4a6672];
      const fin = (x, y, len, w, a0, bend) => {
        let a = a0;
        for (let k = 0; k < len; k++) {
          x += Math.cos(a);
          y += Math.sin(a);
          a += bend;
          for (let i = 0; i < w; i++)
            G.set(
              x + i - w / 2,
              y,
              i >= w - 1 ? S2[3] : i === 0 ? S2[0] : k % 9 === 8 ? S2[0] : S2[2],
            );
        }
      };
      for (let j = 0; j < 15; j++) {
        if (due()) await air();
        const w = 17 - Math.abs(j - 5) * 0.5;
        for (let i = 0; i < w; i++)
          G.set(
            cx - w / 2 + i,
            b - 1 - j,
            i > w - 3 ? S2[3] : i < 3 ? S2[0] : hash(cx + i, j + 577) < 0.2 ? S2[1] : S2[2],
          );
      }
      fin(cx - 7, b - 14, 19, 4, -1.85, 0.03);
      fin(cx - 2, b - 15, 24, 4, -1.65, 0.012);
      fin(cx + 3, b - 15, 22, 4, -1.5, -0.008);
      fin(cx + 7, b - 13, 16, 3, -1.25, -0.03);
      fin(cx + 8, b - 5, 14, 4, -0.7, -0.07);
      G.disc(cx, b - 22, 3.4, 0x7fd8a4);
      G.disc(cx + 1, b - 23, 1.5, 0xe6ffee);
      uGl.push([cx, b - 22, 19, 0.13]);
      for (const [mx, my] of [
        [-7, -14],
        [-6, -15],
        [2, -15],
        [8, -6],
        [-3, -30],
        [4, -34],
      ]) {
        if (due()) await air();
        P.rect(cx + mx, b + my, 2, 1, GR[2]);
      }
    } // eine Hand aus Stein hält ein Licht
    {
      const c0 = LX(-900),
        S2 = [0x0c161e, 0x1a2a34, 0x283c48, 0x4a6672]; // Steinkreis: in der Mitte ist der Grund aufgerissen, es leuchtet herauf
      for (let i = -24; i <= 24; i++) {
        if (due()) await air();
        const y = gy[c0 + i],
          w = Math.max(0, 5 - Math.abs(i) * 0.2 + (noise(i / 3, 621) - 0.5) * 3);
        for (let k = 0; k < w + 5; k++)
          G.set(c0 + i, y + k, k < w * 0.4 ? 0xc8f8d0 : k < w ? 0x7fd8a4 : 0x1f554e);
      }
      uGl.push([c0, gy[c0], 26, 0.13]);
      [
        [-37, 21, 7, 0.1],
        [-25, 29, 8, 0.03],
        [-13, 17, 6, -0.05],
        [13, 24, 7, 0.04],
        [26, 31, 9, -0.05],
        [38, 18, 7, -0.16],
      ].forEach(([dx, h, w, le], n) => {
        const b = gy[c0 + dx] + 3;
        for (let j = 0; j < h; j++) {
          const t = j / h,
            ww = w * (1 - 0.4 * t * t) + (noise(j / 4, 622 + n) - 0.5) * 2;
          for (let i = 0; i < ww; i++) {
            const lit = dx < 0 ? i > ww - 2.2 : i < 1.4;
            G.set(
              c0 + dx - ww / 2 + i + j * le,
              b - j,
              lit
                ? t < 0.55
                  ? 0x4f9a76
                  : S2[3]
                : i < 1 || i > ww - 1.5
                  ? S2[0]
                  : hash(i, j + n) < 0.2
                    ? S2[1]
                    : S2[2],
            );
          }
        }
        if (n % 2)
          for (let k = 0; k < 9; k++)
            P.set(c0 + dx + (k % 2) + h * le, b - h - 1 + k, GR[1 + (k % 2)]);
      });
    }
    {
      const c0 = LX(-1052),
        W3 = [0x120c12, 0x2a1e24, 0x44323a, 0x6e5650],
        b = gy[c0] + 6,
        tilt = (i) => i * 0.13; // ein ganzes Schiff liegt auf der Seite, vorn aufgerissen
      for (let i = -52; i <= 52; i++) {
        if (due()) await air();
        const u = i / 52,
          up2 = 15 + 13 * Math.pow(Math.abs(u), 2.2) + (u < -0.75 ? 5 : 0),
          dn = -7 * Math.pow(Math.abs(u), 3),
          hole = i > 14 && i < 36;
        for (let d = Math.round(-dn * 1.2); d < up2; d++) {
          const y = b - d + tilt(i),
            pl = Math.floor(d / 4);
          if (hole && d > 4 && d < 15 - Math.abs(i - 25) * 0.6 + noise(i / 2, 631) * 5) {
            if ((i - 14) % 6 === 0) G.set(c0 + i, y, W3[2]);
            else G.set(c0 + i, y, 0x050a0e);
            continue;
          }
          G.set(
            c0 + i,
            y,
            d > up2 - 1.5
              ? W3[3]
              : d % 4 === 0
                ? W3[0]
                : hash((i + pl * 7) >> 3, pl) < 0.3
                  ? W3[1]
                  : W3[2],
          );
        }
      }
      for (const [dx, h, le] of [
        [-14, 52, 0.22],
        [20, 33, 0.3],
      ]) {
        if (due()) await air();
        for (let k = 0; k < h; k++)
          G.rect(
            c0 + dx + k * le,
            b - 14 - k + tilt(dx),
            k < h * 0.6 ? 3 : 2,
            1,
            k % 9 === 0 ? W3[0] : W3[2],
          );
        for (const f3 of dx < 0 ? [0.55, 0.82] : [0.7]) {
          const my = b - 14 - h * f3 + tilt(dx),
            mx = c0 + dx + h * f3 * le,
            hw = 15 - f3 * 7;
          G.line(mx - hw, my + 3, mx + hw, my - 2, W3[2], 2);
          for (let i = -hw + 2; i < hw - 1; i++)
            for (let k = 0, n = 4 + noise(i / 3, 633 + f3 * 10) * 14; k < n; k++)
              if (hash(i, k) > 0.1)
                G.set(
                  mx + i,
                  my + 3 - (i + hw) * 0.18 + k,
                  k > n - 2 ? 0x3e585c : i % 5 === 0 ? 0x1a2a30 : 0x263a40,
                );
        }
      } // Masten mit Rahen, daran Reste von Segeln
      G.rect(c0 - 47, b - 34, 3, 4, GLOW);
      G.set(c0 - 46, b - 33, 0xe6ffee);
      G.rect(c0 - 47, b - 35, 3, 1, W3[0]);
      G.rect(c0 - 47, b - 30, 3, 1, W3[0]);
      G.rect(c0 - 46, b - 29, 1, 5, W3[2]);
      uGl.push([c0 - 46, b - 32, 16, 0.14]);
      uGl.push([c0 + 25, b - 6, 12, 0.07]);
      G.set(c0 + 23, b - 5, GLOW);
      G.set(c0 + 27, b - 5, GLOW);
      for (let i = -48; i < 50; i += 3) {
        if (due()) await air();
        if (hash(i, 634) < 0.6) {
          const y = b - (15 + 13 * Math.pow(Math.abs(i / 52), 2.2)) + tilt(i);
          for (let k = 0; k < 4 + hash(i, 635) * 9; k++)
            P.set(c0 + i + Math.sin(k * 0.6 + i), y + 1 + k, GR[1 + (k % 2)]);
        }
      }
    }
    {
      const N = UW.near,
        nb = boat.nb,
        W2 = [0x0e181e, 0x1a2a30, 0x263a40, 0x3e585c];
      [
        [-640, 24, 15, 0.08, 1],
        [-604, 19, 12, -0.12, 0],
        [-572, 28, 17, 0.05, 1],
        [-392, 22, 13, -0.1, 1],
        [-812, 17, 34, 0.05, 1],
        [-858, 19, 12, -0.13, 0],
        [-938, 27, 16, 0.09, 1],
      ].forEach(([sx, w, h, le, lit], n) => {
        const cx = Math.round(N.at(sx)),
          b = nb[cx] + 4;
        for (let j = 0; j < h; j++)
          for (let i = 0; i < w; i++)
            N.set(
              cx - w / 2 + i + j * le,
              b - j,
              i >= w - 1 ? W2[3] : i < 2 ? W2[0] : j % 4 === 0 || i % 7 === 3 ? W2[1] : W2[2],
            );
        for (let j = 0; j < h * 0.75; j++) {
          const half = (w / 2 + 2) * (1 - j / (h * 0.75));
          for (let i = -half; i <= half; i++)
            if (!(n === 1 && i > 1 && i < 6 && j < 6))
              N.set(
                cx + i + (h + j) * le,
                b - h - j,
                i > half - 1.5 ? W2[3] : j % 3 === 0 ? W2[0] : W2[1],
              );
        } // Dach, eins mit Loch
        for (const dx of [-w * 0.28, w * 0.18]) {
          const wx = Math.round(cx + dx + h * 0.5 * le),
            wy = Math.round(b - h * 0.68),
            on = lit && dx > 0;
          N.rect(wx, wy, 4, 4, on ? GLOW : 0x060c10);
          N.rect(wx + 1, wy, 1, 4, 0x14242a);
          if (on) uGl.push([wx + 2, wy + 2, 9, 0.1, 'near']);
        }
        for (let i = -w / 2; i < w / 2; i += 2)
          if (hash(cx + i, 581) < 0.5)
            for (let k = 0; k < 3 + hash(cx + i, 582) * 6; k++)
              UW.nplants.set(cx + i + Math.sin(k * 0.6 + i), b - h - k + 1, GR[1]);
      });
    }
    // --- Ebene dahinter (Faktor 0,7): eigener Rücken, eigene Pflanzen, eine Stufe blasser ---
    {
      const M2 = (UW.mid2 = new Layer(0.7)),
        g2 = [];
      for (let lx = -M2.l; lx < M2.e; lx++) {
        if (due()) await air();
        g2[lx] = Math.round(
          clamp(
            52 +
              (noise(lx / 43, 270) - 0.5) * 30 +
              (noise(lx / 13, 271) - 0.5) * 9 +
              (noise(lx / 5, 272) - 0.5) * 2,
            24,
            80,
          ),
        );
        for (let y = g2[lx]; y < UH; y++)
          M2.set(
            lx,
            y,
            y === g2[lx] ? 0x143038 : noise2(lx / 15, y / 5, 273) > 0.6 ? 0x0c2028 : 0x0a1a22,
          );
      }
      GR = [0x0c2628, 0x10302e, 0x163a34, 0x1c443a];
      RED = [0x2a2a30, 0x302c32];
      populate(M2, g2, 500, 0.8, false);
      for (const [c0, w, h] of [
        [90, 16, 9],
        [300, 22, 13],
        [470, 12, 7],
      ]) {
        if (due()) await air();
        for (let j = 0; j < h; j++) {
          const half = (w / 2) * Math.sqrt(1 - (1 - (j + 0.5) / h) ** 2);
          for (let i = -Math.round(half); i <= half; i++)
            M2.set(c0 + i, g2[c0] + 2 - h + j, i > half * 0.4 ? 0x162c36 : 0x0c1c24);
        }
      }
    }
    // --- fern (0,45) und ganz fern (0,25): nur noch Schatten ---
    const F = (UW.far = new Layer(0.45));
    for (let lx = -F.l; lx < F.e; lx++) {
      if (due()) await air();
      const tp = Math.round(
        40 +
          (noise(lx / 31, 240) - 0.5) * 34 +
          (noise(lx / 9, 241) - 0.5) * 8 -
          18 * Math.exp(-(((lx - 210) / 26) ** 2)),
      );
      for (let y = tp; y < UH; y++)
        F.set(lx, y, y === tp ? 0x12323a : noise2(lx / 17, y / 6, 242) > 0.6 ? 0x0c242c : 0x0a2028);
      if (noise(lx / 13, 243) > 0.45 && hash(lx, 244) < 0.45) {
        const hh = 4 + hash(lx, 245) ** 2 * 30;
        for (let k = 0; k < hh; k++) F.set(lx + Math.sin(k * 0.2 + lx) * 1.5, tp - k, 0x0e2a30);
      }
    }
    const F2 = (UW.far2 = new Layer(0.25));
    for (let lx = -F2.l; lx < F2.e; lx++) {
      if (due()) await air();
      const tp = Math.round(
        30 + (noise(lx / 47, 280) - 0.5) * 30 + (noise(lx / 12, 281) - 0.5) * 6,
      );
      for (let y = tp; y < UH; y++) F2.set(lx, y, y === tp ? 0x0e2a32 : 0x0a222a);
      if (noise(lx / 21, 282) > 0.55 && hash(lx, 283) < 0.3) {
        const hh = 6 + hash(lx, 284) * 22;
        for (let k = 0; k < hh; k++) F2.set(lx + Math.sin(k * 0.15 + lx) * 2, tp - k, 0x0c262e);
      }
    }
    // --- vorn (1,7): wenige fast schwarze Felsen und Halme am unteren Rand ---
    const V = (UW.fore = new Layer(2.1));
    for (const [c0, wd] of [
      [60, 34],
      [420, 46],
      [760, 30],
      [-170, 40],
      [-480, 34],
      [-800, 50],
      [-1080, 36],
      [-1370, 44],
      [-1690, 52],
      [-1930, 30],
    ]) {
      if (due()) await air();
      for (let i = -wd; i <= wd; i++) {
        const tp = Math.round(
          UH -
            2 -
            9 * Math.sqrt(Math.max(0, 1 - (i / wd) ** 2)) * (0.6 + noise((c0 + i) / 14, 250) * 0.6),
        );
        for (let y = tp; y < UH; y++) V.set(c0 + i, y, y === tp ? 0x08161c : 0x03090d);
      }
      for (let k = 0; k < 4; k++) {
        const bx0 = c0 + (hash(k, c0) - 0.5) * wd * 1.6,
          hh = 12 + hash(k, c0 + 1) * 26;
        for (let j = 0; j < hh; j++)
          V.rect(bx0 + Math.sin(j * 0.08 + k) * 4, UH - 6 - j, j < hh * 0.6 ? 2 : 1, 1, 0x040d12);
      }
    }
  }
  const uBack = await (async () => {
    if (due()) await air();
    const c = document.createElement('canvas');
    c.width = W;
    c.height = UH + 8;
    const cg = c.getContext('2d'),
      st = [
        [0, 0x0c2a32],
        [0.35, 0x081e28],
        [0.7, 0x06141e],
        [1, 0x040b13],
      ];
    for (let y = 0; y < UH + 8; y++) {
      if (due()) await air();
      for (let xx = 0; xx < W; xx++) {
        let t = clamp(y / UH + (hash(xx >> 1, y) - 0.5) * 0.07, 0, 1);
        t = Math.round(t * 9) / 9;
        let k = 0;
        while (k < st.length - 2 && t > st[k + 1][0]) k++;
        cg.fillStyle = css(mix(st[k][1], st[k + 1][1], (t - st[k][0]) / (st[k + 1][0] - st[k][0])));
        cg.fillRect(xx, y, 1, 1);
      }
    }
    return c;
  })();
  for (const k in A) {
    await inSlices(A[k].bake());
  }
  for (const k in B) {
    await inSlices(B[k].bake());
  }
  for (const k in UW) {
    await inSlices(UW[k].bake());
  }

  // ---------- Nebel ----------
  // Zwei nahtlose Rauschbilder: große Ballen und feine Fetzen. Eine Bank liest beide mit verschiedener Drift, dadurch quillt sie in sich, statt nur zu rutschen
  async function fogTex(seed, oct) {
    const d = new Float32Array(1024 * 128);
    let lo = 9,
      hi = -9;
    for (const [cx, cy, am, s2] of oct) {
      const nx = 1024 / cx,
        ny = 128 / cy,
        sm = (v) => v * v * (3 - 2 * v),
        grid = new Float64Array(nx * ny); // die Werte an den Ecken, einmal gewürfelt
      for (let b = 0; b < ny; b++)
        for (let a = 0; a < nx; a++) grid[b * nx + a] = hash(a, b + seed * 97 + cx * 13);
      for (let y = 0; y < 128; y++) {
        if (due()) await air();
        const j = Math.floor(y / cy),
          v = sm(y / cy - j),
          r0 = (j % ny) * nx,
          r1 = ((j + 1) % ny) * nx;
        for (let x = 0; x < 1024; x++) {
          const xs = x + y * s2,
            i = Math.floor(xs / cx),
            u = sm(xs / cx - i),
            c0 = ((i % nx) + nx) % nx,
            c1 = (c0 + 1) % nx;
          d[y * 1024 + x] +=
            am *
            ((grid[r0 + c0] * (1 - u) + grid[r0 + c1] * u) * (1 - v) +
              (grid[r1 + c0] * (1 - u) + grid[r1 + c1] * u) * v);
        }
      }
    }
    for (const v of d) {
      lo = Math.min(lo, v);
      hi = Math.max(hi, v);
    }
    for (let i = 0; i < d.length; i++) d[i] = (d[i] - lo) / (hi - lo);
    return d;
  }
  if (due()) await air();
  const FT1 = await fogTex(3, [
      [64, 16, 1, 0],
      [32, 8, 0.55, 0],
      [16, 8, 0.25, 0],
    ]),
    FT2 = await fogTex(8, [
      [64, 8, 0.7, 0],
      [32, 4, 0.7, 0],
      [16, 4, 0.5, 0],
      [8, 2, 0.25, 0],
    ]);
  if (due()) await air();
  const FHM = 170,
    BANKS = 8, // so viele Nebelbänke hat ein Bild
    fogBuf = document.createElement('canvas');
  fogBuf.width = W / 2 + 1;
  fogBuf.height = FHM;
  const fbc = fogBuf.getContext('2d'),
    fbi = fbc.createImageData(W / 2 + 1, FHM),
    fb32 = new Uint32Array(fbi.data.buffer);
  // Den Nebel rechnet die Grafikkarte, je Punkt dasselbe wie die Schleife in `mist`. Ohne Grafikkarte bleibt es bei der Schleife.
  // Alle Bänke eines Bildes entstehen in einem Zug untereinander auf einer Fläche: Jede Übergabe an die 2D-Zeichenfläche kostet.
  // `nebel=cpu` und `nebel=gpu` legen sich fest, für Vergleiche
  const fogGl = (() => {
    if (q.get('nebel') === 'cpu') return null;
    const c = document.createElement('canvas');
    c.width = W / 2 + 1;
    c.height = FHM * BANKS;
    const gl = c.getContext('webgl2', {
      antialias: false,
      depth: false,
      failIfMajorPerformanceCaveat: q.get('nebel') !== 'gpu',
    });
    if (!gl) return null;
    const vertex = `#version 300 es
      void main() {
        gl_Position = vec4(float(gl_VertexID % 2) * 4.0 - 1.0, float(gl_VertexID / 2) * 4.0 - 1.0, 0.0, 1.0);
      }`;
    const fragment = `#version 300 es
      precision highp float;
      precision highp int;
      precision highp sampler2D;
      uniform sampler2D big, fine, columns; // columns: Dichte, Höhe nach oben, nach unten, Grundlinie
      uniform int bank; // die wievielte von oben
      uniform ivec4 place; // erste Zeile, erste Spalte der Ebene, Samen, Spaltenversatz im Fenster
      uniform ivec3 drift;
      uniform float time, thick, amp, lampY, lampR, lampEat, lampWarm;
      uniform vec4 lamps; // je Laterne Stelle und Stärke
      uniform vec3 shade, base, light;
      out vec4 result;

      float hash(int x, int y) {
        int h = x * 374761393 + y * 668265263;
        h = (h ^ int(uint(h) >> 13)) * 1274126177;
        return float(uint(h ^ int(uint(h) >> 16))) / 4294967296.0;
      }
      vec3 whole(vec3 c) { return floor(c * 255.0 + 0.5) / 255.0; }

      void main() {
        int i = int(gl_FragCoord.x), y = place.x + ${FHM * BANKS - 1} - bank * ${FHM} - int(gl_FragCoord.y);
        int c = i * 2 - place.w, lw = c + place.y;
        vec4 col = texelFetch(columns, ivec2(i, bank), 0);
        result = vec4(0.0);
        if (col.x < 0.03) return;
        float d = col.x, h = col.w - float(y), u = h > 0.0 ? h / col.y : -h / col.z;
        if (u >= 1.0) return;
        float prof = 1.0 - u * u, seed = float(place.z);
        int xw = lw + int(floor(sin(float(y) * 0.13 + time * 0.35 + seed) * 2.5 + 0.5));
        int ty = (h < 0.0 ? y * 2 : y) + place.z * 11;
        float n1 = texelFetch(big, ivec2((xw + drift.x) & 1023, (ty + drift.z) & 127), 0).r;
        float n = n1 * 0.62 + texelFetch(fine, ivec2((xw + drift.y) & 1023, ty & 127), 0).r * 0.38;
        float q = n * 1.15 + prof * 0.62 - (1.0 - d) * 0.86 - 0.5 + 0.2 * thick;
        if (prof < 0.3) q *= prof / 0.3;
        float warm = 0.0;
        for (int l = 0; l < 2; l++) {
          vec2 lamp = l == 0 ? lamps.xy : lamps.zw;
          if (lamp.y <= 0.0) continue;
          float e = length(vec2((float(c) - lamp.x) / 1.3, float(y) - lampY)) / lampR;
          if (e >= 1.7) continue;
          q -= min(1.0, max(0.0, 1.0 - e + (n - 0.5) * 0.9) * 1.5) * lampEat * lamp.y;
          warm += lamp.y * max(0.0, 1.0 - e / 1.7) * lampWarm;
        }
        if (q <= 0.02) return;
        int lv = min(6, int(floor(q * 9.0 + hash(lw >> 1, y) * 0.8)));
        if (lv <= 0) return;
        float g3 = n1 - texelFetch(big, ivec2((xw + drift.x + 5) & 1023, (ty + drift.z - 4) & 127), 0).r;
        vec3 tone = g3 > 0.045 ? light : g3 < -0.06 ? shade : base;
        if (warm > 0.08)
          tone = whole(mix(tone, vec3(234.0, 184.0, 120.0) / 255.0, floor(warm * 9.0 + hash((lw >> 1) + 5, y)) / 9.0));
        float a = float[7](0.0, 0.13, 0.27, 0.41, 0.54, 0.65, 0.74)[lv] * amp * (h < 0.0 ? 0.8 : 1.0);
        a = floor(a * 255.0 + 0.5) / 255.0;
        result = vec4(tone * a, a);
      }`;
    const prog = gl.createProgram();
    for (const [type, text] of [
      [gl.VERTEX_SHADER, vertex],
      [gl.FRAGMENT_SHADER, fragment],
    ]) {
      const part = gl.createShader(type);
      gl.shaderSource(part, text);
      gl.compileShader(part);
      gl.attachShader(prog, part);
    }
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
    gl.useProgram(prog);
    const at = {};
    for (let i = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS) - 1; i >= 0; i--) {
      const { name } = gl.getActiveUniform(prog, i);
      at[name] = gl.getUniformLocation(prog, name);
    }
    const texture = (unit, name, w, h, inner, format, data) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER])
        gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
      gl.texImage2D(gl.TEXTURE_2D, 0, inner, w, h, 0, format, gl.FLOAT, data);
      gl.uniform1i(at[name], unit);
    };
    const columns = new Float32Array((W / 2 + 1) * 4 * BANKS);
    texture(0, 'big', 1024, 128, gl.R32F, gl.RED, FT1);
    texture(1, 'fine', 1024, 128, gl.R32F, gl.RED, FT2);
    texture(2, 'columns', W / 2 + 1, BANKS, gl.RGBA32F, gl.RGBA, columns); // bleibt angewählt
    return { c, gl, at, columns };
  })();

  // ---------- Bild je Frame ----------
  const cv = canvas,
    g = cv.getContext('2d');
  g.imageSmoothingEnabled = false;
  const mk = () => {
    const c = document.createElement('canvas');
    c.width = W;
    c.height = WL + 1;
    return c;
  };
  const upA = mk(),
    upB = mk(),
    // im normalen Speicher: Sie werden jedes Bild neu gemalt und gelesen, der Umweg über die Grafikkarte dauert länger
    ga = upA.getContext('2d', { willReadFrequently: true }),
    gb = upB.getContext('2d', { willReadFrequently: true });

  // nur die Zeichenfläche, für Standbilder
  let dv = q.has('d') ? +q.get('d') : 0,
    dvT = dv; // 0 = über Wasser, 1 = abgetaucht
  const VF = { sky: 0, mount: 0.05, far: 0.19, mid: 0.4, shore: 0.7 },
    DUP = 52,
    UK = { far2: 18, far: 32, mid2: 46, base: 60, near: 72, ground: 86, fore: 140 }; // senkrechte Faktoren oben (Linie = 1), Weg der oberen Ebenen, Rückstand der unteren Ebenen
  let face = q.get('face') === '-1' ? -1 : 1,
    turnK = q.has('turn') ? +q.get('turn') : face > 0 ? 1 : 0,
    pitch = q.has('pitch') ? +q.get('pitch') : 0; // Blickrichtung des Boots, Eintauchen des Hecks
  let x = q.has('x') ? +q.get('x') : 82,
    dir = 0,
    paused = q.has('still'),
    T = q.has('t') ? +q.get('t') : 0,
    showMarks = q.has('marks');
  let mad = q.has('mad') ? +q.get('mad') : 0; // die versteckte Seele des Boots: 0 = ruhig, 1 = Geisterschiff
  const fogO = q.has('fog') ? +q.get('fog') : null,
    fogCv = null;
  // ---------- Wartezeit: Zustand und Anzeige ----------
  const TASKS = 6,
    lampRank = [];
  let want = null;
  function shuffleLamps(seed) {
    let o;
    do {
      o = [...Array(TASKS).keys()].sort((a, b) => hash(a, seed) - hash(b, seed));
      seed++;
    } while (o.slice(1).filter((v, i) => Math.abs(v - o[i]) === 1).length > 1 || o[0] === 0);
    o.forEach((v, i) => {
      lampRank[v] = i;
    });
  } // lampRank[Laterne] = als wievielte sie angeht; Nachbarn höchstens einmal nacheinander
  shuffleLamps(q.has('lamps') ? +q.get('lamps') : Math.floor(Math.random() * 1e6));
  const num = (k, d) => (q.has(k) ? +q.get(k) : d);
  let app = q.get('app') || 'work',
    prog = num('p', 2),
    clock = num('clock', 90),
    used = num('used', 35),
    glass = q.has('glass'),
    askT = num('at', 0.3),
    flash = num('flash', 9);
  const isDay = () => clock >= 300,
    light = () => isDay() !== glass,
    busy = () => app === 'work' && used < 100 && !isDay(); // light: im Bild ist es hell
  const PILE = [];
  for (let r = 0; r < 3; r++) for (let j = 0; j < (r < 2 ? 7 : 6); j++) PILE.push([r, j]); // drei Lagen: 7, 7, 6 Scheite
  let order = [],
    woodN = Math.ceil(20 * (1 - used / 100)); // order: in dieser Folge wird gestapelt, rückwärts wird verheizt
  function restack(seed) {
    const left = new Set(PILE.keys()),
      out = [],
      at = (r, j) => PILE.findIndex((p) => p[0] === r && p[1] === j);
    while (left.size) {
      let best = -1,
        bw = -1;
      for (const i of left) {
        const [r, j] = PILE[i];
        if (left.has(at(r + 1, j)) || left.has(at(r + 1, j - 1))) continue;
        const w = hash(i, seed) + r * 0.13;
        if (w > bw) {
          bw = w;
          best = i;
        }
      }
      left.delete(best);
      out.push(best);
    }
    order = out.reverse();
  } // nur was frei obenauf liegt, darf weg, welches davon ist Zufall
  restack(q.has('pile') ? +q.get('pile') : 7);
  const moonGoal = () => 0.04 + (0.93 * clock) / 300,
    dawnGoal = () => (light() ? 1 : glass ? 0 : clamp((clock - 270) / 30, 0, 1) * 0.35); // in der letzten halben Stunde dämmert es
  let moonP = moonGoal(),
    dawn = dawnGoal();
  const skA = document.createElement('canvas'),
    skB = document.createElement('canvas');
  for (const c of [skA, skB]) {
    c.width = W;
    c.height = H;
  }
  const sa = skA.getContext('2d'),
    sb = skB.getContext('2d');
  // Das Morgenrot in voller Stärke. Einmal gemalt: Es sind über 9000 kleine Flächen
  let dawnCache = null;
  const dawnPic = () => {
    if (dawnCache) return dawnCache;
    dawnCache = document.createElement('canvas');
    dawnCache.width = W;
    dawnCache.height = WL + 1;
    const c = dawnCache.getContext('2d');
    for (let y = 0; y <= WL; y++)
      for (let i = 0; i < W; i += 8) {
        const v = clamp(Math.round((y / WL + (hash(i >> 3, y) - 0.5) * 0.05) * 11) / 11, 0, 1),
          col = v < 0.5 ? mix(0x4a5a96, 0xc07c90, v * 2) : mix(0xc07c90, 0xffcf92, v * 2 - 1);
        c.fillStyle = `rgba(${col >> 16},${(col >> 8) & 255},${col & 255},${(0.5 + 0.35 * v).toFixed(3)})`;
        c.fillRect(i, y, 8, 1);
      }
    return dawnCache;
  };
  // Geisterfarbe: Das Boot hat wenige Farben, jede wird je Stärke nur einmal umgerechnet
  let ghostK = -1;
  const ghostOf = new Map(),
    ghostPx = new Uint8ClampedArray(4),
    ghostWord = new Uint32Array(ghostPx.buffer);
  const ghostly = (c, x0, y0, w, h, conv) => {
    if (conv !== ghostK || ghostOf.size > 4096) {
      ghostOf.clear();
      ghostK = conv;
    }
    const im = c.getImageData(x0, y0, w, h),
      d = new Uint32Array(im.data.buffer);
    let was = 0,
      now = 0;
    for (let i = 0; i < d.length; i++) {
      const v = d[i];
      if (!v) continue;
      if (v !== was) {
        was = v;
        now = ghostOf.get(v);
        if (now === undefined) {
          ghostWord[0] = v;
          const [r, gg, b, al] = ghostPx;
          if (al) {
            const warm = r > 190 && gg > 130 && b < 150,
              l = Math.min(1, ((r * 0.3 + gg * 0.59 + b * 0.11) / 255) ** 0.85 * 1.05),
              tr = warm ? 156 : 6 + 96 * l,
              tg = warm ? 242 : 30 + 200 * l,
              tb = warm ? 176 : 34 + 136 * l;
            ghostPx[0] = r + (tr - r) * conv;
            ghostPx[1] = gg + (tg - gg) * conv;
            ghostPx[2] = b + (tb - b) * conv;
            ghostPx[3] = al * (1 - 0.18 * conv);
          }
          now = ghostWord[0];
          ghostOf.set(v, now);
        }
      }
      d[i] = now;
    }
    c.putImageData(im, x0, y0);
  };
  // Polarlicht: vier Bänder in 16 Stärken; gleiche Farben werden zusammen gemalt
  const AURORA = [
      [0, 0.12, '156,242,176', 0.5],
      [0.12, 0.4, '96,206,160', 0.32],
      [0.4, 0.7, '92,140,190', 0.2],
      [0.7, 1, '130,96,180', 0.12],
    ],
    auroraCols = Array.from({ length: 17 }, () => []);
  const disc2 = (c, cx, cy, r, col) => {
    c.fillStyle = col;
    for (let y = -Math.floor(r); y <= r; y++) {
      const w = Math.floor(Math.sqrt(r * r - y * y));
      c.fillRect(cx - w, cy + y, w * 2 + 1, 1);
    }
  };
  const ARC = [
      [-0.1, 116],
      [0, 106],
      [0.15, 84],
      [0.4, 76],
      [0.6, 66],
      [0.76, 54],
      [0.88, 62],
      [1, 92],
    ],
    moonY = (p) => {
      let i = 0;
      while (i < ARC.length - 2 && p > ARC[i + 1][0]) i++;
      const [a, ya] = ARC[i],
        [b, yb] = ARC[i + 1];
      return ya + (yb - ya) * smooth(clamp((p - a) / (b - a), 0, 1));
    }; // Bahn unter dem Laub hindurch, Untergang hinter den Bäumen der Hütte
  const greenK = () => (isDay() && glass ? 1 : 0),
    part = (a, b) => smooth(clamp((dawn - a) / (b - a), 0, 1)),
    moonAt = () =>
      greenK() > 0.5
        ? [250, 46]
        : [Math.round(20 + 310 * moonP), Math.round(moonY(moonP) + 44 * part(0.3, 0.6))],
    sunAt = () => [205, Math.round(134 - 50 * part(0.55, 1))]; // Mond und Sonne sind nie zugleich zu sehen
  const off = (L, xx) => -M - Math.round((L.f - PIVOT) * xx),
    offC = (L, xx) => off(L, xx) - L.l; // offC: für das gebackene Bild, das links beim Anbau beginnt
  const aurCv = document.createElement('canvas');
  aurCv.width = W;
  aurCv.height = H;
  const auc = aurCv.getContext('2d');
  const ORDER = ['sky', 'mount', 'far', 'mid', 'shore'],
    SKIP = { sky: 22 },
    KEY = { 0: 'sky', 1: 'shore' }; // der Himmel wird 22 Zeilen tiefer gespiegelt, damit die Monde ins Wasser passen
  // das Spiegelbild: die zweite Fassung der Ebenen, leicht abgedunkelt, je Frame Zeile für Zeile kopfüber gezeichnet
  const Bw = {};
  for (const k of ORDER) {
    const src = B[k].cv,
      c = document.createElement('canvas');
    c.width = src.width;
    c.height = H;
    const cg = c.getContext('2d');
    cg.drawImage(src, 0, 0);
    cg.globalCompositeOperation = 'source-atop';
    cg.fillStyle = 'rgba(8,14,34,0.2)';
    cg.fillRect(0, 0, c.width, H);
    Bw[k] = c;
  }
  const Aw = {};
  for (const k of ['sky', 'shore']) {
    const src = A[k].cv,
      c = document.createElement('canvas');
    c.width = src.width;
    c.height = H;
    const cg = c.getContext('2d');
    cg.drawImage(src, 0, 0);
    cg.globalCompositeOperation = 'source-atop';
    cg.fillStyle = 'rgba(8,14,34,0.2)';
    cg.fillRect(0, 0, c.width, H);
    Aw[k] = c;
  }
  const mixCv = document.createElement('canvas');
  mixCv.width = W;
  mixCv.height = H;
  const mixC = mixCv.getContext('2d'),
    dayRef = () => part(0.35, 0.85);
  const gateCv = document.createElement('canvas');
  gateCv.width = 26;
  gateCv.height = 40;
  const gateC = gateCv.getContext('2d');
  let gateT = -1;
  const HOOD = [5, 5, 5, 4, 4, 4, 4, 4, 3, 3, 3, 3, 3, 3, 3, 3, 4, 4, 4, 3, 1, 2, 2, 2, 2, 2, 1, 0]; // halbe Breite der Gestalt, vom Saum bis zur Kapuze
  function bakeGate() {
    const f = Math.floor(T * 8);
    if (f === gateT) return;
    gateT = f;
    const t = f / 8;
    gateC.clearRect(0, 0, 26, 40);
    const blink = hash(Math.floor(t * 2), 983) < 0.06,
      sway = Math.round(Math.sin(t * 0.5) * 0.7);
    for (const [i, h] of boat.gateIn) {
      if (h > 38) continue;
      const r = Math.hypot((i - 2.5) / 11, (h - 20) / 17),
        ang = Math.atan2((h - 22) / 1.5, i - 2.5),
        v =
          0.2 +
          0.17 * Math.sin(ang * 2 + r * 5.5 - t * 0.9) +
          0.13 * (noise(i / 4 + t * 0.2 + 40, 561) + noise(h / 5 - t * 0.25 + 90, 562)) +
          0.1 * Math.max(0, 1 - r) +
          0.36 *
            Math.max(
              0,
              1 -
                Math.max(
                  0,
                  Math.hypot(Math.max(0, Math.abs(i - 2 - sway) - 3), Math.max(0, h - 28)) - 0.5,
                ) /
                  5,
            ),
        a = Math.round(smooth((h - 1 + noise(i / 3 + t * 0.5, 563) * 5) / 20) * 8) / 8;
      let col =
          v > 0.72
            ? 0xa4ecc0
            : v > 0.6
              ? 0x6cc89a
              : v > 0.48
                ? 0x3a8a70
                : v > 0.36
                  ? 0x1f5a52
                  : 0x143c40,
        al = a;
      if (h > 26 && r > 0.95) al *= 0.8;
      const j = i - 2 - (h > 12 ? sway : 0),
        w = h >= 2 ? HOOD[h - 2] : undefined;
      if (w !== undefined && Math.abs(j) <= w) {
        al = Math.round(smooth((h - 1 + noise(i / 2 + t * 0.4, 566) * 4) / 11) * 8) / 8;
        const eye = h === 25 && Math.abs(j) === 1 && !blink;
        col = eye
          ? 0xe6ffee
          : j === w
            ? 0x3c8a72
            : j === -w
              ? 0x1f4648
              : h < 20 && j === 1
                ? 0x162a34
                : 0x0e1a24;
      }
      if (al > 0) {
        gateC.fillStyle = `rgba(${col >> 16},${(col >> 8) & 255},${col & 255},${al})`;
        gateC.fillRect(i + 10, 39 - h, 1, 1);
      }
    }
  }
  function drawGate(y0, mEnd, t) {
    const k = 1 - dayRef(),
      X = Math.round(boat.gate + off(A.shore, x));
    if (k <= 0 || X < -40 || X > W + 40) return;
    bakeGate();
    for (const [r, a] of [
      [34, 0.03],
      [25, 0.045],
      [17, 0.06],
    ]) {
      g.fillStyle = `rgba(127,216,164,${(a * k * (0.85 + 0.15 * Math.sin(T * 1.1))).toFixed(3)})`;
      for (let yy = -r; yy <= r; yy++) {
        const y = y0 + 22 + yy;
        if (y <= y0 || y >= mEnd) continue;
        const w = Math.round(Math.sqrt(r * r - yy * yy));
        g.fillRect(X + 3 - w, y, w * 2 + 1, 1);
      }
    }
    g.globalAlpha = 0.86 * k;
    for (let h = 1; h < 39 && y0 + h < mEnd; h++) {
      const xo = Math.round(Math.sin(h * 0.6 + t * 1.4) * Math.min(1.6, 0.2 + h / 30));
      g.drawImage(gateCv, 0, 39 - h, 26, 1, X - 10 + xo, y0 + h, 26, 1);
    }
    g.globalAlpha = 1;
    for (const [i, h] of boat.gateIn) {
      if (h > 15) continue;
      const a =
        0.34 * k * (1 - h / 16) ** 1.6 * (0.45 + noise(i / 2.6 + T * 0.35, 564 + (h >> 2)) * 0.9);
      if (a > 0.02) {
        g.fillStyle = `rgba(150,236,188,${a.toFixed(3)})`;
        g.fillRect(X + i, y0 - h, 1, 1);
      }
    } // oben steigt nur ein Hauch davon aus dem Wasser
    for (let n = 0; n < 5; n++) {
      const u = (T * 0.16 + n / 5) % 1,
        a = 0.8 * k * Math.sin(Math.PI * u);
      g.fillStyle = `rgba(190,250,212,${a.toFixed(2)})`;
      g.fillRect(
        Math.round(X - 5 + hash(n, 985) * 16 + Math.sin(T * 0.8 + n * 2) * 2),
        Math.round(y0 - 2 - u * 24),
        1,
        1,
      );
    }
  }
  let sprT = 0,
    sprX = null,
    sprV = 0;
  function drawSpray(bx, ywS) {
    const d = T - sprT;
    if (sprX === null || d < 0 || d > 0.5) sprV = 0;
    else if (d > 0) {
      const v = Math.abs(x - sprX) / d;
      sprV += ((v > 130 ? 0 : v) - sprV) * Math.min(1, d * 5);
    }
    sprT = T;
    sprX = x;
    const k = clamp((sprV - 7) / 45, 0, 1);
    if (k <= 0 || dv > 0.5) return;
    const bow = face > 0 ? bx + 43 : bx + 4,
      st = face > 0 ? bx + 1 : bx + 46,
      px = (X, Y, w, a) => {
        g.fillStyle = `rgba(226,244,240,${a.toFixed(2)})`;
        g.fillRect(Math.round(X), Math.round(Y), w, 1);
      };
    const n = Math.round(4 + 16 * k),
      f = Math.floor(T * 10);
    for (let i = 0; i < n; i++) {
      const c = T * (1.7 + hash(i, 991) * 0.8) + hash(i, 992),
        u = c % 1,
        z = hash(i, Math.floor(c) + 993),
        h = Math.sin(Math.PI * u) * (1 + 6 * k) * (0.35 + 0.65 * z),
        X = bow + face * (3 - u * (5 + 9 * k) * (0.5 + 0.5 * z)),
        a = (0.45 + 0.45 * k) * (1 - u * 0.6);
      px(X, ywS - h, 1, a);
      if (h > 1) px(X, ywS + h, 1, a * 0.3);
    } // Tropfen am Bug, fallen nach hinten
    const fl = 2 + Math.round(3 * k);
    for (let i = 0; i < fl; i++)
      if (hash(i, f + 994) < 0.75)
        px(bow + face * (2 - i), ywS - (k > 0.5 && i === 1 ? 1 : 0), 1, 0.45 + 0.4 * k);
    for (let i = 0; i < 12 * k; i++)
      if (hash(i, (f >> 1) + 998) < 0.55 - i * 0.03)
        px(bow - face * (3 + i * 2), ywS, 2, 0.4 * k + 0.1); // Schaum an der Wasserlinie
    const len = 6 + 26 * k;
    for (let i = 0; i < 4 + 8 * k; i++) {
      const c = T * 0.9 + hash(i, 995),
        u = c % 1;
      px(
        st - face * u * len - (face > 0 ? 2 : 0),
        ywS + 1 + Math.round(u * (1 + 2 * k) * hash(i, Math.floor(c) + 996)),
        1 + Math.round(2 * hash(i, 997)),
        (0.2 + 0.3 * k) * (1 - u),
      );
    }
  } // Kielwasser, läuft hinter dem Heck aus
  function mixRef(b, ob, a, oa, k) {
    mixC.globalCompositeOperation = 'source-over';
    mixC.clearRect(0, 0, W, H);
    mixC.globalAlpha = 1 - k;
    mixC.drawImage(b, -ob, 0, W, H, 0, 0, W, H);
    mixC.globalCompositeOperation = 'lighter';
    mixC.globalAlpha = k;
    mixC.drawImage(a, -oa, 0, W, H, 0, 0, W, H);
    mixC.globalAlpha = 1;
    return mixCv;
  }
  function drawBoat(c, bx, t, rod, face, pitch) {
    if (enc) pitch = Math.max(pitch, clamp(enc.dip * 0.3, 0, 2.4)); // er zieht das Heck hinunter
    // kleiner Kutter nach den Maßen des Testboots. face: 1 = Bug rechts, -1 = Bug links. pitch 0..1: in Fahrt taucht das Heck leicht ein
    const by =
        WL -
        7 +
        (pitch > 0.05 ? 0 : Math.floor(t * 0.6) % 2) +
        (enc ? Math.round(clamp(enc.dip * 0.55, -4, 9)) : 0),
      dip = (x) => Math.round(pitch * (2 - (2.6 * x) / 46)),
      PX = (x) => (face > 0 ? bx + x : bx + 46 - x);
    paintBoat(c, bootNow(), bx, by, t, face, pitch, angler);
    if (pitch > 0.3) {
      c.fillStyle = 'rgba(200,230,230,0.5)';
      for (let i = 0; i < 4; i++)
        if (hash(i, Math.floor(t * 6)) < 0.7)
          c.fillRect(PX(-2 - i * 3) - (face > 0 ? 2 : 0), WL - (i % 2), 2, 1);
    } // etwas Kielwasser am Heck
    const hx = PX(5),
      hyy = by + dip(0) - 7,
      RL = 27,
      rp = (k) => [
        hx - face * (Math.cos(rod.th) * RL * k + rod.bend * 0.6 * k * k),
        hyy - Math.sin(rod.th) * RL * k + rod.bend * k * k,
      ]; // die Angel: Winkel und Biegung kommen aus der Phase
    c.fillStyle = '#12101e';
    for (let k = 0; k <= 27; k++) {
      const p = rp(k / 27);
      c.fillRect(Math.round(p[0]), Math.round(p[1]), 1, 1);
    }
    const tp = rp(1),
      tipx = Math.round(tp[0]),
      tipy = Math.round(tp[1]),
      restX = Math.round(hx - face * (Math.cos(0.58) * RL + 15));
    let fx = null,
      len = 0;
    const seg = (x0, y0, x1, y1, sag) => {
      const n = Math.max(2, Math.round(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
      c.fillStyle = 'rgba(220,230,255,0.5)';
      for (let i = 0; i <= n; i++) {
        const u = i / n;
        c.fillRect(
          Math.round(x0 + (x1 - x0) * u),
          Math.round(y0 + (y1 - y0) * u + Math.sin(Math.PI * u) * sag),
          1,
          1,
        );
      }
    };
    const bobber = (x, y) => {
      c.fillStyle = '#d8482e';
      c.fillRect(x, y - 3, 2, 2);
      c.fillStyle = '#ece6d6';
      c.fillRect(x, y - 1, 2, 2);
      c.fillStyle = '#12101e';
      c.fillRect(x, y - 4, 1, 1);
    }; // die Pose: was unter die Wasserlinie rutscht, schneidet die Zeichenfläche ab
    if (rod.st === 'idle') {
      seg(tipx, tipy, tipx, tipy + 5, 0);
      bobber(tipx, tipy + 9);
    } else if (rod.st === 'fly') {
      const u = rod.u,
        x1 = tipx + (restX - tipx) * u,
        y1 = tipy + (WL - tipy) * u - Math.sin(Math.PI * u) * 12;
      seg(tipx, tipy, x1, y1, -3 * Math.sin(Math.PI * u));
      bobber(Math.round(x1), Math.round(y1));
    } else if (rod.st === 'out') {
      fx = Math.round(restX + (tipx - face * 2 - restX) * rod.k);
      seg(tipx, tipy, fx, WL - 3, rod.sag);
      bobber(fx, WL + (rod.under ? 3 : rod.bob));
    } else {
      len = Math.round((WL - 2 - tipy) * (1 - rod.hl) + 9 * rod.hl);
      seg(tipx, tipy, tipx, tipy + len, 0);
    }
    return [tipx, tipy, by, fx, len];
  }
  const WIPE = 2.4,
    snap = document.createElement('canvas');
  snap.width = W;
  snap.height = H;
  const sc = snap.getContext('2d', { willReadFrequently: true }),
    wc = document.createElement('canvas');
  wc.width = W;
  wc.height = H;
  const wcx = wc.getContext('2d'),
    field = new Float32Array(W * H);
  let gxG = 220,
    old = null;
  function takeSnap() {
    sc.drawImage(cv, 0, 0);
    old = sc.getImageData(0, 0, W, H);
    const cy = WL - 34;
    for (let y = 0; y < H; y++)
      for (let x2 = 0; x2 < W; x2++) {
        const X2 = x2 >> 1,
          Y2 = y >> 1;
        field[y * W + x2] =
          Math.hypot(x2 - gxG, (y - cy) * 1.15) +
          (noise2(x2 / 34, y / 15, 811) - 0.5) * 70 +
          (noise2(x2 / 11, y / 6, 812) - 0.5) * 24 +
          (hash(X2, Y2) - 0.5) * 26;
      }
  } // Nebelschwaden als Rand, kein Kreis
  function wipe() {
    if (!old || flash >= WIPE) return;
    const u = smooth(flash / WIPE),
      r = glass ? -50 + u * 420 : 370 - u * 420,
      im = wcx.createImageData(W, H),
      a = new Uint32Array(im.data.buffer),
      b = new Uint32Array(old.data.buffer);
    for (let i = 0; i < a.length; i++) {
      const d = glass ? field[i] - r : r - field[i];
      if (d > 0)
        a[i] =
          d < 26
            ? ((b[i] & 0xffffff) |
                (Math.round(80 + (175 * Math.floor((d / 26) * 4)) / 4) << 24)) >>>
              0
            : b[i];
    }
    wcx.putImageData(im, 0, 0);
    g.drawImage(wc, 0, 0);
  }
  const MAXD = 112; // Tiefe der Leine in Punkten, überall gleich, damit Schimmer und Haken zusammenpassen
  function drawScene() {
    if (hutOpen()) return drawHut();
    if (ui === 'pack') {
      zones = [];
      drawPack();
      drawSay();
      return;
    }
    const t = Math.floor(T * 10) / 10,
      bx =
        ui === 'intro'
          ? bxAt(HOME) + Math.round(0.82 * (HOME - x))
          : moveTo(196 + Math.round(PIVOT * Math.max(0, x) + 44 * smooth(-x / 260))),
      S01 = (v) => {
        v = clamp(v, 0, 1);
        return v * v * (3 - 2 * v);
      };
    // Zwei Lichtungen (clear) um die neuen Inseln: dort kommt das Boot zur Ruhe, dazwischen liegt der dichte Gürtel
    // Nebel hängt am Ort: nach links (weg von der Hütte) dichter, nach rechts dünner, mit unruhiger Front. Jede Bank hat ihr eigenes Rauschen auf ihrer Ebene
    const clear = (c, sd) => {
        const wx = c + 0.82 * (x - 80) + (hash(sd, 7) - 0.5) * 56 * (sd === 700 ? 0 : 1);
        return Math.max(
          0.62 * smooth((130 - Math.abs(wx + 70)) / 95),
          0.38 * smooth((165 - Math.abs(wx + 440)) / 95),
        );
      },
      thick =
        fogO != null
          ? 0
          : smooth((-x - 60) / 860) * (1 - dawn) * (1 - 0.6 * moodK.still) * (1 - introClear()),
      fgG =
        fogO != null
          ? fogO
          : Math.min((1 - x / X - 0.15) / 0.75, 1.15 - x / 1700) -
            0.5 * moodK.still -
            (ui === 'boote' ? 3 : 0) -
            (fin ? 0 : 2.6 * introClear()),
      fogA = (c, f, seed) => {
        const ll = c + M + (f - PIVOT) * x;
        return S01(
          fgG -
            (fin ? 2.6 * finFog(c + ((seed * 13) % 7) * 24 - 72) : 0) -
            dawn * 1.6 -
            (fogO != null ? 0 : 1.45 * clear(c, seed)) +
            (Math.min(bx, 240) + 23 - c) / 380 +
            (noise(ll / 70, seed) - 0.5) * 0.55 +
            (noise(ll / 23, seed + 1) - 0.5) * 0.25,
        );
      },
      fg = S01(fgG - (fin ? 2.6 * finClear() : 0));
    draw.fog = fogA(bx + 23, 1, 700);
    draw.bx = bx;
    // Eine Nebelbank: liegt auf ihrer Ebene f, Grundlinie base, reicht hU nach oben und hD nach unten. Die Dichte verschiebt die Schwelle: dünner Nebel zerfällt in Fetzen, er wird nicht durchsichtig
    const lampEat = oil > 0 ? [0.42, 0.65, 0.88, 1.1][ST.licht] : 0.1;
    // Was an einer Bank für alle Punkte gleich ist
    const bankOf = ([base, hU, hD, f, seed, o2]) => {
      const { min = 0, amp = 1, dr = 2, tone, lamp = 0, bot = H, thin = 0 } = o2,
        sc = Math.round((f - PIVOT) * x),
        odd = ((sc % 2) + 2) % 2,
        y0 = Math.max(0, Math.round(base - hU * 1.75)),
        y1 = Math.min(H, bot, Math.round(base + hD * 1.4), y0 + FHM);
      const s1 = Math.floor(T * dr + seed * 37),
        s2 = Math.floor(-T * dr * 0.55 + seed * 91),
        r1 = Math.floor(T * 0.9),
        [tS, tB, tL] = tone,
        lR = (oil > 0 ? [30, 50, 72, 94][ST.licht] : 8) * (flickOff ? 0.5 : 1),
        [la, lb] = lampAt(bootNow()),
        LS =
          ui === 'boote'
            ? []
            : [
                [bx + la - 3, smooth(turnK * 1.6 - 0.6)],
                [bx + 49 - la, smooth(1 - turnK * 1.6)],
              ].filter((l) => l[1] > 0.01),
        ly = ywS - 2 + lb;
      return {
        base,
        hU,
        hD,
        f,
        seed,
        min,
        amp,
        lamp,
        thin,
        sc,
        odd,
        y0,
        y1,
        s1,
        s2,
        r1,
        tS,
        tB,
        tL,
        lR,
        LS,
        ly,
      };
    };
    // Eine Spalte: Dichte, Höhe nach oben und unten, Grundlinie. `null`, wo kein Nebel ist
    const columnOf = ({ base, hU, hD, f, seed, min, thin, sc, odd }, i) => {
      const c = i * 2 - odd,
        lw = c + sc,
        d = Math.max(min * (1 - dawn * 0.9), fogA(c, f, seed)) - thin;
      if (d < 0.03) return null;
      const pl = noise(lw / 58 + T * 0.02, seed + 5),
        up =
          hU *
          (0.4 + 0.75 * pl + 0.6 * Math.pow(noise(lw / 21 - T * 0.03, seed + 6), 3)) *
          (0.55 + 0.45 * d) *
          (1 + 0.3 * thick),
        dn = hD * (0.5 + 0.9 * noise(lw / 44 + 9, seed + 7)),
        sag = (noise(lw / 90, seed + 8) - 0.5) * 9;
      return [d, up, dn, base + sag];
    };
    const fogOnCard = (list) => {
      const { gl, at, columns } = fogGl;
      columns.fill(0);
      const drawn = list.map((args, n) => {
        const b = args && bankOf(args);
        if (!b || b.y1 <= b.y0) return null;
        let any = false;
        for (let i = 0; i <= W / 2; i++) {
          const column = columnOf(b, i);
          if (!column) continue;
          any = true;
          columns.set(column, (n * (W / 2 + 1) + i) * 4);
        }
        return any ? b : null;
      });
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, W / 2 + 1, BANKS, gl.RGBA, gl.FLOAT, columns);
      drawn.forEach((b, n) => {
        if (!b) return;
        const { seed, amp, lamp, sc, odd, y0, s1, s2, r1, tS, tB, tL, lR, LS, ly } = b;
        const tint = (name, c) =>
            gl.uniform3f(at[name], (c >> 16) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255),
          [l1 = [0, 0], l2 = [0, 0]] = lamp ? LS : [];
        gl.viewport(0, (BANKS - 1 - n) * FHM, W / 2 + 1, FHM);
        gl.uniform1i(at.bank, n);
        gl.uniform4i(at.place, y0, sc, seed, odd);
        gl.uniform3i(at.drift, s1, s2, r1);
        gl.uniform1f(at.time, T);
        gl.uniform1f(at.thick, thick);
        gl.uniform1f(at.amp, amp);
        gl.uniform1f(at.lampY, ly);
        gl.uniform1f(at.lampR, lR);
        gl.uniform1f(at.lampEat, lampEat * lamp);
        gl.uniform1f(at.lampWarm, flickOff ? 0.12 : 0.5);
        gl.uniform4f(at.lamps, ...l1, ...l2);
        tint('shade', tS);
        tint('base', tB);
        tint('light', tL);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      });
      return drawn;
    };
    const fogByHand = (b) => {
      const { seed, amp, lamp, sc, odd, y0, y1, s1, s2, r1, tS, tB, tL, lR, LS, ly } = b;
      if (y1 <= y0) return false;
      fb32.fill(0);
      let any = false;
      for (let i = 0; i <= W / 2; i++) {
        const column = columnOf(b, i);
        if (!column) continue;
        any = true;
        const [d, up, dn, line] = column,
          c = i * 2 - odd,
          lw = c + sc;
        for (let y = y0; y < y1; y++) {
          const h = line - y,
            u = h > 0 ? h / up : -h / dn;
          if (u >= 1) continue;
          const prof = 1 - u * u,
            xw = lw + Math.round(Math.sin(y * 0.13 + T * 0.35 + seed) * 2.5),
            ty = (h < 0 ? y * 2 : y) + seed * 11;
          const a1 = ((xw + s1) & 1023) + (((ty + r1) & 127) << 10),
            a2 = ((xw * 1 + s2) & 1023) + ((ty & 127) << 10),
            n1 = FT1[a1],
            n = n1 * 0.62 + FT2[a2] * 0.38;
          let q2 = n * 1.15 + prof * 0.62 - (1 - d) * 0.86 - 0.5 + 0.2 * thick;
          if (prof < 0.3) q2 *= prof / 0.3;
          let warm = 0;
          if (lamp)
            for (const [lx, on] of LS) {
              const e = Math.hypot((c - lx) / 1.3, y - ly) / lR;
              if (e < 1.7) {
                const k = Math.max(0, 1 - e + (n - 0.5) * 0.9);
                q2 -= Math.min(1, k * 1.5) * lampEat * lamp * on;
                warm += on * Math.max(0, 1 - e / 1.7) * (flickOff ? 0.12 : 0.5);
              }
            } // die Laterne frisst sich hinein, mit ausgefranstem Rand
          if (q2 <= 0.02) continue;
          const lv = Math.min(6, Math.floor(q2 * 9 + hash(lw >> 1, y) * 0.8));
          if (lv <= 0) continue;
          const a4 = ((xw + s1 + 5) & 1023) + (((ty + r1 - 4) & 127) << 10),
            g3 = n1 - FT1[a4];
          let col = g3 > 0.045 ? tL : g3 < -0.06 ? tS : tB;
          if (warm > 0.08)
            col = mix(col, 0xeab878, Math.floor(warm * 9 + hash((lw >> 1) + 5, y)) / 9); // Mondseite der Ballen heller, abgewandte dunkler
          fb32[(y - y0) * (W / 2 + 1) + i] =
            (Math.round(
              255 * amp * (h < 0 ? 0.8 : 1) * [0, 0.13, 0.27, 0.41, 0.54, 0.65, 0.74][lv],
            ) <<
              24) |
            ((col & 255) << 16) |
            (col & 0xff00) |
            (col >> 16);
        }
      }
      if (any) fbc.putImageData(fbi, 0, 0);
      return any;
    };
    const FAR = [0x5f938f, 0x7fb5a8, 0xa2d2bf],
      MID = [0x4f827f, 0x78b0a2, 0xa8d8c4],
      NEAR = [0x416c6c, 0x6b9f95, 0x9ccbb8];
    const flK = clamp((mad - 0.15) / 0.65, 0, 1),
      flickOff =
        oil <= 0 ||
        (mad < 1 && flK > 0 && hash(Math.floor(T * (6 + flK * 16)), 91) < 0.12 + flK * 0.55); // ab 15 % flackert die Laterne als Warnung, erst selten, dann wild; die Wandlung selbst kommt erst ab 80 % und dann schnell
    const haunt = (c) => {
      if (mad <= 0.01) return;
      const conv =
        Math.round(clamp(S01((mad - 0.8) / 0.2) + (flickOff ? 0.25 * flK : 0), 0, 1) * 10) / 10;
      if (conv) ghostly(c, bx - 34, WL - 74, 116, 75, conv); // ohne Geisterfarbe bleibt das Boot, wie es ist: Bildpunkte zu lesen ist teuer
      if (flickOff) {
        const [la, lb] = lampAt(bootNow()),
          lx = face > 0 ? bx + la + 1 : bx + 45 - la,
          ly = WL - 5 + lb;
        c.globalCompositeOperation = 'source-atop';
        c.fillStyle = 'rgba(8,10,24,0.78)';
        for (let yy = -9; yy <= 9; yy++) {
          const ww = Math.round(Math.sqrt(81 - yy * yy));
          c.fillRect(lx - ww, ly + yy, ww * 2 + 1, 1);
        }
        c.globalCompositeOperation = 'source-over';
      }
    };
    const rod = rodNow();
    const o = (k) => Math.round(VF[k] * dv * DUP),
      yw = (k) => WL - o(k),
      ywS = yw('shore'),
      yl = Math.round(H + 6 - dv * (H + 6 - UY)),
      mEnd = Math.min(H, yl); // Wasserlinie je Ebene, helle Linie
    const up = (src, ox, k) => {
      const oo = o(k);
      g.drawImage(src, -ox, oo, W, WL + 1 - oo, 0, 0, W, WL + 1 - oo);
    };
    // Zeilen, die gleich weit verschoben sind, gehen in einem Stück: weniger Aufträge an die Grafikkarte
    const alike = (from, to, shift, paint) => {
      for (let y = from; y < to;) {
        const xo = shift(y);
        let n = 1;
        while (y + n < to && shift(y + n) === xo) n++;
        paint(y, n, xo);
        y += n;
      }
    };
    const ripple = (y) => {
      const d = y - ywS;
      return (
        Math.round(Math.sin(d * 0.6 + t * 1.4) * Math.min(2.4, 0.3 + d / 26)) +
        (hash(d, Math.floor(t * 2)) < 0.08 ? 2 : 0)
      );
    };
    const lowerSoft = (src) => {
      const y0 = yw('sky'),
        base = y0 + WL - 22; // Zeile y des Fensters zeigt Zeile base - y des Bildes
      g.save();
      g.translate(0, base + 1);
      g.scale(1, -1);
      alike(y0 + 1, Math.min(mEnd, base + 1), ripple, (y, n, xo) => {
        const sy = base - y - n + 1,
          w = Math.abs(xo),
          e = xo > 0 ? 0 : W - w;
        g.drawImage(src, 0, sy, W, n, xo, sy, W, n);
        if (w) g.drawImage(src, e, sy, w, n, e, sy, w, n);
      });
      g.restore();
    }; // für halb durchsichtige Bilder: doppelt gemalte Zeilen gäben Streifen
    const lower = (src, ox, k) => {
      const top = yw(k),
        base = top + WL - (SKIP[k] || 0),
        end = Math.min(mEnd, base + 1);
      if (end <= top + 1) return;
      // kopfüber: Zeile y des Fensters zeigt Zeile base - y des Bildes
      g.save();
      g.translate(0, base + 1);
      g.scale(1, -1);
      const strip = (y, n, xo) =>
        g.drawImage(src, -ox, base - y - n + 1, W, n, xo, base - y - n + 1, W, n);
      strip(top + 1, end - top - 1, 0);
      alike(top + 1, end, ripple, (y, n, xo) => xo && strip(y, n, xo));
      g.restore();
    };
    // Die Bänke von hinten nach vorn. Die letzte ist der Bodennebel zwischen den Gräsern
    const banks = [
      [WL - 8 - o('far'), 26, 12, 0.24, 710, { min: 0.68, tone: FAR, dr: 1.2 }],
      [WL - 14 - o('far'), 40, 14, 0.32, 715, { tone: FAR, dr: -1.6 }],
      [WL - 5 - o('mid'), 24, 14, 0.6, 720, { min: 0.56, tone: MID, dr: -2 }],
      [WL - 9 - o('mid'), 42, 16, 0.75, 730, { tone: MID, dr: 2.4, lamp: 0.4 }],
      [ywS - 3, 34, 24, 1.1, 740, { tone: NEAR, dr: 3, lamp: 1, bot: mEnd, amp: 0.92 }],
      [
        ywS + 9,
        30,
        30,
        1.45,
        750,
        { tone: NEAR, dr: -3.6, lamp: 1, bot: mEnd, amp: 0.85, thin: 0.1 },
      ],
      [
        ywS + 34,
        26,
        26,
        1.8,
        760,
        { tone: NEAR, dr: 4.4, lamp: 0.6, bot: mEnd, amp: 0.62, thin: 0.2 },
      ],
      dv * 1.7 < 1 && [
        H - 16 + Math.round(dv * 130),
        30,
        24,
        2.4,
        780,
        { min: 0.3, tone: [0x274a50, 0x3c6a6a, 0x5c9088], dr: 5, amp: 0.5, thin: 0.12 },
      ],
    ];
    const fogReady = fogGl && !fogGl.gl.isContextLost() ? fogOnCard(banks) : null;
    const mist = (n) => {
      const b = fogReady ? fogReady[n] : banks[n] && bankOf(banks[n]);
      if (!b || (!fogReady && !fogByHand(b))) return;
      const h = b.y1 - b.y0;
      g.drawImage(
        fogReady ? fogGl.c : fogBuf,
        0,
        fogReady ? n * FHM : 0,
        W / 2 + 1,
        h,
        -b.odd,
        b.y0,
        W + 2,
        h,
      );
    };
    g.fillStyle = '#060a18';
    g.fillRect(0, 0, W, H);
    for (const k of ORDER) {
      if (k === 'mid') {
        mist(0);
        mist(1);
      }
      if (k === 'shore') {
        mist(2);
        mist(3);
      }
      up(A[k].cv, offC(A[k], x), k);
      {
        const dr = Aw[k] ? dayRef() : 0;
        if (dr <= 0) lower(Bw[k], offC(B[k], x), k);
        else if (dr >= 1) lower(Aw[k], offC(A[k], x), k);
        else lower(mixRef(Bw[k], offC(B[k], x), Aw[k], offC(A[k], x), dr), 0, k);
      }
      if (k === 'sky') {
        const [mx, my] = moonAt(),
          gr = greenK() > 0.5;
        for (const c of [sa, sb]) {
          c.clearRect(0, 0, W, H);
          for (const [r, a] of [
            [26, 0.07],
            [18, 0.1],
            [13, 0.12],
          ])
            disc2(c, mx, my, r, `rgba(${gr ? '156,242,176' : '168,184,232'},${a})`);
          const R = gr ? 13 : 9,
            k = R / 9;
          disc2(c, mx, my, R, gr ? '#bdf0c4' : '#f2f0da');
          for (const [dx, dy, r] of [
            [3, -2, 2.5],
            [-3, 3, 2],
            [-2, -4, 1.2],
          ])
            disc2(
              c,
              Math.round(mx + dx * k),
              Math.round(my + dy * k),
              r * k,
              gr ? '#8fd6a0' : '#d9d6bc',
            );
        }
        if (!gr) disc2(sb, mx + 30, my + 16, 11, 'rgba(156,242,176,0.16)');
        if (!gr) disc2(sb, mx + 30, my + 16, 5, '#bdf0c4');
        for (const c of [sa, sb]) c.globalAlpha = 1; // der zweite Mond nur im Spiegelbild
        if (dawn > 0.01)
          for (const c of [sa, sb]) {
            c.globalAlpha = clamp(dawn, 0, 1);
            c.drawImage(dawnPic(), 0, 0);
            c.globalAlpha = 1;
          }
        if (dawn > 0.55)
          for (const c of [sa, sb]) {
            const [sx3, sy3] = sunAt();
            for (const [r, al] of [
              [30, 0.08],
              [21, 0.12],
              [15, 0.18],
            ])
              disc2(c, sx3, sy3, r, `rgba(255,226,160,${al})`);
            disc2(c, sx3, sy3, 9, '#fff0c8');
          } // die Sonne über dem Wald
        if (moodK.stern > 0.05 && !light())
          for (let j = 0; j < 4; j++) {
            const v = T / 1.9 + j * 0.31,
              n = Math.floor(v) * 7 + j,
              u = (v % 1) / 0.42;
            if (u > 1 || hash(n, 921) < 0.25) continue;
            const X0 = hash(n, 922) * (W + 80) - 20,
              Y0 = 6 + hash(n, 923) * 44,
              L = 60 + hash(n, 924) * 70,
              hx = X0 - u * L,
              hy = Y0 + u * L * 0.42,
              a = Math.sin(Math.PI * u) * moodK.stern;
            for (const c of [sa, sb]) {
              for (let k = 0; k < 24; k++) {
                c.fillStyle = `rgba(${k < 5 ? '255,250,226' : '176,196,255'},${(a * (1 - k / 24) * 0.9).toFixed(3)})`;
                c.fillRect(Math.round(hx + k), Math.round(hy - k * 0.42), k < 4 ? 2 : 1, 1);
              }
            }
          } // Sternschnuppen
        up(skA, 0, 'sky');
        lowerSoft(skB);
      }
      if (k === 'sky' && x < -40) {
        const st = S01((-40 - x) / 420);
        auc.clearRect(0, 0, W, H); // Polarlicht: je weiter links, desto mehr sickert das Grün nach oben
        for (let c = 0; c < W; c += 2) {
          const wx2 = c - 0.05 * x,
            v = noise(wx2 / 46 + t * 0.05, 601) * 0.65 + noise(wx2 / 13 - t * 0.12, 602) * 0.35,
            a = Math.round(smooth((v - 0.2) * 1.7) * st * 16);
          if (a <= 0) continue;
          const y1 = Math.round(
              66 + Math.sin(wx2 * 0.017 + t * 0.07) * 13 + noise(wx2 / 30, 603) * 14,
            ),
            hh = 18 + noise(wx2 / 9 + t * 0.2, 604) * 30;
          auroraCols[a].push(c, y1, hh);
        }
        for (let a = 1; a < auroraCols.length; a++) {
          const cols = auroraCols[a];
          if (!cols.length) continue;
          for (const [u0, u1, col, al] of AURORA) {
            auc.fillStyle = `rgba(${col},${((al * a) / 16).toFixed(3)})`;
            for (let i = 0; i < cols.length; i += 3) {
              const ya = Math.round(cols[i + 1] - u1 * cols[i + 2]);
              auc.fillRect(cols[i], ya, 2, Math.round(cols[i + 1] - u0 * cols[i + 2]) - ya);
            }
          }
          cols.length = 0;
        }
        up(aurCv, 0, 'sky');
        lowerSoft(aurCv);
      }
    }
    let tip;
    for (const [c, S] of [
      [ga, A],
      [gb, B],
    ]) {
      c.clearRect(0, 0, W, WL + 1);
      const chx = boat.chim[0] + off(A.shore, x);
      if (busy())
        for (let i = 0; i < 11; i++) {
          const a = (t * 0.16 + i / 11) % 1,
            r = 1 + a * 4.5;
          c.globalAlpha = 0.8 * (1 - a) ** 1.2;
          disc2(
            c,
            Math.round(chx + 1 + Math.sin(a * 5 + i * 0.4) * 2.5 - a * 16),
            boat.chim[1] + 4 - Math.round(a * 50),
            r,
            S === A ? '#c6cbe8' : '#8fd6ac',
          );
        }
      c.globalAlpha = 1;
      {
        const sw2 = S === B ? Math.sin(T * 1.9) : 0,
          bxx = boat.bell[0] + off(A.shore, x),
          byy = boat.bell[1];
        if (bxx > -20 && bxx < W + 20)
          for (let j = 0; j < 8; j++) {
            const w = [0, 1, 2, 2, 2, 3, 3, 0][j],
              xx = bxx + Math.round(sw2 * j * 0.45);
            c.fillStyle =
              S === A ? (j === 7 ? '#3a3040' : '#8a7448') : j === 7 ? '#dffbe4' : '#5fae86';
            c.fillRect(xx - w, byy + j, w * 2 + 1, 1);
            if (w > 1) {
              c.fillStyle = S === A ? '#c8a868' : '#9cf2b0';
              c.fillRect(xx + w - 1, byy + j, 1, 1);
            }
          }
      } // die Glocke: oben hängt sie still, im Spiegelbild schwingt sie
      {
        const up3 = S === A,
          o3 = off(A.shore, x),
          P = (a, b, w, h, col) => {
            c.fillStyle = col;
            c.fillRect(Math.round(a + o3), Math.round(b), w, h);
          },
          halo = (a, b, r, rgb, al) => disc2(c, Math.round(a + o3), b, r, `rgba(${rgb},${al})`),
          warmC = up3 ? '255,184,96' : '156,242,176';
        for (let i = 0; i < TASKS; i++) {
          const px = boat.jetty[0] + 15 + i * 13,
            y = WL - 24,
            done = lampRank[i] < prog,
            cur = app !== 'done' && lampRank[i] === prog,
            gl = cur ? 0.35 + 0.35 * Math.sin(T * 2.4) : 1;
          P(px, y + 1, 1, 18, '#3a2c3c');
          P(px - 3, y, 4, 1, '#54486a');
          P(px - 4, y + 1, 3, 1, '#14101f');
          P(px - 4, y + 5, 3, 1, '#14101f');
          if (done || cur) {
            halo(px - 3, y + 3, 7, warmC, 0.13 * gl);
            halo(px - 3, y + 3, 4, warmC, 0.22 * gl);
            P(px - 4, y + 2, 3, 3, `rgba(${warmC},${gl.toFixed(2)})`);
            if (done) P(px - 3, y + 3, 1, 1, '#fff6d8');
          } else P(px - 4, y + 2, 3, 3, '#2a2640');
        } // eine Laterne je Aufgabe
        const GAP = 0.5,
          OUT = 0.8,
          ph = app === 'ask' ? askT % (2 * GAP + OUT + 1) : askT < 3 ? -1 : askT % 3,
          nS = !bellRings() ? 0 : app === 'ask' ? 3 : app === 'done' ? 1 : 0,
          hit = clamp(Math.floor(ph / GAP), 0, nS - 1),
          since = ph - hit * GAP,
          sw3 =
            nS && since >= 0 && since < OUT ? Math.sin(since * 12) * (1 - since / OUT) * 1.5 : 0,
          bx3 = boat.jetty[0] + 2,
          by3 = WL - 38;
        P(bx3, by3, 2, 32, '#3a2c3c');
        P(bx3 + 1, by3, 1, 32, '#5a4a62');
        P(bx3 + 1, by3, 10, 2, '#54486a');
        for (let j = 0; j < 7; j++) {
          const w = [0, 1, 2, 2, 2, 3, 0][j];
          P(
            bx3 + 8 + sw3 * j * 0.5 - w,
            by3 + 2 + j,
            w * 2 + 1,
            1,
            j === 6 ? '#2a2030' : up3 ? '#b8924c' : '#5fae86',
          );
          if (w > 1)
            P(bx3 + 8 + sw3 * j * 0.5 + w - 1, by3 + 2 + j, 1, 1, up3 ? '#f0d084' : '#c8f8d0');
        }
        for (let n = 0; n < nS; n++) {
          const u = (ph - n * GAP) / OUT;
          if (u < 0 || u >= 1) continue;
          const r = 7 + u * 20;
          for (let a = -0.7; a <= 0.7; a += 0.07)
            for (const d of [-1, 1])
              P(
                bx3 + 8 + d * Math.cos(a) * r,
                by3 + 6 + Math.sin(a) * r,
                1,
                1,
                `rgba(255,226,160,${(0.85 * (1 - u)).toFixed(2)})`,
              );
        } // jeder Schlag ein Ring. Frage: drei Schläge, ausklingen, 1 s Pause, von vorn. Fertig: alle 3 s ein Schlag
        {
          const [ox, oy] = boat.wood,
            [bark, dark, cutA, cutB, core, hi] = up3
              ? ['#4e323a', '#2c1c28', '#a87350', '#8f5f46', '#643f36', '#c89468']
              : ['#2f3c3a', '#1c2428', '#6a7a5c', '#5a6a52', '#3f4e40', '#8a9e76'],
            n = Math.ceil(woodN),
            logs = [];
          for (let i = 0; i < n; i++) {
            const [r, j] = PILE[order[i]],
              f = i === n - 1 ? n - woodN : 0;
            logs.push([ox + [0, 2, 4][r] + j * 4, oy - 4 - r * 4 - Math.round(f * 6), order[i]]);
          }
          c.save();
          c.beginPath();
          c.rect(0, boat.eave2, W, H);
          c.clip();
          for (const [lx, ly] of logs) {
            P(lx - 1, ly + 1, 1, 2, bark);
            P(lx, ly, 1, 4, dark);
          } // nur ein Streifen Rinde an der linken Seite, wie bei der Giebelwand der Hütte
          for (const [lx, ly, id] of logs) {
            const v = hash(id, 91) < 0.4,
              cu = v ? cutB : cutA;
            P(lx + 1, ly, 2, 4, bark);
            P(lx, ly + 1, 4, 2, bark);
            P(lx + 1, ly + 1, 2, 2, cu);
            P(lx + 1, ly, 2, 1, cutB);
            P(lx + 1, ly + 1, 1, 1, hi);
            P(lx + 2, ly + 2, 1, 1, core);
          } // Schnittflächen, von vorn gesehen
          P(ox, boat.eave2, 29, 2, 'rgba(12,8,22,0.45)');
          c.restore();
        } // Schatten der Traufe. 20 Scheite, jedes steht für 5 % vom Kontingent
      }
      if (ui === 'boote') {
        tip = drawHafen(c, t);
        continue;
      }
      if (still?.boat >= 0) {
        tip = [bx, WL - 30, WL - 7, null, 0];
        continue;
      }
      draw.rod = rod;
      tip = drawBoat(c, bx, t, rod, face, pitch);
      drawFire(c, bx);
      haunt(c);
    }
    const oS = o('shore');
    tip = [tip[0], tip[1] - oS, tip[2] - oS, tip[3], tip[4]];
    drawGate(ywS, mEnd, t);
    if (fin && fin.t >= CUT) drawKeeper(ywS);
    up(upA, 0, 'shore');
    {
      const dr = dayRef();
      lower(dr <= 0 ? upB : dr >= 1 ? upA : mixRef(upB, 0, upA, 0, dr), 0, 'shore');
    }
    drawSpray(bx, ywS);
    if (ph === 'hang' && hangSpot) drawLure(tip[0], tip[1] + tip[4], 1);
    for (let y = yw('sky') + 1; y < mEnd; y++) {
      const d = (y - yw('sky')) / (H - yw('sky'));
      g.fillStyle = `rgba(8,14,34,${(d * 0.3).toFixed(3)})`;
      g.fillRect(0, y, W, 1);
    }
    for (let i = 0; i < W; i += 2)
      if (hash(i >> 2, Math.floor(t * 1.5) + 3) < 0.45) {
        g.fillStyle = hash(i, 5) < 0.5 ? 'rgba(170,225,205,0.45)' : 'rgba(120,180,170,0.3)';
        g.fillRect(i, ywS + (hash(i >> 3, 9) < 0.3 ? 1 : 0), 2, 1);
      }
    if (dawn > 0.3)
      for (let i = 0; i < 46; i++) {
        const ph = t * 0.35 + hash(i, 881),
          cyc2 = Math.floor(ph),
          a = Math.sin(Math.PI * (ph - cyc2)),
          yy = ywS + 10 + Math.floor(hash(i, cyc2 + 882) ** 1.2 * (mEnd - ywS - 14)),
          w = 3 + Math.floor(hash(i, 883) * (4 + (yy - ywS) / 8));
        if (yy < mEnd) {
          g.fillStyle =
            hash(i, 884) < 0.6
              ? `rgba(255,222,196,${(0.3 * a * dawn).toFixed(3)})`
              : `rgba(96,70,110,${(0.28 * a * dawn).toFixed(3)})`;
          g.fillRect(Math.round(hash(i, cyc2 + 885) * W), yy, w, 1);
        }
      } // kurze Glanzstriche am Tag
    const mxs = dawn > 0.75 ? sunAt()[0] : moonAt()[0],
      pathN = Math.round(70 * (dawn > 0.75 ? part(0.75, 1) : 1 - part(0.2, 0.5))),
      mb = mEnd - ywS - 4;
    if (mb > 8)
      for (let i = 0; i < pathN; i++) {
        if (hash(i, Math.floor(t * 2.5) + 11) < 0.5) continue;
        const yy = ywS + 2 + Math.floor(hash(i, 5) ** 1.5 * mb),
          spread = 6 + (yy - ywS) * 0.5,
          xx = Math.round(mxs + (hash(i, 6) - 0.5) * 2 * spread),
          w = 2 + Math.floor(hash(i, 7) * (3 + (yy - ywS) / 12));
        g.fillStyle = hash(i, 8) < 0.5 ? 'rgba(236,240,222,0.65)' : 'rgba(170,196,236,0.45)';
        g.fillRect(xx, yy, w, 1);
      } // Mondpfad
    for (let i = 0; i < 17; i++) {
      const sx = i % 5 === 0 ? 40 + hash(i, 91) * 50 : 300 + hash(i, 91) * 175,
        p = (T * (0.07 + hash(i, 92) * 0.06) + hash(i, 93)) % 1,
        lx = Math.round(A.shore.at(sx) + off(A.shore, x) + Math.sin(p * 9 + i) * 5 + p * 8),
        yy = ywS - 2 - Math.round(64 * (1 - p));
      g.fillStyle = ['#d8792e', '#b8442e', '#d8a83a'][i % 3];
      g.globalAlpha = 0.9;
      g.fillRect(lx, yy, 2, 1);
      if (Math.floor(T * 3 + i) % 2) g.fillRect(lx + 1, yy + 1, 1, 1);
      g.globalAlpha = 1;
    } // Laub

    for (let i = 0; i < 13; i++) {
      const sx = -40 - i * 41 + hash(i, 611) * 24,
        wx = Math.round(
          A.shore.at(sx) + off(A.shore, x) + Math.sin(T * (0.25 + hash(i, 612) * 0.3) + i * 2) * 13,
        ),
        wy = Math.round(ywS - 12 - hash(i, 613) * 30 + Math.sin(T * 0.7 + i) * 5),
        pu = 0.55 + 0.45 * Math.sin(T * 1.6 + i * 1.7);
      if (wx < -9 || wx > W + 9) continue;
      const col = sx > -250 ? '255,200,120' : '156,242,176';
      for (const [r, a] of [
        [5, 0.1],
        [3, 0.2],
      ]) {
        g.fillStyle = `rgba(${col},${(a * pu).toFixed(3)})`;
        for (let yy = -r; yy <= r; yy++) {
          const w = Math.round(Math.sqrt(r * r - yy * yy));
          g.fillRect(wx - w, wy + yy, w * 2 + 1, 1);
        }
      }
      g.fillStyle = `rgba(${col},${(0.5 + 0.5 * pu).toFixed(2)})`;
      g.fillRect(wx, wy, 1, 1);
      g.fillStyle = `rgba(${col},${(0.3 * pu).toFixed(2)})`;
      const ry2 = 2 * ywS - wy;
      if (ry2 < mEnd) g.fillRect(wx, ry2, 2, 1);
    } // Irrlichter über dem Weg
    drawFinWorld(ywS);
    // ----- Nebel vorn: drei Bänke über dem Wasser, jede auf ihrer Ebene; sie legen sich auch über die Spiegelfläche -----
    {
      mist(4);
      mist(5);
      mist(6);
    }
    // ----- unter der hellen Linie: der Schnitt. Jede Ebene hängt der Linie beim Abtauchen unterschiedlich weit nach -----
    const G = UW.ground,
      ox1 = off(G, x),
      scr = (lx) => lx + ox1,
      YK = (k) => UY + Math.round((1 - dv) * UK[k]),
      Yg = YK('ground');
    const layer = (k) => g.drawImage(UW[k].cv, -offC(UW[k], x), 0, W, UH, 0, YK(k), W, UH);
    if (yl < H) {
      g.save();
      g.beginPath();
      g.rect(0, yl, W, H - yl);
      g.clip();
      g.drawImage(uBack, 0, yl);
      for (let i = 0; i < 5; i++) {
        const bx0 = mxs - 70 + i * 30 + Math.sin(T * 0.2 + i) * 6;
        g.fillStyle = `rgba(130,190,190,${(0.02 + 0.012 * Math.sin(T * 0.4 + i * 2)).toFixed(3)})`;
        for (let yy = 0; yy < 56; yy += 2)
          g.fillRect(Math.round(bx0 - yy * 0.35), yl + yy, Math.max(2, 10 - (yy >> 3)), 2);
      } // Mondlicht fällt schräg ein
      layer('far2');
      layer('far');
      for (let i = 0; i < 46; i++) {
        const px =
            ((((hash(i, 301) * (W + 60) + T * (1.5 + hash(i, 302) * 3) - x * 0.5) % (W + 60)) +
              W +
              60) %
              (W + 60)) -
            30,
          py = yl + 4 + ((hash(i, 303) * UH + Math.sin(T * 0.3 + i) * 3 + T * 0.4) % (UH - 8));
        g.fillStyle = `rgba(150,200,190,${(0.08 + hash(i, 304) * 0.16).toFixed(2)})`;
        g.fillRect(Math.round(px), Math.round(py), 1, 1);
      } // Schwebeteilchen
      {
        const op = S01((x + 640) / 60) * S01((-420 - x) / 60) * (T % 7 > 6.75 ? 0.1 : 1),
          ex = Math.round(UW.mid2.at(-118) + off(UW.mid2, x)),
          ey = YK('mid2') + 27,
          hh = 12 * op; // weit hinten geht ein Auge auf, wenn das Boot darüber steht, und sieht ihm nach
        if (op > 0.02)
          for (let i = -30; i <= 30; i++) {
            const e = hh * Math.pow(Math.max(0, 1 - (i / 31) ** 2), 0.8),
              pxo = clamp((bx + 23 - ex) / 14, -9, 9);
            for (let j = -Math.round(e); j <= e; j++) {
              const d = Math.hypot(i - pxo, j);
              g.fillStyle =
                Math.abs(j) > e - 1.2
                  ? '#0a1c22'
                  : Math.abs(i - pxo) < 1.6 * (1 - Math.abs(j) / 12) + 0.5 && d < 9
                    ? '#04090c'
                    : d < 4.5
                      ? '#a6f0b8'
                      : d < 7.5
                        ? '#55b088'
                        : d < 9.5
                          ? '#2a6a5c'
                          : hash(i, j + 40) < 0.12
                            ? '#1c4844'
                            : '#153a3a';
              g.fillRect(ex + i, ey + j, 1, 1);
            }
          }
      }
      layer('mid2');
      const fish = (fx, fy, d, kind) => {
        const F = (px, py, w, h, col) => {
          g.fillStyle = col;
          g.fillRect(Math.round(d > 0 ? fx + px : fx - px - w + 1), Math.round(fy + py), w, h);
        };
        if (kind === 0) {
          F(-2, 0, 4, 1, '#34484f');
          F(-2, 1, 5, 1, '#7a9098');
          F(-4, 0, 2, 2, '#3e5a62');
          F(1, 0, 1, 1, '#0a1218');
          F(-1, 2, 1, 1, '#904c34');
        } // Rotfeder
        else if (kind === 1) {
          F(-4, 0, 7, 1, '#243220');
          F(-4, 1, 8, 2, '#485628');
          F(-3, 3, 6, 1, '#74744c');
          for (const b2 of [-3, -1, 1]) F(b2, 0, 1, 3, '#18221a');
          F(-6, 0, 2, 3, '#9a5424');
          F(-2, -1, 4, 1, '#303e24');
          F(2, 1, 1, 1, '#0a1218');
          F(-1, 4, 2, 1, '#b86428');
        } // Barsch
        else if (kind === 2) {
          F(-9, 0, 16, 1, '#183024');
          F(-9, 1, 18, 1, '#26442e');
          F(-8, 2, 15, 1, '#566644');
          for (const b2 of [-6, -3, 0, 3]) F(b2, 1, 1, 1, '#587448');
          F(-12, -1, 3, 4, '#1e3626');
          F(-6, -1, 3, 1, '#1e3626');
          F(6, 0, 1, 1, '#b0b080');
          F(8, 1, 2, 1, '#304a36');
        } // Hecht
        else {
          F(-1, 0, 3, 1, '#587474');
          F(-2, 0, 1, 1, '#34484f');
        }
      }; // Stichling
      const sway = (k, amp) => {
        const cvs = UW[k].cv,
          oo = offC(UW[k], x),
          Y0 = YK({ plants: 'ground', bplants: 'base', nplants: 'near' }[k]);
        alike(
          0,
          UH,
          (y) =>
            Math.round(
              Math.sin(t * 0.9 + y * 0.11 + (k === 'plants' ? 0 : 2)) * amp * (1 - y / UH),
            ),
          (y, n, xo) => g.drawImage(cvs, -oo - xo, y, W, n, 0, Y0 + y, W, n),
        );
      };
      for (let i = 0; i < 9; i++) {
        const lx =
          UW.mid2.at(330) +
          Math.sin(T * 0.09 + 1) * 60 +
          (hash(i, 321) - 0.5) * 26 +
          Math.sin(T + i) * 1.5;
        fish(
          lx + off(UW.mid2, x),
          YK('mid2') + 22 + (hash(i, 322) - 0.5) * 12 + Math.sin(T * 1.3 + i * 2),
          Math.cos(T * 0.09 + 1 - hash(i, 323) * 0.3) >= 0 ? 1 : -1,
          3,
        );
      } // weit hinten ein zweiter, blasser Schwarm
      layer('base');
      sway('bplants', 1.1);
      const cs = Math.cos(T * 0.17),
        ccx = UW.base.at(165) + Math.sin(T * 0.17) * 60 + Math.sin(T * 0.05) * 20,
        ccy = 24 + Math.sin(T * 0.23) * 9,
        sq = 0.45 + 0.55 * Math.min(1, Math.abs(cs) * 2);
      for (let i = 0; i < 16; i++) {
        const lx = ccx + (hash(i, 311) - 0.5) * 34 * sq + Math.sin(T * 1.3 + i) * 1.5,
          fy = Math.min(
            ccy + (hash(i, 312) - 0.5) * 16 + Math.sin(T * 1.7 + i * 2) * 1.2,
            (boat.bt[clamp(Math.round(lx), -9999, boat.bt.length - 1)] || 99) - 4,
          );
        fish(
          lx + off(UW.base, x),
          YK('base') + fy,
          Math.cos(T * 0.17 - hash(i, 313) * 0.3) >= 0 ? 1 : -1,
          0,
        );
      } // der Schwarm dreht nicht auf einmal um
      for (let i = 0; i < 9; i++) {
        const ph = i * 1.9,
          sx = [-215, -240, -262, -290, -318, -345, -372, -28, -8][i],
          jx = Math.round(UW.base.at(sx) + off(UW.base, x) + Math.sin(T * 0.13 + ph) * 8),
          jy = Math.round(YK('base') + 12 + hash(i, 621) * 26 + Math.sin(T * 0.4 + ph) * 5),
          pu = Math.sin(T * 1.7 + ph),
          hw = (i % 3 === 0 ? 5 : 3) + (pu > 0.3 ? 1 : 0),
          col = i % 2 ? '150,190,236' : '190,160,232';
        if (jx < -12 || jx > W + 12) continue;
        for (let j = 0; j < hw; j++) {
          const w = Math.round(hw * Math.sqrt(1 - (1 - (j + 0.5) / hw) ** 2));
          g.fillStyle = `rgba(${col},${j === 0 ? 0.75 : 0.34})`;
          g.fillRect(jx - w, jy + j, w * 2 + 1, 1);
          g.fillStyle = `rgba(${col},0.75)`;
          g.fillRect(jx + w, jy + j, 1, 1);
          g.fillRect(jx - w, jy + j, 1, 1);
        }
        g.fillStyle = 'rgba(235,240,255,0.7)';
        g.fillRect(jx - 1, jy + 1, 2, 1);
        for (let k = 0; k < 4; k++)
          for (let j = 0; j < 6 + hw; j++) {
            g.fillStyle = `rgba(${col},${(0.5 * (1 - j / (7 + hw))).toFixed(2)})`;
            g.fillRect(
              jx -
                hw +
                1 +
                Math.round((k * (hw * 2 - 2)) / 3) +
                Math.round(Math.sin(T * 1.7 + ph - j * 0.5 + k) * 1.2),
              jy + hw + j,
              1,
              1,
            );
          }
        g.fillStyle = `rgba(${col},0.07)`;
        for (let yy = -9; yy <= 9; yy++) {
          const w = Math.round(Math.sqrt(81 - yy * yy));
          g.fillRect(jx - w, jy + 2 + yy, w * 2 + 1, 1);
        }
      } // Quallen treiben im offenen Wasser zwischen den Inseln
      layer('near');
      sway('nplants', 1.3);
      {
        const N = UW.near,
          lx = N.at(-300) + Math.sin(T * 0.08) * 40,
          d = Math.cos(T * 0.08) >= 0 ? 1 : -1;
        for (let k = 0; k < 17; k++) {
          const xx = Math.round(lx - d * k),
            y =
              YK('near') +
              (boat.nb[xx] || 60) -
              3 +
              Math.round(Math.sin(T * 2.2 + k * 0.6) * (k > 5 ? 1 : 0));
          g.fillStyle = k < 4 ? '#d8b4b4' : k % 4 === 1 ? '#c49a9e' : '#a87e88';
          g.fillRect(xx + off(N, x), y, 1, k < 11 ? 2 : 1);
          if (k === 3) {
            g.fillStyle = '#c85a64';
            g.fillRect(xx + off(N, x), y - 2, 1, 2);
          }
          if (k === 5 || k === 11) {
            g.fillStyle = '#a87e88';
            g.fillRect(xx + off(N, x) + (Math.floor(T * 3) % 2), y + 2, 1, 1);
          }
        }
      } // ein Grottenolm
      {
        const N = UW.near,
          on = off(N, x),
          Yn = YK('near'),
          nb = boat.nb,
          R = (px, py, w, h, col) => {
            g.fillStyle = col;
            g.fillRect(Math.round(px), Math.round(py), w, h);
          };
        for (const [sx, rng, sp, ph] of [
          [196, 18, 0.13, 0],
          [352, 12, 0.1, 3],
        ]) {
          const lx = N.at(sx) + Math.sin(T * sp + ph) * rng,
            d = Math.cos(T * sp + ph) >= 0 ? 1 : -1,
            px = lx + on,
            py = Yn + nb[clamp(Math.round(lx), -9999, nb.length - 1)] - 3,
            st = Math.floor(T * 4) % 2;
          R(px - 3, py, 6, 2, '#6a3a2c');
          R(px - 3, py, 6, 1, '#8a5038');
          R(px + (d > 0 ? 3 : -5), py - 1 - st, 2, 2, '#7a4430');
          R(px + (d > 0 ? -5 : 3), py + 1, 2, 1, '#54302a');
          for (let k = 0; k < 3; k++)
            R(px - 2 + k * 2 + (st && k % 2 ? 1 : 0), py + 2, 1, 1, '#3e2422');
        } // Krebse laufen über den Grund
        {
          const lx = N.at(262) + Math.sin(T * 0.06) * 90,
            d = Math.cos(T * 0.06) >= 0 ? 1 : -1,
            px = lx + on,
            py = Yn + 20 + Math.sin(T * 0.21) * 8,
            st = Math.floor(T * 2) % 2;
          R(px - 4, py, 8, 3, '#24402e');
          R(px - 3, py - 1, 6, 1, '#34583a');
          R(px - 2, py, 1, 1, '#4a7048');
          R(px + 1, py + 1, 1, 1, '#4a7048');
          R(px - 3, py + 3, 6, 1, '#6a7450');
          R(px + (d > 0 ? 4 : -6), py + 1, 2, 2, '#4a6a48');
          R(px + (d > 0 ? 2 : -4), py + 3 + st, 2, 1, '#3a5a40');
          R(px + (d > 0 ? -4 : 2), py + 3 + (1 - st), 2, 1, '#3a5a40');
        }
      } // eine Schildkröte zieht langsam durch
      {
        const hx0 = G.at(292) + Math.sin(T * 0.07) * 6;
        fish(scr(hx0), Yg + gy[Math.round(G.at(292))] - 13 + Math.sin(T * 0.5) * 0.6, -1, 2);
      } // der Hecht steht im Kraut, also hinter den Pflanzen
      layer('ground');
      sway('plants', 1.6); // Pflanzen wiegen sich, oben mehr als unten
      for (const [sx, rng, sp, yo, ph] of [
        [196, 22, 0.21, -14, 0],
        [226, 16, 0.27, -22, 2],
        [118, 12, 0.19, -18, 4],
        [150, 14, 0.24, -9, 1],
      ]) {
        const lx = G.at(sx) + Math.sin(T * sp + ph) * rng;
        fish(
          scr(lx),
          Yg + gy[Math.round(G.at(sx))] + yo + Math.sin(T * 0.6 + ph) * 2,
          Math.cos(T * sp + ph) >= 0 ? 1 : -1,
          1,
        );
      } // Barsche am Holz
      for (const [sx, ph] of [
        [340, 0],
        [352, 2],
        [84, 1],
      ]) {
        const lx = G.at(sx) + Math.sin(T * 0.5 + ph) * 7;
        fish(
          scr(lx),
          Yg + gy[Math.round(G.at(sx))] - 5 + Math.sin(T * 0.9 + ph),
          Math.cos(T * 0.5 + ph) >= 0 ? 1 : -1,
          3,
        );
      }
      layer('fore');
      for (let y = yl; y < H; y++) {
        const d = (y - yl) / UH;
        g.fillStyle = `rgba(2,6,12,${(0.05 + d * d * 0.3).toFixed(3)})`;
        g.fillRect(0, y, W, 1);
      }
      for (let i = 0; i < 40; i++) {
        g.fillStyle = `rgba(2,6,12,${(0.18 * (1 - i / 40) ** 2).toFixed(3)})`;
        g.fillRect(i, yl, 1, H - yl);
        g.fillRect(W - 1 - i, yl, 1, H - yl);
      } // nach unten und zu den Rändern wird es finster
      g.globalCompositeOperation = 'lighter';
      for (const [lx, ly, r, a, kk] of uGl) {
        const gx = lx + off(UW[kk || 'ground'], x),
          gY = YK(kk || 'ground');
        const fl = 0.8 + 0.2 * Math.sin((Math.floor(T * 4) / 4) * 1.7 + lx);
        for (const [rr, aa] of [
          [r, a * 0.5],
          [r * 0.6, a],
          [r * 0.3, a * 1.6],
        ]) {
          g.fillStyle = `rgba(156,242,176,${(aa * fl).toFixed(3)})`;
          for (let yy = -Math.round(rr); yy <= rr; yy++) {
            const w = Math.round(Math.sqrt(rr * rr - yy * yy));
            g.fillRect(gx - w, gY + ly + yy, w * 2 + 1, 1);
          }
        }
      }
      g.globalCompositeOperation = 'source-over';
      g.restore();
    }
    // die Schnur im Wasser: Ringe am Eintritt, durch die Fläche gesehen nur ein flimmernder Schimmer, im Schnitt klar bis zum Köder
    {
      const fx = tip[3],
        ey = ywS,
        exx = fx == null ? tip[0] : fx;
      const ring = (r, a) => {
        r = Math.round(r);
        const w = Math.round(r * 0.6);
        g.fillStyle = `rgba(200,232,232,${a.toFixed(2)})`;
        g.fillRect(exx - r, ey + 1, 2, 1);
        g.fillRect(exx + r, ey + 1, 2, 1);
        g.fillStyle = `rgba(200,232,232,${(a * 0.7).toFixed(2)})`;
        g.fillRect(exx - w, ey, w * 2 + 2, 1);
        g.fillRect(exx - w, ey + 2, w * 2 + 2, 1);
      };
      const splash = (t0, big) => {
        const p2 = clamp((T - t0) / 0.9, 0, 1);
        ring(2 + p2 * 14 * big, 0.6 * (1 - p2));
        ring(1 + p2 * 8 * big, 0.5 * (1 - p2));
        g.fillStyle = `rgba(225,240,245,${(0.75 * (1 - p2)).toFixed(2)})`;
        for (let i = 0; i < 5; i++)
          g.fillRect(
            Math.round(exx + (i - 2) * p2 * 5 * big),
            Math.round(ey - Math.sin(Math.PI * p2) * (4 + (i % 3) * 3) * big),
            1,
            1,
          );
      };
      for (const sp of splashes) splash(sp.t, sp.big);
      if (fx != null) {
        const pr = (T * 0.45) % 1;
        ring(2 + pr * 7, 0.3 * (1 - pr));
        const col = (L, arr, k) =>
            YK(k) + (arr[clamp(Math.round(fx - off(L, x)), -9999, arr.length - 1)] || 99),
          maxd = MAXD;
        const hy = ey + 3 + Math.round(rod.dep * maxd),
          lureX =
            fx +
            ((spot ? spotScr(spot) - fx : Math.sin(T * 0.5) * 2) +
              (jerk > 0 ? Math.sin(T * 30) * 1.5 : 0)) *
              rod.dep,
          belly = Math.sin(T * 0.4) * 1.5 * rod.dep - face * pitch * 3 * rod.dep;
        const fade = (d) => Math.max(0.3 * dv, 1 - d / 50),
          wob = (d) => Math.round(Math.sin(d * 0.6 + t * 1.4) * Math.min(2.4, 0.3 + d / 26));
        for (let y = ey + 2; y < hy; y++) {
          const u = (y - ey) / (hy - ey),
            d = y - ey;
          let xx = fx + (lureX - fx) * u + Math.sin(Math.PI * u) * belly;
          if (y < yl) {
            if (hash(d, Math.floor(t * 2)) < 0.22) continue;
            g.fillStyle = `rgba(150,205,215,${(0.36 * fade(d)).toFixed(3)})`;
            xx += wob(d);
          } else g.fillStyle = 'rgba(175,210,220,0.6)';
          g.fillRect(Math.round(xx), y, 1, 1);
        }
        draw.hook = [Math.round(lureX), hy];
        const inCut = hy >= yl,
          f2 = inCut ? 1 : fade(hy - ey) * 0.7,
          lx2 = Math.round(lureX) + (inCut ? 0 : wob(hy - ey));
        for (const [r, a] of [
          [9, 0.08],
          [5, 0.14],
        ]) {
          g.fillStyle = `rgba(156,242,176,${(a * f2).toFixed(3)})`;
          for (let yy = -r; yy <= r; yy++) {
            const w = Math.round(Math.sqrt(r * r - yy * yy));
            g.fillRect(lx2 - w, hy + 3 + yy, w * 2 + 1, 1);
          }
        }
        drawLure(lx2, hy, f2);
        if (inCut && rod.dep > 0.05 && rod.dep < 1)
          for (let i = 0; i < 3; i++) {
            const bp = (T * 0.5 + i / 3) % 1;
            g.fillStyle = `rgba(190,225,230,${(0.5 * (1 - bp)).toFixed(2)})`;
            g.fillRect(lx2 + Math.round(Math.sin(bp * 9 + i) * 2), Math.round(hy - bp * 22), 1, 1);
          }
      }
    } // ein paar Blasen, solange der Köder sinkt oder steigt
    drawSpots(ywS, yl, (d) => ywS + 3 + Math.round(d * MAXD), bx);
    drawEnc(yl);
    if (yl < H + 2)
      for (let i = 0; i < W; i += 4) {
        const yy =
          yl + Math.round(Math.sin(i * 0.045 + t * 1.2) * 1.2 + Math.sin(i * 0.13 - t * 0.8) * 0.6);
        g.fillStyle = '#a8c0ca';
        g.fillRect(i, yy - 1, 4, 2);
        g.fillStyle = 'rgba(120,180,180,0.22)';
        g.fillRect(i, yy + 1, 4, 1);
      } // die helle Linie
    if (dawn > 0.01) {
      g.globalCompositeOperation = 'screen';
      const yd = Math.min(H, Math.round(yl));
      g.fillStyle = `rgba(150,92,70,${(dawn * 0.42).toFixed(3)})`;
      g.fillRect(0, 0, W, yd);
      if (yd < H) {
        for (let y = yd, n = 0; y < H; y += 12, n++) {
          g.fillStyle = `rgba(48,136,146,${(dawn * Math.max(0.3, 0.72 - n * 0.045)).toFixed(3)})`;
          g.fillRect(0, y, W, Math.min(12, H - y));
        } // am Tag ist das Wasser hell und türkis, nach unten dunkler
        for (let k = 0; k < 8; k++) {
          const X0 = 30 + k * 62 + Math.sin(T * 0.21 + k * 2) * 9,
            wd = 6 + hash(k, 971) * 14,
            al = dawn * (0.1 + 0.05 * Math.sin(T * 0.6 + k * 1.9)),
            ln = Math.min(H - yd, 70 + hash(k, 972) * 60);
          for (let j = 0; j < ln; j += 4) {
            g.fillStyle = `rgba(196,240,206,${(al * (1 - j / ln)).toFixed(3)})`;
            g.fillRect(
              Math.round(X0 - j * 0.4),
              yd + j,
              Math.round(wd + j * 0.06),
              Math.min(4, H - yd - j),
            );
          }
        }
      }
      g.globalCompositeOperation = 'source-over';
    } // warmes Licht über allem
    gxG = bx + (face > 0 ? 12 : 34);
    if (glass) {
      const gx = gxG,
        gy = WL - 34,
        rgb = isDay() ? '156,242,176' : '255,214,140',
        pu = 0.75 + 0.25 * Math.sin(T * 3);
      if (glass) {
        for (const [r, a] of [
          [13, 0.1],
          [8, 0.18],
          [5, 0.3],
        ])
          disc2(g, gx, gy, r, `rgba(${rgb},${(a * pu).toFixed(3)})`);
        disc2(g, gx, gy, 3, `rgb(${rgb})`);
        g.fillStyle = '#fffbe8';
        g.fillRect(gx - 1, gy - 2, 1, 2);
        g.fillStyle = '#3a2c3c';
        g.fillRect(gx - 1, gy + 4, 3, 1);
        g.fillStyle = '#c4683c';
        for (let j = 0; j < 9; j++) g.fillRect(gx - Math.round(face * j * 0.3), gy + 5 + j, 2, 1);
      }
    } // das Mondglas
    // ----- Vordergrund: Beim Abtauchen geht er auf wie ein Vorhang, das Geäst nach oben, die Gräser nach unten -----
    {
      const fa = clamp(1 - dv * 1.7, 0, 1);
      if (fa > 0) {
        const cut = 178,
          up2 = Math.round(dv * 170),
          dn = Math.round(dv * 130),
          gust = 0.7 + 0.5 * Math.sin(T * 0.23) + 0.3 * Math.sin(T * 0.61);
        const swayAt = (L, y) => {
            const a = L === A.foreT ? 0 : L === A.foreB ? 1.5 : 1;
            return a === 0
              ? 0
              : Math.round(
                  y < cut
                    ? Math.sin(t * 0.8 + y * 0.045 + L.f) * a * 2.2 * gust * Math.pow(y / 90, 1.3)
                    : (Math.sin(t * 1.1 + y * 0.03 + L.f * 2) + 0.4) *
                        a *
                        2 *
                        gust *
                        Math.pow((H - y) / 60, 1.4),
                );
          },
          yOf = (L, y) => (L === A.foreT ? y : y < cut ? y - up2 : y + dn);
        const glows = (L) => {
          for (const [gl, lx, ly, r, a, ph, warm] of fGl) {
            if (gl !== L) continue;
            const gx = lx + off(L, x) + swayAt(L, ly),
              gy2 = yOf(L, ly);
            if (gx < -20 || gx > W + 20) continue;
            const col = warm ? '255,190,110' : '156,242,176',
              fl = 0.75 + 0.25 * Math.sin(T * 1.3 + lx + ph);
            g.globalCompositeOperation = 'lighter';
            for (const [rr, aa] of [
              [r, a * 0.6],
              [r * 0.6, a],
              [r * 0.3, a * 1.5],
            ]) {
              g.fillStyle = `rgba(${col},${(aa * fl * fa).toFixed(3)})`;
              for (let yy = -Math.round(rr); yy <= rr; yy++) {
                const w = Math.round(Math.sqrt(rr * rr - yy * yy));
                g.fillRect(gx - w, gy2 + yy, w * 2 + 1, 1);
              }
            }
            g.globalCompositeOperation = 'source-over';
          }
          for (const [el, lx, ly, gap, ph] of fEye) {
            if (el !== L) continue;
            const ex = lx + off(L, x),
              ey = yOf(L, ly),
              cy = (T + ph * 3) % 6.5;
            if (ex < -9 || ex > W + 9 || cy < 0.16 || (cy > 0.3 && cy < 0.42)) continue;
            const big = L !== A.foreA,
              look = bx + 23 > ex ? 1 : 0;
            for (const d of [0, gap]) {
              g.fillStyle = '#9cf2b0';
              g.fillRect(ex + d, ey, big ? 3 : 2, big ? 2 : 1);
              g.fillStyle = '#0a1c18';
              if (big) g.fillRect(ex + d + (look ? 2 : 0), ey, 1, 2);
            }
          }
        }; // Augen blinzeln und sehen zum Boot
        for (const L of [A.foreA, A.foreT, A.foreB]) {
          g.globalAlpha = L === A.foreT ? clamp(1 - dv * 2.6, 0, 1) : fa;
          const ox = offC(L, x);
          if (L === A.foreT) g.drawImage(L.cv, -ox, 0, W, H, 0, 0, W, H);
          else
            for (const [from, to] of [
              [L === A.foreB ? cut : Math.max(0, up2), cut],
              [cut, H - Math.max(0, dn)],
            ])
              alike(
                from,
                to,
                (y) => swayAt(L, y),
                (y, n, xo) => g.drawImage(L.cv, -ox - xo, y, W, n, 0, yOf(L, y), W, n),
              );
          glows(L);
          if (L === A.foreA) mist(7);
        } // Bodennebel zwischen den Gräsern

        g.globalAlpha = 1;
        const zs = S01((100 - x) / 600);
        for (let i = 0; i < 22; i++) {
          const f2 = 1.4 + hash(i, 771) * 1.8,
            sp = W + 40,
            sx2 =
              ((((hash(i, 772) * sp - f2 * x + Math.sin(T * 0.4 + i) * 14 + T * 3) % sp) + sp) %
                sp) -
              20,
            sy = ((((hash(i, 773) * 300 - T * (3 + hash(i, 774) * 5)) % 300) + 300) % 300) - 15,
            pu = 0.35 + 0.65 * Math.max(0, Math.sin(T * 0.9 + i * 2.1)),
            grn = hash(i, 775) < zs;
          g.fillStyle = `rgba(${grn ? '156,242,176' : '255,206,140'},${(0.6 * pu * fa).toFixed(2)})`;
          const w = f2 > 2.5 ? 2 : 1;
          g.fillRect(Math.round(sx2), Math.round(sy), w, w);
          g.fillStyle = `rgba(${grn ? '156,242,176' : '255,206,140'},${(0.1 * pu * fa).toFixed(2)})`;
          g.fillRect(Math.round(sx2) - 2, Math.round(sy) - 1, w + 4, w + 2);
          g.fillRect(Math.round(sx2) - 1, Math.round(sy) - 2, w + 2, w + 4);
        }
      }
    } // Sporen treiben ganz vorn vorbei
    drawHints(bx, ywS);
    if (enc && enc.quake > 0.02 && !calm()) {
      const q2 = enc.quake * 5;
      g.drawImage(
        cv,
        Math.round(Math.sin(T * 71) * q2),
        Math.round(Math.sin(T * 93 + 1) * q2 * 0.7),
      );
    } // das Bild ruckt
    wipe();
    drawUi();
  }
  // ==================== Fundboot: das Spiel. Items kommen aus spiel-fundboot-items.js ====================

  // ---------- Items prüfen: Fehlerhaftes fällt heraus, das Spiel läuft weiter ----------
  const EFFECTS = [
      'oel',
      'breite',
      'hoehe',
      'licht',
      'haken',
      'schnur',
      'tempo',
      'ruhe',
      'schimmer',
      'kompass',
      'mondglas',
    ],
    problems = [];
  function readItems(src) {
    problems.length = 0;
    const seen = new Set(),
      isRange = (r, a, b) =>
        Array.isArray(r) &&
        r.length === 2 &&
        r.every(Number.isFinite) &&
        r[0] <= r[1] &&
        r[0] >= a &&
        r[1] <= b;
    const effectError = (w) => {
      if (w === undefined) return '';
      if (typeof w !== 'object' || !w) return 'wirkung ist keine Liste';
      for (const k in w) {
        if (!EFFECTS.includes(k)) return `unbekannte Wirkung „${k}“`;
        if (!Number.isFinite(w[k])) return `Wirkung „${k}“ ist keine Zahl`;
      }
      return '';
    };
    const take = (list, kind, check) =>
      (Array.isArray(list) ? list : []).filter((it) => {
        const why =
          !it || typeof it.id !== 'string' || !it.id
            ? 'id fehlt'
            : seen.has(it.id)
              ? 'id doppelt'
              : !it.name
                ? 'name fehlt'
                : check(it);
        if (why) {
          problems.push(`${kind} „${(it && (it.name || it.id)) || '?'}“: ${why}`);
          return false;
        }
        seen.add(it.id);
        return true;
      });
    const finds = take(src && src.funde, 'Fund', (it) =>
      !isRange(it.ort, 0, 100)
        ? 'ort muss zwei Zahlen von 0 bis 100 haben'
        : !isRange(it.tiefe, 0, 1)
          ? 'tiefe muss zwei Zahlen von 0 bis 1 haben'
          : !(it.haeufig > 0)
            ? 'haeufig muss größer als 0 sein'
            : !Number.isFinite(it.wert)
              ? 'wert fehlt'
              : !Array.isArray(it.bild) || !it.bild.length || !it.farben
                ? 'bild oder farben fehlt'
                : it.form !== undefined &&
                    !(
                      Array.isArray(it.form) &&
                      it.form.length &&
                      it.form.length <= 5 &&
                      it.form.every(
                        (r) => typeof r === 'string' && r.length <= 5 && /^[X.]*$/.test(r),
                      ) &&
                      it.form.some((r) => r.includes('X'))
                    )
                  ? 'form darf nur X und Punkt enthalten, höchstens 5 mal 5'
                  : effectError(it.wirkung),
    );
    const upgrades = take(src && src.ausbauten, 'Ausbau', (it) =>
      !Array.isArray(it.stufen) || !it.stufen.length
        ? 'stufen fehlen'
        : it.bild && !it.farben
          ? 'farben fehlen'
          : it.stufen
              .map((s) =>
                !Number.isFinite(s.preis)
                  ? 'preis fehlt'
                  : s.material !== undefined && typeof s.material !== 'string'
                    ? 'material muss die id eines Funds sein'
                    : effectError(s.wirkung),
              )
              .find(Boolean) || '',
    );
    return {
      start: {
        oel: 110,
        breite: 2,
        hoehe: 2,
        licht: 0,
        haken: 0,
        schnur: 0,
        tempo: 0,
        ruhe: 0,
        schimmer: 0,
        kompass: 0,
        mondglas: 0,
        ...(src && src.start),
      },
      finds,
      upgrades,
    };
  }
  let IT = readItems(ITEMS);
  const findOf = (id) => IT.finds.find((f) => f.id === id);
  // ---------- Spielstand ----------
  const EMPTY = () => ({
    v: 1,
    glimmer: 0,
    ausbauten: {},
    buch: {},
    ladung: [],
    wrack: null,
    fahrten: 0,
    boot: 'kutter',
    runden: 0,
  });
  function loadSave() {
    try {
      const s = JSON.parse(host.saved);
      return s && s.v === 1 ? { ...EMPTY(), ...s } : EMPTY();
    } catch {
      return EMPTY();
    }
  }
  let S = loadSave();
  // Mit dem Anzünden beginnt die nächste Runde: Der Turm braucht wieder vier Stücke. Das Leuchtfeuer
  // brennt nur noch in der Nacht danach (S.klar). Ausbauten, Glimmer, Sammelbuch und Boote bleiben
  function nextRound() {
    S.feuer = 0;
    for (const f of IT.finds) if (f.einmalig) delete S.buch[f.id];
  }
  if (S.feuer === 2) {
    // Spielstand von früher, da blieb das Leuchtfeuer an und die Stücke im Regal
    S.runden = Math.max(1, S.runden || 0);
    nextRound();
  }
  if (S.leih === 2) S.leih = 1; // mitten in der Fahrt zugemacht: Das Glas ist noch ganz, das Boot liegt wieder am Steg
  const store = () => host.save(JSON.stringify(S));
  function stats() {
    const r = { ...IT.start },
      add = (w) => {
        for (const k in w || {}) r[k] += w[k];
      };
    for (const f of IT.finds) if (S.buch[f.id]) add(f.wirkung);
    for (const u of IT.upgrades)
      for (let i = 0; i < Math.min(S.ausbauten[u.id] || 0, u.stufen.length); i++)
        add(u.stufen[i].wirkung);
    r.licht = clamp(Math.round(r.licht), 0, 3);
    r.breite = clamp(Math.round(r.breite), 1, 6);
    r.hoehe = clamp(Math.round(r.hoehe), 1, 5);
    return r;
  }
  let ST = stats(),
    oil = ST.oel;
  // ==================== Pixelschrift: Zeile 0 bis 1 Punkte über Großbuchstaben, 2 bis 8 Buchstabe, 9 bis 10 Unterlänge ====================
  const FONT = {};
  {
    const G = (top, src) => {
      for (const line of src.trim().split('\n')) {
        const [ch, ...rows] = line.trim().split(/\s+/);
        FONT[ch] = { w: rows[0].length, top, rows };
      }
    };
    G(
      2,
      `A .###. #...# #...# ##### #...# #...# #...#
B ####. #...# #...# ####. #...# #...# ####.
C .###. #...# #.... #.... #.... #...# .###.
D ####. #...# #...# #...# #...# #...# ####.
E #### #... #... ###. #... #... ####
F #### #... #... ###. #... #... #...
G .###. #...# #.... #.### #...# #...# .###.
H #...# #...# #...# ##### #...# #...# #...#
I ### .#. .#. .#. .#. .#. ###
J ..## ...# ...# ...# ...# #..# .##.
K #...# #..#. #.#.. ##... #.#.. #..#. #...#
L #... #... #... #... #... #... ####
M #...# ##.## #.#.# #.#.# #...# #...# #...#
N #...# ##..# ##..# #.#.# #..## #..## #...#
O .###. #...# #...# #...# #...# #...# .###.
P ####. #...# #...# ####. #.... #.... #....
Q .###. #...# #...# #...# #.#.# #..#. .##.#
R ####. #...# #...# ####. #.#.. #..#. #...#
S .#### #.... #.... .###. ....# ....# ####.
T ##### ..#.. ..#.. ..#.. ..#.. ..#.. ..#..
U #...# #...# #...# #...# #...# #...# .###.
V #...# #...# #...# .#.#. .#.#. .#.#. ..#..
W #...# #...# #...# #.#.# #.#.# ##.## #...#
X #...# #...# .#.#. ..#.. .#.#. #...# #...#
Y #...# #...# .#.#. ..#.. ..#.. ..#.. ..#..
Z ##### ....# ...#. ..#.. .#... #.... #####
b #... #... ###. #..# #..# #..# ###.
d ...# ...# .### #..# #..# #..# .###
f .## #.. ### #.. #.. #.. #..
h #... #... ###. #..# #..# #..# #..#
i # . # # # # #
j .# .. .# .# .# .# .# .# #.
k #... #... #..# #.#. ##.. #.#. #..#
l #. #. #. #. #. #. .#
t .#. .#. ### .#. .#. .#. ..#
ß .##. #..# #..# #.#. #..# #..# #.#.
0 .##. #..# #..# #..# #..# #..# .##.
1 .#. ##. .#. .#. .#. .#. ###
2 .##. #..# ...# ..#. .#.. #... ####
3 ###. ...# ...# .##. ...# ...# ###.
4 #..# #..# #..# #### ...# ...# ...#
5 #### #... ###. ...# ...# #..# .##.
6 .##. #... #... ###. #..# #..# .##.
7 #### ...# ...# ..#. ..#. .#.. .#..
8 .##. #..# #..# .##. #..# #..# .##.
9 .##. #..# #..# .### ...# ...# .##.
! # # # # # . #
? .##. #..# ...# ..#. .#.. .... .#..
( .# #. #. #. #. #. .#
) #. .# .# .# .# .# #.
/ ..# ..# .#. .#. .#. #.. #..
“ #.# #.#
" #.# #.#
’ # #
' # #`,
    );
    G(
      4,
      `a .##. ...# .### #..# .###
c .## #.. #.. #.. .##
e .##. #..# #### #... .###
g .### #..# #..# #..# .### ...# .##.
m ####. #.#.# #.#.# #.#.# #.#.#
n ###. #..# #..# #..# #..#
o .##. #..# #..# #..# .##.
p ###. #..# #..# #..# ###. #... #...
q .### #..# #..# #..# .### ...# ...#
r #.# ##. #.. #.. #..
s .### #... .##. ...# ###.
u #..# #..# #..# #..# .###
v #...# #...# .#.#. .#.#. ..#..
w #...# #.#.# #.#.# #.#.# .#.#.
x #..# #..# .##. #..# #..#
y #..# #..# #..# #..# .### ...# .##.
z #### ...# .##. #... ####
+ ... .#. ### .#. ...
× ... #.# .#. #.# ...
: . # . . #
- .... .... ###. .... ....
– .... .... #### .... ....
· . . # . .
% #..# ...# .##. #... #..#
< ..# .#. #.. .#. ..#
> #.. .#. ..# .#. #..`,
    );
    G(
      8,
      `. #
, .# #.
; .# #.
„ #.# #.#
… #.#.#`,
    );
    for (const [u, b] of ['äa', 'öo', 'üu', 'ÄA', 'ÖO', 'ÜU']) {
      const f = FONT[b],
        up = b < 'a',
        R = Array.from({ length: 11 }, () => '.'.repeat(f.w));
      f.rows.forEach((r, i) => (R[f.top + i] = r));
      const dots = f.w === 5 ? '.#.#.' : '#..#';
      R[up ? 0 : 2] = dots;
      FONT[u] = { w: f.w, top: 0, rows: R };
    }
  }
  const textW = (s) => {
      let w = 0;
      for (const ch of s) w += ch === ' ' ? 3 : (FONT[ch] || FONT['?']).w + 1;
      return Math.max(0, w - 1);
    },
    tCache = new Map();
  function text(c, s, x, y, col = '#f0e2c0', shadow = 'rgba(18,12,28,0.85)') {
    s = String(s);
    if (!s) return 0;
    const key = col + shadow + s;
    let t = tCache.get(key);
    if (!t) {
      if (tCache.size > 500) tCache.clear();
      t = document.createElement('canvas');
      t.width = textW(s) + 1;
      t.height = 12;
      const k = t.getContext('2d');
      for (const [dx, dy, cc] of shadow
        ? [
            [0, 1, shadow],
            [0, 0, col],
          ]
        : [[0, 0, col]]) {
        k.fillStyle = cc;
        let px = dx;
        for (const ch of s) {
          if (ch === ' ') {
            px += 3;
            continue;
          }
          const f = FONT[ch] || FONT['?'];
          f.rows.forEach((r, j) => {
            for (let i = 0; i < r.length; i++)
              if (r[i] === '#') k.fillRect(px + i, f.top + j + dy, 1, 1);
          });
          px += f.w + 1;
        }
      }
      tCache.set(key, t);
    }
    c.drawImage(t, Math.round(x), Math.round(y));
    return t.width;
  }
  const wrap = (s, w) => {
    const out = [];
    let l = '';
    for (const word of String(s).split(/ (?!\d+\b)/)) {
      const n = l ? l + ' ' + word : word;
      if (l && textW(n) > w) {
        out.push(l);
        l = word;
      } else l = n;
    }
    if (l) out.push(l);
    return out;
  };
  const centerText = (c, s, cx, y, col, sh) => text(c, s, cx - textW(s) / 2, y, col, sh);
  // ==================== Bausteine: Holzschild, Papier, Taste ====================
  const Q = (c, x, y, w, h, col) => {
    c.fillStyle = col;
    c.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  };
  const WOOD = {
      edge: '#1c1326',
      dark: '#38242e',
      body: '#573a40',
      lite: '#7a5248',
      top: '#a07258',
      nail: '#d8b25a',
    },
    INK = '#3a2430',
    PAPER = '#d6c69c';
  // Schilder sind modelliertes Treibholz: krumme Kanten, Risse, Moos. Draußen liegt Mondlicht darauf, in der Hütte und im Boot Lampenlicht
  const signCache = new Map();
  function signPic(w, h, o) {
    const warm = ui === 'hut' || ui === 'book' || ui === 'pack',
      kind = o.plain === 'kiste' ? 'k' : o.plain ? 'p' : 's',
      key = [w, h, warm, kind, !!o.hot, !!o.rope, !!o.drift, o.v || 0].join();
    let c = signCache.get(key);
    if (c) return c;
    if (signCache.size > 90) signCache.clear();
    const M = 6,
      s = sculpt(w + M * 2, h + M * 2),
      sd = w * 7 + h + (o.v || 0) * 37,
      mat = warm ? 'wood' : 'bark',
      rough = kind === 'k' ? 0 : o.drift ? 3.4 : 2.2,
      L = (y) => Math.round((vn(y / 3, sd, 71) - 0.35) * rough),
      Rr = (y) => Math.round((vn(y / 3, sd, 72) - 0.35) * rough),
      U = (x2) => Math.round((vn(x2 / 13, sd, 73) - 0.5) * (kind === 'k' ? 0 : 2.2)),
      D = (x2) => Math.round((vn(x2 / 11, sd, 74) - 0.5) * (kind === 'k' ? 0 : 2.4)),
      crack = Math.round(h * (0.35 + hash(sd, 1) * 0.3)),
      cl = 7 + hash(sd, 2) * Math.min(16, w * 0.14),
      side = hash(sd, 3) < 0.5;
    for (let y = -1; y <= h; y++)
      for (let x2 = -1; x2 <= w; x2++) {
        const a = x2 - L(y),
          b = w - 1 - Rr(y) - x2,
          t = y - U(x2),
          u = h - 1 - D(x2) - y,
          e = Math.min(a, b, t, u);
        if (e < 0 || a + t < 2 || b + t < 2 || a + u < 2 || b + u < 2) continue;
        const g1 = vn(x2 / 17, (y + U(x2)) * 0.85, sd % 97),
          mid = e > 3 ? 0.55 : 1,
          k = side ? a : b,
          cr =
            kind !== 'k' &&
            h < 60 &&
            Math.abs(y - crack - Math.round(Math.sin(k / 4))) < 1 &&
            k < cl;
        let bb =
          (g1 < 0.3 ? -0.1 : g1 > 0.72 ? 0.07 : 0) * mid +
          (o.hot ? 0.13 : 0) +
          (a < 3 || b < 3 ? -0.05 : 0);
        if (cr) bb = -0.3;
        if (e === 0) bb = u === 0 || b === 0 ? -0.3 : t === 0 ? 0.08 : -0.12;
        s.px(
          x2 + M,
          y + M,
          a < 2 ? -0.5 : b < 2 ? 0.5 : 0,
          t < 2 ? -0.75 : u < 2 ? 0.7 : 0,
          mat,
          bb,
        );
      }
    if (kind === 's')
      for (const [a, b] of [
        [4, 4],
        [w - 5, 4],
        [4, h - 5],
        [w - 5, h - 5],
      ]) {
        s.px(a + M, b + M, 0, -0.4, 'gold', warm ? 0.1 : 0.16);
        s.px(a + M, b + M + 1, 0, 0, mat, -0.35);
      }
    if (kind === 's' && w > 30) {
      const n = o.drift ? 3 : 2;
      for (let i = 0; i < n; i++) {
        const mx = w * (0.12 + 0.76 * hash(i, sd + 5)),
          ml = 5 + hash(i, sd + 6) * w * 0.09;
        for (let j = -ml; j <= ml; j++) {
          const hh = 1 + Math.round((1 - Math.abs(j / ml)) * 1.6 + hash(j + 40, sd + i) * 0.9),
            xx = Math.round(mx + j);
          if (xx < 3 || xx > w - 4) continue;
          for (let y = 0; y < hh; y++)
            s.px(
              xx + M,
              M + U(xx) - 1 + y,
              0,
              -0.7 + y * 0.4,
              'moss',
              hash(xx, y + sd) * 0.16 - (y === hh - 1 ? 0.14 : 0),
            );
        }
      }
      const lx = side ? w - 3 : 2,
        ly = o.rope ? 1 : h - 3,
        dr = side ? -1 : 1,
        lm = hash(sd, 9) < 0.5 ? 'leaf' : 'autumn';
      for (const [a, b, an] of [
        [0, 0, 0.5],
        [4, -1, -0.4],
        [2, 3, 1.1],
      ])
        s.ell(lx + M + a * dr, ly + M + b, 3, 1.8, lm, {
          a: an * dr,
          b: hash(a, sd) * 0.14 + 0.04,
        });
    }
    c = s.bake(
      warm
        ? [{ x: w * 0.35, y: -40, z: 64, r: Math.max(180, w * 1.1), i: 0.64 }]
        : [{ x: w * 0.4, y: -40, z: 70, r: Math.max(170, w * 1.1), i: 0.56, tint: 0x5a6ea8 }],
      0.13,
      0.08,
    );
    signCache.set(key, c);
    return c;
  }
  function wood(c, x, y, w, h, o = {}) {
    x = Math.round(x);
    y = Math.round(y);
    w = Math.round(w);
    h = Math.round(h);
    if (o.rope)
      for (const rx of [x + 9, x + w - 11]) {
        for (let j = 0; j < y + 2; j++) {
          Q(c, rx + (j % 4 > 1 ? 1 : 0), j, 1, 1, j % 4 < 2 ? '#8a7450' : '#4e3f34');
          if (j % 9 === 4) Q(c, rx + (j % 2 ? -2 : 2), j, 2, 1, '#335a48');
        }
      }
    c.globalAlpha *= 1;
    c.drawImage(signPic(w, h, o), x - 6, y - 6);
    if (o.rope)
      for (const rx of [x + 9, x + w - 11]) {
        Q(c, rx - 1, y + 1, 4, 2, '#8a7450');
        Q(c, rx - 1, y + 3, 4, 1, '#3a2830');
      }
    if (o.hot) frameHot(c, x, y, w, h);
  }
  function frameHot(c, x, y, w, h) {
    const a = 1 + (Math.floor(T * 3) % 2);
    for (const [sx, sy] of [
      [0, 0],
      [1, 0],
      [0, 1],
      [1, 1],
    ]) {
      const px = sx ? x + w + a - 1 : x - a,
        py = sy ? y + h + a - 1 : y - a;
      Q(c, sx ? px - 4 : px, py, 5, 1, '#ffe0a0');
      Q(c, px, sy ? py - 4 : py, 1, 5, '#ffe0a0');
    }
  }
  const paperCache = new Map();
  function paper(c, x, y, w, h) {
    x = Math.round(x);
    y = Math.round(y);
    w = Math.round(w);
    h = Math.round(h);
    const key = w * 1000 + h;
    let p = paperCache.get(key);
    if (!p) {
      if (paperCache.size > 60) paperCache.clear();
      p = document.createElement('canvas');
      p.width = w + 4;
      p.height = h + 4;
      const k = p.getContext('2d'),
        big = w > 60,
        cut = (a, b) => {
          const l = big ? Math.floor(vn(b / 2.5, w, 81) * 2.2) : 0,
            r = big ? Math.floor(vn(b / 2.5, h, 82) * 2.2) : 0,
            u = big ? Math.floor(vn(a / 9, w, 83) * (h > 60 ? 1.9 : 1.6)) : 0,
            d = big ? Math.floor(vn(a / (h > 60 ? 4 : 9), h, 84) * (h > 60 ? 2.4 : 1.7)) : 0,
            A = a - l,
            B = w - 1 - r - a,
            C = b - u,
            D = h - 1 - d - b;
          return Math.min(A, B, C, D) < 0 || A + C < 2 || B + C < 2 || A + D < 2 || B + D < 2
            ? -1
            : Math.min(A * 1.01, B, C, D);
        };
      for (let b = 0; b < h; b++)
        for (let a = 0; a < w; a++)
          if (cut(a, b) >= 0) Q(k, a + 2, b + 2, 1, 1, 'rgba(12,8,20,0.4)');
      for (let b = 0; b < h; b++)
        for (let a = 0; a < w; a++) {
          const e = cut(a, b);
          if (e < 0) continue;
          const n = vn(a / 9, b / 7, (w % 50) + 85),
            low = b > h - 4;
          let col = n < 0.17 ? '#cfbe92' : n > 0.84 ? '#dccea6' : '#d6c69c';
          if (e < 1) col = b < h / 2 && a < w - 3 ? '#efe4c0' : '#a08a62';
          else if (e < 2 && (low || a > w - 5)) col = '#bda87c';
          else if (big && h > 60 && b === h >> 1) col = '#c6b488';
          else if (big && h > 60 && b === (h >> 1) + 1) col = '#e2d6b2';
          Q(k, a, b, 1, 1, col);
        }
      paperCache.set(key, p);
    }
    c.drawImage(p, x, y);
  }
  function keycap(c, x, y, s) {
    const w = Math.max(9, textW(s) + 6);
    Q(c, x + 1, y, w - 2, 12, '#241822');
    Q(c, x, y + 1, w, 10, '#241822');
    Q(c, x + 1, y + 1, w - 2, 8, '#d0bfa2');
    Q(c, x + 2, y + 1, w - 4, 1, '#f4ecd0');
    Q(c, x + 1, y + 2, 1, 6, '#e8dcbe');
    Q(c, x + 1, y + 9, w - 2, 2, '#86705e');
    text(c, s, x + (w - textW(s)) / 2, y, INK, '');
    return w;
  }
  function star(c, x, y, col = '#ffdf96') {
    Q(c, x + 3, y, 1, 7, col);
    Q(c, x, y + 3, 7, 1, col);
    Q(c, x + 2, y + 2, 3, 3, '#fff6d8');
  }
  let zones = [],
    hot = null,
    mouse = [-99, -99],
    mouseIn = false;
  const zone = (id, x, y, w, h, act) => zones.push({ id, x, y, w, h, act }),
    hit = (px, py) =>
      [...zones].reverse().find((z) => px >= z.x && px < z.x + z.w && py >= z.y && py < z.y + z.h);
  // ==================== Laderaum: Formen, Drehen, Packen ====================
  const CELL = 14,
    formOf = (f) => (f && f.form ? f.form : ['X']),
    cellsOf = (f, r) => {
      let F = formOf(f),
        h = F.length,
        w = Math.max(...F.map((s) => s.length)),
        out = [];
      F.forEach((s, y) =>
        [...s].forEach((ch, x) => {
          if (ch === 'X') out.push([x, y]);
        }),
      );
      for (let k = 0; k < r; k++) {
        out = out.map(([x, y]) => [h - 1 - y, x]);
        [w, h] = [h, w];
      }
      return { c: out, w, h };
    };
  const gridW = () => ST.breite,
    gridH = () => ST.hoehe,
    blocked = (list, it) => {
      const m = cellsOf(findOf(it.id), it.r),
        hits = new Set();
      for (const [cx, cy] of m.c) {
        const X = it.x + cx,
          Y = it.y + cy;
        if (X < 0 || Y < 0 || X >= gridW() || Y >= gridH()) return null;
        for (const o of list)
          for (const [ox, oy] of cellsOf(findOf(o.id), o.r).c)
            if (o.x + ox === X && o.y + oy === Y) hits.add(o);
      }
      return hits;
    },
    fits = (list, it) => {
      const b = blocked(list, it);
      return !!b && b.size === 0;
    };
  function autoFit(list, id) {
    for (let r = 0; r < 4; r++)
      for (let y = 0; y < gridH(); y++)
        for (let x2 = 0; x2 < gridW(); x2++) {
          const it = { id, r, x: x2, y };
          if (fits(list, it)) return it;
        }
    return null;
  }
  // Alte Spielstände und geänderte Items: was passt, bleibt an seinem Platz oder rückt auf. Was nicht mehr passt, gilt als zurückgegeben, Unbekanntes wird verwahrt
  function settleCargo() {
    const ok = [],
      over = [];
    for (const e of S.ladung) {
      const it = typeof e === 'string' ? { id: e } : { ...e },
        f = findOf(it.id);
      if (!f) {
        (S.verwahrt = S.verwahrt || []).push(it.id);
        continue;
      }
      const p =
        Number.isInteger(it.x) && Number.isInteger(it.y) && it.r >= 0 && it.r < 4 && fits(ok, it)
          ? it
          : autoFit(ok, it.id);
      if (p) ok.push(p);
      else over.push(f);
    }
    for (const f of over) {
      S.glimmer += f.wert;
      S.buch[f.id] = (S.buch[f.id] || 0) + 1;
    }
    S.ladung = ok;
  }
  const mainCol = (f) => parseInt(Object.values(f.farben)[0].slice(1), 16),
    bigCache = new Map();
  function rasterOf(f) {
    const im = f.gross || f.bild,
      c = document.createElement('canvas');
    c.width = Math.max(...im.map((r) => r.length));
    c.height = im.length;
    const k = c.getContext('2d');
    im.forEach((row, j) =>
      [...row].forEach((ch, i) => {
        if (f.farben[ch]) {
          k.fillStyle = f.farben[ch];
          k.fillRect(i, j, 1, 1);
        }
      }),
    );
    return c;
  }
  function bigPic(f, r) {
    const key = f.id + r;
    let c = bigCache.get(key);
    if (c) return c;
    const m0 = cellsOf(f, 0),
      base = document.createElement('canvas');
    base.width = m0.w * CELL;
    base.height = m0.h * CELL;
    const k = base.getContext('2d'),
      has = (x, y) => m0.c.some((p) => p[0] === x && p[1] === y),
      col = mainCol(f),
      bg = css(mix(col, 0x1c1326, 0.66)),
      rim = css(mix(col, 0xfff0d0, 0.25));
    for (const [x, y] of m0.c) {
      const X = x * CELL,
        Y = y * CELL;
      k.fillStyle = bg;
      k.fillRect(X, Y, CELL, CELL);
      k.fillStyle = rim;
      if (!has(x, y - 1)) k.fillRect(X, Y, CELL, 1);
      if (!has(x - 1, y)) k.fillRect(X, Y, 1, CELL);
      k.fillStyle = css(mix(col, 0x1c1326, 0.4));
      if (!has(x, y + 1)) k.fillRect(X, Y + CELL - 1, CELL, 1);
      if (!has(x + 1, y)) k.fillRect(X + CELL - 1, Y, 1, CELL);
    }
    const im = rasterOf(f);
    let px = Math.round((base.width - im.width) / 2),
      py = Math.round((base.height - im.height) / 2);
    if (!f.gross && m0.c.length) {
      const [ax, ay] = m0.c[m0.c.length >> 1];
      px = Math.round(clamp(ax * CELL + (CELL - im.width) / 2, 0, base.width - im.width));
      py = Math.round(ay * CELL + (CELL - im.height) / 2);
    }
    k.drawImage(im, px, py);
    const m = cellsOf(f, r);
    c = document.createElement('canvas');
    c.width = m.w * CELL;
    c.height = m.h * CELL;
    const g2 = c.getContext('2d'),
      src = k.getImageData(0, 0, base.width, base.height),
      dst = g2.createImageData(c.width, c.height),
      a = new Uint32Array(src.data.buffer),
      b = new Uint32Array(dst.data.buffer);
    let w = base.width,
      h = base.height;
    for (let y = 0; y < h; y++)
      for (let x2 = 0; x2 < w; x2++) {
        let X = x2,
          Y = y,
          ww = w,
          hh = h;
        for (let q2 = 0; q2 < r; q2++) {
          [X, Y] = [hh - 1 - Y, X];
          [ww, hh] = [hh, ww];
        }
        b[Y * c.width + X] = a[y * w + x2];
      }
    g2.putImageData(dst, 0, 0);
    bigCache.set(key, c);
    return c;
  }
  function crate(c, X, Y, list) {
    const w = gridW() * CELL;
    Q(c, X - 6, Y + gridH() * CELL + 3, w + 14, 3, 'rgba(8,6,16,0.4)');
    rack(c, X, Y, gridW(), gridH(), list);
  }
  // ---------- Packen: nach jedem Fund, oder jederzeit mit L ----------
  let ui = null,
    pack = null;
  const hutOpen = () => ui === 'hut' || ui === 'book';
  function openPack(ids, src) {
    pack = {
      list: S.ladung.map((o) => ({ ...o })),
      queue: ids.filter(findOf),
      lost: ids.filter((i) => !findOf(i)),
      deck: [],
      over: [],
      src,
      hand: null,
      cx: 0,
      cy: 0,
      shake: 0,
      end: 0,
      t: 0,
      isNew: new Set(ids.filter((i) => !S.buch[i])),
      seen: null,
    };
    ui = 'pack';
    sayT = 0;
    hold = false;
    dir = 0;
    keys.clear();
    nextHand();
  }
  function nextHand() {
    const p = pack;
    if (p.hand) return;
    const id = p.queue.shift(),
      d = id ? null : p.deck.shift();
    if (id || d) {
      const e = id ? { id, r: 0 } : d,
        free = autoFit(p.list, e.id);
      p.hand = { id: e.id, r: free ? free.r : e.r };
      if (free) {
        p.cx = free.x;
        p.cy = free.y;
      }
      clampHand();
      p.seen = e.id;
      const f = findOf(e.id);
      live(`${f.name}. ${f.text || ''} ${free ? '' : 'Im Lagerraum ist dafür gerade kein Platz.'}`);
    } else if (p.src !== 'look') p.end = 0.45;
  }
  function clampHand() {
    const p = pack,
      m = p.hand ? cellsOf(findOf(p.hand.id), p.hand.r) : { w: 1, h: 1 };
    p.cx = clamp(p.cx, 0, Math.max(0, gridW() - m.w));
    p.cy = clamp(p.cy, 0, Math.max(0, gridH() - m.h));
  }
  function packPut() {
    const p = pack;
    if (p.end) return;
    if (!p.hand) {
      const at = p.list.find((o) =>
        cellsOf(findOf(o.id), o.r).c.some(([a, b]) => o.x + a === p.cx && o.y + b === p.cy),
      );
      if (at) {
        p.list = p.list.filter((o) => o !== at);
        p.hand = { id: at.id, r: at.r };
        p.cx = at.x;
        p.cy = at.y;
        p.seen = at.id;
        clampHand();
      }
      return;
    }
    const it = { ...p.hand, x: p.cx, y: p.cy },
      b = blocked(p.list, it);
    if (b && !b.size) {
      p.list.push(it);
      p.hand = null;
      p.pop = { it, t: T };
      nextHand();
    } else if (b && b.size) {
      const o = b.values().next().value;
      p.list = p.list.filter((v) => v !== o);
      p.deck.push(p.hand);
      p.hand = { id: o.id, r: o.r };
      p.seen = o.id;
      clampHand();
    } else p.shake = 0.3;
  }
  function packTurn() {
    const p = pack;
    if (p.hand && !p.end) {
      p.hand.r = (p.hand.r + 1) % 4;
      clampHand();
    }
  }
  function packDrop() {
    const p = pack;
    if (p.hand && !p.end) {
      p.over.push(p.hand.id);
      p.hand = null;
      nextHand();
    }
  }
  function packDone() {
    const p = pack;
    if (p.hand || p.queue.length || p.deck.length) {
      p.shake = 0.3;
      return;
    }
    closePack();
  }
  function closePack() {
    const p = pack;
    S.ladung = p.list;
    const back = [...p.over, ...p.lost];
    if (p.src && p.src.wreck)
      S.wrack = back.length ? { x: S.wrack ? S.wrack.x : x, ids: back } : null;
    if (back.some(findOf))
      spots.push(
        p.src && p.src.wreck
          ? { ...p.src, ids: back }
          : {
              sx: lureScr() - 0.82 * (80 - x),
              dep: (p.src && p.src.dep) || 0.8,
              ids: back,
              heavy: 0,
            },
      );
    store();
    ui = null;
    pack = null;
    if (p.over.length) say('Es sinkt zurück und schimmert weiter.', 3);
  }
  function drawPack(dt) {
    const p = pack,
      c = g;
    const [X, Y] = packXY(),
      [mw, mh] = holdMax(),
      sh = p.shake > 0 ? Math.round(Math.sin(T * 60) * 2) : 0;
    drawHoldBack(c);
    const bob = Math.round(Math.sin(T * 0.8) * 1.1);
    c.save();
    c.translate(0, bob);
    drawKutter(c, bob);
    rack(c, X, Y, mw, mh, p.list);
    if (p.pop && T - p.pop.t < 0.25) {
      const m = cellsOf(findOf(p.pop.it.id), p.pop.it.r);
      c.fillStyle = `rgba(255,246,216,${(0.6 * (1 - (T - p.pop.t) / 0.25)).toFixed(2)})`;
      for (const [a, b] of m.c)
        c.fillRect(X + (p.pop.it.x + a) * CELL, Y + (p.pop.it.y + b) * CELL, CELL, CELL);
    }
    if (p.hand) {
      const f = findOf(p.hand.id),
        m = cellsOf(f, p.hand.r),
        b = blocked(p.list, { ...p.hand, x: p.cx, y: p.cy }),
        rgb = !b ? '232,88,58' : b.size ? '255,192,112' : '143,214,160';
      for (const [a, d] of m.c) {
        c.fillStyle = `rgba(${rgb},0.35)`;
        c.fillRect(X + (p.cx + a) * CELL, Y + (p.cy + d) * CELL, CELL, CELL);
      }
      const lift = 4 + Math.round(Math.sin(T * 4));
      c.globalAlpha = 0.35;
      c.fillStyle = '#05040c';
      for (const [a, d] of m.c)
        c.fillRect(X + (p.cx + a) * CELL + sh + 2, Y + (p.cy + d) * CELL + 2, CELL, CELL);
      c.globalAlpha = 1;
      c.drawImage(bigPic(f, p.hand.r), X + p.cx * CELL + sh, Y + p.cy * CELL - lift);
      for (const [a, d] of m.c)
        for (const [ex, ey, ew, eh, nx, ny] of [
          [0, 0, CELL, 1, 0, -1],
          [0, CELL - 1, CELL, 1, 0, 1],
          [0, 0, 1, CELL, -1, 0],
          [CELL - 1, 0, 1, CELL, 1, 0],
        ])
          if (!m.c.some((q2) => q2[0] === a + nx && q2[1] === d + ny))
            Q(
              c,
              X + (p.cx + a) * CELL + ex + sh,
              Y + (p.cy + d) * CELL + ey - lift,
              ew,
              eh,
              `rgb(${rgb})`,
            );
    } else if (!p.end) {
      Q(c, X + p.cx * CELL, Y + p.cy * CELL, CELL, 1, '#ffe0a0');
      Q(c, X + p.cx * CELL, Y + p.cy * CELL + CELL - 1, CELL, 1, '#ffe0a0');
      Q(c, X + p.cx * CELL, Y + p.cy * CELL, 1, CELL, '#ffe0a0');
      Q(c, X + p.cx * CELL + CELL - 1, Y + p.cy * CELL, 1, CELL, '#ffe0a0');
    }
    zone('grid', X - 30, Y - 30, gridW() * CELL + 60, gridH() * CELL + 60, () => {
      packPut();
    });
    const wait = [...p.queue, ...p.deck.map((d) => d.id)];
    if (wait.length) {
      let wx = 184;
      for (const id of wait.slice(0, 4)) {
        const im = rasterCached(findOf(id));
        c.drawImage(im, wx, Math.round(deckY(wx + im.width)) - im.height);
        wx += im.width + 3;
      }
    }
    c.restore();
    wood(c, 288, 12, 136, 20, { rope: true });
    centerText(c, p.src === 'look' ? 'Lagerraum' : 'Wohin damit?', 356, 16);
    // Zettel mit dem Fund
    const f = findOf(p.seen) || null,
      px = 272,
      py = 42;
    paper(c, px, py, 176, 112);
    if (f) {
      const pic = bigPic(f, 0);
      c.drawImage(pic, px + 10, py + 10);
      const tx = px + 20 + pic.width;
      wrap(f.name, 166 - pic.width - 20).forEach((l, i) =>
        text(c, l, tx, py + 9 + i * 11, INK, ''),
      );
      if (p.isNew.has(f.id)) {
        const ny = py + 9 + wrap(f.name, 166 - pic.width - 20).length * 11;
        text(c, 'neu!', tx, ny, '#a83a2c', '');
      }
      const side = pic.height > 32,
        head = wrap(f.name, 166 - pic.width - 20).length + (p.isNew.has(f.id) ? 1 : 0),
        ty = py + (side ? 13 + head * 11 : 46);
      wrap(f.text || '', side ? 146 - pic.width : 156)
        .slice(0, Math.floor((py + 94 - ty) / 11))
        .forEach((l, i) => text(c, l, side ? tx : px + 10, ty + i * 11, INK, ''));
      /* hohe Funde: Text daneben statt darunter */ star(c, px + 10, py + 97, '#a86a24');
      text(c, `${f.wert} Glimmer`, px + 21, py + 95, INK, '');
      const n = cellsOf(f, 0).c.length;
      text(
        c,
        `${n} ${n === 1 ? 'Feld' : 'Felder'}`,
        px + 166 - textW(`${n} ${n === 1 ? 'Feld' : 'Felder'}`),
        py + 95,
        INK,
        '',
      );
    } else {
      text(c, 'Nimm etwas in die Hand,', px + 10, py + 12, INK, '');
      text(c, 'um es umzuräumen.', px + 10, py + 23, INK, '');
    }
    const rows = p.hand
      ? [
          ['Leer', 'Ablegen', 'put', packPut],
          ['R', 'Drehen', 'turn', packTurn],
          ['X', 'Über Bord', 'drop', packDrop],
        ]
      : [
          ['Leer', 'Nehmen', 'put', packPut],
          ['Esc', 'Fertig', 'done', packDone],
        ];
    let by = 166;
    for (const [k, l, id, act] of rows) {
      const on = hot === id;
      wood(c, 300, by, 112, 19, { hot: on, v: 1 + rows.findIndex((r) => r[2] === id) });
      const kw = keycap(c, 310, by + 3, k);
      text(c, l, 316 + kw, by + 4);
      zone(id, 300, by, 112, 19, act);
      by += 24;
    }
  }
  const rCache = new Map(),
    rasterCached = (f) => {
      let c = rCache.get(f.id);
      if (!c) rCache.set(f.id, (c = rasterOf({ farben: f.farben, bild: f.bild })));
      return c;
    };
  // ==================== Anzeige unterwegs ====================
  let shownGlim = 0;
  const live = (t) => host.tell(t);
  function bellNow() {
    const p1 = app === 'ask' ? askT % 2.8 : askT < 3 ? -1 : askT % 3,
      nS = !bellRings() ? 0 : app === 'ask' ? 3 : app === 'done' ? 1 : 0,
      h1 = clamp(Math.floor(p1 / 0.5), 0, nS - 1),
      s1 = p1 - h1 * 0.5;
    return {
      on: nS > 0,
      sw: nS && s1 >= 0 && s1 < 0.8 ? Math.sin(s1 * 12) * (1 - s1 / 0.8) * 1.5 : 0,
      k: nS && s1 >= 0 && s1 < 0.8 ? 1 - s1 / 0.8 : 0,
    };
  }
  function bellPic(c, x, y, b) {
    for (let j = 0; j < 9; j++) {
      const w = [0, 1, 2, 2, 3, 3, 3, 4, 0][j],
        dx = Math.round(b.sw * j * 0.45);
      Q(c, x + dx - w, y + j, w * 2 + 1, 1, j === 8 ? '#2a2030' : '#b8924c');
      if (w > 1) Q(c, x + dx + w - 1, y + j, 1, 1, '#f0d084');
    }
    if (b.k > 0.1)
      for (const d of [-1, 1])
        for (let a = -2; a <= 2; a++)
          Q(
            c,
            x + d * (7 + (1 - b.k) * 5 - Math.abs(a) * 0.5),
            y + 4 + a,
            1,
            1,
            `rgba(255,226,160,${b.k.toFixed(2)})`,
          );
  }
  function drawHud() {
    const c = g;
    if (ghostT) return;
    wood(c, 8, 8, 104, 20, { rope: true });
    {
      Q(c, 15, 12, 5, 1, '#8a7da0');
      Q(c, 14, 13, 7, 9, '#241c30');
      const k = oil / ST.oel;
      Q(c, 15, 14, 5, 7, '#12101e');
      if (oil > 0) {
        Q(c, 16, 15, 3, 5, oil < 25 && Math.floor(T * 4) % 2 ? '#8a3a28' : '#ffc868');
        Q(c, 17, 16, 1, 3, '#fff4c8');
      }
      Q(c, 27, 13, 76, 9, '#17101a');
      Q(c, 26, 14, 78, 7, '#17101a');
      Q(c, 27, 14, 76, 7, '#16202a');
      const w = Math.round(76 * k);
      if (w) {
        const low = oil < 25;
        Q(c, 27, 14, w, 7, low ? '#9c3a2c' : '#a8662c');
        Q(c, 27, 14, w, 4, low ? '#c8553a' : '#d08a3c');
        Q(c, 27, 15, w, 1, low ? '#f09068' : '#f2c878');
        Q(c, 27 + w - 1, 14 + (Math.floor(T * 2) % 2), 1, 6, '#ffe6a8');
        for (let i = 0; i < 3; i++) {
          const bx = 30 + ((hash(i, 650) * 70 + T * (2 + i)) % 72);
          if (bx < 25 + w) Q(c, bx, 17 + (i % 2) * 2, 1, 1, '#ffe6a8');
        }
      }
      Q(c, 29, 14, 70, 1, 'rgba(200,226,220,0.35)');
      for (const bx of [25, 103]) {
        Q(c, bx, 13, 3, 9, '#906434');
        Q(c, bx, 13, 1, 9, '#dcb050');
      }
      for (let i = 1; i < 4; i++) Q(c, 27 + i * 19, 18, 1, 3, 'rgba(255,240,210,0.35)');
    }
    {
      const cs = 6,
        w = gridW() * cs,
        h = gridH() * cs;
      for (const rx of [15, 10 + w])
        for (let j = 27; j < 34; j++) Q(c, rx + (j % 4 > 1 ? 1 : 0), j, 1, 1, '#8a7450');
      wood(c, 8, 32, w + 9, h + 9, { plain: true, hot: hot === 'crate' });
      Q(c, 11, 34, w + 3, h + 3, '#17101a');
      for (let y = 0; y < gridH(); y++)
        for (let x2 = 0; x2 < gridW(); x2++)
          Q(c, 13 + x2 * cs, 35 + y * cs, cs - 1, cs - 1, '#30222f');
      for (const it of S.ladung) {
        const f = findOf(it.id);
        if (!f) continue;
        const m = cellsOf(f, it.r),
          col = css(mainCol(f)),
          li = css(mix(mainCol(f), 0xffffff, 0.35));
        for (const [a, b] of m.c) {
          const X = 13 + (it.x + a) * cs,
            Y = 35 + (it.y + b) * cs,
            R1 = m.c.some((q2) => q2[0] === a + 1 && q2[1] === b),
            D1 = m.c.some((q2) => q2[0] === a && q2[1] === b + 1);
          Q(c, X, Y, cs - (R1 ? 0 : 1), cs - (D1 ? 0 : 1), col);
          Q(c, X, Y, cs - (R1 ? 0 : 1), 1, li);
        }
      }
      if (ph === 'idle') zone('crate', 8, 30, w + 10, h + 12, () => openPack([], 'look'));
    }
    {
      wood(c, 118, 8, 36, 20, { hot: hot === 'optionen', v: 3 });
      const col = hot === 'optionen' ? '#ffe6b0' : '#d0bfa2';
      for (const [a, b, w, h] of [
        [3, 0, 3, 9],
        [0, 3, 9, 3],
        [1, 1, 7, 7],
      ])
        Q(c, 123 + a, 13 + b, w, h, col);
      Q(c, 126, 16, 3, 3, '#38242e');
      keycap(c, 137, 12, 'O');
      zone('optionen', 118, 8, 36, 20, openOptions);
    }
    const gt = String(Math.round(shownGlim)),
      gw = Math.max(40, textW(gt) + 26);
    wood(c, W - 8 - gw, 8, gw, 18, { rope: true });
    star(c, W - 1 - gw, 13);
    text(c, gt, W - 14 - textW(gt), 11, '#ffe6b0');
    let y = 32;
    if (glassAtHand()) {
      const cx = W - 23,
        cy = y + 9;
      Q(c, cx, y - 6, 1, 8, '#6e5840');
      disc2(c, cx, cy, 8, hot === 'glass' ? '#ffe0a0' : WOOD.edge);
      disc2(c, cx, cy, 6, glass ? '#8fd6a0' : '#4f7a86');
      disc2(c, cx - 1, cy - 1, 4, glass ? '#bdf0c4' : '#7fb0b8');
      Q(c, cx - 3, cy - 4, 2, 2, '#fff');
      if (!ST.mondglas)
        for (const [a, b, h] of [
          [1, -6, 3],
          [0, -3, 2],
          [1, -1, 2],
          [-1, 1, 2],
          [0, 3, 3],
          [2, 0, 1],
          [4, 1, 2],
        ])
          Q(c, cx + a, cy + b, 1, h, '#23384a'); // der Sprung im geliehenen Glas
      keycap(c, cx - 24, cy - 6, 'M');
      zone('glass', cx - 26, cy - 9, 36, 19, toggleGlass);
      y += 24;
    }
    if (ST.kompass && x < PIER && spots.some((s) => !s.fake)) {
      const d = spots
          .filter((s) => !s.fake)
          .map((s) => spotScr(s) - lureScr())
          .sort((a, b2) => Math.abs(a) - Math.abs(b2))[0],
        cx = W - 23,
        cy = y + 10,
        near = Math.abs(d) < 20,
        a = near
          ? Math.PI / 2 + Math.sin(T * 9) * 0.4
          : (d < 0 ? Math.PI : 0) + Math.sin(T * 3) * 0.12;
      Q(c, cx, y - 6, 1, 8, '#6e5840');
      disc2(c, cx, cy, 9, '#7a5a34');
      disc2(c, cx, cy, 8, '#c89a50');
      disc2(c, cx, cy, 6, '#e6e2d0');
      for (let i = -5; i <= 5; i++)
        Q(c, cx + Math.cos(a) * i, cy + Math.sin(a) * i, 1, 1, i > 0 ? '#c8503a' : '#46685f');
      Q(c, cx, cy, 1, 1, '#1c1326');
      if (!near) {
        const s = String(Math.round(Math.abs(d) / 8));
        text(c, s, cx - 14 - textW(s), cy - 6, '#ffe6b0');
      }
      y += 26;
    }
    // Die Glocke hängt immer zuunterst: Läutet sie, rückt darüber nichts
    const b = bellNow();
    if (b.on) {
      Q(c, W - 23, y - 6, 1, 8, '#6e5840');
      bellPic(c, W - 23, y + 1, b);
      zone('bell', W - 34, y - 3, 24, 17, () => {
        bellOff = true;
        say('Die Glocke schweigt.', 2);
      });
    }
    if (docked()) {
      const hx = Math.round(boat.win[0] + off(A.shore, x)) - 24,
        hy = WL - 74 + Math.round(Math.sin(T * 2));
      if (hx < W) {
        wood(c, hx, hy, 58, 19, { hot: hot === 'hut' });
        keycap(c, hx + 6, hy + 3, 'H');
        text(c, 'Hütte', hx + 21, hy + 4);
        Q(c, hx + 27, hy + 19, 5, 1, '#8e6c55');
        Q(c, hx + 28, hy + 20, 3, 1, '#6e5145');
        Q(c, hx + 29, hy + 21, 1, 1, '#523a3a');
        zone('hut', hx, hy, 58, 78, openHut);
      }
    }
  }
  function drawSay() {
    if (sayT <= 0 || !sayTxt || hutOpen()) return;
    const ls = wrap(sayTxt, 280),
      w = Math.max(...ls.map(textW)) + 20,
      h = ls.length * 11 + 9,
      up = Math.round(12 * (1 - smooth(clamp(Math.min(sayAge / 0.2, sayT / 0.25), 0, 1))));
    const y = enc ? 40 - up : (ui === 'pack' ? 262 : 252) - h + up;
    wood(g, (W - w) / 2, y, w, h, { drift: true });
    ls.forEach((l, i) => centerText(g, l, W / 2, y + 4 + i * 11));
  }
  // ==================== In der Hütte ====================
  // ---------- Hütte: Formen werden modelliert (Richtung je Pixel), einmal beleuchtet und auf Farbrampen gerastet
  const RAMP = {
    wall: '140d16 1e131c 2a1a24 38232b 4a2f33 5f3f3b 775145',
    wood: '1c111a 2e1b24 472c2e 643f36 875a42 ab7a52 d0a26c',
    bark: '17101a 261a26 3a2830 523a3a 6e5145 8e6c55 b08d6a',
    clay: '25171f 3d2730 5a3a3c 7c5448 a07258 c2946e e0bb8c',
    cream: '3a2f40 5d4d58 85726f ae9a88 d0bfa2 e8dcbe fbf4dc',
    dark: '0f0c16 18131f 241c2a 332836 473a45 625058 84706c',
    grey: '1c1824 2c2633 413844 5a4e57 776a6c 978a83 b8ab9c',
    moss: '101a20 182a2c 243f3a 365848 507355 729063 9cb07a',
    leather: '1f131b 37212a 543331 75493a 996547 bd8757 dcb075',
    red: '2e101e 4e1a2c 743034 9c4a3c bf6a48 dd945c f2c486',
    ochre: '3a2024 5e3626 87542c b07a38 d09a48 e8be68 f8e09c',
    stone: '1a1622 2a2432 3e3644 564c58 726670 928684 b4a89c',
    leaf: '0e1a1e 16292a 21403a 335a48 4e7852 749a60 a4ba78',
    autumn: '2a121c 4a1e26 74302a a04c2e c87238 e49c4c f6c878',
    glass: '16202a 20323a 2e4a50 44686a 648c86 90b4a4 c8dcc4',
    plum: '1a1224 2a1c36 40294a 5a3a5e 7a5274 9c728a c09aa4',
    teal: '0e1c26 163038 22494e 346666 4e8880 78ac98 aed0b0',
    paper: '3a2c34 5e4a48 86705e ae9878 cdb990 e2d4ac f4ecd0',
    gold: '3a2424 62402a 906434 bc8c3e dcb050 f2d27a fff2c0',
    nose: '0a0810 120e18 1c1622 2c2430 4a4050 80748a c8c0cc',
  };
  for (const k in RAMP) RAMP[k] = RAMP[k].split(' ').map((h) => parseInt(h, 16));
  const vn = (x2, y, s = 0) => {
    const xi = Math.floor(x2),
      yi = Math.floor(y),
      u = smooth(x2 - xi),
      v = smooth(y - yi),
      h = (a, b) => hash(a + s * 131, b + s * 57);
    return (
      (h(xi, yi) * (1 - u) + h(xi + 1, yi) * u) * (1 - v) +
      (h(xi, yi + 1) * (1 - u) + h(xi + 1, yi + 1) * u) * v
    );
  };
  function sculpt(w, h, ox = 0) {
    const n = w * h,
      nx = new Float32Array(n),
      ny = new Float32Array(n),
      d = new Float32Array(n),
      m = new Array(n).fill(null);
    const o = {
      w,
      h,
      px(x2, y, X, Y, mat, b = 0) {
        x2 = Math.round(x2) + ox;
        y = Math.round(y);
        if (x2 < 0 || y < 0 || x2 >= w || y >= h) return;
        const i = y * w + x2;
        nx[i] = X;
        ny[i] = Y;
        d[i] = b;
        m[i] = mat;
      },
      // Ellipse; tex(u, v, x, y) darf { m, b, X, Y } liefern oder false (Loch); fur franst den Rand aus
      ell(cx, cy, rx, ry, mat, p = {}) {
        const R = 1 + (p.fur || 0),
          ca = Math.cos(p.a || 0),
          sa = Math.sin(p.a || 0),
          ext = Math.max(rx, ry) * R + 1,
          fl = p.flat || 1;
        for (let y = Math.floor(cy - ext); y <= cy + ext; y++)
          for (let x2 = Math.floor(cx - ext); x2 <= cx + ext; x2++) {
            const dx = x2 - cx,
              dy = y - cy,
              u = (dx * ca + dy * sa) / rx,
              v = (-dx * sa + dy * ca) / ry,
              q2 = u * u + v * v;
            let lim = 1;
            if (p.fur) lim = 1 - p.fur + 2 * p.fur * vn(Math.atan2(v, u) * 7 + 30, 1, 7);
            if (q2 > lim * lim || (p.clip && !p.clip(x2, y))) continue;
            let t = p.tex ? p.tex(u, v, x2, y) : null;
            if (t === false) continue;
            t = t || {};
            o.px(
              x2,
              y,
              (u * ca - v * sa) * 0.95 * fl + (t.X || 0),
              (u * sa + v * ca) * 0.95 * fl + (t.Y || 0),
              t.m || mat,
              (p.b || 0) + (t.b || 0),
            );
          }
      },
      // Schlauch durch Punkte [x, y, r]: Wurzeln, Arme, Ranken
      tube(pts, mat, p = {}) {
        const P = [];
        for (let i = 0; i < pts.length - 1; i++) {
          const a = pts[Math.max(0, i - 1)],
            b = pts[i],
            c = pts[i + 1],
            e = pts[Math.min(pts.length - 1, i + 2)],
            len = Math.max(2, Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) / 1.5));
          for (let k = 0; k < len; k++) {
            const t = k / len,
              f = (j) =>
                0.5 *
                (2 * b[j] +
                  (c[j] - a[j]) * t +
                  (2 * a[j] - 5 * b[j] + 4 * c[j] - e[j]) * t * t +
                  (3 * b[j] - a[j] - 3 * c[j] + e[j]) * t * t * t);
            P.push([f(0), f(1), Math.max(0.5, f(2))]);
          }
        }
        P.push(pts[pts.length - 1]);
        const best = new Map();
        let L = 0;
        P.forEach(([cx, cy, r], i) => {
          if (i) L += Math.hypot(cx - P[i - 1][0], cy - P[i - 1][1]);
          const q2 = P[Math.min(P.length - 1, i + 1)],
            q0 = P[Math.max(0, i - 1)],
            tl = Math.hypot(q2[0] - q0[0], q2[1] - q0[1]) || 1,
            sx = -(q2[1] - q0[1]) / tl,
            sy = (q2[0] - q0[0]) / tl;
          for (let y = Math.floor(cy - r - 1); y <= cy + r + 1; y++)
            for (let x2 = Math.floor(cx - r - 1); x2 <= cx + r + 1; x2++) {
              const dx = x2 - cx,
                dy = y - cy,
                D = Math.hypot(dx, dy);
              if (D > r + 0.2) continue;
              const key = y * 4096 + x2 + 2048,
                had = best.get(key),
                dr = D / r;
              if (had && had[0] <= dr) continue;
              best.set(key, [dr, dx / r, dy / r, L, (dx * sx + dy * sy) / r, x2, y]);
            }
        });
        for (const [, X, Y, l, s, x2, y] of best.values()) {
          if (p.clip && !p.clip(x2, y)) continue;
          const t = p.tex ? p.tex(s, l, x2, y) || {} : {};
          o.px(
            x2,
            y,
            X * 0.95 + (t.X || 0),
            Y * 0.95 + (t.Y || 0),
            t.m || mat,
            (p.b || 0) + (t.b || 0),
          );
        }
      },
      // stehender Zylinder oder flacher Kasten
      cyl(x0, y0, w2, h2, mat, p = {}) {
        for (let y = 0; y < h2; y++) {
          const ins = p.round && (y < p.round || (p.round2 && y >= h2 - p.round2)) ? 1 : 0;
          for (let i = ins; i < w2 - ins; i++) {
            const u = w2 > 1 ? (i / (w2 - 1)) * 2 - 1 : 0,
              t = p.tex ? p.tex(i, y) || {} : {};
            o.px(
              x0 + i,
              y0 + y,
              p.box ? 0 : u * 0.85,
              y === 0 ? -0.6 : 0,
              t.m || mat,
              (p.b || 0) + (t.b || 0),
            );
          }
        }
      },
      shade(cx, cy, rx, ry, k) {
        cx += ox;
        for (let y = Math.max(0, Math.floor(cy - ry)); y <= Math.min(h - 1, cy + ry); y++)
          for (let x2 = Math.max(0, Math.floor(cx - rx)); x2 <= Math.min(w - 1, cx + rx); x2++) {
            const q2 = ((x2 - cx) / rx) ** 2 + ((y - cy) / ry) ** 2;
            if (q2 < 1) d[y * w + x2] -= k * (1 - q2);
          }
      },
      hole(f) {
        for (let y = 0; y < h; y++)
          for (let x2 = 0; x2 < w; x2++) if (f(x2 - ox, y)) m[y * w + x2] = null;
      },
      bake: (...a) => atOnce(o.bakeSteps(...a)),
      *bakeSteps(lights, amb, grain = 0.1) {
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        const k = c.getContext('2d'),
          im = k.createImageData(w, h);
        for (let i = 0; i < n; i++) {
          if (i % (w * 16) === 0) yield;
          if (!m[i]) continue;
          const x2 = i % w,
            y = (i / w) | 0,
            r = RAMP[m[i]],
            X = nx[i],
            Y = ny[i],
            Z = Math.sqrt(Math.max(0.05, 1 - X * X - Y * Y));
          let v = amb + d[i] + (vn(x2 / 4, y / 2.6, 3) - 0.5) * grain,
            tint = 0,
            tc = 0;
          for (const l of lights) {
            const dx = l.x + ox - x2,
              dy = l.y - y,
              D = Math.hypot(dx, dy, l.z),
              a = (Math.max(0, (dx * X + dy * Y + l.z * Z) / D) * l.i) / (1 + (D / l.r) ** 2);
            v += a;
            if (l.tint && a > 0.16) {
              tint = a > 0.3 ? 0.3 : 0.16;
              tc = l.tint;
            }
          }
          let col = r[clamp(Math.floor(v * 7), 0, 6)];
          if (tint) col = mix(col, tc, tint);
          im.data[i * 4] = col >> 16;
          im.data[i * 4 + 1] = (col >> 8) & 255;
          im.data[i * 4 + 2] = col & 255;
          im.data[i * 4 + 3] = 255;
        }
        k.putImageData(im, 0, 0);
        return c;
      },
    };
    return o;
  }
  const barkTex = (s, l, x2, y) => {
    const g1 = vn(s * 3.2 + 9, l / 13, 5),
      g2 = vn(s * 7 + 3, l / 7, 6);
    return { b: g1 < 0.36 ? -0.13 : g1 > 0.68 ? 0.07 : 0, X: (g2 - 0.5) * 0.5 };
  };
  const slabTex = (i, y) => {
    const g1 = vn(i / 16, y * 0.9, 12);
    return { b: g1 < 0.3 ? -0.1 : g1 > 0.72 ? 0.07 : 0 };
  };
  // Kleinkram fürs Regal: y ist die Standfläche
  const PROP = {
    jar: (o, x2, y, w, h, mat, lid = 'leather') => {
      o.cyl(x2, y - h, w, h, 'glass', {
        round: 1,
        tex: (i, j) =>
          j > h * 0.34 && i > 0 && i < w - 1
            ? { m: mat, b: (hash(i + x2, j) - 0.5) * 0.14 }
            : i === 1
              ? { b: 0.25 }
              : {},
      });
      o.cyl(x2, y - h - 2, w, 3, lid, { b: 0.05 });
      if (w > 7)
        o.cyl(x2 + 2, y - Math.floor(h * 0.55), w - 4, 4, 'paper', {
          box: true,
          tex: (i, j) => (j === 1 && i > 0 && i < w - 5 ? { b: -0.4 } : {}),
        });
    },
    flask: (o, x2, y, r, mat) => {
      o.cyl(x2 - 1, y - r * 2 - 5, 3, 7, 'glass');
      o.cyl(x2 - 1, y - r * 2 - 7, 3, 3, 'leather', { b: 0.1 });
      o.ell(x2, y - r, r, r, mat, {
        tex: (u, v) => (v < -0.25 ? { m: 'glass' } : u < -0.35 && v < 0.2 ? { b: 0.2 } : {}),
      });
    },
    book: (o, x2, y, w, h, mat, lean = 0) => {
      for (let j = 0; j < h; j++)
        for (let i = 0; i < w; i++)
          o.px(
            x2 + i + Math.round((h - j) * lean),
            y - h + j,
            (i / Math.max(1, w - 1) - 0.5) * 0.9,
            0,
            (j === 2 || j === h - 4) && w > 3 ? 'gold' : mat,
            j === 0 ? 0.12 : 0,
          );
    },
    stack: (o, x2, y, ws, ms) => {
      ws.forEach((w, k) => {
        const off1 = Math.round(hash(k, w) * 4);
        o.cyl(x2 + off1, y - (k + 1) * 4, w, 4, ms[k], {
          box: true,
          tex: (i, j) =>
            i > w - 4 && j > 0 && j < 3
              ? { m: 'paper' }
              : { b: j === 0 ? 0.12 : j === 3 ? -0.14 : 0 },
        });
      });
    },
    pot: (o, x2, y, w, h, leaf = 'leaf', n = 9, sp = 9) => {
      for (let i = 0; i < n; i++) {
        const a = -Math.PI * (0.08 + (0.84 * i) / (n - 1)),
          l = sp * (0.65 + 0.5 * hash(i, x2));
        o.tube(
          [
            [x2, y - h, 0.6],
            [x2 + Math.cos(a) * l * 0.5, y - h + Math.sin(a) * l * 0.8, 0.7],
            [x2 + Math.cos(a) * l, y - h + Math.sin(a) * l * 0.9 + 2, 0.6],
          ],
          leaf,
          { b: -0.05 },
        );
        o.ell(x2 + Math.cos(a) * l, y - h + Math.sin(a) * l * 0.9 + 1, 2.6, 1.7, leaf, {
          a,
          b: hash(i, 5) * 0.2,
        });
      }
      for (let j = 0; j < h; j++) {
        const k = Math.round(w / 2 - j * 0.16);
        for (let i = -k; i <= k; i++)
          o.px(x2 + i, y - h + j, (i / k) * 0.8, 0, 'clay', j < 2 ? 0.1 : 0);
      }
    },
    shroom: (o, x2, y, r, mat = 'red') => {
      o.tube(
        [
          [x2, y, 1.4],
          [x2 + 1, y - r * 1.2, 1.1],
        ],
        'cream',
        { b: -0.1 },
      );
      o.ell(x2 + 1, y - r * 1.2, r, r * 0.75, mat, {
        clip: (a, b) => b <= y - r * 1.2 + 1,
        tex: (u, v, a, b) => (hash(a >> 1, b >> 1) > 0.86 ? { m: 'cream' } : {}),
      });
    },
    vine: (o, pts, mat = 'leaf', s = 5) => {
      o.tube(pts, 'bark', { b: -0.1 });
      for (let i = 0; i < pts.length - 1; i++) {
        const [ax, ay] = pts[i],
          [bx, by] = pts[i + 1],
          n = Math.ceil(Math.hypot(bx - ax, by - ay) / s);
        for (let k = 0; k < n; k++) {
          const t = k / n,
            sd = (k + i) % 2 ? 1 : -1;
          o.ell(ax + (bx - ax) * t + sd * 2.4, ay + (by - ay) * t + 1, 2.7, 1.8, mat, {
            a: sd * 0.7,
            b: (hash(k, i + ax) - 0.4) * 0.25,
          });
        }
      }
    },
    herb: (o, x2, y, len, mat, top = 'leaf') => {
      for (let k = -2; k <= 2; k++)
        o.tube(
          [
            [x2, y + 5, 0.7],
            [x2 + k * 1.3, y + len * 0.5, 1.2],
            [x2 + k * 1.9, y + len - Math.abs(k) * 2, 0.8],
          ],
          k % 2 ? top : mat,
          {
            b: (k + 2) * -0.03,
            tex: (s, l) => ({ b: hash(Math.floor(l / 2), k + x2) < 0.4 ? -0.16 : 0.06 }),
          },
        );
      o.cyl(x2 - 1, y + 4, 3, 2, 'red');
      o.tube(
        [
          [x2, y - 4, 0.5],
          [x2, y + 4, 0.5],
        ],
        'leather',
      );
    },
  };
  const WINX = 52,
    WINY = 54,
    WINR = 25,
    FX = 54,
    FY = 166,
    CX = 196;
  const inWin = (a, b) => Math.hypot(a - WINX, b - WINY) < WINR + 0.3,
    inFire = (a, b) => ((a - FX) / 25) ** 2 + ((b - 170) / 19) ** 2 < 1 && b < 177;
  const LAMPS = [0, 1, 2, 3, 4, 5, 6].map((i) => {
    const t = (i + 0.5) / 7;
    return [Math.round(296 + 174 * t), Math.round(40 + Math.sin(t * Math.PI) * 7)];
  });
  // Wurzeln, durch die nachts der Saft leuchtet: [Punkte, Ebene]
  const POSTS = {
    arcL: [
      [112, 190, 12],
      [106, 134, 9],
      [111, 84, 8],
      [120, 42, 8],
      [142, 12, 9],
      [172, -8, 11],
    ],
    arcR: [
      [286, 190, 11],
      [283, 138, 8],
      [286, 88, 7],
      [277, 44, 8],
      [258, 12, 9],
      [232, -8, 11],
    ],
    left: [
      [-6, 200, 13],
      [3, 136, 9],
      [-4, 74, 10],
      [5, 26, 11],
      [30, -8, 13],
    ],
    beam: [
      [96, -2, 9],
      [60, 8, 8],
      [20, 14, 9],
    ],
  };
  const alcove = (a, y) =>
      y > 96 ? Math.abs(a - 198) < 84 : ((a - 198) / 84) ** 2 + ((y - 96) / 92) ** 2 < 1,
    boardY = (y, a) => y + Math.round(3.4 * ((a - 198) / 84) ** 2);
  // ----- hinterste Ebene: Stammwand, Nische hinter dem Händler, Fenster
  const roomBack = await (async () => {
    if (due()) await air();
    const o = sculpt(W + 16, H, 8);
    const KN = [
      [14, 112, 12],
      [300, 20, 12],
      [470, 100, 10],
      [96, 100, 8],
      [384, 156, 9],
    ];
    for (let y = 0; y < 200; y++) {
      if (due()) await air();
      for (let a = -8; a < W + 8; a++) {
        let u = a + 13 * vn((a + 90) / 50, y / 60, 1) + 9 * Math.sin(y / 46 + a / 90),
          kb = 0;
        for (const [kx, ky, kr] of KN) {
          const dx = a - kx,
            dy = (y - ky) * 0.6,
            D = Math.hypot(dx, dy);
          u += Math.sign(dx) * kr * 0.9 * Math.exp(-((D / kr) ** 2));
          if (D < kr * 0.42) kb = D < kr * 0.22 ? -0.3 : D % 2 < 1 ? -0.1 : 0.05;
        }
        const f = (u + 400) / 8 - Math.floor((u + 400) / 8),
          g1 = vn((u + 400) / 2.3, y / 26, 2);
        o.px(
          a,
          y,
          (f - 0.5) * 0.9,
          0,
          'wall',
          kb + (f < 0.13 ? -0.17 : f < 0.25 ? 0.05 : 0) + (g1 < 0.3 ? -0.07 : 0) + 0.04,
        );
      }
    }
    // die Nische: gewölbte Rückwand aus Ringen, Bretter mit sichtbarer Oberseite
    for (let y = 2; y < 200; y++) {
      if (due()) await air();
      for (let a = 112; a < 285; a++) {
        if (!alcove(a, y)) continue;
        const u = (a - 198) / 84,
          u2 = Math.asin(clamp(u, -1, 1)) * 11 + 30,
          f = u2 - Math.floor(u2),
          g1 = vn(u2 * 3, y / 22, 12),
          top = y < 96 ? Math.hypot(u, (y - 96) / 92) : Math.abs(u);
        o.px(
          a,
          y,
          -u * 0.85,
          y < 60 ? 0.3 : 0,
          'wood',
          -0.06 +
            (f < 0.1 ? -0.2 : f < 0.2 ? 0.05 : 0) +
            (g1 < 0.3 ? -0.07 : g1 > 0.74 ? 0.05 : 0) -
            (top > 0.84 ? (top - 0.84) * 1.7 : 0),
        );
      }
    }
    for (const y0 of [66, 110]) {
      if (due()) await air();
      for (let a = 114; a < 284; a++) {
        const y1 = boardY(y0, a);
        if (!alcove(a, y1)) continue;
        for (let j = 0; j < 10; j++)
          if (j < 9) {
            if (j >= 7) o.shade(a, y1 + j, 1.2, 2, 0.12);
            else
              o.px(
                a,
                y1 - 3 + j,
                0,
                j < 4 ? -0.85 : 0,
                'wood',
                slabTex(a, y0 + j).b + (j === 3 ? 0.12 : j < 3 ? 0.02 : j === 6 ? -0.24 : 0),
              );
          }
        o.shade(a, y1 + 7, 1.4, 6, 0.1);
      }
    }
    const st = (y, a) => boardY(y, a) - 1;
    PROP.jar(o, 124, st(66, 128), 10, 14, 'autumn');
    PROP.jar(o, 242, st(110, 246), 12, 17, 'glass');
    // Fenster: tiefe runde Laibung, das Mondlicht liegt auf der unteren Kante
    o.shade(WINX + 5, WINY + 7, 48, 48, 0.16);
    for (let y = 10; y < 100; y++) {
      if (due()) await air();
      for (let a = 6; a < 100; a++) {
        const D = Math.hypot(a - WINX, y - WINY);
        if (D > 37 || inWin(a, y)) continue;
        const X = (a - WINX) / D,
          Y = (y - WINY) / D,
          k = (D - WINR) / 12,
          an = Math.atan2(Y, X),
          g1 = vn(an * 9 + 30, k * 3, 13);
        o.px(
          a,
          y,
          D < 34 ? -X * 0.75 : X * 0.6,
          D < 34 ? -Y * 0.75 : Y * 0.6,
          D > 31 ? 'bark' : 'wood',
          (g1 < 0.3 ? -0.09 : g1 > 0.7 ? 0.06 : 0) +
            (D > 31 ? 0.04 : D < 27 ? -0.1 : 0.02) +
            (D > 30.5 && D < 31.6 ? 0.12 : 0),
        );
      }
    }
    o.hole(inWin);
    o.tube(
      [
        [WINX + 3, WINY - 27, 2],
        [WINX - 2, WINY - 8, 1.5],
        [WINX + 1, WINY + 10, 1.7],
        [WINX - 4, WINY + 27, 2.2],
      ],
      'bark',
      { b: -0.06 },
    );
    o.tube(
      [
        [WINX - 27, WINY + 6, 1.8],
        [WINX - 2, WINY + 2, 1.4],
        [WINX + 14, WINY + 5, 1.4],
        [WINX + 27, WINY - 2, 1.8],
      ],
      'bark',
      { b: -0.06 },
    );
    o.tube(
      [
        [WINX - 1, WINY - 6, 1.2],
        [WINX + 9, WINY - 14, 1.1],
        [WINX + 18, WINY - 19, 1.4],
      ],
      'bark',
      { b: -0.08 },
    );
    for (let a = 12; a < 98; a++) {
      if (due()) await air();
      for (let j = 0; j < 9; j++) {
        const u = Math.abs(a - 54) / 43;
        if (u ** 6 > 1 - j * 0.02) continue;
        o.px(
          a,
          84 + j,
          0,
          j < 5 ? -0.85 : 0.1,
          'wood',
          slabTex(a, 84 + j).b + (j === 4 ? 0.12 : j === 8 ? -0.24 : 0),
        );
      }
    }
    PROP.pot(o, 24, 87, 10, 8);
    PROP.pot(o, 85, 87, 9, 7, 'autumn', 7, 7);
    PROP.shroom(o, 74, 87, 4, 'teal');
    PROP.jar(o, 34, 87, 7, 8, 'red');
    // leuchtende Pilze an der Wand über dem Tresen
    for (const [a, b, r] of [
      [299, 160, 6],
      [308, 164, 4],
      [294, 151, 4],
      [456, 158, 5],
      [464, 164, 4],
      [450, 165, 3],
    ]) {
      if (due()) await air();
      PROP.shroom(o, a, b, r, 'teal');
    }
    return inSlices(
      o.bakeSteps(
        [
          { x: 196, y: 52, z: 34, r: 74, i: 0.86 },
          { x: 128, y: 46, z: 30, r: 46, i: 0.4 },
          { x: 246, y: 104, z: 14, r: 22, i: 0.5, tint: 0x64d0b0 },
          { x: 60, y: 140, z: 40, r: 60, i: 0.34, tint: 0xff9a50 },
          { x: 50, y: 40, z: 22, r: 40, i: 0.5, tint: 0x7a94d8 },
          { x: 380, y: 34, z: 40, r: 110, i: 0.42 },
          { x: 300, y: 154, z: 12, r: 22, i: 0.5, tint: 0x64d0b0 },
          { x: 457, y: 156, z: 12, r: 22, i: 0.5, tint: 0x64d0b0 },
        ],
        0.23,
      ),
    );
  })();
  // ----- mittlere Ebene: Bögen aus Wurzeln, Boden, der Ofen
  const [roomMid, roomMidCold] = await (async () => {
    if (due()) await air();
    const o = sculpt(W + 16, H, 8),
      root = (pts, b = 0) => {
        o.tube(pts, 'bark', { tex: barkTex, b });
      };
    // Boden: Dielen laufen in die Tiefe
    for (let y = 176; y < H; y++) {
      if (due()) await air();
      for (let a = -8; a < 130; a++) {
        const t = (y - 176) / 94,
          u = (a - 190) / (0.5 + t * 0.95) / 17 + 40,
          f = u - Math.floor(u),
          row = Math.floor(Math.log(1 + t * 6) * 3 + Math.floor(u) * 0.37),
          cut = Math.abs((Math.log(1 + t * 6) * 3 + Math.floor(u) * 0.37) % 1) < 0.05;
        o.px(
          a,
          y,
          0,
          -0.7,
          'wood',
          (f < 0.06 ? -0.3 : f < 0.14 ? 0.08 : 0) +
            (cut ? -0.24 : 0) +
            (hash(Math.floor(u), row) - 0.5) * 0.12 +
            (vn(u * 4, y / 5, 14) < 0.3 ? -0.08 : 0) -
            0.04 -
            (y < 196 ? (196 - y) * 0.01 : 0),
        );
      }
    }
    o.ell(66, 252, 50, 12, 'red', {
      flat: 0.01,
      b: 0.02,
      tex: (u, v, a, b) => {
        const r = Math.hypot(u, v),
          k = Math.floor(r * 6),
          z = Math.floor((Math.atan2(v, u) + 4) * 7) % 2;
        return {
          m:
            k === 5
              ? 'ochre'
              : k === 3
                ? z
                  ? 'cream'
                  : 'red'
                : k === 1
                  ? 'ochre'
                  : k === 0
                    ? 'cream'
                    : 'red',
          Y: -0.6,
          b: (a + b) % 3 === 0 ? -0.07 : 0.03,
        };
      },
    });
    // der Ofen: ein alter Steinkopf. Das Maul ist die Feuerstelle, auf dem Kopf wächst Moos
    o.shade(62, 224, 64, 14, 0.24);
    root(
      [
        [34, 126, 8],
        [15, 108, 8],
        [8, 82, 7],
        [10, 44, 8],
        [2, -6, 9],
      ],
      -0.06,
    );
    for (const yy of [100, 62]) {
      if (due()) await air();
      o.ell(9, yy, 9.5, 3, 'gold', { b: -0.16 });
    }
    const stoneT = (u, v, a, b) => {
      const g1 = vn(a / 8, b / 6, 21),
        g2 = vn(a / 3, b / 3, 22),
        cr = Math.abs(vn(a / 15, b / 13, 23) - 0.5) < 0.014;
      return {
        b: (cr ? -0.24 : 0) + (g1 < 0.28 ? -0.09 : g1 > 0.74 ? 0.07 : 0) + (g2 < 0.2 ? -0.05 : 0),
      };
    };
    o.ell(FX, 164, 48, 50, 'clay', { flat: 0.95, tex: stoneT, clip: (a, b) => b < 200 });
    for (const s of [-1, 1]) {
      if (due()) await air();
      o.ell(FX + s * 45, 158, 8, 15, 'clay', { tex: stoneT, a: s * 0.2, b: -0.02 });
      o.ell(FX + s * 46, 158, 3.6, 9, 'clay', { b: -0.22, flat: -0.6, a: s * 0.2 });
      o.ell(FX + s * 33, 172, 14, 15, 'clay', { tex: stoneT, b: 0.02 });
    }
    for (let y = 192; y < 230; y++) {
      if (due()) await air();
      for (let a = 0; a < 110; a++) {
        const w = 49 + (y - 192) * 0.1;
        if (Math.abs(a - FX) > w) continue;
        const u = (a - FX) / w,
          br = Math.floor((y - 192) / 9),
          bx = (((a + br * 9) % 19) + 19) % 19;
        o.px(
          a,
          y,
          u * 0.8,
          y < 196 ? -0.85 : 0,
          y < 196 ? 'stone' : 'clay',
          y < 196
            ? 0.06
            : (bx === 0 || (y - 192) % 9 === 0 ? -0.2 : 0) +
                (hash(Math.floor((a + br * 9) / 19), br + 24) - 0.5) * 0.12,
        );
      }
    }
    // Augenhöhlen, Brauen, Nase, Lippe
    for (const s of [-1, 1]) {
      if (due()) await air();
      o.shade(FX + s * 19, 139, 12, 9, 0.24);
      o.ell(FX + s * 19, 140, 8, 5.4, 'clay', { b: -0.24, flat: -0.7 });
      o.tube(
        [
          [FX + s * 6, 135, 3.4],
          [FX + s * 17, 129, 5],
          [FX + s * 31, 133, 4],
        ],
        'clay',
        { tex: (l, m, a, b) => stoneT(0, 0, a, b), b: 0.08 },
      );
      for (let k = 0; k < 9; k++)
        o.ell(FX + s * (9 + k * 2.6), 129 - Math.sin((k / 8) * 3) * 2.4, 2.6, 1.8, 'moss', {
          b: hash(k, s + 25) * 0.16,
        });
    }
    o.shade(FX, 153, 14, 8, 0.16);
    o.tube(
      [
        [FX, 132, 4],
        [FX, 142, 6],
        [FX, 149, 8],
      ],
      'clay',
      { tex: (l, m, a, b) => stoneT(0, 0, a, b), b: 0.08 },
    );
    for (const s of [-1, 1]) {
      if (due()) await air();
      o.ell(FX + s * 6.5, 150, 4.4, 3.8, 'clay', { b: 0.06 });
      o.ell(FX + s * 4, 153, 1.6, 1.2, 'clay', { b: -0.4 });
    }
    {
      const lip = [];
      for (let i = 0; i <= 16; i++) {
        if (due()) await air();
        const an = Math.PI * (1 + i / 16);
        lip.push([
          FX + Math.cos(an) * 28,
          171 + Math.sin(an) * 16 + (i === 0 || i === 16 ? 4 : 0),
          4,
        ]);
      }
      o.shade(FX, 160, 34, 18, 0.12);
      o.tube(lip, 'stone', {
        b: 0.06,
        tex: (s, l) => ({
          b: Math.floor(l) % 9 === 0 ? -0.24 : (hash(Math.floor(l / 9), 26) - 0.5) * 0.14,
        }),
      });
    }
    for (let a = 24; a < 85; a++) {
      if (due()) await air();
      for (let j = 0; j < 9; j++)
        if (j < 8 - Math.max(0, Math.abs(a - FX) - 27))
          o.px(
            a,
            176 + j,
            0,
            j < 4 ? -0.85 : 0.1,
            'stone',
            (a % 12 === 0 ? -0.2 : 0.04) + (j === 7 ? -0.2 : 0),
          );
    }
    o.hole(inFire);
    for (const [a, h1] of [
      [42, 6],
      [66, 6],
    ]) {
      if (due()) await air();
      for (let j = 0; j < h1; j++)
        for (let i = -3 + (j < 2 ? 1 : 0); i <= 3 - (j < 2 ? 1 : 0); i++)
          o.px(a + i, 176 - h1 + j, i / 4, j === 0 ? -0.7 : 0, 'stone', 0.12);
    } // zwei stumpfe Zähne
    for (let i = 0; i < 60; i++) {
      if (due()) await air();
      const an = Math.PI * (1.17 + hash(i, 27) * 0.66),
        r = 0.94 + hash(i, 28) * 0.1,
        a = FX + Math.cos(an) * 47 * r,
        b = 164 + Math.sin(an) * 49 * r;
      o.ell(a, b, 4.2, 2.8, 'moss', { b: hash(i, 29) * 0.16 });
    }
    for (const [a, b, r] of [
      [24, 124, 4],
      [31, 119, 3],
      [90, 130, 3],
    ]) {
      if (due()) await air();
      PROP.shroom(o, a, b, r, 'red');
    }
    PROP.pot(o, 88, 126, 1, 1, 'leaf', 5, 9);
    for (let y = 199; y < 227; y++) {
      if (due()) await air();
      for (let a = 8; a < 101; a++) {
        const q2 = ((a - FX) / 40) ** 4 + ((y - 213) / 13.4) ** 4;
        if (q2 < 1) o.px(a, y, 0, 0.4, 'wall', -0.26 + (y - 200) * 0.006);
        else if (q2 < 1.5) o.px(a, y, 0, y > 213 ? -0.7 : 0.5, 'stone', 0.02);
      }
    } // Holzfach
    // Teekessel
    o.shade(60, 116, 15, 5, 0.2);
    o.ell(60, 106, 12, 9.4, 'red', { b: 0.06, clip: (a, b) => b < 114 });
    o.tube(
      [
        [71, 107, 2.4],
        [77, 103, 1.8],
        [80, 97, 1.4],
      ],
      'red',
      { b: 0.04 },
    );
    o.tube(
      [
        [51, 100, 1.1],
        [54, 91, 1.1],
        [65, 91, 1.1],
        [69, 100, 1.1],
      ],
      'gold',
    );
    o.ell(60, 98, 5.4, 2.2, 'red', { b: 0.14 });
    o.ell(60, 95, 1.8, 1.8, 'gold', { b: 0.1 });
    // Bögen vor der Nische
    for (const k of ['arcL', 'arcR']) {
      if (due()) await air();
      root(POSTS[k], 0.02);
    }
    root(POSTS.beam, -0.03);
    root(
      [
        [104, 60, 5],
        [92, 34, 4],
        [74, 16, 4],
      ],
      -0.04,
    );
    root(
      [
        [288, 62, 5],
        [306, 30, 5],
        [344, 10, 6],
        [400, 4, 7],
        [470, 10, 9],
      ],
      -0.03,
    );
    for (const [a, b, r] of [
      [104, 120, 4],
      [101, 126, 3],
      [290, 104, 3],
    ]) {
      if (due()) await air();
      PROP.shroom(o, a, b, r, 'ochre');
    }
    for (const [hx, l, m1, m2] of [
      [149, 19, 'leaf', 'plum'],
      [159, 15, 'autumn', 'leaf'],
      [233, 16, 'leaf', 'plum'],
      [243, 20, 'autumn', 'leaf'],
    ]) {
      if (due()) await air();
      PROP.herb(o, hx, hx < 200 ? 6 : 8, l, m1, m2);
    }
    PROP.vine(
      o,
      [
        [104, 20, 1],
        [98, 44, 0.9],
        [101, 66, 0.7],
      ],
      'autumn',
    );
    const lit = (fire) =>
      inSlices(
        o.bakeSteps(
          [
            { x: 128, y: 48, z: 30, r: 66, i: 0.78 },
            {
              x: FX,
              y: 172,
              z: fire ? 22 : 40,
              r: fire ? 44 : 60,
              i: fire ? 0.86 : 0.2,
              tint: fire ? 0xff9a50 : 0,
            },
            { x: 66, y: 236, z: 26, r: 40, i: fire ? 0.4 : 0.14, tint: fire ? 0xff9a50 : 0 },
            { x: 56, y: 60, z: 46, r: 80, i: 0.5, tint: 0x7a94d8 },
            { x: 118, y: 110, z: 60, r: 90, i: 0.24 },
            { x: 330, y: 40, z: 40, r: 90, i: 0.46 },
          ],
          0.2,
        ),
      );
    return [await lit(true), await lit(false)];
  })();
  // ----- vorn, steht still: Tresen mit Fläche, Regalschrank mit tiefen Fächern
  const roomFront = await (async () => {
    if (due()) await air();
    const o = sculpt(W, H);
    // Schrank
    for (const [y0, y1] of [
      [52, 81],
      [101, 133],
    ]) {
      if (due()) await air();
      for (let y = y0 - 4; y < y1 + 9; y++)
        for (let a = 288; a < 474; a++) {
          const L = 292,
            R1 = 470,
            ix = 9,
            iy = 6;
          if (y >= y0 && y < y1 && a >= L && a < R1) {
            const dl = a - L,
              dr = R1 - 1 - a,
              dt = y - y0,
              bk = y1 - 6,
              e = Math.min(dl / ix, dr / ix, dt / iy);
            if (y >= bk - 0) {
              const t = (y - bk) / 7,
                uu = (a - 381) / (0.88 + 0.12 * t) / 21 + 20,
                f = uu - Math.floor(uu);
              if (Math.abs(a - 381) < 80 + t * 9) {
                o.px(a, y, 0, -0.85, 'wood', 0.1 + slabTex(a, y).b + (f < 0.05 ? -0.12 : 0));
                continue;
              }
            }
            if (e >= 1) {
              const v = (a + Math.sin(y / 9)) / 12,
                f = v - Math.floor(v);
              o.px(
                a,
                y,
                0,
                0.1,
                'wall',
                0.1 +
                  (f < 0.1 ? -0.16 : 0) +
                  (vn(a / 4, y / 12, 41) < 0.3 ? -0.06 : 0) -
                  (dt < 12 ? (12 - dt) * 0.012 : 0),
              );
            } else if (dt / iy < Math.min(dl, dr) / ix) o.px(a, y, 0, 0.8, 'wood', -0.2);
            else o.px(a, y, dl < dr ? 0.8 : -0.8, 0, 'wood', -0.02 + slabTex(y, a).b);
          } else
            o.px(
              a,
              y,
              0,
              y < y0 ? (y < y0 - 2 ? -0.7 : 0.2) : 0,
              'wood',
              slabTex(a, y).b + (y === y1 ? 0.2 : y > y1 + 6 ? -0.2 : 0.02),
            );
        }
    }
    for (let a = 288; a < 474; a++) {
      if (due()) await air();
      for (let y = 90; y < 97; y++) {
        const f = vn(a / 12, y / 3, 42);
        o.px(a, y, 0, 0.2, 'wall', (f < 0.3 ? -0.08 : 0) + (y < 93 ? -0.1 : 0.02));
      }
    }
    for (const [x0, b] of [
      [288, 0.04],
      [473, 0],
    ]) {
      if (due()) await air();
      o.tube(
        [
          [x0, 44, 5],
          [x0 - 2, 70, 4],
          [x0 + 1, 98, 4.6],
          [x0 - 1, 126, 4],
          [x0, 146, 5.6],
        ],
        'bark',
        { tex: barkTex, b: b + 0.06 },
      );
    }
    o.tube(
      [
        [284, 48, 4.4],
        [330, 44, 3.6],
        [380, 47, 4],
        [430, 44, 3.6],
        [478, 48, 4.6],
      ],
      'bark',
      { tex: barkTex, b: 0.08 },
    );
    o.tube(
      [
        [286, 143, 3.4],
        [340, 145, 2.8],
        [420, 143, 2.8],
        [476, 144, 3.6],
      ],
      'bark',
      { tex: barkTex, b: 0.02 },
    );
    for (let i = 0; i < 26; i++) {
      if (due()) await air();
      const a = 288 + hash(i, 43) * 184;
      o.ell(a, 42 + hash(i, 44) * 3, 4, 2, 'moss', { b: hash(i, 45) * 0.16 });
    }
    PROP.vine(
      o,
      [
        [470, 46, 1],
        [476, 66, 0.9],
        [472, 88, 0.8],
        [476, 108, 0.6],
      ],
      'leaf',
      5,
    );
    // Tresen: eine dicke Stammscheibe auf Wurzeln. Dazwischen ist es hohl und dunkel
    for (let y = 186; y < H; y++) {
      if (due()) await air();
      for (let a = 108; a < W; a++) {
        const f = vn(a / 2.4, y / 16, 31);
        o.px(a, y, 0, 0.2, 'wood', -0.27 + (f < 0.3 ? -0.05 : f > 0.74 ? 0.05 : 0));
      }
    }
    const wtex = (s, l, a, b) => {
        const t = s * 1.15 + 0.9 * vn(l / 19, 3, 36),
          g1 = Math.abs(t * 2 - Math.round(t * 2)),
          g2 = vn(s * 2.4 + 9, l / 11, 37);
        return {
          b:
            (g1 < 0.12 ? -0.15 : g1 < 0.26 ? 0.06 : 0) + (g2 < 0.26 ? -0.06 : g2 > 0.78 ? 0.07 : 0),
          X: (vn(s * 2 + 20, l / 12, 38) - 0.5) * 0.4,
        };
      },
      leg = (pts, b = 0, m1 = 'wood') => o.tube(pts, m1, { tex: wtex, b });
    for (const [p, b] of [
      [
        [
          [140, 184, 8],
          [146, 214, 6],
          [138, 246, 7],
          [148, 276, 10],
        ],
        -0.1,
      ],
      [
        [
          [200, 184, 8],
          [192, 212, 6],
          [203, 242, 7],
          [196, 276, 10],
        ],
        -0.1,
      ],
      [
        [
          [250, 184, 9],
          [258, 214, 6],
          [247, 240, 6],
          [256, 276, 10],
        ],
        -0.1,
      ],
      [
        [
          [306, 184, 8],
          [299, 212, 5],
          [309, 240, 6],
          [300, 276, 9],
        ],
        -0.1,
      ],
      [
        [
          [340, 184, 8],
          [333, 214, 6],
          [342, 244, 6],
          [336, 276, 9],
        ],
        -0.1,
      ],
      [
        [
          [404, 184, 8],
          [412, 214, 6],
          [403, 244, 6],
          [410, 276, 9],
        ],
        -0.1,
      ],
      [
        [
          [452, 184, 8],
          [444, 214, 6],
          [454, 244, 7],
          [446, 276, 10],
        ],
        -0.1,
      ],
    ]) {
      if (due()) await air();
      leg(p, b);
    }
    for (const p of [
      [
        [166, 182, 13],
        [172, 206, 10],
        [164, 236, 10],
        [168, 262, 14],
        [172, 280, 18],
      ],
      [
        [164, 246, 7],
        [152, 262, 6],
        [138, 274, 6],
      ],
      [
        [222, 182, 15],
        [229, 206, 11],
        [221, 232, 11],
        [226, 258, 15],
        [224, 280, 20],
      ],
      [
        [228, 244, 7],
        [242, 260, 6],
        [256, 273, 6],
      ],
      [
        [278, 182, 14],
        [272, 204, 10],
        [281, 230, 10],
        [277, 258, 13],
        [274, 280, 18],
      ],
      [
        [280, 244, 6],
        [292, 262, 5],
        [306, 274, 5],
      ],
      [
        [326, 182, 12],
        [321, 202, 9],
        [328, 226, 8],
        [326, 250, 9],
        [320, 278, 14],
      ],
      [
        [356, 182, 13],
        [350, 206, 10],
        [359, 232, 10],
        [354, 258, 13],
        [356, 280, 18],
      ],
      [
        [358, 242, 6],
        [370, 260, 5],
        [384, 274, 5],
      ],
      [
        [384, 182, 13],
        [388, 202, 9],
        [379, 226, 8],
        [382, 250, 9],
        [390, 278, 14],
      ],
      [
        [430, 182, 14],
        [424, 208, 10],
        [433, 234, 10],
        [428, 260, 13],
        [430, 280, 18],
      ],
      [
        [426, 246, 6],
        [414, 262, 5],
        [402, 274, 5],
      ],
    ]) {
      if (due()) await air();
      leg(p, 0.06);
    }
    for (const [a, y, r] of [
      [170, 226, 4.4],
      [225, 214, 5],
      [275, 224, 4],
      [428, 226, 4.6],
      [353, 224, 4.4],
      [384, 236, 3.2],
    ]) {
      if (due()) await air();
      o.ell(a, y, r + 2, r + 1, 'wood', { b: 0.1 });
      o.ell(a, y, r, r - 0.6, 'wood', {
        flat: -0.7,
        b: -0.14,
        tex: (u, v) => ({ b: Math.floor(Math.hypot(u, v) * 3) % 2 ? 0.1 : -0.08 }),
      });
    } // Astlöcher
    {
      const fe = (a) => 181 + 4 * vn(a / 23, 2, 33) + 1.4 * vn(a / 6, 5, 34),
        th = (a) => 9 + 5 * vn(a / 31, 3, 35);
      for (let a = 108; a < W; a++) {
        if (due()) await air();
        o.shade(a, fe(a) + th(a) + 6, 1.5, 13, 0.24);
      }
      for (let a = 106; a < W; a++) {
        if (due()) await air();
        const back = 165 + Math.round(vn(a / 21, 1, 46) * 2) + Math.max(0, 112 - a),
          F1 = Math.round(fe(a)),
          T1 = th(a),
          low = F1 + T1,
          sl = (fe(a + 2) - fe(a - 2)) / 4,
          st = (th(a + 2) - th(a - 2)) / 4;
        for (let y = back; y < low; y++) {
          if (y < F1) {
            const t = (y - back) / 16,
              k = (a - 262) / (0.8 + t * 0.3),
              rr = Math.hypot(k / 9, (t - 0.45) * 9 + (vn(a / 14, 6, 39) - 0.5) * 2.4),
              g1 = vn(k / 20, y * 0.7, 34);
            o.px(
              a,
              y,
              0,
              -0.8,
              'wood',
              0.06 +
                (F1 - y < 2 ? 0.17 : 0) +
                (rr % 2.4 < 0.55 ? -0.09 : 0) +
                (g1 < 0.26 ? -0.07 : g1 > 0.74 ? 0.06 : 0),
            );
          } else {
            const t = (y - F1) / T1,
              g1 = vn(a / 15, y / 2.1 + sl * 3, 40),
              g2 = Math.abs(vn(a / 26, t * 2.4, 41) - 0.5) < 0.05;
            o.px(
              a,
              y,
              clamp(-sl * 0.9 + st * 0.7, -0.7, 0.7),
              -0.55 + t * 1.45,
              'bark',
              0.1 + (g2 ? -0.18 : 0) + (g1 < 0.32 ? -0.1 : g1 > 0.68 ? 0.09 : 0),
            );
          }
        }
      }
      for (const [a, r] of [
        [206, 7],
        [262, 5],
        [345, 6],
        [394, 7.5],
        [447, 5],
      ]) {
        if (due()) await air();
        const y = fe(a) + 6;
        o.ell(a, y, r * 1.5, r * 0.9, 'bark', {
          b: 0.1,
          tex: (u, v, p, q2) => {
            const d = Math.hypot(u, v) * 3 + vn(p / 4, q2 / 3, 42);
            return { b: d % 1 < 0.28 ? -0.14 : 0.02 };
          },
        });
      } // Knollen in der Rinde
      // Stirnseite links: Jahresringe
      o.ell(113, 183, 9, 12.5, 'bark', { b: 0.04, tex: (u, v, a, b) => barkTex(u, b, a, b) });
      o.ell(112.4, 182.6, 7, 10.4, 'wood', {
        flat: 0.25,
        b: 0.12,
        tex: (u, v, a, b) => {
          const an = Math.atan2(v, u),
            d = Math.hypot(u + 0.1, v - 0.06) * 5.2 + (vn(an * 2 + 9, 1, 43) - 0.5) * 0.9,
            cr = Math.abs(an - 0.7) < 0.09 || Math.abs(an + 2.2) < 0.08;
          return { b: cr && d > 1 ? -0.3 : d % 1 < 0.36 ? -0.15 : 0.05 };
        },
      });
      for (let i = 0; i < 46; i++) {
        if (due()) await air();
        const c0 = [150, 236, 330, 420, 466][i % 5],
          a = c0 + (hash(i, 950) - 0.5) * 30;
        o.ell(a, fe(a) + 1 + hash(i, 951) * 4, 3, 1.9, 'moss', { b: 0.04 + hash(i, 952) * 0.16 });
      }
      PROP.vine(
        o,
        [
          [238, 190, 0.9],
          [242, 204, 0.8],
          [238, 219, 0.6],
        ],
        'leaf',
        6,
      );
      PROP.vine(
        o,
        [
          [392, 192, 0.9],
          [389, 212, 0.8],
          [394, 230, 0.6],
        ],
        'leaf',
        6,
      );
    }
    for (const [a, y, r, d] of [
      [262, 236, 7, 1],
      [264, 244, 5, 1],
      [212, 246, 6, -1],
      [443, 250, 6, 1],
      [314, 238, 5, -1],
      [367, 246, 6, 1],
    ]) {
      if (due()) await air();
      o.shade(a, y + 3, r * 1.2, 4, 0.16);
      o.ell(a, y, r, 3, 'ochre', {
        b: 0.08,
        clip: (p, q2) => q2 <= y + 1,
        tex: (u, v) => ({ b: Math.floor(Math.hypot(u, v) * 3.4) % 2 ? -0.1 : 0.06 }),
      });
      for (let i = -r + 1; i < r; i++) o.px(a + i, y + 2, 0, 0.3, 'cream', -0.04);
    } // Baumpilze
    o.tube(
      [
        [102, 280, 17],
        [111, 248, 10],
        [107, 216, 9],
        [113, 196, 10],
      ],
      'bark',
      { tex: barkTex, b: 0.05 },
    );
    o.tube(
      [
        [474, 280, 14],
        [478, 240, 8],
        [473, 208, 9],
        [484, 188, 10],
      ],
      'bark',
      { tex: barkTex, b: 0.02 },
    );
    PROP.vine(
      o,
      [
        [118, 196, 1],
        [122, 210, 0.8],
        [118, 228, 0.6],
      ],
      'leaf',
      6,
    );
    for (let i = 0; i < 130; i++) {
      if (due()) await air();
      const a = 112 + hash(i, 900) * 366,
        b = 263 + hash(i, 901) * 8 - 6 * Math.exp(-(((a - 300) / 40) ** 2));
      o.ell(a, b, 3.6, 2.6, 'moss', { b: hash(i, 902) * 0.14 });
    }
    for (const [a, b, r] of [
      [288, 262, 6],
      [298, 264, 4],
      [280, 265, 3],
      [392, 266, 4],
    ]) {
      if (due()) await air();
      PROP.shroom(o, a, b, r, a === 392 ? 'ochre' : 'teal');
    }
    // auf dem Tresen
    o.shade(148, 178, 26, 6, 0.14);
    o.shade(312, 177, 18, 5, 0.16);
    PROP.stack(o, 298, 176, [20, 17], ['plum', 'teal']);
    PROP.pot(o, 307, 168, 8, 6, 'leaf', 7, 6);
    o.shade(276, 176, 14, 4, 0.18);
    o.tube(
      [
        [270, 175, 1.6],
        [273, 170, 1.6],
        [276, 168, 2],
      ],
      'gold',
    );
    o.tube(
      [
        [282, 175, 1.6],
        [279, 170, 1.6],
        [276, 168, 2],
      ],
      'gold',
    );
    o.ell(276, 169, 7, 2.2, 'gold', { b: 0.08 });
    o.shade(436, 177, 24, 5, 0.16);
    o.ell(435, 172, 17, 4, 'wood', { b: 0.06 });
    for (const [a, b, m1] of [
      [427, 166, 'red'],
      [436, 163, 'autumn'],
      [445, 167, 'ochre'],
      [432, 160, 'leaf'],
    ]) {
      if (due()) await air();
      o.ell(a, b, 5, 4.6, m1, { b: 0.2 });
      o.tube(
        [
          [a, b - 4, 0.6],
          [a + 1, b - 7, 0.6],
        ],
        'bark',
      );
    }
    o.ell(435, 174, 16, 4.5, 'wood', { b: 0.16, clip: (a, b) => b > 170 });
    for (const [a, h1] of [
      [391, 6],
      [399, 9],
      [406, 4],
    ]) {
      if (due()) await air();
      o.shade(a + 2, 175, 7, 3, 0.14);
      o.cyl(a - 2, 174 - h1, 5, h1 + 1, 'cream', {
        b: 0.1,
        tex: (i, j) => ({ b: hash(i + a, 47) < 0.4 && j < 5 ? 0.14 : 0 }),
      });
      o.ell(a, 175, 4.6, 1.6, 'cream', { b: 0.02 });
    }
    return inSlices(
      o.bakeSteps(
        [
          { x: 128, y: 46, z: 60, r: 110, i: 0.6 },
          { x: 340, y: 44, z: 28, r: 56, i: 0.5 },
          { x: 428, y: 44, z: 28, r: 56, i: 0.48 },
          { x: 336, y: 94, z: 34, r: 50, i: 0.38 },
          { x: 424, y: 94, z: 34, r: 50, i: 0.38 },
          { x: 398, y: 150, z: 26, r: 46, i: 0.6 },
          { x: 276, y: 158, z: 16, r: 24, i: 0.4, tint: 0x9a7ae0 },
          { x: 60, y: 200, z: 40, r: 60, i: 0.4, tint: 0xff9a50 },
          { x: 290, y: 258, z: 10, r: 16, i: 0.5, tint: 0x64d0b0 },
          { x: 260, y: 200, z: 100, r: 180, i: 0.24 },
          { x: 150, y: 176, z: 34, r: 90, i: 0.42 },
          { x: 300, y: 186, z: 30, r: 70, i: 0.36 },
          { x: 420, y: 186, z: 30, r: 60, i: 0.3 },
        ],
        0.2,
      ),
    );
  })();
  // ----- ganz vorn, fast nur Schatten mit Lichtsaum
  const roomNear = await (async () => {
    if (due()) await air();
    const o = sculpt(W + 24, H, 12);
    o.tube(
      POSTS.left.map(([a, b, r]) => [a - 7, b * 1.2, r + 3]),
      'bark',
      { tex: barkTex, b: -0.06 },
    );
    o.tube(
      [
        [-10, 4, 12],
        [40, -6, 9],
        [110, -7, 7],
      ],
      'bark',
      { tex: barkTex, b: -0.06 },
    );
    o.tube(
      [
        [492, 290, 18],
        [487, 214, 9],
        [492, 150, 8],
        [486, 70, 9],
        [474, 14, 12],
        [440, -10, 12],
      ],
      'bark',
      { tex: barkTex, b: -0.06 },
    );
    PROP.vine(
      o,
      [
        [14, 0, 1.4],
        [19, 20, 1.3],
        [12, 44, 1.1],
        [17, 66, 0.9],
      ],
      'leaf',
      6,
    );
    PROP.vine(
      o,
      [
        [40, -4, 1.2],
        [37, 10, 1],
        [42, 22, 0.8],
      ],
      'leaf',
      6,
    );
    PROP.vine(
      o,
      [
        [482, 60, 1.2],
        [476, 160, 1.1],
        [481, 200, 0.9],
      ],
      'autumn',
      8,
    );
    for (let i = 0; i < 9; i++) {
      if (due()) await air();
      const a = -8 + i * 6,
        l = 26 + hash(i, 48) * 22,
        d = (hash(i, 49) - 0.3) * 26;
      o.tube(
        [
          [a, 274, 1.4],
          [a + d * 0.4, 274 - l * 0.7, 1.1],
          [a + d, 274 - l, 0.6],
        ],
        'leaf',
        { b: -0.08 },
      );
      for (let k = 1; k < 6; k++) {
        const t = k / 6;
        o.ell(a + d * t * t + 3, 274 - l * t, 4, 1.4, 'leaf', { a: 0.5, b: -0.06 });
        o.ell(a + d * t * t - 3, 274 - l * t, 4, 1.4, 'leaf', { a: -0.5, b: -0.08 });
      }
    }
    for (const [a, b, r] of [
      [8, 266, 8],
      [22, 270, 6],
    ]) {
      if (due()) await air();
      PROP.shroom(o, a, b, r, 'teal');
    }
    return inSlices(
      o.bakeSteps(
        [
          { x: 60, y: 176, z: 16, r: 60, i: 0.6, tint: 0xff9a50 },
          { x: 60, y: 50, z: 14, r: 40, i: 0.44, tint: 0x7a94d8 },
          { x: 12, y: 254, z: 12, r: 20, i: 0.5, tint: 0x64d0b0 },
          { x: 400, y: 100, z: 20, r: 90, i: 0.3 },
        ],
        0.07,
      ),
    );
  })();
  // Ladenhüter für leere Regalplätze: je Platz ein Stück
  const FILL = [0, 1, 2, 3].map((k) => {
    const o = sculpt(38, 34);
    if (k === 0) {
      PROP.jar(o, 3, 33, 13, 18, 'plum');
      PROP.jar(o, 18, 33, 9, 12, 'autumn');
      PROP.flask(o, 32, 33, 4, 'leaf');
    }
    if (k === 1) {
      PROP.stack(o, 2, 33, [26, 22], ['moss', 'red']);
      PROP.shroom(o, 13, 25, 5, 'ochre');
    }
    if (k === 2) {
      o.tube(
        [
          [19, 33, 5],
          [19, 28, 3],
          [19, 26, 4],
        ],
        'gold',
      );
      o.ell(19, 16, 10, 10, 'plum', {
        tex: (u, v) => ({ m: vn(u * 3 + 5, v * 3 + 5, 41) > 0.52 ? 'teal' : 'plum', b: 0.06 }),
      });
    }
    if (k === 3) {
      for (let i = 0; i < 6; i++)
        PROP.book(
          o,
          3 + i * 5,
          33,
          4 + (i % 2),
          15 + Math.round(hash(i, 61) * 8),
          ['red', 'teal', 'ochre', 'plum', 'moss', 'leather'][i],
          i === 5 ? 0.2 : 0,
        );
    }
    return o.bake([{ x: -14, y: -22, z: 30, r: 80, i: 0.62 }], 0.12);
  });
  let hutFocus = 0,
    hutMsg = '',
    hutMsgT = 0,
    giving = null,
    bookPage = 0,
    shelfPage = 0,
    blinkIn = 3,
    blink = 0,
    talk = 0;
  const HUT_TALK = {
    neu: 'Tritt ein, wärm dich auf. Was der Nebel hergibt, nehme ich gern zurück.',
    leer: 'Nichts dabei? Draußen schimmert es noch.',
    ladung: 'Oh, was hast du da? Stell es auf den Tresen.',
    leih: 'Nachts schimmert es schöner. Nimm das gesprungene Mondglas: Mit M wird es Nacht, eine Fahrt lang hält es.',
    leihNoch: 'Das gesprungene Mondglas hast du ja noch. Mit M wird es Nacht, eine Fahrt lang.',
    leihLadung:
      'Oh, was hast du da? Und nimm das gesprungene Mondglas mit: Mit M wird es Nacht, eine Fahrt lang.',
    tag: 'Schöner Tag für eine kleine Fahrt. Die besonderen Stücke zeigen sich nur nachts.',
  };
  function openHut() {
    if (ghostT || hutOpen() || ui) return;
    if (!docked()) return say('Leg erst am Steg an.');
    hold = false;
    dir = 0;
    keys.clear();
    ui = 'hut';
    const lend = lendGlass();
    hutMsg = S.ladung.length
      ? lend
        ? HUT_TALK.leihLadung
        : HUT_TALK.ladung
      : light()
        ? lend
          ? HUT_TALK.leih
          : S.leih
            ? HUT_TALK.leihNoch
            : HUT_TALK.tag
        : S.glimmer || Object.keys(S.buch).length
          ? HUT_TALK.leer
          : HUT_TALK.neu;
    hutMsgT = 0;
    talk = 1.5;
    hot = null;
    hutFocus = S.ladung.length ? 'give' : 'shelf0';
    focusByKey = false;
    if (S.feuer === 1)
      hutMsg = 'Das Leuchtfeuer steht auf deinem Boot. Der Turm wartet, ganz hinten im Nebel.';
    else if (lit() && hutMsg === HUT_TALK.leer)
      hutMsg = 'Hast du es gesehen? Es brennt wieder. Danke.';
    if (!giveFire()) live(hutMsg);
  }
  function closeHut() {
    finishGive();
    ui = null;
    if (S.leih === 1 && light())
      say('Halt das gesprungene Mondglas hoch (M), dann kommt die Nacht.', 6);
    hud();
  }
  function furT(s, l, a, b) {
    const f = vn(a / 1.7, b / 4.5, 52);
    return { b: f < 0.33 ? -0.13 : f > 0.7 ? 0.09 : 0 };
  }
  // ==================== Lagerraum: derselbe Kutter wie draußen, nur nah. In der Bordwand fehlen Planken, man schaut in den Bauch ====================
  RAMP.hull = '180e18 2a1622 43202e 5e2e3c 7a404c 98585e b87e7a'
    .split(' ')
    .map((h) => parseInt(h, 16));
  RAMP.cabin = '14101e 241c30 362c46 4c4264 645a80 8276a0 aa9ec2'
    .split(' ')
    .map((h) => parseInt(h, 16));
  RAMP.skin = '4a2a2c 7a4a40 a86e54 cc9470 e4b48c f2d0a8 fbe6c8'
    .split(' ')
    .map((h) => parseInt(h, 16));
  const HOLD = { cx: 134, floor: 191 };
  // Rumpflinie: deck und keel je Spalte, x0 und x1 die Enden, rand das Ende der Reling. Jedes Boot kann eine eigene haben (Z.form). Das Loch in der Bordwand sitzt bei allen an derselben Stelle
  const FORM0 = {
    x0: 28,
    x1: 262,
    deck: (a) => 104 - (a > 105 ? 38 * ((a - 105) / 157) ** 1.5 : 0),
    keel: (a) =>
      a < 60 ? 220 - 58 * ((60 - a) / 32) ** 2 : a > 196 ? 220 - 152 * ((a - 196) / 66) ** 2 : 220,
  };
  let FORM = FORM0;
  const setForm = (id) => {
      FORM = AUF[id].form || FORM0;
    },
    deckY = (a) => FORM.deck(a),
    keelY = (a) => FORM.keel(a),
    strake0 = (a, y) => ((y - FORM0.deck(a)) / (FORM0.keel(a) - FORM0.deck(a))) * 11;
  const strake = (a, y) => ((y - deckY(a)) / (keelY(a) - deckY(a))) * 11,
    gapL = [0, 0, 63, 57, 61, 55, 60, 58, 66, 74, 0, 0],
    gapR = [0, 0, 213, 219, 211, 216, 207, 209, 201, 190, 0, 0],
    inGap = (a, y) => {
      const s = Math.floor(strake0(a, y));
      if (s < 2 || s > 9) return false;
      const j = (hash(y, s + 750) - 0.5) * 3;
      return a > gapL[s] + j && a < gapR[s] + j;
    };
  const holdMax = () => {
    let b = 2,
      h = 2;
    for (const u of IT.upgrades)
      for (const s of u.stufen) {
        b += (s.wirkung || {}).breite || 0;
        h += (s.wirkung || {}).hoehe || 0;
      }
    return [clamp(b, gridW(), 6), clamp(h, gridH(), 5)];
  };
  // Der Bauch: hintere Bordwand, Spanten, Boden in die Tiefe
  const holdMemo = (f) => {
    const m = new Map(),
      known = (id) => (AUF[id] ? id : 'kutter');
    const get = (id) => {
      id = known(id);
      let c = m.get(id);
      if (!c) m.set(id, (c = atOnce(f(id))));
      return c;
    };
    get.ahead = async (id) => m.set(known(id), await inSlices(f(known(id))));
    return get;
  };
  const holdInOf = holdMemo(function* (id) {
    setForm(id);
    const o = sculpt(270, 226),
      [wand, spant] = AUF[id].wand || ['wall', 'bark'],
      eigen = BAUCH[id];
    for (let a = 30; a < 262; a++) {
      yield;
      for (let y = Math.floor(deckY(a)) + 4; y < keelY(a); y++) {
        const f = strake(a, y) / 11,
          l = f * 8 + 0.3,
          fl = l - Math.floor(l),
          g1 = vn(a / 17, l * 2.4, 61);
        o.px(
          a,
          y,
          (a - 134) / -190,
          0.35 - f * 0.9 + (fl - 0.5) * 0.4,
          wand,
          0.02 +
            (fl < 0.12 ? -0.17 : fl < 0.24 ? 0.05 : 0) +
            (g1 < 0.3 ? -0.07 : g1 > 0.72 ? 0.05 : 0) +
            (hash(Math.floor(l), Math.floor((a + Math.floor(l) * 37) / 58)) - 0.5) * 0.08,
        );
      }
    }
    yield;
    for (const a of [52, 78, 104, 134, 164, 190]) {
      const bow = (a - 134) * 0.13,
        y0 = deckY(a) + 5;
      o.shade(a + 5, 150, 9, 60, 0.12);
      o.tube(
        [
          [a - bow * 0.5, y0, 3.6],
          [a + bow * 0.6, 142, 3.2],
          [a + bow * 0.4, 172, 3.4],
          [a - bow, 200, 4],
        ],
        spant,
        { tex: barkTex, b: 0.03 },
      );
    }
    for (const f of [0.36, 0.62]) {
      const p = [];
      for (let a = 44; a <= 200; a += 26) p.push([a, deckY(a) + (keelY(a) - deckY(a)) * f, 1.8]);
      o.tube(p, 'wood', { b: -0.04 });
    }
    for (let a = 34; a < 246; a++) {
      const y0 = deckY(a) + 4;
      for (let j = 0; j < 7; j++)
        o.px(a, y0 + j, 0, j > 4 ? 0.7 : 0, 'wood', slabTex(a, j + 300).b - (j > 4 ? 0.12 : 0));
      o.shade(a, y0 + 10, 1.5, 6, 0.16);
    }
    for (let i = 0; i < 9; i++) {
      const a = 58 + i * 19,
        y0 = deckY(a) + 9;
      o.ell(a, y0, 4, 4, 'bark', { b: 0.02 });
    }
    yield;
    // Boden: läuft nach hinten zusammen
    for (let y = 183; y < 208; y++)
      for (let a = 40; a < 226; a++) {
        const t = (y - 183) / 24,
          u = (a - 134) / (0.72 + t * 0.4) / 15,
          fu = u - Math.floor(u);
        o.px(
          a,
          y,
          0,
          -0.75,
          'wood',
          (fu < 0.09 ? -0.26 : 0) +
            (vn(u * 2.5, y / 3, 62) < 0.3 ? -0.08 : 0.02) +
            (hash(Math.floor(u), 63) - 0.5) * 0.1 -
            (y < 185 ? 0.2 : 0),
        );
      }
    yield;
    o.shade(134, 192, 44, 9, 0.2);
    yield;
    // links: Hängematte, Fass, Tauwerk
    yield;
    o.shade(80, 156, 26, 12, 0.14);
    o.tube(
      [
        [60, 128, 0.8],
        [66, 140, 1.4],
        [80, 149, 5],
        [94, 141, 1.4],
        [101, 129, 0.8],
      ],
      'ochre',
      { tex: (s, l, a) => ({ b: a % 4 === 0 ? -0.14 : Math.floor(l) % 7 === 0 ? 0.1 : 0 }) },
    );
    o.ell(80, 146, 12, 4.6, 'teal', {
      b: 0.02,
      tex: (u, v, a, b) => ((a + b) % 6 === 0 ? { m: 'cream', b: -0.1 } : {}),
    });
    yield;
    o.shade(72, 190, 17, 6, 0.2);
    o.cyl(63, 168, 18, 25, 'leather', {
      round: 1,
      round2: 1,
      tex: (i, j) =>
        j === 5 || j === 6 || j === 18 || j === 19
          ? { m: 'stone', b: 0.06 }
          : { b: i % 5 === 0 ? -0.14 : 0.04 },
    });
    o.ell(72, 168, 8.6, 2.6, 'leather', { b: 0.16 });
    PROP.jar(o, 66, 167, 7, 8, 'autumn');
    for (let k = 0; k < 4; k++)
      o.ell(92, 198 - k * 3, 9 - k, 2.8, 'ochre', {
        b: k % 2 ? -0.08 : 0.05,
        tex: (u, v, a) => ({ b: a % 3 === 0 ? -0.13 : 0 }),
      });
    yield;
    if (eigen) eigen(o);
    else {
      // rechts: Säcke, Kürbis, Farn, Netz mit Äpfeln. Die anderen Boote haben hier ihr Eigenes
      o.shade(190, 194, 22, 7, 0.2);
      o.ell(183, 187, 10, 10, 'paper', {
        b: -0.1,
        tex: (u, v) => ({ b: vn(u * 4 + 9, v * 3 + 9, 62) < 0.35 ? -0.1 : 0 }),
      });
      o.tube(
        [
          [183, 178, 2.2],
          [184, 173, 3.2],
        ],
        'paper',
        { b: -0.04 },
      );
      o.cyl(181, 176, 5, 2, 'red');
      PROP.pot(o, 203, 193, 10, 8, 'leaf', 9, 11);
      for (const s of [-1, 0, 1]) o.ell(193 + s * 4, 197, 5, 5.5, 'autumn', { b: s ? 0.02 : 0.1 });
      o.tube(
        [
          [193, 192, 1],
          [195, 188, 0.8],
        ],
        'moss',
      );
      o.tube(
        [
          [198, deckY(198) + 10, 0.6],
          [198, 128, 0.6],
        ],
        'ochre',
      );
      for (const [a, b, m1] of [
        [195, 136, 'red'],
        [201, 136, 'leaf'],
        [198, 131, 'red'],
        [198, 140, 'autumn'],
      ])
        o.ell(a, b, 3.6, 3.4, m1, { b: 0.08 });
      for (let i = 0; i < 26; i++) {
        const a = 190 + (i % 9) * 2,
          b = 128 + ((i * 5) % 17);
        if (Math.hypot((a - 198) / 8, (b - 136) / 9) < 1) o.px(a, b, 0, 0, 'ochre', 0);
      }
    }
    PROP.herb(o, 112, 117, 11, 'leaf', 'plum');
    PROP.herb(o, 158, 111, 12, 'autumn', 'leaf');
    for (const [a, r] of [
      [217, 4],
      [222, 3],
    ])
      PROP.shroom(o, a, 176 - (a - 217) * 3, r, 'teal');
    yield;
    o.hole((a, y) => y > keelY(a) - 4 || y < deckY(a) + 3 || a < 34);
    return yield* o.bakeSteps(
      [
        { x: 90, y: 128, z: 28, r: 54, i: 0.84 },
        { x: 172, y: 126, z: 28, r: 54, i: 0.84 },
        { x: 134, y: 176, z: 60, r: 90, i: 0.34 },
        { x: 219, y: 170, z: 9, r: 14, i: 0.4, tint: 0x64d0b0 },
      ],
      0.13,
    );
  });
  // Außenhaut, Deck, Kajüte, Figur
  const holdPicOf = holdMemo(function* (id) {
    setForm(id);
    const { x0, x1 } = FORM,
      o = sculpt(270, 244),
      Z = AUF[id],
      [r1, r2, r3] = Z.rand;
    for (let a = x0; a <= x1; a++) {
      yield;
      for (let y = Math.floor(deckY(a)); y < keelY(a); y++) {
        const s = strake(a, y),
          k = Math.floor(s),
          fs = s - k,
          f = s / 11,
          wl = y > 151 + Math.sin(a / 11),
          X = a < 76 ? -0.65 * ((76 - a) / 48) ** 1.2 : a > 176 ? 0.6 * ((a - 176) / 86) : 0;
        let [mat, b, dx = 0] = Z.haut(a, y, s, k, fs, f, wl);
        if (wl) {
          b -= 0.07;
          if (vn(a / 7, y / 5, 762) + (y - 151) * 0.004 > 0.72) {
            mat = 'moss';
            b += 0.04;
          }
        }
        o.px(a, y, X + dx, -0.42 + 1.15 * f ** 1.3 + (fs - 0.5) * 0.3, mat, b);
      }
    }
    yield;
    {
      const p = [];
      for (let a = 28; a <= 262; a += 18) p.push([a, deckY(a) + 11, 2.6]);
      if (id === 'kutter' || id === 'baum') o.tube(p, r1, { tex: barkTex, b: 0.12 });
      const q2 = [];
      {
        const e = FORM.rand || x1 + 1,
          e0 = FORM.randAb || x0 - 2,
          n = Math.round((e - e0) / 14);
        for (let i = 0; i <= n; i++) {
          const a = e0 + ((e - e0) * i) / n;
          q2.push([a, deckY(a) + 1, 3.2]);
        }
      }
      o.tube(q2, r2, { tex: barkTex, b: 0.2 });
      const kiel = [FORM.kielAb ? [FORM.kielAb, keelY(FORM.kielAb), 0.8] : [x1, deckY(x1) - 4, 4]];
      if (FORM === FORM0)
        kiel.splice(
          0,
          1,
          [262, 62, 4],
          [258, 92, 3.4],
          [240, 142, 3],
          [212, 206, 3],
          [196, 219, 3],
          [130, 221, 3],
          [62, 220, 3],
          [40, 198, 3],
          [29, 162, 3],
        );
      else
        for (let a = FORM.kielAb || x1; a >= x0; a -= 0.25) {
          const [u, v] = kiel[kiel.length - 1],
            y = keelY(a);
          if (Math.hypot(a - u, y - v) > 13 || a === x0) kiel.push([a, y, 3]);
        }
      o.tube(kiel, r3, { tex: barkTex, b: -0.05 });
    }
    yield;
    // Muscheln und Moos an der Wasserlinie, Anker, Fender
    for (let i = 0; i < 46; i++) {
      const a = 30 + hash(i, 763) * 206,
        y = 152 + hash(i, 764) * 12;
      if (y < keelY(a) - 5) o.ell(a, y, 1.8, 1.4, i % 3 ? 'stone' : 'cream', { b: 0.02 });
    }
    yield;
    // Planken fehlen: Bruchkanten zeigen helles Holz
    for (let y = 100; y < 222; y++)
      for (let a = 40; a < 236; a++) {
        if (inGap(a, y)) continue;
        let e = 9;
        for (let d = 1; d < 5; d++)
          if (inGap(a + d, y) || inGap(a - d, y)) {
            e = d;
            break;
          }
        let v = 9;
        for (let d = 1; d < 5; d++)
          if (inGap(a, y - d)) {
            v = d;
            break;
          }
        if (v < 5) o.px(a, y, 0, -0.85, 'wood', 0.2 + slabTex(a, y).b - (v === 4 ? 0.25 : 0));
        else if (e < 4)
          o.px(a, y, 0, 0, 'wood', 0.14 + (hash(a, y >> 1) - 0.5) * 0.2 - (e === 3 ? 0.2 : 0));
      }
    yield;
    o.hole(inGap);
    yield;
    Z.rumpf(o);
    yield;
    Z.auf(o);
    yield;
    // die Figur sitzt am Heck auf ihrer Kiste und angelt nach Verlorenem
    yield;
    o.shade(54, 103, 22, 5, 0.18);
    o.cyl(48, 92, 20, 12, 'cabin', {
      box: true,
      b: 0.16,
      tex: (i, j) => ({ b: j === 0 ? 0.12 : j % 5 === 4 ? -0.2 : i < 2 || i > 17 ? -0.08 : 0 }),
    });
    o.tube(
      [
        [56, 89, 5],
        [45, 89, 4.6],
        [41, 92, 4],
      ],
      'dark',
      { b: 0.08 },
    );
    o.tube(
      [
        [41, 92, 4],
        [42, 102, 3.4],
      ],
      'dark',
      { b: 0.06 },
    );
    o.ell(39.5, 102, 5.4, 2.7, 'leather', { b: 0.04 });
    const coat = (s, l, a, y) => {
      const w = vn(s * 2 + 5, l / 6, 768);
      return { b: w < 0.3 ? -0.13 : w > 0.72 ? 0.07 : 0 };
    };
    o.tube(
      [
        [58, 91, 9.5],
        [58, 80, 9.5],
        [55, 69, 8],
      ],
      'autumn',
      { tex: coat },
    );
    o.tube(
      [
        [57, 70, 5],
        [50, 80, 4.4],
        [41, 79, 3.6],
      ],
      'autumn',
      { tex: coat, b: 0.08 },
    );
    o.ell(39, 78, 3, 2.8, 'skin', { b: 0.2 });
    o.tube(
      [
        [48, 65, 3.6],
        [55, 68, 4.2],
        [62, 64, 3.6],
      ],
      'teal',
      { tex: (s, l) => ({ b: Math.floor(l) % 3 === 0 ? -0.1 : 0.04 }) },
    );
    o.tube(
      [
        [62, 65, 3],
        [67, 76, 2.6],
      ],
      'teal',
    );
    o.ell(54, 55, 7.5, 8, 'skin', { b: 0.16 });
    o.ell(58, 58, 4, 6, 'cream', { fur: 0.1, tex: furT, b: 0.1 });
    o.ell(51, 62, 6.6, 5.4, 'cream', { fur: 0.16, tex: furT, b: 0.2 });
    o.ell(49, 59.5, 4, 1.8, 'cream', { b: 0.3 });
    o.ell(46.5, 56, 2.4, 2, 'skin', { b: 0.26 });
    o.ell(59, 55, 2, 2.6, 'skin', { b: 0.1 });
    yield;
    o.shade(54, 51, 10, 4, 0.2);
    o.ell(54, 48, 14.5, 3, 'dark', { b: 0.1 });
    o.ell(55, 43, 8, 6.4, 'dark', { b: 0.12, clip: (a, b) => b < 48 });
    for (let a = 47; a < 63; a++) for (const y of [45, 46]) o.px(a, y, 0, 0, 'red', 0.04);
    o.tube(
      [
        [60, 42, 0.8],
        [66, 34, 1.4],
        [68, 29, 0.6],
      ],
      'leaf',
      { b: 0.06 },
    );
    const [lx, ly] = Z.lat;
    return yield* o.bakeSteps(
      [
        { x: 10, y: -70, z: 120, r: 240, i: 0.44, tint: 0x5a6ea8 },
        { x: 129, y: 78, z: 26, r: 40, i: 0.42 },
        { x: lx - 3, y: ly + 7, z: 26, r: 42, i: 0.6 },
        { x: 78, y: 74, z: 26, r: 34, i: 0.46 },
        { x: 134, y: 176, z: 34, r: 74, i: 0.26 },
      ],
      0.15,
    );
  });
  const lampPic = (c, X, Y, r) => {
    Q(c, X - 3, Y, 7, 1, '#906434');
    Q(c, X - 1, Y - 2, 3, 2, '#dcb050');
    Q(c, X - 3, Y + 1, 7, 8, '#62402a');
    Q(c, X - 2, Y + 1, 5, 7, '#f2a84c');
    Q(c, X - 1, Y + 2 + (Math.floor(T * 6 + X) % 2), 3, 5, '#fff2c0');
    Q(c, X - 4, Y + 9, 9, 1, '#bc8c3e');
    glow(c, X, Y + 5, r, '255,206,120', 0.045);
  };
  // Das Boot: hinten nach vorn. bob ist schon eingerechnet, innen hängt alles einen Takt nach
  function drawKutter(c, bob) {
    const id = AUF[bootNow().id] ? bootNow().id : 'kutter';
    setForm(id);
    const Z = AUF[id],
      lampe = (c2, X, Y, r) => (Z.lampe ? Z.lampe(c2, X, Y) : lampPic(c2, X, Y, r)),
      sw = Math.sin(T * 0.9) * 1.6,
      ds = (i) => Math.round(sw * i);
    // Kajüte von innen: goldenes Licht, Steuerrad, Teekanne auf dem Ofen. Nur durch die Tür zu sehen, die je Boot anders hoch sitzt
    c.save();
    c.beginPath();
    c.rect(
      129 - Z.tuer[1],
      Z.tuer[0] - Z.tuer[1] - 2,
      Z.tuer[1] * 2 + 1,
      106 - Z.tuer[0] + Z.tuer[1],
    );
    c.clip();
    c.translate(0, Z.tuer[0] - 60);
    Q(c, 110, 38, 38, 68, '#8a5c34');
    Q(c, 110, 38, 38, 26, '#b88a48');
    Q(c, 110, 38, 38, 12, '#d8aa5c');
    for (let i = 0; i < 5; i++) Q(c, 113 + i * 8, 40, 1, 60, 'rgba(98,58,38,0.35)');
    Q(c, 110, 92, 38, 14, '#62402a');
    for (let i = 0; i < 6; i++) Q(c, 111 + i * 7, 92, 1, 14, '#472c2e');
    Q(c, 114, 54, 12, 2, '#62402a');
    for (const [a, w, h1, col] of [
      [115, 2, 6, '#743034'],
      [118, 2, 7, '#346666'],
      [121, 3, 5, '#87542c'],
    ])
      Q(c, a, 54 - h1, w, h1, col);
    {
      const cx = 138,
        cy = 74,
        r = 9,
        tw = Math.sin(T * 0.6) * 0.35;
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + tw;
        for (let k = 2; k < 12; k++)
          Q(c, cx + Math.cos(a) * k * 0.7, cy + Math.sin(a) * k, 1, 1, '#4a2c28');
      }
      for (let a = 0; a < 6.28; a += 0.09)
        Q(c, cx + Math.cos(a) * r * 0.7, cy + Math.sin(a) * r, 2, 2, '#643f36');
      Q(c, cx - 1, cy - 1, 3, 3, '#dcb050');
      Q(c, cx, cy + 10, 2, 20, '#4a2c28');
    }
    Q(c, 113, 80, 13, 14, '#2a1a24');
    Q(c, 115, 84, 9, 6, '#74302a');
    Q(c, 116, 85 + (Math.floor(T * 6) % 2), 7, 4, '#ffb45c');
    Q(c, 116, 74, 7, 6, '#7a404c');
    Q(c, 123, 75, 2, 2, '#7a404c');
    for (let i = 0; i < 4; i++) {
      const t = (T * 0.25 + i / 4) % 1;
      Q(
        c,
        124 + Math.sin(t * 6 + i) * 2,
        73 - t * 16,
        2,
        2,
        `rgba(255,240,214,${(0.4 * (1 - t)).toFixed(2)})`,
      );
    }
    Q(c, 129, 44, 1, 5, '#472c2e');
    lampPic(c, 129 + ds(0.7), 50, 20);
    c.restore();
    // Bauch
    c.save();
    c.translate(0, Math.round(Math.sin(T * 0.8 - 0.6) * 0.8) - bob);
    c.drawImage(holdInOf(id), 0, 0);
    for (const [a, y] of [
      [91, 122],
      [172, 119],
    ]) {
      for (let j = 0; j < 7; j++) Q(c, a + ds(j / 7), y - 8 + j, 1, 1, '#523a3a');
      lampe(c, a + ds(1), y, 26);
    }
    {
      const br = Math.sin(T * 1.7) > 0 ? 1 : 0,
        X = 75,
        Y = 141;
      Q(c, X, Y - br, 9, 4 + br, '#8c7a80');
      Q(c, X + 1, Y - 1 - br, 7, 1, '#a8989a');
      Q(c, X - 4, Y, 5, 4, '#a8989a');
      Q(c, X - 6, Y + 2, 2, 1, '#e0b0a8');
      Q(c, X - 1, Y - 2, 3, 3, '#6e5c64');
      Q(c, X, Y - 1, 1, 1, '#d09a98');
      Q(c, X - 4, Y + 1, 2, 1, '#2a1a24');
      for (let k = 0; k < 9; k++)
        Q(c, X + 9 + k, Y + 2 + Math.round(Math.sin(k / 2 + T) * 1), 1, 1, '#d09a98');
      const z = (T * 0.45) % 1;
      text(c, 'z', X - 6 - z * 7, Y - 13 - z * 9, `rgba(240,226,192,${(1 - z).toFixed(2)})`, '');
    } // die Schiffsmaus schläft in der Hängematte
    for (let i = 0; i < 12; i++) {
      const t = (T * 0.05 + hash(i, 770)) % 1;
      Q(
        c,
        66 + hash(i, 771) * 140 + Math.sin(T * 0.6 + i) * 4,
        188 - t * 56,
        1,
        1,
        `rgba(255,224,160,${(0.5 * Math.sin(t * Math.PI)).toFixed(2)})`,
      );
    }
    c.restore(); // Staub im Lampenlicht
    c.drawImage(holdPicOf(id), 0, 0);
    Z.leben(c, ds);
    // Licht spielt auf der nassen Bordwand
    for (let i = 0; i < 40; i++) {
      const a = 34 + ((hash(i, 772) * 206 + T * (2 + hash(i, 773) * 3)) % 206),
        y = 156 + hash(i, 774) * 58 + Math.sin(T * 0.9 + i) * 2,
        l = 4 + hash(i, 775) * 7;
      if (
        y > keelY(a) - 5 ||
        y > keelY(a + l) - 5 ||
        inGap(a - 5, y) ||
        inGap(a + l + 5, y) ||
        inGap(a, y - 5) ||
        inGap(a + l, y - 5)
      )
        continue;
      Q(
        c,
        a,
        y,
        l,
        1,
        `rgba(150,214,200,${(0.1 + 0.16 * Math.max(0, Math.sin(T * 1.4 + i * 2))).toFixed(2)})`,
      );
    }
    {
      const [lx, ly] = Z.lat;
      if (lx === 265) Q(c, 265 + ds(0.5), 36, 1, 4, '#523a3a');
      if (id === 'drache') Z.lampe(c, lx + ds(1), ly);
      else lampPic(c, lx + ds(1), ly, 22);
    }
    // Rauch, Angel, Schwimmer
    if (Z.rauch)
      for (let i = 0; i < 8; i++) {
        const t = (T * 0.13 + i / 8) % 1;
        disc2(
          c,
          Math.round(111 - t * 26 + Math.sin(t * 5 + i) * 3),
          Math.round(-2 - t * 12),
          Math.round(2 + t * 4),
          `rgba(160,164,200,${(0.3 * (1 - t)).toFixed(2)})`,
        );
      }
    {
      const pull = Math.max(0, Math.sin(T * 0.7) - 0.93) * 20,
        tx = 7,
        ty = 40 + pull * 2 + Math.sin(T * 1.1),
        fy = 149 - bob + Math.round(Math.sin(T * 1.3) * 1.2) + Math.round(pull * 2);
      for (let k = 0; k <= 40; k++) {
        const u = k / 40;
        Q(
          c,
          46 - u * (46 - tx),
          82 - u * (82 - ty) - Math.sin(u * Math.PI) * 3,
          1,
          k < 16 ? 2 : 1,
          k < 6 ? '#906434' : '#6e5145',
        );
      }
      for (let y = Math.round(ty); y < fy; y += 1)
        if (y % 3)
          Q(c, tx + Math.round(Math.sin((y - ty) / 60) * 1.4), y, 1, 1, 'rgba(210,214,230,0.45)');
      Q(c, tx - 1, fy - 3, 4, 3, '#d84a30');
      Q(c, tx - 1, fy, 4, 3, '#efe4d0');
      Q(c, tx, fy - 6, 1, 3, '#9aa0b4');
      Q(c, 51, 54, 1, 2, '#0a0810');
      if (T % 5 < 0.14) Q(c, 51, 54, 1, 1, '#cdb990');
    }
    // Schaum am Rumpf
    for (let i = 0; i < 31; i++) {
      const a = FORM.x0 - 2 + i * 8.4,
        y = 151 - bob + Math.round(Math.sin(T * 1.1 + i * 0.8));
      if (
        a > FORM.x1 ||
        keelY(Math.max(a, FORM.x0)) < 153 ||
        inGap(a, y + 1) ||
        inGap(a + 6, y + 1)
      )
        continue;
      Q(
        c,
        a,
        y,
        4 + hash(i, 776) * 5,
        1,
        hash(i, Math.floor(T * 1.4)) < 0.6 ? 'rgba(170,228,214,0.75)' : 'rgba(110,170,166,0.6)',
      );
    }
  }
  // ---------- Unter dem Boot: dieselbe Unterwasserwelt wie im Spiel, nur nah ----------
  const rampOf = (s) => s.split(' ').map((h) => parseInt(h, 16));
  RAMP.deep = rampOf('06101a 0a1a26 102a36 1a404a 2a5c62 468680 86c0ac');
  RAMP.silt = rampOf('070b14 0e1620 18242e 263840 3c5254 5c7670 94ac98');
  RAMP.weed = rampOf('08161c 0d2628 153a34 215440 34764c 5c9c5a a4c874');
  RAMP.angler = rampOf('0b0a14 171222 281a30 40283e 623c4e 8e5c60 c89684');
  RAMP.flesh = rampOf('10060e 240c1a 40142a 642238 923a46 c06658 e89c7c');
  const DY = 146,
    DH = H - DY;
  let deepPics = null;
  function kelp(o, x0, y0, h, sd, mat) {
    const pts = [];
    for (let i = 0; i <= 7; i++) {
      const t = i / 7;
      pts.push([
        x0 + Math.sin(t * 5 + sd) * 5 * t + (hash(sd, 1) - 0.5) * 16 * t * t,
        y0 - h * t,
        1.5 - t * 0.9,
      ]);
    }
    o.tube(pts, mat, { b: -0.04 });
    const n = Math.floor(h / 6);
    for (let i = 1; i < n; i++) {
      const t = i / n,
        k = t * 7,
        a = pts[Math.floor(k)],
        b = pts[Math.min(7, Math.floor(k) + 1)],
        f = k % 1,
        X = a[0] + (b[0] - a[0]) * f,
        Y = a[1] + (b[1] - a[1]) * f,
        d = (i + (sd | 0)) % 2 ? 1 : -1,
        l = (4 + hash(sd, i) * 5) * (1.1 - t * 0.6);
      o.tube(
        [
          [X, Y, 0.8],
          [X + d * l * 0.6, Y - l * 0.35, 1.8],
          [X + d * l * 1.3, Y - l * (0.5 + hash(i, sd) * 0.8), 0.6],
        ],
        mat,
        { b: (hash(sd, i + 40) - 0.4) * 0.22 },
      );
    }
  }
  function* deepSteps() {
    const mk = () => sculpt(W, DH),
      G = (a) =>
        112 -
        20 * smooth((70 - a) / 70) -
        24 * smooth((a - 384) / 90) -
        (noise(a / 23, 641) - 0.5) * 9 -
        (noise(a / 6, 642) - 0.5) * 3;
    // Wasser: Farbtöne in unruhigen Schwaden statt in Streifen; hinten Rücken und Tangwald im Dunst
    const back = function* (day) {
      const c = document.createElement('canvas');
      c.width = W;
      c.height = DH;
      const k = c.getContext('2d'),
        st = (
          day
            ? ['7cb4b4', '5c98a0', '447c8a', '326072', '26485c', '1c3448']
            : ['2f7478', '225a64', '194652', '123542', '0d2634', '091a28']
        ).map((h) => parseInt(h, 16));
      for (let y = 0; y < DH; y++) {
        if (y % 8 === 0) yield;
        for (let a = 0; a < W; a++) {
          const v =
            (y / DH) * 5.6 +
            (vn(a / 46, y / 13, 643) - 0.5) * 1.7 +
            (vn(a / 13, y / 5, 644) - 0.5) * 0.5 -
            0.7 * Math.exp(-(((a - 350) / 120) ** 2));
          let col = st[clamp(Math.floor(v), 0, 5)];
          for (const [lv, am, sc, tone, sd] of [
            [52, 40, 37, 0.35, 645],
            [72, 34, 25, 0.62, 646],
          ]) {
            const tp = lv + (noise(a / sc, sd) - 0.5) * am + (noise(a / 5, sd + 9) - 0.5) * 5;
            if (y > tp)
              col = mix(
                col,
                st[5],
                tone * (y < tp + 1.5 ? 0.45 : 0.8 + 0.2 * vn(a / 9, y / 4, sd)),
              );
          }
          Q(k, a, y, 1, 1, css(col));
        }
      }
      for (let i = 0; i < 30; i++) {
        const X0 = hash(i, 647) * W,
          h1 = 40 + hash(i, 648) * 70,
          tone = css(mix(st[4], st[2], hash(i, 649) * 0.6));
        for (let j = 0; j < h1; j++) {
          const X = X0 + Math.sin(j / 15 + i) * 4;
          Q(k, X, DH - j, j < h1 * 0.6 ? 2 : 1, 1, tone);
          if (j % 6 === i % 6) {
            const d = ((j / 6) | 0) % 2 ? 1 : -1;
            for (let m = 1; m < 7; m++) Q(k, X + d * m, DH - j - (m >> 1), 1, m < 5 ? 2 : 1, tone);
          }
        }
      }
      return c;
    };
    yield;
    const night = yield* back(0);
    yield;
    const day = yield* back(1);
    yield;
    // Gerippe eines großen Tiers, halb im Dunst
    const bone = mk();
    {
      const sp = [];
      for (let i = 0; i <= 8; i++) {
        const t = i / 8;
        sp.push([236 + t * 250, 52 - Math.sin(t * Math.PI * 0.86 + 0.25) * 36, 3.6 - t * 1.4]);
      }
      bone.tube(sp, 'deep', { tex: (s, l) => ({ b: Math.floor(l) % 8 < 2 ? -0.2 : 0.06 }) });
      for (let i = 0; i < 15; i++) {
        const t = 0.03 + i / 15.5,
          X = 236 + t * 250,
          Y = 52 - Math.sin(t * Math.PI * 0.86 + 0.25) * 36,
          l = (52 + 26 * Math.sin(t * 3)) * (i === 4 || i === 12 ? 0.45 : 1);
        bone.tube(
          [
            [X, Y, 2],
            [X - 9, Y + l * 0.4, 1.9],
            [X - 8, Y + l * 0.75, 1.5],
            [X + 1, Y + l, 0.8],
          ],
          'deep',
          { b: 0.02 },
        );
        bone.tube(
          [
            [X, Y, 1.4],
            [X + 1, Y - 6, 0.7],
          ],
          'deep',
        );
      }
    }
    yield;
    // Kraut: zwei Schichten, jede wiegt sich für sich
    const wA = mk();
    for (let i = 0; i < 40; i++) {
      const a =
          i < 13 ? hash(i, 650) * 62 : i < 23 ? 62 + hash(i, 650) * 190 : 246 + hash(i, 650) * 232,
        mid = a > 52 && a < 236;
      kelp(
        wA,
        a,
        G(a) + 6,
        mid ? 10 + hash(i, 651) * 12 : 34 + hash(i, 651) * 52,
        i * 1.7 + 1,
        i % 3 ? 'weed' : 'deep',
      );
    }
    yield;
    const wB = mk();
    for (const [a, h1, sd] of [
      [5, 74, 3],
      [15, 46, 8],
      [2, 30, 12],
      [470, 66, 5],
      [477, 88, 9],
      [458, 26, 14],
      [262, 24, 4],
      [270, 34, 11],
      [64, 17, 6],
      [206, 15, 7],
    ])
      kelp(wB, a, G(a) + 13, h1, sd, 'weed');
    for (let i = 0; i < 44; i++) {
      const a = hash(i, 652) * W,
        l = 6 + hash(i, 653) * 13,
        d = (hash(i, 654) - 0.5) * 9;
      wB.tube(
        [
          [a, G(a) + 12, 1.1],
          [a + d * 0.3, G(a) + 12 - l * 0.7, 0.9],
          [a + d, G(a) + 12 - l, 0.5],
        ],
        'weed',
        { b: -0.04 },
      );
    }
    yield;
    // Grund: Schlick, Steine, Wurzeln, Pilze
    const gr = mk(),
      stone = (cx, cy, rx, ry, sd) => {
        gr.shade(cx + 3, cy + ry * 0.7, rx * 1.3, ry * 0.7, 0.18);
        gr.ell(cx, cy, rx, ry, 'silt', {
          fur: 0.07,
          tex: (u, v, a, b) => {
            const g1 = vn(a / 5, b / 4, sd),
              cr = Math.abs(vn(a / 9, b / 8, sd + 1) - 0.5) < 0.022;
            return v < -0.42 - g1 * 0.3
              ? { m: 'weed', b: hash(a, b) * 0.12 }
              : { b: cr ? -0.22 : g1 < 0.3 ? -0.09 : g1 > 0.7 ? 0.07 : 0 };
          },
        });
      };
    for (let a = 0; a < W; a++) {
      const t0 = Math.round(G(a));
      for (let y = t0; y < DH; y++) {
        const g1 = vn(a / 11, y / 3.2, 655),
          g2 = vn(a / 3, y / 2, 656),
          sl = (G(a + 2) - G(a - 2)) / 4;
        gr.px(
          a,
          y,
          clamp(-sl, -0.6, 0.6),
          y < t0 + 3 ? -0.7 : -0.25,
          'silt',
          (g1 < 0.32 ? -0.1 : g1 > 0.7 ? 0.08 : 0) + (g2 > 0.8 ? 0.08 : 0) - (y - t0) * 0.004,
        );
      }
    }
    for (const [a, dy, rx, ry, sd] of [
      [34, 0, 15, 11, 1],
      [52, 5, 9, 6, 2],
      [96, 4, 8, 4, 3],
      [168, 5, 12, 5, 4],
      [184, 6, 6, 4, 5],
      [252, 1, 13, 9, 6],
      [286, 4, 9, 6, 7],
      [344, 4, 14, 6, 8],
      [418, 2, 12, 8, 9],
      [434, 6, 8, 5, 10],
    ])
      stone(a, G(a) + dy, rx, ry, sd);
    gr.tube(
      [
        [318, 122, 6],
        [306, 104, 4.4],
        [292, 96, 3.4],
        [280, 84, 2.2],
        [283, 72, 1],
      ],
      'bark',
      { tex: barkTex, b: 0.06 },
    );
    gr.tube(
      [
        [304, 102, 3],
        [316, 90, 2.2],
        [330, 86, 1.4],
        [336, 78, 0.8],
      ],
      'bark',
      { tex: barkTex, b: 0.06 },
    );
    gr.tube(
      [
        [292, 96, 2],
        [280, 97, 1.4],
        [272, 92, 0.8],
      ],
      'bark',
      { b: 0.04 },
    ); // ertrunkener Ast
    const caps = [
      [452, 60, 15, 34],
      [434, 76, 9, 20],
      [472, 74, 9, 24],
      [22, 76, 8, 18],
      [40, 84, 6, 11],
      [8, 84, 5, 12],
      [236, 98, 5, 11],
      [246, 93, 7, 14],
      [110, 104, 4, 8],
    ];
    for (const [a, y, r, h1] of caps) {
      gr.tube(
        [
          [a + 2, y + h1 + 4, r * 0.24 + 1],
          [a - 1, y + h1 * 0.5, r * 0.18 + 0.8],
          [a, y, r * 0.16 + 0.8],
        ],
        'glass',
        { b: 0.06, tex: (s) => ({ b: Math.abs(s) < 0.3 ? 0.1 : 0 }) },
      );
      gr.ell(a, y, r, r * 0.34, 'glass', {
        b: -0.06,
        tex: (u) => ({ b: Math.floor((u + 1) * r * 0.7) % 2 ? 0.16 : -0.1 }),
      });
      gr.ell(a, y - 1, r, r * 0.68, 'teal', {
        b: 0.26,
        clip: (p, q2) => q2 <= y - 1 + Math.sin(p * 1.1) * 0.8,
        tex: (u, v, p, q2) => {
          const g1 = vn(p / 2.4, q2 / 2, a);
          return g1 > 0.72 ? { m: 'glass', b: 0.2 } : { b: v > -0.16 ? 0.16 : 0 };
        },
      });
    }
    for (let i = 0; i < 46; i++) {
      const a = hash(i, 657) * W,
        y = G(a) + 1 + hash(i, 658) * 5;
      if (i % 3) gr.ell(a, y, 1.6 + hash(i, 659) * 2, 1.2, 'silt', { b: 0.14 });
      else
        for (let k = -1; k < 2; k++)
          gr.tube(
            [
              [a, y + 1, 1],
              [a + k * 3, y - 4 - hash(i, k) * 4, 0.7],
            ],
            i % 2 ? 'plum' : 'autumn',
            { b: 0.06 },
          );
    }
    const L = [
      { x: 350, y: -30, z: 60, r: 130, i: 0.6, tint: 0x6ab4c8 },
      { x: 60, y: -20, z: 50, r: 100, i: 0.34, tint: 0x6ab4c8 },
      ...caps
        .filter((k) => k[2] > 6)
        .map(([a, y, r]) => ({ x: a, y: y + 3, z: 12, r: r * 2.3, i: 0.62, tint: 0x64d0b0 })),
    ];
    yield;
    const D = { night, day, caps, bone: bone.bake(L, 0.22, 0.06) };
    yield;
    D.wA = wA.bake(L, 0.17);
    yield;
    D.wB = wB.bake(L, 0.1);
    yield;
    D.gr = gr.bake(L, 0.12);
    deepPics = D;
  }
  // Der Anglerfisch: rund und schwer, Haut wie nasses Leder, das Maul fast senkrecht. Blick nach rechts, Mitte (56, 40)
  const AX = 56,
    AY = 40;
  const anglerPics = [];
  const bigPics = [];
  const grown = (o, S) => {
    const tex = (p = {}) => (p.tex ? { ...p, tex: (u, v, a, b) => p.tex(u, v, a / S, b / S) } : p);
    return {
      px(a, b, ...m) {
        for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) o.px(a * S + i, b * S + j, ...m);
      },
      ell: (a, b, c, d, m, p) => o.ell(a * S, b * S, c * S, d * S, m, tex(p)),
      tube: (l, m, p) =>
        o.tube(
          l.map((v) => v.map((n) => n * S)),
          m,
          tex(p),
        ),
      shade: (a, b, c, d, k) => o.shade(a * S, b * S, c * S, d * S, k),
      bake: (l, ...a) =>
        o.bake(
          l.map((v) => ({ ...v, x: v.x * S, y: v.y * S, z: v.z * S, r: v.r * S })),
          ...a,
        ),
    };
  };
  function bakeAngler(open, fin, lit, S = 1) {
    const o = S === 1 ? sculpt(112, 80) : grown(sculpt(Math.round(112 * S), Math.round(80 * S)), S),
      P = (a, b) => [AX + a, AY + b],
      pt = (a, b, r) => [AX + a, AY + b, r];
    const skin = (u, v, a, b) => {
      const g1 = vn(a / 5, b / 4, 661),
        g2 = vn(a / 2, b / 2, 662),
        cr = Math.abs(vn(a / 7, b / 11, 663) - 0.5) < 0.03;
      return {
        b: (g1 < 0.3 ? -0.07 : g1 > 0.72 ? 0.06 : 0) + (g2 > 0.88 ? 0.1 : 0) + (cr ? -0.06 : 0),
      };
    };
    const fan = (bx, by, a0, a1, len, n, sd, b0 = 0) => {
      for (let i = 0; i < 260; i++) {
        const an = a0 + ((a1 - a0) * i) / 259,
          ray = Math.abs((((i / 259) * n) % 1) - 0.5) > 0.34,
          l = len * (0.72 + 0.34 * vn(i / 21, sd, 664)) * (ray ? 1.06 : 0.86);
        for (let r = 0; r < l; r += 0.6) {
          const t = r / len;
          if (!ray && t > 0.45 && vn(i / 8, r / 3, sd + 665) > 0.72) continue;
          const [X, Y] = P(
            bx + Math.cos(an) * r,
            by + Math.sin(an) * r + Math.sin(t * 4 + sd) * 1.2,
          );
          o.px(
            X,
            Y,
            Math.sin(an) * 0.3,
            -0.2,
            ray ? 'angler' : 'flesh',
            b0 + (ray ? 0.1 : -0.02) - t * 0.08,
          );
        }
      }
    };
    fan(-26, 1, Math.PI * 0.72, Math.PI * 1.3, 23, 8, 1);
    fan(-14, -13, Math.PI * 1.08, Math.PI * 1.46, 15, 6, 2);
    fan(-13, 14, Math.PI * 0.58, Math.PI * 0.94, 13, 5, 3);
    o.ell(...P(-19, 1), 14, 9.5, 'angler', { tex: skin });
    o.ell(...P(-2, 0), 25, 19.5, 'angler', { tex: skin, fur: 0.02 });
    o.ell(...P(5, -8), 16, 12, 'angler', { tex: skin, b: 0.02 });
    o.ell(...P(-3, 9), 17, 11, 'angler', { tex: skin, b: -0.03 });
    for (let i = 0; i < 15; i++) {
      const a = Math.PI * (0.85 + hash(i, 666) * 0.95),
        r = 0.5 + hash(i, 667) * 0.52,
        X = -2 + Math.cos(a) * 24 * r,
        Y = Math.sin(a) * 18.5 * r;
      o.shade(...P(X + 1, Y + 1), 3, 2.4, 0.12);
      o.ell(...P(X, Y), 1.5 + hash(i, 668), 1.3, 'angler', { b: 0.14 });
    } // Warzen
    // Maul: Unterkiefer klappt um den Kieferwinkel
    const q = (a, b, t) => a + (b - a) * t,
      U = [28, -9],
      up = (t) => {
        const k = 1 - t;
        return [
          k * k * 5 + 2 * k * t * 15 + t * t * U[0],
          k * k * 5 + 2 * k * t * -7 + t * t * U[1],
        ];
      },
      Lp = [q(32, 30, open), q(-4, 17, open)],
      Lm = [q(24, 20, open), q(13, 23, open)],
      lo = (t) => {
        const k = 1 - t;
        return [
          k * k * 5 + 2 * k * t * Lm[0] + t * t * Lp[0],
          k * k * 6 + 2 * k * t * Lm[1] + t * t * Lp[1],
        ];
      };
    const poly = [];
    for (let i = 0; i <= 12; i++) poly.push(up(i / 12));
    for (let i = 12; i >= 0; i--) poly.push(lo(i / 12));
    for (let y = -14; y < 26; y++)
      for (let a = 2; a < 36; a++) {
        let ins = false;
        for (let i = 0, j = poly.length - 1; i < poly.length; j = i++)
          if (
            poly[i][1] > y !== poly[j][1] > y &&
            a <
              ((poly[j][0] - poly[i][0]) * (y - poly[i][1])) / (poly[j][1] - poly[i][1]) +
                poly[i][0]
          )
            ins = !ins;
        if (ins) {
          const d = Math.hypot(a - 7, y - 5);
          o.px(
            ...P(a, y),
            -0.8,
            0.3,
            d < 13 ? 'nose' : 'flesh',
            (d < 13 ? -0.1 : -0.12) + (Math.floor(d / 3) % 2 ? 0.05 : 0),
          );
        }
      }
    const jaw = [];
    for (let i = 0; i <= 8; i++) {
      const [a, b] = lo(i / 8);
      jaw.push(pt(a, b + 3, i < 2 ? 5 : 4.8 - i * 0.24));
    }
    o.shade(...P(10, 14 + open * 6), 18, 7, 0.1);
    o.tube(jaw, 'angler', { tex: (s, l, a, b) => skin(0, 0, a, b), b: 0.05 });
    const lipU = [];
    for (let i = 0; i <= 8; i++) {
      const [a, b] = up(i / 8);
      lipU.push(pt(a, b - 1.6, 2.6));
    }
    o.tube(lipU, 'angler', { tex: (s, l, a, b) => skin(0, 0, a, b), b: 0.08 });
    o.tube(
      lipU.map(([a, b]) => [a + 0.4, b + 2, 0.7]),
      'flesh',
      { b: 0.12 },
    );
    // Zähne: lang, dünn, glasig, keiner wie der andere
    const tooth = (a, b, dx, dy, w) =>
      o.tube(
        [pt(a, b, w), pt(a + dx * 0.55 - 0.6, b + dy * 0.55, w * 0.75), pt(a + dx, b + dy, 0.4)],
        'cream',
        { b: 0.1 },
      );
    for (const [t, l, w] of [
      [0.36, 3, 0.6],
      [0.52, 6, 0.8],
      [0.66, 4, 0.6],
      [0.79, 10, 1.1],
      [0.9, 5, 0.7],
      [1, 8, 0.9],
    ]) {
      const [a, b] = lo(t);
      tooth(a, b, -2.2 + t, -l, w);
    }
    for (const [t, l, w] of [
      [0.4, 3, 0.6],
      [0.58, 7, 0.9],
      [0.72, 4, 0.6],
      [0.86, 9, 1],
      [0.99, 5, 0.8],
    ]) {
      const [a, b] = up(t);
      tooth(a, b, -0.4 - t, l, w);
    }
    o.shade(...P(14, -12), 8, 6, 0.16);
    o.ell(...P(14, -11.5), 4.4, 3.8, 'angler', { b: -0.14 });
    o.tube([pt(8, -15, 1.6), pt(14, -17, 2.2), pt(20, -14, 1.4)], 'angler', { b: 0.12 }); // Augenhöhle und Wulst
    o.tube([pt(-4, 1, 1), pt(-6, 7, 1.2), pt(-3, 13, 0.8)], 'nose', {});
    fan(-9, 7, Math.PI * (0.78 - fin * 0.12), Math.PI * (1.16 - fin * 0.2), 13, 5, 4, 0.08);
    return o.bake(
      lit
        ? [
            { x: AX + 42, y: AY - 4, z: 17, r: 40, i: 1.3, tint: 0x9cf2c8 },
            { x: AX - 20, y: -50, z: 34, r: 90, i: 0.85, tint: 0x5a9ac0 },
          ]
        : [{ x: AX - 14, y: -50, z: 30, r: 90, i: 0.85, tint: 0x5a9ac0 }],
      lit ? 0.17 : 0.11,
      0.04,
    );
  }
  // Gebacken wird nach dem Start in kleinen Häppchen; wer den Lagerraum früher öffnet, wartet kurz auf den Rest
  const deepWork = (function* () {
    yield* deepSteps();
    for (const op of [0, 0.45, 1])
      for (const f of [0, 1])
        for (const l of [0, 1]) {
          yield;
          anglerPics.push(bakeAngler(op, f, l));
        }
    for (const op of [0, 1])
      for (const l of [0, 1]) {
        yield;
        bigPics.push(bakeAngler(op, 0, l, BIG));
      }
  })();
  function deepReady() {
    if (bigPics.length < 4) while (!deepWork.next().done);
  }
  function bakeAhead() {
    const end = performance.now() + 6;
    let done = false;
    while (!done && performance.now() < end) done = deepWork.next().done;
    if (!done && !stopped) setTimeout(bakeAhead, 50);
  }
  function drawAngler(c, X, Y, d, tt) {
    deepReady();
    // meist glimmt die Laterne ruhig. Dann geht sie aus, flammt auf, und das Maul steht offen
    const cy = tt % 15,
      off1 = cy > 9.6 && cy < 10.8,
      fl = cy >= 10.8 && cy < 12.8 ? 1 : 0,
      lamp = off1 ? 0.04 : fl ? 1 : 0.52 + 0.16 * Math.sin(T * 1.7) + 0.05 * Math.sin(T * 5.3),
      op = fl ? (cy < 11 ? 1 : cy < 12.5 ? 2 : 1) : Math.sin(T * 0.9) > 0.35 ? 1 : 0,
      sk = op * 4 + (Math.sin(T * 3.1) > 0 ? 2 : 0),
      set = [anglerPics[sk], anglerPics[sk + 1]],
      wav = (k) => Math.round(Math.sin(T * 2.3 + k * 0.13) * Math.min(4, k * k * 0.0042));
    c.save();
    c.translate(Math.round(X), Math.round(Y));
    c.scale(d, 1);
    const put = (im) => {
      c.drawImage(im, 44, 0, 68, 80, 44 - AX, -AY, 68, 80);
      for (let a = 42; a >= 0; a -= 2)
        c.drawImage(im, a, 0, 2, 80, a - AX, -AY + wav(44 - a), 2, 80);
    };
    put(set[0]);
    c.globalAlpha = clamp(lamp, 0, 1);
    put(set[1]);
    c.globalAlpha = 1;
    for (let i = 0; i < 9; i++) {
      const e = 0.25 + 0.75 * Math.max(0, Math.sin(T * 1.6 + i * 0.7));
      Q(
        c,
        2 - i * 3.6,
        2 + Math.sin(i * 0.7) * 3 + (i > 4 ? wav(i * 3.6 - 14) : 0),
        i % 3 ? 1 : 2,
        1,
        `rgba(120,232,214,${e.toFixed(2)})`,
      );
    } // Leuchtpunkte wandern über die Flanke
    if (T % 7.3 > 0.16) {
      Q(c, 12, -13, 4, 3, '#a8e8c4');
      Q(c, 13, -14, 2, 5, '#a8e8c4');
      Q(c, 13, -13, 2, 2, '#f0fff0');
      Q(c, 14, -13, 1, 3, '#0a0c14');
      if (off1) glow(c, 13, -12, 7, '150,240,200', 0.1);
    } else Q(c, 11, -11, 6, 1, '#0a0c14');
    const sx = Math.sin(T * 1.3) * 2.4,
      sy = Math.sin(T * 1.9) * 1.6 + (fl ? -1 : 0),
      ex = 43 + sx,
      ey = -5 + sy,
      B = (p0, p1, p2, p3, t) => {
        const k = 1 - t;
        return k * k * k * p0 + 3 * k * k * t * p1 + 3 * k * t * t * p2 + t * t * t * p3;
      };
    for (let i = 0; i <= 60; i++) {
      const t = i / 60;
      Q(
        c,
        B(8, 12, 42 + sx * 0.5, ex, t),
        B(-17, -28, -27, ey - 4, t),
        t < 0.45 ? 2 : 1,
        t < 0.3 ? 2 : 1,
        i % 7 < 2 ? '#8e5c60' : '#4a3044',
      );
    }
    for (let k = -1; k < 2; k++)
      for (let j = 0; j < 7 - Math.abs(k); j++)
        Q(
          c,
          ex + k * 2 + Math.sin(T * 2 - j * 0.5 + k) * 1.3,
          ey + 3 + j,
          1,
          1,
          `rgba(156,242,200,${((0.75 - j * 0.1) * (0.3 + lamp * 0.7)).toFixed(2)})`,
        ); // Fäden an der Laterne
    const rx = Math.round(ex),
      ry = Math.round(ey);
    disc2(c, rx, ry, 4, off1 ? '#1e3c40' : '#4e9c84');
    if (!off1) {
      disc2(c, rx, ry, 3, '#9cf2c8');
      disc2(c, rx, ry, 1, '#f6fff0');
      Q(c, rx, ry - 4, 1, 2, '#9cf2c8');
    }
    Q(c, rx - 1, ry - 5, 3, 2, '#623c4e');
    if (!off1) {
      glow(c, rx, ry, 13, '156,242,200', 0.11 * lamp);
      glow(c, rx, ry, fl ? 46 : 32, '130,232,196', 0.05 * lamp);
    }
    c.restore();
  }
  function drawDeep(c, WY) {
    deepReady();
    const D = deepPics,
      tt = (pack ? pack.t : T) + 9;
    c.drawImage(D.night, 0, DY);
    if (dawn > 0.02) {
      c.globalAlpha = dawn;
      c.drawImage(D.day, 0, DY);
      c.globalAlpha = 1;
    }
    c.globalAlpha = 0.55;
    c.drawImage(D.bone, 0, DY);
    c.globalAlpha = 1;
    // Mondlicht bricht durch die Wellen: schräge Bahnen, jede atmet für sich
    for (let k = 0; k < 9; k++) {
      const a0 = 16 + k * 58 + Math.sin(T * 0.23 + k * 2) * 10,
        wd = 5 + hash(k, 673) * 12,
        al = (0.05 + 0.055 * Math.sin(T * 0.6 + k * 1.9)) * (1 + dawn * 0.6),
        ln = 60 + hash(k, 674) * 50;
      if (al > 0.01)
        for (let j = 0; j < ln; j += 2)
          Q(
            c,
            a0 - j * 0.42,
            WY + j,
            wd + j * 0.05,
            2,
            `rgba(160,232,220,${(al * (1 - j / ln)).toFixed(3)})`,
          );
    }
    // Bahn des Anglers: quer unter dem Kiel hindurch, draußen wendet er
    const per = 46,
      n = Math.floor(tt / per),
      u = tt / per - n,
      d = n % 2 ? -1 : 1,
      s1 = u + Math.sin(u * Math.PI * 4) * 0.045,
      ax = d > 0 ? -70 + s1 * 620 : 550 - s1 * 620,
      ay = 245 + Math.sin(T * 0.55) * 3 + Math.sin(T * 0.21) * 2;
    const sway = (im, amp, ph1) => {
      for (let y = 0; y < DH; y += 2)
        c.drawImage(
          im,
          0,
          y,
          W,
          2,
          Math.round(Math.sin(T * 0.8 + y * 0.055 + ph1) * amp * (1 - y / DH)),
          DY + y,
          W,
          2,
        );
    };
    sway(D.wA, 5, 0);
    // Schwarm: weicht dem Angler aus
    for (let i = 0; i < 22; i++) {
      const g2 = i % 2,
        cx = g2 ? 440 + Math.sin(T * 0.19) * 30 : 170 + Math.sin(T * 0.13 + 1) * 170,
        cy1 = g2 ? 176 + Math.sin(T * 0.3) * 8 : 234 + Math.sin(T * 0.27) * 5,
        dr = (g2 ? Math.cos(T * 0.19) : Math.cos(T * 0.13 + 1)) - hash(i, 675) * 0.2 > 0 ? 1 : -1;
      let X = cx + (hash(i, 676) - 0.5) * 50 + Math.sin(T * 1.2 + i) * 2,
        Y = cy1 + (hash(i, 677) - 0.5) * 22 + Math.sin(T * 1.6 + i * 2) * 1.5;
      const px = X - ax - d * 14,
        py = Y - ay,
        D1 = Math.hypot(px, py) || 1,
        f = Math.max(0, 1 - D1 / 84);
      X += (px / D1) * f * 62;
      Y += (py / D1) * f * 18;
      const F = (a, b, w, col) => Q(c, dr > 0 ? X + a : X - a - w + 1, Y + b, w, 1, col),
        tl = Math.sin(T * 9 + i) > 0 ? 1 : 0;
      F(-3, 0, 6, '#2c5a66');
      F(-3, 1, 7, '#8fc4bc');
      F(-2, 2, 4, '#5a949a');
      F(-5, tl, 2, '#3e7078');
      F(-5, 2 - tl, 1, '#3e7078');
      F(2, 0, 1, '#08121a');
    }
    // Quallen
    for (const [i, bx, by, r, col] of [
      [0, 432, 170, 8, '160,196,244'],
      [1, 468, 192, 6, '204,168,240'],
      [2, 10, 176, 6, '204,168,240'],
      [3, 284, 172, 7, '160,196,244'],
      [4, 268, 226, 5, '204,168,240'],
    ]) {
      const pu = Math.sin(T * 1.5 + i * 1.9),
        X = Math.round(bx + Math.sin(T * 0.17 + i) * 7),
        Y = Math.round(by + Math.sin(T * 0.34 + i * 2) * 7 - pu * 1.6),
        hw = r + (pu > 0.2 ? 1 : 0),
        hh = Math.round(r * 0.8) - (pu > 0.2 ? 1 : 0);
      glow(c, X, Y + 2, r * 2.4, col, 0.035);
      for (let j = 0; j < hh; j++) {
        const w = Math.round(hw * Math.sqrt(1 - (1 - (j + 0.6) / hh) ** 2));
        Q(c, X - w, Y + j, w * 2 + 1, 1, `rgba(${col},${j < 1 ? 0.8 : 0.36})`);
        Q(c, X - w, Y + j, 1, 1, `rgba(${col},0.8)`);
        Q(c, X + w, Y + j, 1, 1, `rgba(${col},0.8)`);
        if (j > 1) for (const m of [-0.5, 0, 0.5]) Q(c, X + w * m, Y + j, 1, 1, `rgba(${col},0.4)`);
      }
      Q(c, X - 2, Y + 2, 4, 2, 'rgba(244,240,255,0.65)');
      Q(c, X - Math.round(hw * 0.5), Y + 1, 2, 1, 'rgba(255,255,255,0.8)');
      for (let k = 0; k < 7; k++) {
        const l = (k % 2 ? 1.1 : 2) * r + 3;
        for (let j = 0; j < l; j++)
          Q(
            c,
            X -
              hw +
              1 +
              (k * (hw * 2 - 2)) / 6 +
              Math.sin(T * 1.5 + i - j * 0.38 + k * 0.6) * (0.5 + j * 0.12),
            Y + hh + j,
            k % 2 && j < l * 0.6 ? 2 : 1,
            1,
            `rgba(${col},${(0.6 * (1 - j / l)).toFixed(2)})`,
          );
      }
    }
    c.drawImage(D.gr, 0, DY);
    D.caps.forEach(([a, y, r], i) => {
      const p1 = 0.7 + 0.3 * Math.sin(T * 0.9 + i * 1.7);
      glow(c, a, DY + y, Math.round(r * 2.3), '110,232,196', 0.05 * p1);
      for (let k = 0; k < 2; k++) {
        const t = (T * 0.11 + k / 2 + i * 0.23) % 1;
        Q(
          c,
          a + Math.sin(t * 8 + i + k) * r * 0.8,
          DY + y - 4 - t * 40,
          1,
          1,
          `rgba(160,248,216,${(0.8 * Math.sin(t * Math.PI)).toFixed(2)})`,
        );
      }
    });
    if (ax > -70 && ax < W + 70) drawAngler(c, ax, ay, d, tt);
    sway(D.wB, 4, 1.7);
    // Lichtnetz auf dem Grund, Schwebeteilchen, Blasen
    for (let i = 0; i < 46; i++) {
      const X = ((hash(i, 678) * (W + 20) + T * (1 + hash(i, 679) * 3)) % (W + 20)) - 10,
        Y = WY + 5 + ((hash(i, 680) * 112 + Math.sin(T * 0.4 + i) * 4 + 112) % 112);
      Q(c, X, Y, 1, 1, `rgba(180,232,220,${(0.12 + 0.3 * hash(i, 681)).toFixed(2)})`);
    }
    for (let i = 0; i < 16; i++) {
      const v = i % 3,
        t = (T * (0.07 + v * 0.02) + hash(i, 682)) % 1,
        X = [18, 258, 426][v] + (hash(i, 683) - 0.5) * 12 + Math.sin(t * 14 + i) * 2.4,
        Y = H - 26 - t * 90;
      if (hash(i, 684) < 0.4) {
        Q(c, X, Y - 1, 2, 1, 'rgba(190,240,230,0.7)');
        Q(c, X, Y + 2, 2, 1, 'rgba(120,190,190,0.5)');
        Q(c, X - 1, Y, 1, 2, 'rgba(190,240,230,0.7)');
        Q(c, X + 2, Y, 1, 2, 'rgba(120,190,190,0.5)');
      } else Q(c, X, Y, 1, 1, 'rgba(190,240,230,0.6)');
    }
    for (let j = 0; j < 20; j++)
      Q(c, 0, H - 20 + j, W, 1, `rgba(4,8,16,${((j / 20) * 0.4).toFixed(3)})`);
    // Oberfläche von unten: heller Saum mit wandernden Lichtern
    for (let i = 0; i < W; i += 2) {
      const y = WY + Math.round(Math.sin(i / 17 + T * 1.1) * 0.9 + Math.sin(i / 7 - T * 0.8) * 0.5),
        v = noise(i / 9 + T * 0.5, 685);
      Q(c, i, y + 1, 2, 2 + Math.round(v * 5), `rgba(150,226,214,${(0.1 + v * 0.22).toFixed(2)})`);
      Q(c, i, y, 2, 1, v > 0.5 ? '#b4ece0' : '#5a9ea0');
    }
  }
  function drawHoldBack(c) {
    const WY = 148,
      sky = [
        mix(0x141634, 0x5a5a96, dawn),
        mix(0x3a3a72, 0xd08c90, dawn),
        mix(0x3e6a78, 0xffcf92, dawn),
      ];
    for (let y = 0; y < WY; y += 3)
      Q(
        c,
        0,
        y,
        W,
        3,
        css(
          y < 84
            ? mix(sky[0], sky[1], Math.floor(y / 12) / 7)
            : mix(sky[1], sky[2], Math.floor((y - 84) / 9) / 7),
        ),
      );
    if (dawn < 0.5)
      for (let i = 0; i < 46; i++)
        if (hash(i, Math.floor(T * 0.7 + i)) > 0.12)
          Q(c, hash(i, 620) * W, hash(i, 621) * 92, 1, 1, i % 6 ? '#8f98c8' : '#e6ecff');
    const f1 = css(mix(0x24445a, 0x7a7a94, dawn)),
      f2 = css(mix(0x16303c, 0x5a5a6a, dawn));
    for (let i = 0; i < W; i += 2) {
      const a = 18 + noise(i / 26, 622) * 26;
      Q(c, i, WY - a, 2, a, f1);
    }
    for (let i = 0; i < W; i++) {
      const a = 8 + noise(i / 3, 623) * 9 + noise(i / 21, 624) * 13;
      Q(c, i, WY - a, 1, a, f2);
    }
    for (let i = 0; i < W; i += 2) {
      const n = noise(i / 24 + T * 0.09, 625);
      Q(
        c,
        i,
        WY - 4 - n * 17,
        2,
        6 + n * 10,
        `rgba(127,181,168,${(0.3 * (1 - dawn * 0.7)).toFixed(2)})`,
      );
    }
    drawDeep(c, WY);
  }
  const packXY = () => {
    const [mw, mh] = holdMax();
    return [Math.round(HOLD.cx - (mw * CELL) / 2), HOLD.floor - 1 - mh * CELL];
  };
  // Regal aus gewachsenem Holz: offene Fächer haben Tiefe, noch nicht ausgebaute sind mit krummen Brettern vernagelt
  const rackCache = new Map();
  function rackPic(mw, mh) {
    const gw = gridW(),
      gh = gridH(),
      key = [mw, mh, gw, gh].join();
    let c = rackCache.get(key);
    if (c) return c;
    const M = 9,
      w = mw * CELL,
      h = mh * CELL,
      o = sculpt(w + M * 2, h + M * 2);
    for (let y = 0; y < h; y++)
      for (let a = 0; a < w; a++) {
        const cx = a % CELL,
          cy = y % CELL,
          g1 = vn(a / 2.6, y / 9, 780);
        o.px(
          a + M,
          y + M,
          0,
          0,
          'wall',
          (g1 < 0.3 ? -0.05 : g1 > 0.7 ? 0.05 : 0) +
            0.02 -
            (cy < 4 ? (4 - cy) * 0.05 : 0) -
            (cx < 2 ? 0.08 : 0),
        );
        if (cy >= CELL - 2)
          o.px(
            a + M,
            y + M,
            0,
            cy === CELL - 2 ? -0.8 : 0.4,
            'wood',
            cy === CELL - 2 ? 0.1 + slabTex(a, y).b : -0.1,
          );
        if (cx === CELL - 1 && a < w - 1) o.px(a + M, y + M, 0, 0, 'wood', -0.12);
      }
    const plank = (x0, x1, y0, s) => {
      const tilt = (hash(s, 781) - 0.5) * 1.6;
      for (let a = x0; a < x1; a++) {
        const u = (a - x0) / Math.max(1, x1 - x0 - 1),
          t = Math.round(y0 + (u - 0.5) * tilt),
          jag = Math.min(a - x0, x1 - 1 - a);
        for (let j = 0; j < 7; j++) {
          if (jag < Math.floor(hash(j, s) * 2.5)) continue;
          const g1 = vn(a / 9, j * 0.9 + s * 3, 782);
          o.px(
            a + M,
            t + j + M,
            0,
            j === 0 ? -0.75 : j === 6 ? 0.8 : 0,
            s % 3 ? 'wood' : 'bark',
            (j === 6 ? -0.2 : 0.02) + (g1 < 0.3 ? -0.1 : g1 > 0.74 ? 0.07 : 0),
          );
        }
        o.shade(a + M, t + 8 + M, 1.2, 2.4, 0.14);
      }
      for (const a of [x0 + 3, x1 - 4]) {
        o.px(a + M, y0 + 3 + M, 0, -0.4, 'stone', 0.25);
        o.px(a + M, y0 + 4 + M, 0, 0, 'wood', -0.4);
      }
    };
    for (let y = 0; y < mh; y++)
      for (let k = 0; k < 2; k++) {
        const x0 = y < gh ? gw * CELL : 0;
        if (x0 < w) plank(x0 + (y < gh ? 1 : 0), w, y * CELL + k * 7, y * 2 + k + 1);
      }
    o.tube(
      [
        [M - 4, M - 6, 4],
        [M - 3, M + h * 0.5, 3.2],
        [M - 4, M + h + 6, 4],
      ],
      'bark',
      { tex: barkTex, b: 0.08 },
    );
    o.tube(
      [
        [M + w + 3, M - 6, 4],
        [M + w + 3, M + h * 0.5, 3.2],
        [M + w + 4, M + h + 6, 4],
      ],
      'bark',
      { tex: barkTex, b: 0.04 },
    );
    o.tube(
      [
        [2, M - 4, 3.4],
        [M + w * 0.5, M - 5, 3],
        [w + M * 2 - 3, M - 4, 3.4],
      ],
      'wood',
      { tex: barkTex, b: 0.1 },
    );
    for (let a = 2; a < w + M * 2 - 2; a++)
      for (let j = 0; j < 4; j++)
        o.px(
          a,
          h + M + j,
          0,
          j === 0 ? -0.8 : j === 3 ? 0.6 : 0,
          'wood',
          slabTex(a, j + 40).b + 0.04,
        );
    for (let i = 0; i < 5; i++) {
      const a = 4 + hash(i, 783) * (w + 8);
      o.ell(a, M - 7, 3.2, 1.6, 'moss', { b: hash(i, 784) * 0.1 });
    }
    c = o.bake(
      [
        { x: 4, y: -10, z: 34, r: 90, i: 0.62 },
        { x: w + 20, y: -12, z: 34, r: 80, i: 0.4 },
      ],
      0.13,
    );
    rackCache.set(key, c);
    return c;
  }
  function rack(c, X, Y, mw, mh, list) {
    c.drawImage(rackPic(mw, mh), X - 9, Y - 9);
    for (const it of list) {
      const f = findOf(it.id);
      if (f) c.drawImage(bigPic(f, it.r), X + it.x * CELL, Y + it.y * CELL);
    }
  }
  let focusByKey = false;
  // ---------- der Dachs: Leib und Kopf einzeln gebacken, Augen und Atem leben
  const BLIGHT = (dx, dy) => [
    { x: 128 - dx, y: 40 - dy, z: 62, r: 120, i: 0.86 },
    { x: 60 - dx, y: 170 - dy, z: 40, r: 78, i: 0.42, tint: 0xff9a50 },
    { x: 300 - dx, y: 120 - dy, z: 10, r: 60, i: 0.34, tint: 0x6ec0b0 },
  ];
  const knitArm = (sd, l, a, b) => {
    const k = knit(0, 0, a, b).b,
      w = vn(l / 5, sd * 1.4 + 4, 53);
    return { b: k + 0.04 + (w < 0.3 ? -0.13 : w > 0.72 ? 0.08 : 0) };
  };
  const knit = (u, v, a, b) => {
    const r = (a + (b % 6 < 3 ? 0 : 2)) % 4,
      f = vn(a / 11, b / 9, 51);
    return { b: (r === 0 ? -0.09 : 0) + (f < 0.28 ? -0.1 : f > 0.75 ? 0.05 : 0) };
  };
  const BX = CX - 75,
    BY = 36,
    badgerBody = await (async () => {
      if (due()) await air();
      const o = sculpt(152, 146),
        clip = (a, b) => b < 142;
      o.ell(75, 128, 47, 62, 'moss', { clip, tex: knit, b: 0.12, flat: 0.6 });
      o.ell(75, 100, 47, 33, 'moss', { clip, tex: knit, b: 0.1, flat: 0.7 });
      for (let y = 78; y < 142; y++) {
        if (due()) await air();
        for (let x2 = 66; x2 <= 84; x2++) {
          const w = 3 + (y - 78) * 0.02;
          if (Math.abs(x2 - 75) < w + 3)
            o.px(
              x2,
              y,
              (x2 - 75) / 24,
              0.1,
              'cream',
              -0.16 + (vn(x2 / 3, y / 5, 55) < 0.3 ? -0.1 : 0),
            );
        }
      }
      // Lederschürze mit Naht und Tasche
      for (let y = 98; y < 142; y++) {
        if (due()) await air();
        const w = 20 + (y - 98) * 0.22 + (y < 102 ? -(102 - y) : 0);
        for (let x2 = Math.round(75 - w); x2 <= 75 + w; x2++) {
          const u = (x2 - 75) / w,
            e = w - Math.abs(x2 - 75),
            f = vn(x2 / 9, y / 7, 56);
          o.px(
            x2,
            y,
            u * 0.62,
            (y - 124) / 70,
            'leather',
            (f < 0.3 ? -0.09 : f > 0.74 ? 0.06 : 0) +
              0.12 +
              (e < 1 ? 0.16 : e >= 2 && e < 3 && y % 4 < 2 ? 0.22 : 0) +
              (y === 98 ? 0.2 : 0),
          );
        }
      }
      for (let y = 118; y < 138; y++) {
        if (due()) await air();
        for (let x2 = 62; x2 <= 90; x2++) {
          const ed = x2 === 62 || x2 === 90 || y > 136;
          if (y === 118 || ed) o.px(x2, y, 0, 0, 'leather', y === 118 ? 0.1 : -0.18);
        }
      }
      for (const [a, b, m1] of [
        [66, 109, 'leaf'],
        [69, 106, 'leaf'],
        [72, 110, 'autumn'],
      ]) {
        if (due()) await air();
        o.tube(
          [
            [69, 119, 0.6],
            [a, b, 0.6],
          ],
          'leaf',
        );
        o.ell(a, b, 2.4, 3.6, m1, { b: 0.08 });
        o.ell(a - 2, b + 5, 1.8, 2.4, 'leaf');
      }
      o.cyl(80, 108, 2, 11, 'wood');
      o.ell(81, 107, 2.4, 3.2, 'cream');
      for (const [a, b] of [
        [54, 60],
        [96, 90],
      ]) {
        if (due()) await air();
        o.tube(
          [
            [a + (a < 75 ? -3 : 3), 80, 2.6],
            [a, 100, 2.4],
          ],
          'leather',
          { b: 0.02 },
        );
      }
      o.ell(55, 100, 2.2, 2.2, 'gold', { b: 0.1 });
      o.ell(95, 100, 2.2, 2.2, 'gold', { b: 0.1 });
      // Arme: links aufgestützt, rechts am Becher
      for (const sd of [-1, 1]) {
        if (due()) await air();
        for (let y = 96; y < 142; y++) {
          const e = 75 + sd * (44 - Math.max(0, y - 122) * 0.3 - (y < 104 ? (104 - y) * 0.8 : 0));
          for (let k = 0; k < 5; k++) o.shade(e - sd * k, y, 1, 1, 0.2 - k * 0.035);
        }
      }
      o.tube(
        [
          [40, 83, 12],
          [28, 94, 11.5],
          [20, 108, 10.5],
          [17, 122, 9.5],
          [23, 134, 9],
        ],
        'moss',
        { tex: knitArm, clip },
      );
      o.tube(
        [
          [20, 130, 9.6],
          [28, 135, 8.6],
        ],
        'ochre',
        { clip, b: -0.1, tex: (s, l, a) => ({ b: a % 3 === 0 ? -0.14 : 0 }) },
      );
      o.tube(
        [
          [32, 134, 7.5],
          [40, 137, 7],
        ],
        'dark',
        { tex: furT, clip: (a, b) => b < 144 },
      );
      for (let k = 0; k < 4; k++) {
        if (due()) await air();
        o.ell(41 + k * 4, 139, 3, 3.6, 'dark', { b: 0.08 });
        o.tube(
          [
            [42 + k * 4, 141, 0.9],
            [43 + k * 4, 144, 0.6],
          ],
          'cream',
          { b: 0.05 },
        );
      }
      o.tube(
        [
          [110, 83, 12],
          [122, 94, 11.5],
          [130, 108, 10.5],
          [133, 121, 9.5],
          [127, 133, 9],
        ],
        'moss',
        { tex: knitArm, clip },
      );
      o.tube(
        [
          [130, 129, 9.6],
          [122, 134, 8.6],
        ],
        'ochre',
        { clip, b: -0.1, tex: (s, l, a) => ({ b: a % 3 === 0 ? -0.14 : 0 }) },
      );
      o.cyl(96, 124, 15, 18, 'teal', {
        round: 1,
        b: 0.06,
        tex: (i, j) =>
          j < 2
            ? { m: 'glass', b: 0.1 }
            : (j === 8 && i % 4 === 1) || (j === 9 && i % 4 < 3)
              ? { m: 'cream' }
              : {},
      });
      o.tube(
        [
          [118, 134, 7],
          [112, 136, 6],
        ],
        'dark',
        { tex: furT },
      );
      for (let k = 0; k < 4; k++) {
        if (due()) await air();
        o.ell(108, 128 + k * 4, 4, 2.4, 'dark', { b: 0.08 });
        o.px(104, 128 + k * 4, -0.5, 0, 'cream', 0.1);
        o.px(103, 128 + k * 4, -0.5, 0, 'cream', 0.1);
      }
      // dicker Schal
      o.shade(75, 88, 40, 14, 0.2);
      const sc = (s, l) => {
        const k = Math.floor(l / 7) % 3;
        return { m: k === 1 ? 'ochre' : 'red', b: Math.floor(l) % 3 === 0 ? -0.09 : 0.02 };
      };
      o.tube(
        [
          [60, 88, 6],
          [56, 106, 6.5],
          [58, 122, 7],
        ],
        'red',
        { tex: sc },
      );
      for (let k = 0; k < 5; k++) {
        if (due()) await air();
        o.tube(
          [
            [52 + k * 3, 126, 0.9],
            [51 + k * 3, 133 - (k % 2), 0.7],
          ],
          'ochre',
        );
      }
      o.tube(
        [
          [48, 66, 6],
          [53, 78, 8],
          [75, 88, 9],
          [97, 78, 8],
          [102, 66, 6],
        ],
        'red',
        { tex: sc },
      );
      if (due()) await air();
      return o.bake(BLIGHT(BX, BY), 0.12, 0.08);
    })();
  const HX = CX - 42,
    HY = 36,
    badgerHead = await (async () => {
      if (due()) await air();
      const o = sculpt(84, 88);
      for (const s of [-1, 1]) {
        if (due()) await air();
        o.ell(42 + s * 25, 15, 9, 9.5, 'dark', { fur: 0.1, tex: furT });
        o.ell(42 + s * 25, 17, 5, 6, 'plum', { b: -0.06, flat: -0.6 });
        for (let i = -6; i <= 6; i++)
          if (hash(i + 9, s + 4) < 0.85) {
            const yy = 15 - Math.sqrt(Math.max(0, 1 - (i / 8.6) ** 2)) * 9;
            o.px(42 + s * 25 + i, yy, i / 12, -0.8, 'cream', 0);
            o.px(42 + s * 25 + i, yy + 1, i / 12, -0.7, 'cream', -0.12);
          }
      }
      // Fellzeichnung: heller Scheitel, dunkle Streifen über die Augen, helle Wangen
      const coat = (u, v, a, b) => {
        const r = (vn(a / 2, b / 3, 58) - 0.5) * 2.4,
          D = Math.abs(a - 42) + r,
          mid = b < 40 ? 7.5 - b * 0.07 : 4.6,
          wid = b < 40 ? 12 + (40 - b) * 0.05 : 12 - (b - 40) * 0.55,
          f = furT(0, 0, a, b).b;
        return { m: D > mid && D < mid + wid && b < 62 ? 'dark' : 'cream', b: f * 0.8 };
      };
      o.ell(24, 50, 18, 18, 'cream', { fur: 0.1, tex: coat });
      o.ell(60, 50, 18, 18, 'cream', { fur: 0.1, tex: coat });
      o.ell(42, 36, 32, 31, 'cream', { fur: 0.05, tex: coat });
      for (const s of [-1, 1]) {
        if (due()) await air();
        for (let k = 0; k < 5; k++)
          o.tube(
            [
              [42 + s * (30 - k * 2), 52 + k * 4, 2.6],
              [42 + s * (36 - k * 3), 58 + k * 4, 0.7],
            ],
            'cream',
            { b: -0.04 - k * 0.03 },
          );
      }
      o.shade(42, 66, 24, 14, 0.12);
      o.ell(42, 57, 15, 15, 'cream', {
        b: 0.03,
        tex: (u, v, a, b) => {
          const q2 = coat(u, v, a, b);
          return b > 50 ? { b: q2.b } : q2;
        },
      });
      o.shade(42, 71, 13, 5, 0.14);
      o.ell(42, 53, 6.6, 4.8, 'nose', { b: 0.02 });
      o.px(39, 50, 0, 0, 'nose', 0.8);
      o.px(40, 50, 0, 0, 'nose', 0.8);
      o.px(41, 50, 0, 0, 'nose', 0.6);
      for (const s of [-1, 1]) {
        if (due()) await air();
        for (const [a, b] of [
          [8, 60],
          [11, 62],
          [9, 65],
        ])
          o.px(42 + s * a, b, 0, 0, 'cream', -0.45);
      }
      for (const s of [-1, 1]) {
        if (due()) await air();
        o.tube(
          [
            [42 + s * 9, 25, 1],
            [42 + s * 15, 23.5, 1.3],
            [42 + s * 20, 26, 0.7],
          ],
          'cream',
          { b: -0.05 },
        );
      }
      if (due()) await air();
      return o.bake(BLIGHT(HX, HY), 0.13, 0.08);
    })();
  function badger(c) {
    const br = Math.round(Math.sin(T * 1.5) * 0.7 + 0.2),
      hb = Math.round(Math.sin(T * 1.5 - 0.7) * 0.8),
      hy = HY + hb,
      X = CX,
      R = (x2, y, w, h, col) => Q(c, X + x2, hy + y, w, h, col);
    c.drawImage(badgerBody, 0, 0, 152, 122, BX, BY + br, 152, 122);
    c.drawImage(badgerBody, 0, 118, 152, 28, BX, BY + 118, 152, 28); // der Leib atmet, die Pfoten liegen still
    c.drawImage(badgerHead, HX, hy);
    const z = hutZ,
      lk = clamp(((z ? z.x + z.w / 2 : X) - X) / 90, -1, 1),
      ly = z && z.y > 180 ? 1 : 0;
    for (const s of [-1, 1]) {
      const ex = s * 13,
        ey = 34;
      if (blink > 0) {
        R(ex - 3, ey + 1, 7, 1, '#84706c');
        R(ex - 2, ey + 2, 5, 1, '#0f0c16');
      } else {
        R(ex - 2, ey - 3, 5, 7, '#b07a38');
        R(ex - 3, ey - 2, 7, 5, '#b07a38');
        R(ex - 2, ey - 2, 5, 2, '#e8be68');
        const p = ex + Math.round(lk * 1.4);
        R(p - 1, ey - 2 + ly, 3, 5, '#120e18');
        R(p - 1, ey - 2, 1, 2, '#fff6dc');
        R(ex - 3, ey - 3, 7, 1, '#18131f');
      }
      for (let a = 0; a < 6.28; a += 0.09) {
        const gx = Math.round(Math.cos(a) * 8),
          gy = Math.round(Math.sin(a) * 8);
        R(ex + gx, ey + gy, 1, 1, a > 3.3 && a < 5.2 ? '#fff2c0' : a > 2.4 ? '#dcb050' : '#906434');
      }
      R(ex - 5, ey - 4, 2, 1, 'rgba(255,244,214,0.55)');
      R(ex - 6, ey - 3, 1, 2, 'rgba(255,244,214,0.55)');
    }
    R(-4, 33, 9, 1, '#dcb050');
    R(-3, 32, 7, 1, '#f2d27a');
    if (talk > 0 && Math.floor(T * 7) % 2) {
      R(-3, 62, 7, 3, '#4e1a2c');
      R(-2, 64, 5, 1, '#9c4a3c');
    } else {
      R(0, 58, 1, 3, '#5d4d58');
      R(-5, 61, 5, 1, '#5d4d58');
      R(1, 61, 5, 1, '#5d4d58');
      R(-6, 60, 1, 1, '#5d4d58');
      R(6, 60, 1, 1, '#5d4d58');
    }
  }
  const hutZone = () => zones.find((z) => z.id === hutFocus);
  function glow(c, x, y, r, rgb, k) {
    for (let i = 5; i > 0; i--)
      disc2(c, x, y, Math.round((r * i) / 5), `rgba(${rgb},${(k * (1.2 - i / 6)).toFixed(3)})`);
  }
  const shelfItems = () => IT.upgrades.slice(shelfPage * 8, shelfPage * 8 + 8);
  function hutText() {
    const z = String(hutFocus);
    if (hutMsgT > 0 || (!focusByKey && !hot)) return hutMsg;
    if (z.startsWith('shelf')) {
      const u = shelfItems()[+z.slice(5)];
      if (!u) return hutMsg;
      const lv = Math.min(S.ausbauten[u.id] || 0, u.stufen.length),
        st = u.stufen[lv],
        lk = lockedBy(u);
      return `${u.name}${u.stufen.length > 1 ? `, Stufe ${lv} von ${u.stufen.length}` : ''}. ${!st ? 'Mehr geht nicht.' : lk ? `Dafür brauchst du erst: ${lk}.` : `${u.text || ''} Kostet ${st.preis} Glimmer${S.glimmer < st.preis ? `, dir fehlen ${st.preis - S.glimmer}.` : ': ' + effTxt(st.wirkung) + '.'}`}`;
    }
    if (z.startsWith('trophy')) return trophyText(trophies()[+z.slice(6)]);
    return (
      {
        give: S.ladung.length ? `Dafür gebe ich dir ${cargoWorth()} Glimmer.` : HUT_TALK.leer,
        book: 'Im Sammelbuch steht alles, was du zurückgebracht hast.',
        exit: 'Komm heil wieder.',
        boats: `${['Ein Boot liegt', 'Zwei Boote liegen', 'Drei Boote liegen', 'Vier Boote liegen', 'Fünf Boote liegen'][bootZahl() - 1]} für dich im Hafen. Du fährst gerade: ${bootNow().name}.`,
        pagex: 'Im Lager steht noch mehr.',
      }[z] || hutMsg
    );
  }
  const cargoWorth = () => S.ladung.reduce((a, o) => a + (findOf(o.id) ? findOf(o.id).wert : 0), 0);
  let hutZone0 = 240,
    hutZ = null;
  // Zeichen im Holz: Mond, Auge, Tropfen, Keimling am linken Bogen, Stern, Wellen, Mond, Stundenglas am Pfosten des Regals
  const RUNES = [
    [109, 149, [17, 27, 14, 4, 4, 14, 0]],
    [107, 129, [4, 4, 10, 17, 17, 14, 0]],
    [110, 90, [0, 14, 17, 21, 17, 14, 0]],
    [112, 67, [14, 24, 16, 16, 24, 14, 0]],
    [286, 122, [31, 17, 10, 4, 10, 17, 31]],
    [286, 103, [14, 3, 1, 1, 3, 14, 0]],
    [285, 82, [8, 21, 2, 0, 8, 21, 2]],
    [286, 62, [4, 14, 31, 14, 4, 0, 0]],
  ];
  // ---------- Wandregal: feste Plätze für die einmaligen Stücke ----------
  const PLACES = [
    [148, 65, 27, 28],
    [251, 65, 42, 28],
    [141, 108, 24, 34],
    [265, 108, 16, 34],
  ]; // Mitte, Brett, Breite und Höhe, die dort Platz haben
  let trophyIT = null,
    trophyList = [];
  const trophyAt = {};
  function trophies() {
    if (trophyIT === IT) return trophyList;
    trophyIT = IT;
    const free = PLACES.map((p, i) => i);
    trophyList = [];
    const all = IT.finds
      .filter((f) => f.einmalig)
      .map((f) => ({ f, pic: rasterOf(f) }))
      .sort((a, b) => b.pic.width * b.pic.height - a.pic.width * a.pic.height);
    for (const t of all) {
      const k = free
        .filter((i) => PLACES[i][2] >= t.pic.width && PLACES[i][3] >= t.pic.height)
        .sort((a, b) => PLACES[a][2] * PLACES[a][3] - PLACES[b][2] * PLACES[b][3])[0];
      if (k === undefined) continue;
      free.splice(free.indexOf(k), 1);
      const w = t.pic.width,
        h = t.pic.height,
        d = t.pic.getContext('2d').getImageData(0, 0, w, h).data,
        on = (x, y) => x >= 0 && y >= 0 && x < w && y < h && d[(y * w + x) * 4 + 3] > 0,
        mk2 = (fn) => {
          const c = document.createElement('canvas');
          c.width = w + 2;
          c.height = h + 2;
          const g2 = c.getContext('2d');
          for (let y = -1; y <= h; y++)
            for (let x = -1; x <= w; x++) {
              const col = fn(x, y);
              if (col) {
                g2.fillStyle = col;
                g2.fillRect(x + 1, y + 1, 1, 1);
              }
            }
          return c;
        };
      const edge = (x, y) =>
        !on(x, y) && (on(x - 1, y) || on(x + 1, y) || on(x, y - 1) || on(x, y + 1));
      trophyList.push({
        ...t,
        X: Math.round(PLACES[k][0] - w / 2),
        Y: PLACES[k][1] - h,
        w,
        h,
        shade: mk2((x, y) =>
          on(x, y)
            ? 'rgba(30,16,28,0.62)'
            : edge(x, y) && hash(x, y) < 0.8
              ? 'rgba(236,206,160,0.34)'
              : '',
        ),
        back: mk2((x, y) => (edge(x, y) ? 'rgba(26,14,24,0.7)' : '')),
        line: mk2((x, y) => (edge(x, y) ? '#c8ffdc' : '')),
        bits: Array.from({ length: 40 }, (_, i) => [
          Math.floor(hash(i, 91) * w),
          Math.floor(hash(i, 92) * h),
        ]).filter((p) => on(p[0], p[1])),
      });
    }
    return trophyList;
  }
  const miniLamp = await (async () => {
    if (due()) await air();
    const c = document.createElement('canvas');
    c.width = 7;
    c.height = 10;
    const k = c.getContext('2d');
    for (const [x, y, w, h, col] of [
      [2, 0, 3, 1, '#4a2c26'],
      [1, 1, 1, 2, '#4a2c26'],
      [5, 1, 1, 2, '#4a2c26'],
      [1, 2, 5, 1, '#8a5a30'],
      [0, 3, 7, 6, '#4a2c26'],
      [1, 4, 5, 4, '#f2a84c'],
      [2, 5, 3, 3, '#fff2c0'],
      [1, 9, 5, 1, '#8a5a30'],
    ]) {
      if (due()) await air();
      Q(k, x, y, w, h, col);
    }
    return c;
  })(); // Schild am Mondglas: erst die Laterne
  const needOf = (u) => {
    for (const [id, n] of Object.entries(u.braucht || {}))
      if (IT.upgrades.some((v) => v.id === id) && (S.ausbauten[id] || 0) < n) return { up: id };
    const st = u.stufen[S.ausbauten[u.id] || 0],
      f = st && st.material && findOf(st.material);
    return f && !S.buch[f.id] ? { find: f } : null;
  };
  function drawTrophies(c) {
    const sel =
        String(hutFocus).startsWith('shelf') && (hot || focusByKey)
          ? shelfItems()[+String(hutFocus).slice(5)]
          : null,
      need = sel && needOf(sel);
    trophies().forEach((t, i) => {
      const cx = t.X + t.w / 2,
        cy = t.Y + t.h / 2,
        id = 'trophy' + i,
        on = (hutFocus === id && (hot === id || focusByKey)) || (need && need.find === t.f),
        pu = 0.5 + 0.5 * Math.sin(T * 1.1 + i * 1.7);
      if (S.buch[t.f.id]) {
        const age = T - (trophyAt[t.f.id] ?? -99);
        if (age < 4) glow(c, cx, cy, 26, '190,255,214', 0.13 * (1 - age / 4));
        glow(c, cx, cy, 18, '190,255,214', 0.045);
        c.fillStyle = 'rgba(30,16,28,0.4)';
        c.fillRect(t.X + 1, t.Y + t.h, t.w, 1);
        c.drawImage(t.back, t.X - 1, t.Y - 1);
        c.drawImage(t.pic, t.X, t.Y);
        const n = Math.floor(T / 2.3 + i * 1.3),
          u = (T / 2.3 + i * 1.3) % 1,
          b = t.bits[Math.floor(hash(n, i + 93) * t.bits.length)];
        if (u < 0.22 && b) {
          const X = t.X + b[0],
            Y = t.Y + b[1],
            l = u > 0.05 && u < 0.16 ? 2 : 1;
          Q(c, X - l, Y, l * 2 + 1, 1, 'rgba(255,255,236,0.85)');
          Q(c, X, Y - l, 1, l * 2 + 1, 'rgba(255,255,236,0.85)');
        }
      } else {
        glow(c, cx, cy, Math.round(Math.max(t.w, t.h) * 0.6), '130,240,196', 0.012 + 0.014 * pu);
        c.drawImage(t.shade, t.X - 1, t.Y - 1);
      }
      if (on) {
        c.globalAlpha = 0.55 + 0.4 * Math.sin(T * 4);
        c.drawImage(t.line, t.X - 1, t.Y - 1);
        c.globalAlpha = 1;
        glow(c, cx, cy, 24, '150,250,206', 0.05);
      }
      zone(id, t.X - 3, t.Y - 3, t.w + 6, t.h + 6, () => {
        hutFocus = id;
        focusByKey = true;
        hutMsgT = 0;
        live(hutText());
      });
    });
  }
  function trophyText(t) {
    if (!t) return hutMsg;
    const f = t.f,
      done = IT.upgrades.some((v) =>
        v.stufen.some((s, i) => s.material === f.id && (S.ausbauten[v.id] || 0) > i),
      ),
      u = usedFor(f);
    return S.buch[f.id]
      ? `${f.name}. ${!u ? 'Ein schönes Stück.' : done ? `Daraus wurde ${u}.` : `Damit geht jetzt ${u}.`}`
      : S.ladung.some((o) => o.id === f.id)
        ? `${f.name}: Du hast das Stück ja an Bord! Gib es mir.`
        : `Hier fehlt: ${f.name}${u && !done ? `, für ${u}` : ', für das Leuchtfeuer'}. ${f.hinweis || 'Such draußen im Nebel.'}`;
  }
  function drawHut() {
    zones = [];
    const c = g;
    const wx = WINX - 26,
      wy = WINY - 26,
      wX = WINX;
    // Blick auf den See, liegt noch weiter hinten als die Wand
    {
      const sky = [
        mix(0x1a1c48, 0x5a5a96, dawn),
        mix(0x34508a, 0xc07c90, dawn),
        mix(0x4e8a96, 0xffcf92, dawn),
      ];
      for (let y = 0; y < 53; y++)
        Q(
          c,
          wx,
          wy + y,
          53,
          1,
          css(
            y < 28
              ? mix(sky[0], sky[1], Math.floor(y / 4) / 7)
              : mix(sky[1], sky[2], Math.floor((y - 28) / 4) / 7),
          ),
        );
      c.save();
      c.beginPath();
      c.rect(wx, wy, 53, 53);
      c.clip();
      if (dawn < 0.5)
        for (let i = 0; i < 14; i++)
          Q(
            c,
            wx + hash(i, 700) * 52,
            wy + hash(i, 701) * 28,
            1,
            1,
            hash(i, Math.floor(T)) < 0.15 ? '#8f98c8' : '#e6ecff',
          );
      const mp = clamp(moonP, 0, 1),
        mx = wx + 9 + mp * 34,
        my = wy + 28 - Math.sin(mp * Math.PI) * 16;
      if (greenK()) {
        glow(c, wX + 9, WINY - 10, 16, '156,242,176', 0.12);
        disc2(c, wX + 9, WINY - 10, 7, '#bdf0c4');
      } else if (dawn > 0.6) {
        glow(c, wX - 8, WINY + 5, 16, '255,226,160', 0.16);
        disc2(c, wX - 8, WINY + 5, 6, '#fff0c8');
      } else {
        glow(c, Math.round(mx), Math.round(my), 17, '188,204,250', 0.11);
        disc2(c, Math.round(mx), Math.round(my), 6, '#fbf8e2');
        disc2(c, Math.round(mx) + 2, Math.round(my) - 1, 1, '#dcd8c4');
      }
      for (let i = -4; i < 58; i++) {
        const h1 = 13 + Math.round(noise((i + 9) / 3, 40) * 10);
        Q(c, wx + i, wy + 42 - h1, 1, h1, css(mix(0x1c3448, 0x5a5a6a, dawn * 0.7)));
      }
      Q(c, wx - 4, wy + 42, 62, 12, css(mix(0x26505e, 0xc08a84, dawn)));
      for (let i = 0; i < 6; i++)
        Q(
          c,
          wx + 6 + hash(i, 710) * 34,
          wy + 43 + i * 2,
          5 + hash(i, 711) * 9,
          1,
          css(mix(0x6aa0a8, 0xffd8a0, dawn)),
        );
      const st = T % 46;
      if (dawn < 0.5 && st > 30) {
        const X = Math.round(wx - 10 + (st - 30) * 5),
          Y = wy + 32 + (Math.floor(T * 4) % 2 ? 0 : 1),
          a = 'rgba(216,236,236,0.85)';
        Q(c, X, Y, 10, 4, a);
        Q(c, X + 9, Y - 5, 2, 6, a);
        Q(c, X + 10, Y - 6, 4, 3, a);
        for (const [i, j] of [
          [9, -9],
          [8, -11],
          [12, -9],
          [13, -11],
          [11, -8],
        ])
          Q(c, X + i, Y + j, 1, 3, a);
        for (const i of [0, 2, 7, 9])
          Q(c, X + i + (Math.floor(T * 4) % 2 && i % 4 ? 1 : 0), Y + 4, 1, 5, a);
      } // ab und zu geht der weiße Hirsch vorbei
      if (dawn < 0.8)
        for (let i = -4; i < 58; i++) {
          const n = noise(i / 9 + T * 0.12, 44);
          Q(
            c,
            wx + i,
            wy + 36 - n * 8,
            1,
            11,
            `rgba(147,201,188,${(0.4 * (1 - dawn)).toFixed(2)})`,
          );
        }
      c.restore();
    }
    // Rückwand, Licht in der Nische
    c.drawImage(roomBack, -8, 0);
    const on1 = woodN > 0.5,
      B = busy(),
      f1 = 0.8 + 0.2 * Math.sin(Math.floor(T * 7) * 1.7),
      pls = 0.5 + 0.5 * Math.sin(T * 0.8);
    glow(c, 196, 60, 92, '255,196,120', 0.02 + 0.004 * f1);
    // Mondphasen an Fäden: drehen sich langsam, die Kugel vorn leuchtet
    {
      const X0 = 196;
      Q(c, X0 - 27, 9, 55, 1, '#906434');
      Q(c, X0, 0, 1, 9, '#62402a');
      for (let i = -2; i <= 2; i++) {
        const X = X0 + i * 13,
          l = 6 + (2 - Math.abs(i)) * 3 + Math.round(Math.sin(T * 0.9 + i)),
          p = (i + 2) / 4,
          r = 4;
        Q(c, X, 10, 1, l, 'rgba(220,176,80,0.6)');
        disc2(c, X, 10 + l + r, r, '#4a4a78');
        const wv = Math.cos(T * 0.25 + i * 0.3);
        for (let j = -r; j <= r; j++) {
          const hw = Math.sqrt(r * r + 1 - j * j),
            e = hw * (1 - 2 * (1 - Math.abs(p - 0.5) * 2)) * (0.8 + 0.2 * wv),
            a0 = p <= 0.5 ? e : -hw,
            a1 = p <= 0.5 ? hw : -e;
          if (a1 > a0)
            Q(c, X + a0, 10 + l + r + j, Math.max(1, a1 - a0), 1, i ? '#dfe2f4' : '#fff6dc');
        }
        glow(c, X, 10 + l + r, i ? 7 : 12, '200,214,255', i ? 0.03 : 0.06);
      }
    }
    // Feuerstelle: gemauerte Tiefe, Glut, Flammen
    {
      const X0 = FX;
      Q(c, X0 - 27, 148, 55, 32, '#1a0e14');
      for (let j = 0; j < 5; j++)
        for (let i = -2; i < 3; i++)
          Q(
            c,
            X0 + i * 10 + (j % 2) * 5 - 4,
            153 + j * 5,
            9,
            4,
            on1 ? (j > 2 ? '#74302a' : '#4a2028') : '#241822',
          );
      if (on1) {
        glow(c, X0, 172, 26, '255,140,60', 0.09 * f1);
        for (let i = 0; i < 44; i++) {
          const n = noise(i / 4 + T * 1.3, Math.floor(T * 8)) * noise(i / 7, 3 + Math.floor(T * 5)),
            h1 = Math.round((B ? 32 : 17) * Math.sqrt(n) * Math.sin(((i + 1) / 45) * Math.PI) + 2),
            X = X0 - 22 + i;
          Q(c, X, 174 - h1, 1, h1, '#b8432c');
          Q(c, X, 174 - h1 * 0.72, 1, h1 * 0.72, '#e8883a');
          Q(c, X, 174 - h1 * 0.44, 1, h1 * 0.44, '#ffd87a');
          Q(c, X, 174 - h1 * 0.18, 1, h1 * 0.18, '#fff6d8');
        }
      }
      for (const [a, b, w] of [
        [-18, 171, 32],
        [-11, 168, 28],
      ]) {
        Q(c, X0 + a, b, w, 5, '#2e1b24');
        Q(c, X0 + a + 1, b, w - 2, 1, on1 ? '#ffb45c' : '#543331');
        if (on1)
          for (let k = 0; k < 6; k++)
            if (hash(k, Math.floor(T * 3) + a) < 0.5)
              Q(c, X0 + a + 3 + k * 4, b + 2, 2, 1, '#e8883a');
      }
    }
    c.drawImage(on1 ? roomMid : roomMidCold, -8, 0);
    // die Augen des Ofens: zu, solange er döst. Arbeitet Claude, sind sie offen und glühen
    for (const s of [-1, 1]) {
      const X = FX + s * 19,
        bl = T % 6.3 < 0.14;
      if (on1 && B && !bl) {
        glow(c, X, 140, 12, '255,170,80', 0.09);
        Q(c, X - 5, 139, 11, 3, '#c8603a');
        Q(c, X - 4, 138, 9, 5, '#e8883a');
        Q(c, X - 3, 138, 7, 4, '#ffd87a');
        Q(c, X - 1 + Math.round(clamp((hutZone0 - X) / 160, -1, 1) * 2), 138, 2, 5, '#3a1a1c');
      } else {
        Q(c, X - 6, 140, 13, 1, '#25171f');
        Q(c, X - 5, 141, 11, 1, on1 ? '#9c4a3c' : '#3d2730');
        Q(c, X - 4, 142, 9, 1, '#25171f');
      }
    }
    if (on1) {
      glow(c, FX, 172, 84, '255,150,70', 0.026 * f1 * (B ? 1.5 : 1));
      for (let j = 0; j < 7; j++)
        Q(
          c,
          30 - j * 3,
          246 + j * 2,
          62 + j * 6,
          2,
          `rgba(255,170,90,${(0.05 * f1 * (B ? 1.4 : 0.9)).toFixed(3)})`,
        );
      for (let i = 0; i < 9; i++) {
        const t = (T * (0.3 + hash(i, 712) * 0.3) + i * 0.17) % 1;
        if (B || i < 4)
          Q(
            c,
            FX - 14 + i * 3.6 + Math.sin(t * 7 + i) * 5,
            164 - t * 46,
            1 + (i % 3 === 0 ? 1 : 0),
            1,
            t > 0.7 ? '#e8883a' : '#ffd87a',
          );
      }
      for (let i = 0; i < 9; i++) {
        const t = (T * 0.2 + i / 9) % 1;
        Q(
          c,
          80 + Math.round(Math.sin(t * 6 + i) * 3 + t * 5),
          96 - t * 26,
          2,
          2,
          `rgba(236,226,214,${(0.36 * (1 - t)).toFixed(2)})`,
        );
      }
    }
    for (let i = 0, n = Math.ceil(woodN); i < n; i++) {
      const X = 20 + (i % 7) * 10 + (Math.floor(i / 7) % 2) * 4 + (hash(i, 81) < 0.5 ? 1 : 0),
        Y = 217 - Math.floor(i / 7) * 8;
      Q(c, X + 2, Y, 5, 9, '#523a3a');
      Q(c, X, Y + 2, 9, 5, '#523a3a');
      Q(c, X + 1, Y + 1, 7, 7, '#523a3a');
      Q(c, X + 2, Y + 1, 5, 7, '#a07258');
      Q(c, X + 1, Y + 2, 7, 5, '#a07258');
      Q(c, X + 2, Y + 2, 5, 5, '#d8a878');
      Q(c, X + 3, Y + 3, 3, 3, '#a87350');
      Q(c, X + 3, Y + 3, 1, 1, '#d8a878');
      Q(c, X + 4, Y + 4, 1, 1, '#643f36');
    } // Holzfach: das Restkontingent
    // Mondlicht fällt schräg durchs Fenster
    {
      const k = 0.26,
        col = greenK() ? '156,242,176' : dawn > 0.6 ? '255,220,160' : '170,196,255';
      for (const [o1, w, al] of [
        [-19, 9, 1],
        [-7, 13, 1.2],
        [9, 8, 0.8],
      ])
        for (let j = 0; j < 100; j++) {
          const y = WINY - 6 + j * 2.1;
          c.fillStyle = `rgba(${col},${(k * al * (1 - j / 104) * (0.85 + 0.15 * Math.sin(T * 0.7 + o1))).toFixed(3)})`;
          c.fillRect(Math.round(wX + o1 + j * 0.95), Math.round(y), Math.round(w + j * 0.2), 2);
        }
      for (let i = 0; i < 16; i++) {
        const t = (T * 0.03 + hash(i, 713)) % 1,
          j = 20 + hash(i, 714) * 70;
        Q(
          c,
          wX - 16 + j * 0.95 + hash(i, 715) * 30 + Math.sin(T * 0.5 + i) * 4,
          WINY + j * 2 - t * 26,
          1,
          1,
          `rgba(${col},${(0.8 * Math.sin(t * Math.PI)).toFixed(2)})`,
        );
      }
    }
    // Laterne am Bogen
    {
      const sw = Math.round(Math.sin(T * 0.8) * 1.2),
        X = 130 + sw;
      Q(c, 130, 14, 1, 14, '#523a3a');
      Q(c, X, 27, 1, 5, '#523a3a');
      Q(c, X - 4, 32, 9, 2, '#906434');
      Q(c, X - 2, 30, 5, 2, '#dcb050');
      Q(c, X - 5, 34, 11, 14, '#62402a');
      Q(c, X - 4, 35, 9, 12, '#f2a84c');
      Q(c, X - 3, 37, 7, 9, '#ffd87a');
      Q(c, X - 1, 39 + (Math.floor(T * 6) % 2), 3, 6, '#fff6d8');
      Q(c, X - 5, 40, 11, 1, '#62402a');
      Q(c, X - 6, 48, 13, 2, '#bc8c3e');
      Q(c, X - 5, 50, 11, 1, '#62402a');
      glow(c, X, 41, 30, '255,206,120', 0.06);
      glow(c, X, 41, 100, '255,186,100', 0.018 * f1);
    }
    // Irrlicht im Glas, Augen im Dunkel
    {
      const X = 248 + Math.round(Math.sin(T * 0.9) * 2.6),
        Y = 103 + Math.round(Math.cos(T * 1.3) * 2.6);
      glow(c, X, Y, 17, '130,240,196', 0.045);
      Q(c, X, Y - 1, 2, 4, '#9cf2c8');
      Q(c, X - 1, Y, 4, 2, '#9cf2c8');
      Q(c, X, Y, 2, 2, '#f4fff0');
      const e2 = (T + 6) % 17;
      if (e2 < 6 && !(e2 > 3 && e2 < 3.15))
        for (const a of [140, 146]) Q(c, a, 96, 2, 2, '#9cf2c8');
      for (const [a, y, r] of [
        [300, 154, 15],
        [457, 154, 14],
      ])
        glow(c, a, y, r + Math.round(pls * 3), '110,226,190', 0.05);
    }
    drawTrophies(c);
    badger(c);
    c.drawImage(roomFront, 0, 0);
    // ins Holz gekerbt, glimmen nacheinander auf
    RUNES.forEach(([X, Y, gl], i) => {
      const e = Math.max(0, Math.sin(T * 0.7 - i * 0.62)) ** 2 * (B ? 1 : 0.8);
      if (e > 0.3) glow(c, X + 2, Y + 3, 9, '120,230,190', 0.05 * e);
      for (let j = 0; j < 7; j++)
        for (let k = 0; k < 5; k++)
          if ((gl[j] >> (4 - k)) & 1) {
            Q(c, X + k + 1, Y + j + 1, 1, 1, 'rgba(236,200,150,0.22)');
            Q(c, X + k, Y + j, 1, 1, 'rgba(42,26,36,0.68)');
            if (e > 0.02)
              Q(
                c,
                X + k,
                Y + j,
                1,
                1,
                `rgba(${e > 0.75 ? '214,255,232' : '130,240,206'},${Math.min(1, e * 1.2).toFixed(2)})`,
              );
          }
    });
    c.drawImage(badgerBody, 6, 126, 58, 20, BX + 6, BY + 126, 58, 20);
    c.drawImage(badgerBody, 92, 122, 50, 24, BX + 92, BY + 122, 50, 24); // Arme und Becher liegen auf der Platte, der Leib steht dahinter
    for (let i = 0; i < 9; i++) {
      const t = (T * 0.22 + i / 9) % 1;
      Q(
        c,
        BX + 102 + Math.round(Math.sin(t * 7 + i) * 2.5),
        BY + 122 - t * 18,
        2,
        2,
        `rgba(236,226,204,${(0.4 * (1 - t)).toFixed(2)})`,
      );
    }
    // Kette aus leuchtenden Samenkapseln
    for (let i = 0; i < 175; i++)
      Q(c, 296 + i, 34 + Math.sin((i / 174) * Math.PI) * 7, 1, 1, '#3a2830');
    LAMPS.forEach(([X, Y], i) => {
      const k = Math.sin(T * 1.1 + i * 2.1) > -0.2;
      Q(c, X, Y - 5, 1, 3, '#523a3a');
      Q(c, X - 1, Y - 2, 3, 1, '#4e7852');
      Q(c, X - 2, Y - 1, 5, 5, k ? '#f2a84c' : '#d08a40');
      Q(c, X - 1, Y, 3, 4, k ? '#fff2c0' : '#ffd87a');
      glow(c, X, Y + 1, 16, '255,206,120', 0.05);
    });
    // Glaskugel: darin zieht der Nebel vom See
    {
      const X = 276,
        Y = 158,
        r = 10;
      disc2(c, X, Y, r, '#2a2450');
      for (let j = -r + 1; j < r; j++) {
        const hw = Math.floor(Math.sqrt(r * r - j * j));
        for (let i = -hw + 1; i < hw; i += 1) {
          const v = vn(i / 4 + 20 + T * 0.35 + Math.sin(j / 3 + T * 0.4), j / 3 + 20 - T * 0.2, 51);
          if (v > 0.52)
            Q(c, X + i, Y + j, 1, 1, v > 0.72 ? '#c8b4ff' : v > 0.62 ? '#8a78d0' : '#5a6ab4');
        }
      }
      const s1 = T % 23;
      if (s1 > 17) {
        Q(c, X - 4, Y + 3, 9, 1, '#fff2c0');
        Q(c, X - 3, Y + 4, 7, 1, '#fff2c0');
        Q(c, X, Y - 3, 2, 6, '#fff2c0');
        Q(c, X + 3, Y - 1, 1, 1, '#ffb45c');
      }
      Q(c, X - 5, Y - 7, 4, 1, '#f4ecff');
      Q(c, X - 7, Y - 5, 1, 3, '#f4ecff');
      Q(c, X + 5, Y + 6, 2, 1, '#8a78d0');
      glow(c, X, Y, 26, '170,140,255', 0.045 + 0.02 * pls);
    }
    for (const [a, y] of [
      [391, 168],
      [399, 165],
      [406, 170],
    ]) {
      const f = Math.floor(T * 7 + a),
        h1 = 6 + Math.round(hash(f, 720) * 2);
      for (let j = 0; j < h1; j++) {
        const w = [1, 2, 2, 1, 1, 0, 0, 0][j];
        Q(
          c,
          a - w + (j > 3 && hash(f, 721) < 0.4 ? 1 : 0),
          y - j - 1,
          w * 2 + 1,
          1,
          j < 1 ? '#e8883a' : j < 4 ? '#ffe9a8' : '#ffb45c',
        );
      }
      glow(c, a, y - 3, 13, '255,206,120', 0.05);
    }
    glow(c, 399, 162, 62, '255,190,110', 0.022 * f1);
    glow(c, 290, 256, 24, '120,230,190', 0.04 + 0.03 * pls);
    {
      const b = bellNow();
      Q(c, 268, 128, 10, 2, '#523a3a');
      Q(c, 270, 130, 1, 3, '#6e5840');
      bellPic(c, 270, 134, b);
      if (b.on)
        zone('bell', 258, 126, 24, 22, () => {
          bellOff = true;
        });
    }
    // Regal mit den Ausbauten
    const list = shelfItems();
    for (let k = 0; k < 4; k++) if (list.length <= 4 + k) c.drawImage(FILL[k], 295 + k * 43, 99);
    list.forEach((u, i) => {
      const id = 'shelf' + i,
        cx = 314 + (i % 4) * 43,
        sy = i < 4 ? 80 : 132,
        lv = Math.min(S.ausbauten[u.id] || 0, u.stufen.length),
        st = u.stufen[lv],
        lk = !!lockedBy(u),
        on = hutFocus === id,
        im = u.bild ? rasterCached(u) : null,
        bob = on ? Math.round(Math.abs(Math.sin(T * 4)) * 2) : 0;
      if (on) glow(c, cx, sy - 10, 18, '255,214,140', 0.07);
      if (im) {
        if (lk) c.globalAlpha = 0.45;
        c.drawImage(im, Math.round(cx - im.width / 2), sy - im.height - bob);
        c.globalAlpha = 1;
      } else {
        Q(c, cx - 7, sy - 12 - bob, 14, 12, '#573a40');
        Q(c, cx - 7, sy - 12 - bob, 14, 1, '#a07258');
        centerText(c, u.name[0], cx, sy - 12 - bob);
      }
      const tag = !st ? 'fertig' : lk ? 'zu' : String(st.preis),
        nd = lk ? needOf(u) : null,
        ni = nd && (nd.find ? rasterCached(nd.find) : nd.up === 'lampe' ? miniLamp : null),
        tw = ni ? ni.width + 8 : textW(tag) + (st && !lk ? 15 : 7);
      Q(c, cx, sy + 5, 1, 4, '#a88a5c');
      paper(c, Math.round(cx - tw / 2), sy + 9, tw, 13);
      if (st && !lk) star(c, Math.round(cx - tw / 2) + 3, sy + 12, '#a86a24');
      if (ni)
        c.drawImage(ni, Math.round(cx - tw / 2) + 4, sy + 9 + Math.floor((13 - ni.height) / 2));
      else
        text(
          c,
          tag,
          Math.round(cx - tw / 2) + (st && !lk ? 12 : 4),
          sy + 9,
          st && !lk && S.glimmer < st.preis ? '#8a7a6a' : INK,
          '',
        );
      for (let k = 0; k < u.stufen.length && u.stufen.length > 1; k++)
        Q(c, cx - u.stufen.length * 2 + k * 4, sy + 24, 3, 2, k < lv ? '#ffc868' : '#2a1a26');
      if (on) frameHot(c, cx - 14, sy - 24, 28, 24);
      zone(id, cx - 21, sy - 26, 42, 52, () => buy(u));
    });
    if (IT.upgrades.length > 8) {
      const on = hutFocus === 'pagex';
      wood(c, 436, 156, 28, 16, { hot: on, plain: true });
      text(c, '>', 447, 158);
      zone('pagex', 436, 156, 28, 16, () => {
        shelfPage = (shelfPage + 1) % Math.ceil(IT.upgrades.length / 8);
      });
    }
    // Kiste auf dem Tresen, Schilder, Buch
    const X = 134,
      Y = 196 + Math.round((70 - gridH() * CELL) / 2) - 2;
    crate(c, X, Y, giving ? [] : S.ladung);
    const sx = X + gridW() * CELL + 16,
      btn = (id, bx, by, w, h, fn, act, dead) => {
        wood(c, bx, by, w, h, { hot: hutFocus === id && !dead });
        if (dead) {
          c.globalAlpha = 0.55;
        }
        fn();
        c.globalAlpha = 1;
        zone(id, bx, by, w, h, act);
      },
      worth = cargoWorth();
    btn(
      'give',
      sx,
      204,
      78,
      32,
      () => {
        centerText(c, 'Zurückgeben', sx + 39, 206);
        const s = worth ? `+${worth}` : 'nichts da',
          w = textW(s) + (worth ? 11 : 0);
        if (worth) star(c, sx + 39 - w / 2, 222);
        text(c, s, sx + 39 - w / 2 + (worth ? 11 : 0), 219, '#ffe6b0');
      },
      giveBack,
      !worth || !!giving,
    );
    {
      const bx = 330,
        on = hutFocus === 'book';
      Q(c, bx - 1, 163, 42, 14, 'rgba(18,10,24,0.4)');
      Q(c, bx, 162, 40, 13, '#5e2436');
      Q(c, bx, 162, 40, 2, '#a84a4c');
      Q(c, bx + 1, 172, 39, 3, '#d6c69c');
      Q(c, bx, 175, 40, 1, '#3a1626');
      Q(c, bx + 4, 162, 2, 10, '#d8b25a');
      Q(c, bx + 30, 172, 3, 9, '#d8b25a');
      star(c, bx + 17, 164);
      if (on) frameHot(c, bx, 162, 40, 14);
      wood(c, 312, 196, 76, 18, { hot: on });
      centerText(c, 'Sammelbuch', 350, 199);
      zone('book', 312, 160, 76, 54, () => {
        ui = 'book';
        bookPage = 0;
        live(bookText());
      });
    }
    const gt = String(Math.round(shownGlim));
    wood(c, 398, 196, 64, 18);
    star(c, 405, 201);
    text(c, gt, 456 - textW(gt), 199, '#ffe6b0');
    btn(
      'exit',
      398,
      238,
      64,
      19,
      () => {
        keycap(c, 404, 241, 'H');
        text(c, 'Hinaus', 419, 242);
      },
      closeHut,
    );
    if (bootFrei())
      btn(
        'boats',
        312,
        219,
        76,
        18,
        () => {
          const kw = keycap(c, 319, 221, 'B');
          text(c, 'Boote', 325 + kw, 222);
        },
        () => openBoote('hut'),
      );
    if (giving) {
      let k = 0;
      for (const e of giving.list) {
        const u = clamp((giving.t - k * 0.16) / 0.55, 0, 1);
        k++;
        const fx = X + e.x * CELL,
          fy = Y + e.y * CELL,
          tx = CX - e.pic.width / 2,
          ty = 150;
        if (u < 1)
          c.drawImage(
            e.pic,
            Math.round(fx + (tx - fx) * smooth(u)),
            Math.round(fy + (ty - fy) * smooth(u) - Math.sin(u * Math.PI) * 34),
          );
        else {
          const v = clamp((giving.t - (k - 1) * 0.16 - 0.55) / 0.7, 0, 1);
          if (v < 1) {
            c.globalAlpha = 1 - v;
            centerText(c, `+${e.wert}`, CX + ((k % 3) - 1) * 20, 128 - v * 20, '#ffe6b0');
            c.globalAlpha = 1;
          }
        }
      }
    }
    c.drawImage(roomNear, -12, 0);
    hutZ = hutZone() || null;
    hutZone0 = hutZ ? hutZ.x + hutZ.w / 2 : 240;
    {
      const ls = wrap(hutText(), 212),
        w = Math.max(...ls.map(textW)) + 16,
        h = ls.length * 11 + 9,
        bx = 242,
        by = 4;
      paper(c, bx, by, Math.max(w, 90), h);
      for (let j = 0; j < 9; j++)
        Q(c, bx - j, by + 10 + Math.floor(j / 2), 1, Math.max(1, 8 - j), PAPER);
      ls.forEach((l, i) => text(c, l, bx + 8, by + 3 + i * 11, INK, ''));
    }
    if (ui === 'book') drawBook();
  }

  const bookText = () =>
    'Sammelbuch. ' +
    IT.finds
      .map((f) =>
        S.buch[f.id] ? `${f.name}, ${S.buch[f.id]} mal zurückgegeben.` : 'Noch unbekannt.',
      )
      .join(' ');
  // ---------- Sammelbuch: liegt aufgeschlagen auf dem Tresen, der Dachs hält es fest
  const BK = { x: 54, y: 26, w: 372, h: 204, mid: 240 };
  let bookPic = null,
    bookT = -9,
    bookSeen = -9,
    bookFlipT = -9,
    bookLast = 0,
    bookSel = -1;
  const pageTop = (a) => {
    const d = Math.abs(a - BK.mid) / (BK.w / 2);
    return BK.y + Math.round(d < 0.16 ? 6 * (1 - d / 0.16) ** 1.6 : 2.4 * ((d - 0.16) / 0.84) ** 2);
  };
  function bakeBook() {
    const o = sculpt(W, H);
    for (let y = 0; y < H; y++)
      for (let a = 0; a < W; a++) {
        const b = y + 6 * vn(a / 70, y / 40, 91),
          l = b / 34,
          f = l - Math.floor(l),
          g1 = vn(a / 30 + Math.floor(l) * 7, b * 0.7, 92);
        o.px(
          a,
          y,
          0,
          f < 0.06 ? 0.6 : f > 0.95 ? -0.5 : 0,
          'wood',
          (f < 0.04 ? -0.3 : 0) + (g1 < 0.3 ? -0.09 : g1 > 0.72 ? 0.05 : 0) - 0.04,
        );
      }
    for (let i = 0; i < 7; i++) o.shade(BK.x + 20 + i * 56, BK.y + BK.h + 4, 60, 18, 0.12);
    o.shade(BK.mid + 6, 140, 236, 134, 0.16);
    // Ledereinband mit Messingecken, darauf der Seitenstapel
    for (let y = BK.y - 5; y <= BK.y + BK.h + 11; y++)
      for (let a = BK.x - 9; a <= BK.x + BK.w + 9; a++) {
        const e = Math.min(a - BK.x + 9, BK.x + BK.w + 9 - a, y - BK.y + 5, BK.y + BK.h + 11 - y),
          n = Math.floor(vn(a / 7, y / 7, 93) * 1.6);
        if (e < n) continue;
        const cx = Math.min(a - BK.x + 9, BK.x + BK.w + 9 - a),
          cy = Math.min(y - BK.y + 5, BK.y + BK.h + 11 - y),
          brass = cx + cy < 17;
        o.px(
          a,
          y,
          0,
          e < n + 2 ? (y < 100 ? -0.7 : 0.6) : 0,
          brass ? 'gold' : 'red',
          brass
            ? cx + cy > 14
              ? -0.2
              : (cx + cy) % 6 === 0
                ? 0.12
                : -0.04
            : vn(a / 4, y / 4, 94) < 0.35
              ? -0.12
              : -0.02,
        );
      }
    for (let y = BK.y; y < BK.y + BK.h + 8; y++)
      for (let a = BK.x - 5; a <= BK.x + BK.w + 5; a++) {
        const t = pageTop(a),
          low = t + BK.h - 1,
          side = a < BK.x ? BK.x - a : a > BK.x + BK.w ? a - BK.x - BK.w : 0,
          dn = y - low;
        if (y < t + side || y > low + 6 - side * 0.4 || (!side && dn <= 0)) continue;
        o.px(
          a,
          y,
          side ? (a < BK.x ? -0.5 : 0.5) : 0,
          0.3,
          'paper',
          0.14 + ((side ? side % 2 : dn % 2) ? -0.2 : 0),
        );
      }
    for (let a = BK.x; a <= BK.x + BK.w; a++) {
      const t = pageTop(a),
        d = (a - BK.mid) / (BK.w / 2),
        k = Math.abs(d),
        nx = k < 0.17 ? -Math.sign(d) * 0.85 * (1 - k / 0.17) ** 1.3 : d * 0.16;
      for (let y = t; y < t + BK.h; y++) {
        const u = Math.min(a - BK.x, BK.x + BK.w - a),
          v = Math.min(y - t, t + BK.h - 1 - y),
          e = Math.min(u, v);
        if (e < Math.floor(vn(a / 6, y / 6, 95) * 1.9)) continue;
        const n = vn(a / 13, y / 10, 96),
          fox = vn(a / 21, y / 17, 97);
        o.px(
          a,
          y,
          nx,
          y === t ? -0.5 : 0,
          'paper',
          0.2 +
            0.19 * Math.min(1, Math.hypot(a - 30, y - 30) / 240) +
            (n < 0.2 ? -0.03 : 0) +
            (fox > 0.86 ? -0.07 : 0) -
            (e < 6 ? (6 - e) * 0.016 : 0) -
            (k < 0.012 ? 0.5 : k < 0.03 ? 0.12 : 0),
        );
      }
    }
    // Teering und gepresste Blätter auf dem Papier
    for (let i = 0; i < 110; i++) {
      const a = (i / 110) * 6.2832;
      if (vn(i / 9, 4, 98) > 0.3)
        o.shade(392 + Math.cos(a) * 15, 206 + Math.sin(a) * 13, 1.6, 1.6, 0.13);
    }
    // Lesebändchen
    o.tube(
      [
        [262, BK.y + 2, 2.4],
        [264, 90, 2.4],
        [260, 170, 2.4],
        [266, 236, 2.6],
        [263, 252, 2.6],
      ],
      'red',
      { clip: (a, b) => b > 226, tex: (s, l) => ({ b: Math.floor(l) % 5 === 0 ? -0.1 : 0.04 }) },
    );
    // Pfoten des Dachses von gegenüber
    for (const s of [-1, 1]) {
      const X = BK.mid + s * 104;
      o.shade(X, 34, 30, 16, 0.2);
      o.tube(
        [
          [X + s * 16, -12, 17],
          [X + s * 6, 6, 15],
        ],
        'moss',
        { tex: (s2, l, a, b) => knit(0, 0, a, b) },
      );
      o.tube(
        [
          [X + s * 5, 8, 15],
          [X + s * 3, 14, 13.5],
        ],
        'ochre',
        { tex: (s2, l, a) => ({ b: a % 3 === 0 ? -0.14 : 0 }) },
      );
      o.tube(
        [
          [X + s * 2, 19, 12],
          [X, 26, 12],
        ],
        'dark',
        { tex: furT, b: 0.05 },
      );
      for (let k = 0; k < 4; k++) {
        const fx = X - 10 + k * 7;
        o.ell(fx, 32 + (k % 3 ? 2 : 0), 4, 6, 'dark', {
          b: 0.12,
          tex: (u, v, a, b) => furT(0, 0, a, b),
        });
        o.tube(
          [
            [fx, 37 + (k % 3 ? 2 : 0), 1.2],
            [fx, 42 + (k % 3 ? 2 : 0), 0.6],
          ],
          'cream',
          { b: 0.06 },
        );
      }
    }
    // Tisch: Kerze, Pilze, Stift, Laub, Efeu
    o.shade(26, 70, 26, 14, 0.2);
    o.ell(24, 66, 17, 7, 'gold', { b: -0.06 });
    o.ell(24, 64, 12, 4, 'gold', { b: -0.2 });
    o.cyl(17, 36, 14, 29, 'cream', {
      round: 1,
      b: 0.04,
      tex: (i, j) => ({ b: hash(i, 7) < 0.3 && j < 8 + hash(i, 8) * 14 ? 0.12 : 0 }),
    });
    o.ell(24, 36, 6.5, 2, 'cream', { b: 0.2 });
    o.tube(
      [
        [448, 78, 1.8],
        [453, 128, 2],
        [451, 176, 1.8],
      ],
      'ochre',
      { tex: barkTex, b: 0.16 },
    );
    o.tube(
      [
        [451, 176, 1.6],
        [450, 184, 0.7],
      ],
      'dark',
      { b: 0.3 },
    );
    PROP.vine(o, [
      [466, -2, 1.2],
      [462, 22, 1.1],
      [470, 48, 1],
      [464, 70, 0.8],
    ]);
    PROP.vine(
      o,
      [
        [-2, 262, 1.2],
        [18, 252, 1.1],
        [30, 236, 1],
        [22, 218, 0.8],
      ],
      'leaf',
    );
    for (const [a, b, r] of [
      [14, 176, 5],
      [24, 180, 4],
      [20, 170, 3],
    ])
      PROP.shroom(o, a, b, r, 'teal');
    for (const [a, b, an, m1] of [
      [22, 118, 0.6, 'autumn'],
      [30, 128, -0.5, 'ochre'],
      [458, 214, 0.9, 'autumn'],
      [446, 226, -0.3, 'red'],
      [466, 236, 0.2, 'ochre'],
      [92, 256, 0.3, 'autumn'],
      [402, 258, -0.6, 'red'],
    ]) {
      o.shade(a + 2, b + 3, 9, 6, 0.16);
      o.ell(a, b, 8, 4, m1, {
        a: an,
        b: 0.06,
        tex: (u, v) =>
          Math.abs(v) < 0.14
            ? { b: -0.16 }
            : Math.abs(u * 4 - Math.floor(u * 4 + 0.5)) < 0.12
              ? { b: -0.07 }
              : {},
      });
      o.tube(
        [
          [a + Math.cos(an) * 7, b + Math.sin(an) * 7, 0.8],
          [a + Math.cos(an) * 13, b + Math.sin(an) * 13 + 1, 0.6],
        ],
        'bark',
      );
    }
    return o.bake(
      [
        { x: 30, y: 22, z: 74, r: 190, i: 0.6 },
        { x: 24, y: 34, z: 20, r: 40, i: 0.4, tint: 0xffb060 },
        { x: 330, y: 60, z: 160, r: 280, i: 0.32 },
      ],
      0.13,
      0.05,
    );
  }
  const PEN = '#8a7452',
    silCache = new Map();
  const silOf = (f) => {
    let c = silCache.get(f.id);
    if (!c) {
      c = rasterOf(f);
      const k = c.getContext('2d');
      k.globalCompositeOperation = 'source-in';
      k.fillStyle = '#b39f76';
      k.fillRect(0, 0, c.width, c.height);
      silCache.set(f.id, c);
    }
    return c;
  };
  function penLine(c, x0, y0, w, s = 0) {
    for (let i = 0; i < w; i += 2)
      Q(c, x0 + i, y0 + Math.round((vn(i / 11, s, 99) - 0.5) * 2.6), 2, 1, '#a08a62');
  }
  // Randzeichnungen für leere Plätze
  const DOODLE = [
    (c, X, Y) => {
      for (let i = 0; i < 5; i++) {
        const cx = X - 28 + i * 14;
        for (let a = 0; a < 6.28; a += 0.24)
          Q(c, cx + Math.cos(a) * 5, Y + Math.sin(a) * 5, 1, 1, PEN);
        const p = i / 4;
        for (let j = -4; j <= 4; j++) {
          const hw = Math.sqrt(25 - j * j),
            e = hw * (1 - 2 * p);
          for (let k = Math.ceil(e); k <= hw - 1; k += 2) Q(c, cx + k, Y + j, 1, 1, PEN);
        }
      }
      centerText(c, 'Mond und Nebel', X, Y + 10, '#8a7452', '');
    },
    (c, X, Y) => {
      for (let a = 0; a < 6.28; a += 0.12) {
        const r = 13 + Math.sin(a * 3) * 3;
        Q(c, X - 10 + Math.cos(a) * r, Y + Math.sin(a) * r * 0.6, 1, 1, PEN);
      }
      for (let i = 0; i < 9; i++) Q(c, X + 6 + i * 3, Y - 4 - Math.sin(i / 2) * 5, 2, 1, '#a83a2c');
      for (let j = -2; j <= 2; j++) {
        Q(c, X + 34 + j, Y - 9 + j, 1, 1, '#a83a2c');
        Q(c, X + 34 + j, Y - 9 - j, 1, 1, '#a83a2c');
      }
      Q(c, X - 14, Y - 4, 6, 4, PEN);
      for (let j = 0; j < 4; j++) Q(c, X - 15 + j, Y - 5 - j, 8 - j * 2, 1, PEN);
      centerText(c, 'Wer war hier?', X, Y + 12, '#8a7452', '');
    },
    (c, X, Y) => {
      for (let j = -16; j < 14; j++) {
        const w = Math.round(9 * Math.sin(((j + 16) / 30) * Math.PI));
        for (let i = -w; i <= w; i++)
          Q(
            c,
            X + i,
            Y + j,
            1,
            1,
            i === 0 || Math.abs(i) === ((j + 40) % 6) * 2
              ? '#7a4a34'
              : i < 0
                ? '#b8683e'
                : '#a25636',
          );
      }
      Q(c, X, Y + 14, 1, 7, '#7a4a34');
      for (const d of [-1, 1]) Q(c, X - 7, Y + d * 9, 14, 3, 'rgba(236,222,176,0.7)');
    },
  ];
  function drawBook() {
    const c = g;
    zones = [];
    if (T - bookSeen > 0.3 || T < bookSeen) {
      bookT = T;
      bookLast = bookPage;
      bookSel = -1;
    }
    bookSeen = T;
    if (bookLast !== bookPage) {
      bookLast = bookPage;
      bookFlipT = T;
      bookSel = -1;
    }
    bookPic = bookPic || bakeBook();
    const up1 = smooth(clamp((T - bookT) / 0.28, 0, 1));
    c.save();
    c.translate(0, Math.round((1 - up1) * H));
    c.drawImage(bookPic, 0, 0);
    const have = IT.finds.filter((f) => S.buch[f.id]).length,
      L = BK.x + 14,
      Rx = BK.mid + 22;
    text(c, 'Sammelbuch', L, BK.y + 8, INK, '');
    const ht = `${have} von ${IT.finds.length}`;
    text(c, ht, BK.x + BK.w - 16 - textW(ht), BK.y + 8, INK, '');
    penLine(c, L, BK.y + 22, 146, 1);
    penLine(c, Rx, BK.y + 22, 146, 2);
    const list = IT.finds.slice(bookPage * 8, bookPage * 8 + 8);
    for (let i = 0; i < 8; i++) {
      const f = list[i],
        cx = (i >> 2 ? Rx : L) + 36 + (i % 2) * 76,
        top = BK.y + 28 + ((i % 4) >> 1) * 84 + Math.round(hash(i, 731) * 5),
        id = 'find' + i,
        on = f && (hot === id || bookSel === i);
      if (!f) {
        if (i >= list.length && i - list.length < 3) DOODLE[i - list.length](c, cx, top + 26);
        continue;
      }
      const n = S.buch[f.id] || 0,
        ls = wrap(
          n
            ? f.name
            : f.ort[0] < 20
              ? 'liegt eher nah'
              : f.ort[0] < 50
                ? 'liegt weiter draußen'
                : 'liegt tief im Nebel',
          74,
        ).slice(0, 2);
      if (n) {
        const im = bigPic(f, 0),
          w = im.width + 10,
          h = im.height + 9,
          X = Math.round(cx - w / 2),
          Y = top + 38 - h,
          bob = on ? -Math.round(1.5 + Math.sin(T * 5)) : 0,
          ti = hash(i, 733) < 0.5 ? 1 : -1;
        Q(c, X + 2, Y + 3, w, h, 'rgba(70,46,40,0.28)');
        if (bob) Q(c, X + 1, Y + 2, w, h, 'rgba(70,46,40,0.28)');
        for (let a = 0; a < w; a++) {
          const sh = Math.floor((a / w) * 3) * ti - ti;
          Q(c, X + a, Y + sh + bob, 1, h, a === 0 ? '#d8c89c' : '#f2e8c8');
          Q(c, X + a, Y + sh + h - 1 + bob, 1, 1, '#b8a47a');
        }
        c.drawImage(im, X + 5, Y + 4 + bob);
        for (const s of [0, 1]) {
          const tx = X + (s ? w - 7 : -4),
            ty = Y - 2 + bob + (s ? ti : -ti);
          for (let k = 0; k < 11; k++)
            Q(
              c,
              tx + k,
              ty + Math.round((s ? k : 10 - k) * 0.4),
              1,
              4,
              k % 2 ? 'rgba(202,150,84,0.72)' : 'rgba(218,172,106,0.72)',
            );
        }
        if (on)
          for (let k = 0; k < 3; k++) {
            const a = T * 1.6 + k * 2.1;
            Q(
              c,
              cx + Math.cos(a) * (w / 2 + 5),
              Y + h / 2 + Math.sin(a) * (h / 2 + 3),
              2,
              2,
              '#fff6d8',
            );
          }
      } else {
        const im = silOf(f),
          Y = top + 32 - im.height;
        c.globalAlpha = 0.55 + 0.12 * Math.sin(T * 1.3 + i);
        c.drawImage(im, Math.round(cx - im.width / 2), Y);
        c.globalAlpha = 1;
        for (let a = 0; a < 6.28; a += 0.33)
          Q(c, cx + Math.cos(a) * 21, top + 20 + Math.sin(a) * 18, 2, 1, '#a08a62');
        centerText(c, '?', cx, top + 14, '#6a5440', '');
      }
      ls.forEach((l, k) => centerText(c, l, cx, top + 42 + k * 11, n ? INK : '#7a6448', ''));
      if (n) {
        const y = top + 42 + ls.length * 11,
          m1 = Math.min(n, 12),
          w = m1 + Math.floor((m1 - 1) / 5) * 3 + m1;
        if (n <= 12)
          for (let k = 0; k < m1; k++) {
            const q2 = Math.floor(k / 5),
              X = cx - w / 2 + k * 2 + q2 * 3;
            if (k % 5 === 4)
              for (let j = 0; j < 9; j++)
                Q(c, X - 9 + j, y + 7 - Math.round(j * 0.6), 1, 1, '#a83a2c');
            else Q(c, X, y + 2 + hash(k, i) * 1.5, 1, 6, '#a83a2c');
          }
        else centerText(c, `${n}×`, cx, y - 1, '#a83a2c', '');
      }
      zone(id, cx - 37, top - 2, 74, 78, () => {
        bookSel = bookSel === i ? -1 : i;
        if (n) live(`${f.name}. ${f.text || ''} ${n} mal zurückgegeben.`);
      });
    }
    // Ranke im Falz: wächst mit der Sammlung, je Fundart eine Blüte
    {
      const all = IT.finds.length || 1,
        y0 = BK.y + BK.h - 2,
        len = Math.round((BK.h - 26) * (0.12 + (0.88 * have) / all)),
        at = (j) => BK.mid + Math.sin(j / 15) * 5 + Math.sin(T * 0.9 + j / 34) * j * 0.006;
      for (let j = 0; j < len; j++) {
        const X = at(j);
        Q(c, X, y0 - j, j < len * 0.6 ? 2 : 1, 1, j % 4 < 2 ? '#335a48' : '#4e7852');
        if (j % 11 === 6) {
          const d = ((j / 11) | 0) % 2 ? 1 : -1;
          for (const [a, b, w, col] of [
            [2, 0, 3, '#335a48'],
            [2, -1, 5, '#4e7852'],
            [3, -2, 5, '#749a60'],
            [5, -3, 3, '#4e7852'],
          ])
            Q(c, d > 0 ? X + a : X + 1 - a - w, y0 - j + b, w, 1, col);
        }
      }
      for (let k = 0; k < have; k++) {
        const j = Math.round((len * (k + 0.75)) / Math.max(have, 1)),
          X = Math.round(at(j)) + (k % 2 ? 3 : -3),
          Y = y0 - j,
          open = 1 + (Math.sin(T * 0.8 + k * 1.7) > -0.3 ? 1 : 0);
        glow(c, X, Y, 8, '255,214,140', 0.05);
        for (const [a, b] of [
          [0, -1],
          [0, 1],
          [-1, 0],
          [1, 0],
        ])
          Q(
            c,
            X + a * open - (a < 0 ? 1 : 0),
            Y + b * open - (b < 0 ? 1 : 0),
            2,
            2,
            k % 3 === 1 ? '#e49c4c' : k % 3 === 2 ? '#c09aa4' : '#f2e8c8',
          );
        Q(c, X, Y, 2, 2, '#dcb050');
      }
    }
    // eine gezeichnete Schnecke kriecht über den unteren Rand und hinterlässt einen Strich
    {
      const t = (T * 1.6) % 190,
        X = Math.round(Rx + 6 + Math.min(t, 128)),
        Y = BK.y + BK.h - 9,
        hid = t > 128,
        st = Math.floor(T * 1.6) % 2;
      for (let a = Rx + 4; a < X - 4; a += 3) Q(c, a, Y + 3, 2, 1, 'rgba(138,116,82,0.5)');
      Q(c, X - 4, Y + 2, 10 + (hid ? -3 : st), 2, PEN);
      for (let a = 0; a < 6.28; a += 0.4)
        Q(c, X + Math.cos(a) * 4, Y - 1 + Math.sin(a) * 4, 1, 1, '#6a5440');
      Q(c, X - 1, Y - 2, 3, 1, '#6a5440');
      Q(c, X + 1, Y - 1, 1, 2, '#6a5440');
      Q(c, X - 1, Y, 1, 1, '#6a5440');
      if (!hid) {
        Q(c, X + 6 + st, Y - 1, 1, 3, PEN);
        Q(c, X + 8 + st, Y - 2, 1, 4, PEN);
      }
    }
    const pages = Math.ceil(IT.finds.length / 8);
    if (pages > 1) {
      const s = `${bookPage + 1} von ${pages}  >`;
      text(
        c,
        s,
        BK.x + BK.w - 16 - textW(s),
        BK.y + BK.h - 16,
        hot === 'flip' ? '#a83a2c' : INK,
        '',
      );
      zone('flip', BK.x + BK.w - 74, BK.y + BK.h - 24, 74, 24, () => {
        bookPage = (bookPage + 1) % pages;
      });
    }
    // Seite blättert um
    {
      const t = (T - bookFlipT) / 0.42;
      if (t >= 0 && t < 1) {
        const k = Math.cos(smooth(t) * Math.PI),
          w = Math.round((Math.abs(k) * BK.w) / 2),
          lift = Math.sin(t * Math.PI) * 12;
        for (let i = 0; i < w; i++) {
          const X = BK.mid + (k > 0 ? i : -i),
            q2 = i / Math.max(1, w),
            y = pageTop(BK.mid + (q2 * BK.w) / 2) - Math.sin(q2 * 1.7) * lift;
          Q(
            c,
            X,
            y,
            1,
            BK.h,
            q2 > 0.97
              ? '#f4ecd0'
              : k > 0
                ? q2 < 0.2
                  ? '#ae9878'
                  : '#d6c69c'
                : q2 < 0.3
                  ? '#ae9878'
                  : '#cdb990',
          );
        }
      }
    }
    // Kerzenflamme und ein Glühwürmchen
    {
      const f1 = Math.floor(T * 7),
        h1 = 9 + Math.round(hash(f1, 740) * 3),
        sw = Math.round((hash(f1, 741) - 0.5) * 2);
      Q(c, 24, 32, 1, 4, '#2a1a24');
      for (let j = 0; j < h1; j++) {
        const w = [1, 2, 3, 3, 2, 2, 1, 1, 1, 1, 1, 1, 1][j];
        Q(
          c,
          24 - w + Math.round((sw * j) / h1) + 1,
          33 - j,
          w * 2 - 1,
          1,
          j < 2 ? '#e8883a' : '#ffd87a',
        );
        if (w > 1) Q(c, 24 - w + 2 + Math.round((sw * j) / h1), 33 - j, w * 2 - 3, 1, '#fff6d8');
      }
      glow(c, 24, 28, 26, '255,206,120', 0.06);
      glow(c, 24, 30, 120, '255,186,100', 0.012 + 0.004 * hash(f1, 742));
      const X = BK.mid + Math.sin(T * 0.31) * 168 + Math.sin(T * 1.3) * 9,
        Y = 118 + Math.sin(T * 0.47 + 1) * 78 + Math.cos(T * 1.7) * 5,
        on = Math.sin(T * 1.9) > -0.4;
      if (on) glow(c, Math.round(X), Math.round(Y), 13, '190,240,150', 0.07);
      Q(c, X, Y, 2, 2, on ? '#eaffb0' : '#6a5a40');
      Q(c, X + (Math.floor(T * 9) % 2 ? -1 : 2), Y - 1, 1, 1, 'rgba(90,70,50,0.6)');
    }
    c.restore();
    // Zettel mit dem Spruch zum angetippten Fund
    const i = String(hot).startsWith('find') ? +String(hot).slice(4) : bookSel,
      f = list[i];
    if (f && S.buch[f.id] && f.text) {
      const ls = wrap(f.text, 230),
        w = Math.max(...ls.map(textW)) + 22,
        h = ls.length * 11 + 9;
      paper(c, W / 2 - w / 2, 238 - h, w, h);
      ls.forEach((l, k) => centerText(c, l, W / 2, 238 - h + 3 + k * 11, INK, ''));
    }
    wood(c, 192, 245, 96, 19, { hot: hot === 'shut' });
    const kw = keycap(c, 202, 248, 'Esc');
    text(c, 'Zuklappen', 207 + kw, 249);
    zone('shut', 192, 245, 96, 19, () => {
      ui = 'hut';
    });
  }
  function hutKey(k) {
    focusByKey = true;
    hot = null;
    const order = [
        ...shelfItems().map((_, i) => 'shelf' + i),
        ...(IT.upgrades.length > 8 ? ['pagex'] : []),
        ...trophies().map((_, i) => 'trophy' + i),
        'give',
        'book',
        ...(bootFrei() ? ['boats'] : []),
        'exit',
      ],
      i = order.indexOf(hutFocus);
    hutFocus = order[(i + k + order.length) % order.length];
    hutMsgT = 0;
    live(hutText());
  }
  const usedFor = (f) => {
    for (const u of IT.upgrades) {
      const i = u.stufen.findIndex((s) => s.material === f.id);
      if (i >= 0) return `${u.name} Stufe ${i + 1}`;
    }
    return '';
  }; // wofür der Händler ein einmaliges Stück braucht
  function giveBack() {
    if (giving || !S.ladung.length) return;
    let sum = 0;
    const fresh = [],
      list = [];
    for (const o of S.ladung) {
      const f = findOf(o.id);
      if (!f) {
        (S.verwahrt = S.verwahrt || []).push(o.id);
        continue;
      }
      sum += f.wert;
      if (!S.buch[f.id]) {
        fresh.push(f);
        trophyAt[f.id] = T;
      }
      S.buch[f.id] = (S.buch[f.id] || 0) + 1;
      list.push({ x: o.x, y: o.y, wert: f.wert, pic: bigPic(f, o.r) });
    }
    S.ladung = [];
    S.glimmer += sum;
    ST = stats();
    store();
    giving = { t: 0, list };
    const w = fresh.filter((f) => f.wirkung);
    hutMsg = w.length
      ? w.map((f) => `${f.name}: ${effTxt(f.wirkung)}. Behalt das ruhig.`).join(' ')
      : fresh.some(usedFor)
        ? fresh
            .filter(usedFor)
            .map((f) => `${f.name}! Damit baue ich dir ${usedFor(f)}.`)
            .join(' ')
        : fresh.length
          ? `${fresh[0].name}! Das trage ich gleich ins Buch ein.`
          : 'Da wird sich jemand freuen.';
    hutMsgT = 6;
    talk = 2;
    if (!giveFire(true)) live(`${sum} Glimmer. ${hutMsg}`);
  }
  const finishGive = () => {
    giving = null;
  };
  function buy(u) {
    const lv = S.ausbauten[u.id] || 0,
      st = u.stufen[lv],
      lk = lockedBy(u);
    talk = 1;
    if (!st || lk || S.glimmer < st.preis) {
      focusByKey = true;
      hutMsgT = 0;
      live(hutText());
      return;
    }
    S.glimmer -= st.preis;
    S.ausbauten[u.id] = lv + 1;
    ST = stats();
    if (ST.mondglas) delete S.leih;
    oil = ST.oel;
    store();
    if ('schimmer' in st.wirkung || 'breite' in st.wirkung || 'hoehe' in st.wirkung)
      newTrip(tripSeed());
    hutMsg = `${u.name}: ${effTxt(st.wirkung)}. Gute Wahl.`;
    hutMsgT = 5;
    live(hutMsg);
  }
  function stepUi(dt) {
    if (ui === 'intro') stepIntro(dt);
    if (ui === 'finale') stepFinale(dt);
    talk = Math.max(0, talk - dt);
    hutMsgT = Math.max(0, hutMsgT - dt);
    if (blink > 0) blink -= dt;
    else if ((blinkIn -= dt) <= 0) {
      blink = 0.13;
      blinkIn = 2 + hash(Math.floor(T * 10), 5) * 4;
    }
    if (giving && (giving.t += dt) > giving.list.length * 0.16 + 1.4) giving = null;
    shownGlim += (S.glimmer - shownGlim) * (1 - Math.exp(-dt * 5));
    if (Math.abs(S.glimmer - shownGlim) < 0.6) shownGlim = S.glimmer;
    if (pack) {
      pack.t += dt;
      pack.shake = Math.max(0, pack.shake - dt);
      if (pack.end && (pack.end -= dt) <= 0) closePack();
    }
  }
  function draw() {
    drawScene();
    if (ui !== 'boote') drawChange();
    if (options) drawOptions();
    if (showsFps()) drawFps();
  }
  // ==================== Optionen: ein Zettel über allem, das Spiel hält so lange an ====================
  let options = null, // { focus } solange der Zettel offen ist
    dragging = null; // der Regler, an dem die Maus zieht
  const SOUND_OPTIONS = { ton: true, gesamt: 0.8, hintergrund: 0.6, klaenge: 0.8 },
    showsFps = () => !!(S.optionen && S.optionen.fps),
    soundOption = (id) => S.optionen?.[id] ?? SOUND_OPTIONS[id],
    SLIDERS = { gesamt: 'Gesamt', hintergrund: 'Hintergrund', klaenge: 'Klänge' },
    isSlider = (id) => id in SLIDERS,
    optionIds = () => ['fps', 'ton', ...(soundOption('ton') ? Object.keys(SLIDERS) : []), 'zu'],
    SLIDER_W = 88;
  const tuneSound = () =>
    sound.set({
      on: soundOption('ton'),
      all: soundOption('gesamt'),
      back: soundOption('hintergrund'),
      effects: soundOption('klaenge'),
    });
  function openOptions() {
    if (options || ghostT || ui === 'intro' || ui === 'finale') return;
    keys.clear();
    hold = false;
    dir = 0;
    hot = null;
    options = { focus: 'fps' };
    live(
      `Optionen. FPS-Anzeige: ${showsFps() ? 'an' : 'aus'}. Ton: ${soundOption('ton') ? 'an' : 'aus'}.`,
    );
  }
  function closeOptions() {
    options = null;
    dragging = null;
    hot = null;
  }
  function toggleFps() {
    S.optionen = { ...S.optionen, fps: !showsFps() };
    store();
    live(`FPS-Anzeige: ${showsFps() ? 'an' : 'aus'}.`);
  }
  function toggleSound() {
    S.optionen = { ...S.optionen, ton: !soundOption('ton') };
    store();
    tuneSound();
    sound.play('probe');
    live(`Ton: ${soundOption('ton') ? 'an' : 'aus'}.`);
  }
  // In Schritten von 5 %. Gemerkt und vorgespielt wird erst, wenn der Regler steht
  function slide(id, value) {
    S.optionen = { ...S.optionen, [id]: Math.round(clamp(value, 0, 1) * 20) / 20 };
    tuneSound();
  }
  function slideDone(id) {
    store();
    sound.play(id === 'hintergrund' ? 'knock' : 'probe');
    live(`${SLIDERS[id]}: ${Math.round(soundOption(id) * 100)} %.`);
  }
  const sliderX = () => (W + 196) / 2 - 16 - 100,
    slideTo = (id, px) => slide(id, (px - sliderX()) / SLIDER_W);
  const actOption = (id) => {
    if (id === 'fps') toggleFps();
    else if (id === 'ton') toggleSound();
    else if (id === 'zu') closeOptions();
  };
  function drawSwitch(c, x, y, on) {
    Q(c, x + 1, y, 20, 11, '#3a2430');
    Q(c, x, y + 1, 22, 9, '#3a2430');
    Q(c, x + 1, y + 1, 20, 9, on ? '#5a9a74' : '#8d7a68');
    const k = on ? x + 12 : x + 2;
    Q(c, k, y + 2, 8, 7, '#f4ecd0');
    Q(c, k, y + 8, 8, 1, '#b9a684');
  }
  function drawOptions() {
    zones = [];
    const c = g,
      w = 196,
      h = 122,
      X = (W - w) / 2,
      Y = 70,
      pale = '#a4936f',
      right = X + w - 16;
    g.fillStyle = 'rgba(8,6,16,0.55)';
    g.fillRect(0, 0, W, H);
    zone('neben', 0, 0, W, H, closeOptions);
    wood(c, W / 2 - 46, Y - 26, 92, 20, { rope: true });
    centerText(c, 'Optionen', W / 2, Y - 22);
    paper(c, X, Y, w, h);
    zone('zettel', X, Y, w, h, () => {});
    // zum Schalten
    const mark = (id, y) => {
      if ((hot || options.focus) === id) Q(c, X + 8, y - 3, w - 16, 17, 'rgba(168,58,44,0.14)');
    };
    mark('fps', Y + 11);
    text(c, 'FPS-Anzeige', X + 14, Y + 11, INK, '');
    drawSwitch(c, right - 22, Y + 11, showsFps());
    zone('fps', X + 8, Y + 8, w - 16, 17, toggleFps);
    Q(c, X + 12, Y + 32, w - 24, 1, '#b5a582');
    const hears = soundOption('ton');
    mark('ton', Y + 39);
    text(c, 'Ton', X + 14, Y + 39, INK, '');
    drawSwitch(c, right - 22, Y + 39, hears);
    zone('ton', X + 8, Y + 36, w - 16, 17, toggleSound);
    Object.entries(SLIDERS).forEach(([id, name], i) => {
      const y = Y + 66 + i * 18; // darüber liegt die Falte des Zettels
      const x0 = sliderX(),
        at = x0 + Math.round(SLIDER_W * soundOption(id)),
        ink = hears ? INK : pale;
      mark(id, y);
      text(c, name, X + 14, y, ink, '');
      text(c, '-', x0 - 10, y, ink, '');
      text(c, '+', right - 6, y, ink, '');
      Q(c, x0, y + 5, SLIDER_W, 3, '#b5a582');
      Q(c, x0, y + 5, at - x0, 3, hears ? '#5a9a74' : pale);
      Q(c, at - 3, y + 1, 6, 11, hears ? '#3a2430' : pale);
      Q(c, at - 2, y + 2, 4, 9, hears ? '#f4ecd0' : '#d3c49c');
      if (hears) zone(id, X + 8, y - 3, w - 16, 17, () => {});
    });
    const by = Y + h + 7,
      bw = 88,
      bx = (W - bw) / 2;
    wood(c, bx, by, bw, 20, { hot: (hot || options.focus) === 'zu', v: 2 });
    const kw = keycap(c, bx + 9, by + 4, 'O');
    text(c, 'Schließen', bx + 15 + kw, by + 4);
    zone('zu', bx, by, bw, 20, closeOptions);
  }
  // Gezählt wird, was wirklich gemalt wurde, zweimal in der Sekunde neu
  const fps = { from: 0, count: 0, value: 0 };
  function countFps(now) {
    fps.count++;
    const over = now - fps.from;
    if (over < 500) return;
    fps.value = over < 2000 ? Math.round((fps.count * 1000) / over) : 0;
    fps.from = now;
    fps.count = 0;
  }
  function drawFps() {
    const s = `${fps.value || '–'} FPS`,
      w = textW(s) + 8;
    Q(g, 4, H - 17, w, 13, 'rgba(12,8,20,0.72)');
    text(g, s, 8, H - 17, '#f0e2c0', '');
  }
  function drawUi() {
    if (ui === 'intro') return drawIntro();
    if (ui === 'boote') return still ? undefined : drawWahl();
    if (ui === 'finale') return drawFinale();
    zones = [];
    if (ui === 'pack') drawPack();
    else {
      drawHud();
      drawFirePrompt();
    }
    drawSay();
    if (ghostT > 3.2) {
      g.fillStyle = `rgba(5,6,12,${clamp((ghostT - 3.2) / 1.3, 0, 1).toFixed(2)})`;
      g.fillRect(0, 0, W, H);
    }
  }
  // ==================== Die Boote: Aussehen in der Welt, Auswahl im Hafen ====================
  // Zeichnungen draußen: spiel-fundboot-boote.js. Aufbauten für den Lagerraum: AUF in diesem Abschnitt. Ein Boot ändert nur das Aussehen
  const BOOTE = BOATS;
  let bootTest = 0,
    windWeg = 0; // windWeg: aufsummierte Fahrt, damit Segel und Mähne beim Anfahren nicht springen
  // Jede geschaffte Runde bringt ein Boot, von links nach rechts. bootTest: so viele mehr zum Ausprobieren, wird nicht gespeichert
  const runden = () => S.runden || 0,
    bootZahl = () => clamp(1 + runden() + bootTest, 1, BOOTE.length),
    bootFrei = () => bootZahl() > 1,
    bootNow = () => BOOTE.slice(0, bootZahl()).find((b) => b.id === S.boot) || BOOTE[0];
  if (q.has('boot')) {
    S.boot = q.get('boot');
    bootTest = 4;
  }
  if (q.has('frei')) bootTest = +q.get('frei');
  const BOX = 26,
    BOY = 68,
    bootPics = new Map(),
    bootPic = (b) => {
      let c = bootPics.get(b.id);
      if (c) return c;
      c = document.createElement('canvas');
      c.width = 112;
      c.height = 84;
      const k = c.getContext('2d');
      b.bau((x2, y, w, h, col) => {
        k.fillStyle = col;
        k.fillRect(Math.round(x2) + BOX, Math.round(y) + BOY, w, h);
      });
      bootPics.set(b.id, c);
      return c;
    };
  const lampAt = (b) => b.laterne || [48, -18];
  // Malt ein Boot: bx = Heck, by = Deck am Heck. crew malt die Leute, lamp ist die Stärke des Laternenscheins
  function paintBoat(c, b, bx, by, t, face, pitch, crew, lamp = 1) {
    const dip = (x2) => Math.round(pitch * (2 - (2.6 * x2) / 46)),
      pic = bootPic(b);
    const R = (x2, y, w, h, col) => {
      x2 = Math.round(x2);
      y = Math.round(y);
      c.fillStyle = col;
      c.fillRect(face > 0 ? bx + x2 : bx + 47 - x2 - w, by + y + dip(x2 + w / 2), w, h);
    };
    if (face > 0 && pitch < 0.05) c.drawImage(pic, bx - BOX, by - BOY);
    else
      for (let i = 0; i < 112; i++)
        c.drawImage(
          pic,
          i,
          0,
          1,
          84,
          face > 0 ? bx + i - BOX : bx + 46 - i + BOX,
          by - BOY + dip(i - BOX),
          1,
          84,
        );
    b.leben(R, t, pitch, windWeg);
    if (crew) crew(R);
    if (b.davor) b.davor(R);
    if (lamp > 0) {
      const [lx, ly] = lampAt(b);
      for (const [r, a] of [
        [12, 0.07],
        [7, 0.1],
        [4, 0.16],
      ]) {
        c.fillStyle = `rgba(255,205,120,${a * lamp})`;
        for (let yy = -r; yy <= r; yy++) {
          const w = Math.round(Math.sqrt(r * r - yy * yy));
          c.fillRect((face > 0 ? bx + lx + 1 : bx + 45 - lx) - w, by + ly + 2 + yy, w * 2 + 1, 1);
        }
      }
    }
  }
  const angler = (R) => {
    R(5, -4, 6, 4, '#241a2c');
    R(5, -10, 6, 6, '#b85a3a');
    R(5, -10, 1, 6, '#d87a4a');
    R(6, -13, 4, 3, '#e8c8a0');
    R(4, -15, 8, 2, '#1c1626');
    R(6, -16, 4, 1, '#1c1626');
  }; // die Figur, hinten
  // ---------- Auswahl: alle fünf Boote liegen auf dem See, wer an Bord ist, zeigt die Wahl ----------
  let wahl = null;
  const WAHL_X = q.has('wx') ? +q.get('wx') : -700,
    wahlBx = (i) => 24 + i * 95;
  // ---------- Übergang: das alte Bild löst sich im neuen auf, das eigene Boot bleibt dabei zu sehen und gleitet an seinen Platz ----------
  const CHANGE = 1.5, // so lange löst sich das alte Bild auf
    BOARD_IN = [0.75, 0.6], // Schild und Knöpfe kommen: ab wann, wie lange
    BOARD_OUT = 0.45,
    calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches,
    layer = () => {
      const c = document.createElement('canvas');
      c.width = W;
      c.height = H;
      return c.getContext('2d');
    },
    before = layer(), // das alte Bild
    afloat = layer(), // das Boot, das gleitet
    board = layer(); // Schild, Zettel und Knöpfe der Auswahl
  let change = null, // { at, boat, from, board }: boat = das Boot, das gleitet, -1 = keines; board = die Auswahl fährt hinaus
    still = null; // solange das alte Bild gemalt wird
  const changeK = () => (change ? clamp((T - change.at) / CHANGE, 0, 1) : 1),
    moveTo = (to) =>
      change && change.boat >= 0
        ? Math.round(to + (change.from - to) * (1 - smooth(changeK())))
        : to;
  // Vor dem Wechsel zu rufen: hält das Bild von jetzt fest
  function startChange(boat) {
    if (calm() || dv > 0.05) boat = -1; // unter Wasser ist kein Boot zu sehen
    still = { boat };
    drawScene();
    still = null;
    const from = ui === 'boote' ? glideHafen(boat) : draw.bx;
    fadeBefore();
    before.drawImage(cv, 0, 0);
    change = { at: T, boat, from: clamp(from, -60, W + 20), board: false };
  }
  function fadeBefore() {
    const k = changeK();
    if (k >= 1) return;
    g.globalAlpha = 1 - smooth(k);
    g.drawImage(before.canvas, 0, 0);
    g.globalAlpha = 1;
  }
  function drawChange() {
    if (!change) return;
    const k = changeK();
    if (k >= 1) {
      change = null;
      return;
    }
    fadeBefore();
    if (change.boat >= 0) {
      const i = change.boat,
        t = Math.floor(T * 10) / 10,
        bob = (n) => Math.floor(t * 0.6 + n * 0.7) % 2,
        chosen = ui === 'boote',
        b = BOOTE[i],
        bx = chosen ? glideHafen(i) : draw.bx,
        rod = chosen ? 1 - k * 3 : 0;
      const c = afloat,
        seen = 1 - smooth((k - 0.6) / 0.4);
      c.clearRect(0, 0, W, H);
      paintBoat(c, b, bx, WL - 7 + bob(chosen ? i : 0), t + (chosen ? i * 1.7 : 0), 1, 0, angler);
      if (rod > 0 && b === bootNow()) {
        c.save();
        c.globalAlpha = rod;
        c.translate(0, bob(i) - bob(0));
        drawBoat(c, bx, t, draw.rod, 1, 0);
        c.restore();
      } // die Angel wird eingeholt
      g.globalAlpha = seen;
      g.drawImage(c.canvas, 0, 0, W, WL, 0, 0, W, WL);
      g.globalAlpha = 0.55 * seen;
      for (let y = 0; y < 90; y++) {
        const sway = Math.round(Math.sin(y * 0.5 + T * 1.6) * Math.min(1.6, y / 30));
        g.drawImage(c.canvas, 0, WL - 1 - y, W, 1, sway, WL + y, W, 1);
      } // sein Spiegelbild
      g.globalAlpha = 1;
    }
    if (change.board) showBoard(1 - clamp((T - change.at) / BOARD_OUT, 0, 1) ** 2);
  }
  // Das Schild kommt von oben, Zettel und Knöpfe von unten, der Pfeil dazwischen blendet auf. k: 0 = weg, 1 = da
  function showBoard(k) {
    const im = board.canvas,
      gone = calm() ? 0 : 1 - k;
    for (const [y, h, way] of [
      [0, 40, -40],
      [40, 104, 0],
      [144, H - 144, H - 144],
    ]) {
      g.globalAlpha = way && !calm() ? 1 : clamp(k, 0, 1);
      g.drawImage(im, 0, y, W, h, 0, y + Math.round(way * gone), W, h);
    }
    g.globalAlpha = 1;
  }
  function openBoote(from) {
    if (ui && ui !== 'hut') return;
    if (from !== 'ende' && change?.at !== T) startChange(ui ? -1 : BOOTE.indexOf(bootNow()));
    keys.clear();
    hold = false;
    dir = 0;
    vel = 0;
    const neu = from === 'ende' && S.neuesBoot;
    wahl = {
      from,
      neu,
      x0: x,
      i: neu ? bootZahl() - 1 : BOOTE.indexOf(bootNow()),
      at: T,
      open: T,
      frage: false,
    };
    hot = null;
    ui = 'boote';
    x = WAHL_X;
    dv = dvT = 0;
    live(`${wahlTitel()} ${wahlText()} ${wahlMehr()}`);
  }
  const wahlTitel = () =>
      wahl.neu ? `Neu im Hafen: ${BOOTE[bootZahl() - 1].name}` : 'Mit welchem Boot fährst du?',
    wahlText = () => {
      const b = BOOTE[wahl.i];
      return `${b.name}. ${b.text}`;
    };
  const wahlMehr = () =>
      bootZahl() >= BOOTE.length ? '' : 'Nach dieser Runde kommt ein weiteres dazu.',
    FRAGE = 'Auch Glimmer und Ausbauten beginnen dann von vorn. Sammelbuch und Boote bleiben.';
  function wahlGo(k) {
    const n = bootZahl(),
      i = (k + n) % n;
    wahl.frage = false;
    if (i === wahl.i) return;
    wahl.i = i;
    wahl.at = T;
    live(wahlText());
  }
  function wahlDone(take) {
    const w = wahl;
    if (!w) return;
    // Losfahren: Das Boot, mit dem es weitergeht, gleitet an den Steg
    const hut = w.from === 'hut',
      goes = take ? w.i : BOOTE.indexOf(bootNow()),
      shown = boardK();
    startChange(hut ? -1 : goes);
    if (shown > 0.99) {
      board.clearRect(0, 0, W, H);
      drawBoard(board);
      change.board = true;
    }
    if (take) {
      S.boot = BOOTE[w.i].id;
      store();
    }
    wahl = null;
    hot = null;
    holdPicOf(bootNow().id);
    holdInOf(bootNow().id);
    if (bootNow().id === 'drache') drachePics();
    if (hut) {
      x = w.x0;
      ui = 'hut';
      hutFocus = 'boats';
      if (take) {
        hutMsg = `${bootNow().name}. Es liegt schon am Steg für dich.`;
        hutMsgT = 5;
        talk = 1.5;
        live(hutMsg);
      }
      return;
    }
    ui = null;
    x = HOME;
    face = 1;
    turnK = 1;
    say(
      w.from === 'ende'
        ? 'Das Leuchtfeuer brennt eine Nacht. Danach braucht der Turm vier neue Stücke.'
        : 'Willkommen zurück.',
      7,
    );
  }
  // Ganz von vorn: erst fragen, dann alles auf Anfang. Es bleiben das Sammelbuch ohne die einmaligen Stücke, die Boote und die gezählten Fahrten
  function neueRunde() {
    if (!runden() || !wahl) return;
    if (!wahl.frage) {
      wahl.frage = true;
      live(FRAGE);
      return;
    }
    wahl.from = 'start';
    wahlDone(true);
    nextRound();
    S.neuesBoot = false;
    S.glimmer = shownGlim = 0;
    S.ausbauten = {};
    S.ladung = [];
    S.wrack = null;
    delete S.tipp;
    delete S.klar;
    delete S.leih;
    ST = stats();
    oil = ST.oel;
    mad = 0;
    vel = 0;
    away = false;
    if (glass) set({ glass: false });
    old = null; // der Übergang vom Hafen blendet schon
    newTrip(tripSeed());
    store();
    say(`Runde ${S.runden + 1}. Alles auf Anfang, und der Nebel ist zurück.`, 8);
  }
  const zuPics = new Map(),
    zuPic = (b) => {
      let c = zuPics.get(b.id);
      if (!c) {
        c = document.createElement('canvas');
        c.width = 116;
        c.height = 88;
        paintBoat(c.getContext('2d'), b, BOX, BOY, 0.4, 1, 0, null, 0);
        zuPics.set(b.id, c);
      }
      return c;
    }; // noch nicht freigeschaltet: still und durchsichtig
  // Wo ein Boot der Auswahl gerade liegt: das eigene kommt vom Steg, die anderen treiben von außen heran
  function glideHafen(i) {
    if (!change || change.boat < 0) return wahlBx(i);
    if (i === change.boat) return moveTo(wahlBx(i));
    return wahlBx(i) + Math.round((i < change.boat ? -46 : 46) * (1 - smooth(changeK())));
  }
  function drawHafen(c, t) {
    const n = bootZahl();
    BOOTE.forEach((b, i) => {
      if (still?.boat === i) return;
      const on = i === wahl.i,
        bx = glideHafen(i),
        by = WL - 7 + (Math.floor(t * 0.6 + i * 0.7) % 2);
      if (i >= n) {
        c.globalAlpha = 0.45;
        c.drawImage(zuPic(b), bx - BOX, by - BOY);
        c.globalAlpha = 1;
        return;
      }
      paintBoat(c, b, bx, by, t + i * 1.7, 1, 0, on ? angler : null, on ? 1.5 : 0.7);
    });
    return [-60, WL - 30, WL - 7, null, 0];
  }
  const boardK = () => clamp((T - wahl.open - BOARD_IN[0]) / BOARD_IN[1], 0, 1);
  function drawWahl() {
    drawChange();
    const k = boardK();
    if (k >= 1) drawBoard(g);
    else {
      board.clearRect(0, 0, W, H);
      drawBoard(board);
      showBoard(calm() ? k : 1 + 1.9 * (k - 1) ** 3 + 0.9 * (k - 1) ** 2);
    }
    drawVeil();
  }
  function drawBoard(c) {
    zones = [];
    const b = BOOTE[wahl.i],
      s = wahlTitel(),
      w = textW(s) + 34;
    wood(c, W / 2 - w / 2, 10, w, 20, { rope: true });
    centerText(c, s, W / 2, 14);
    BOOTE.forEach((o, i) => {
      const X = wahlBx(i) + 24,
        on = i === wahl.i;
      if (i >= bootZahl()) return;
      zone('boot' + i, X - 47, 74, 94, 92, () => {
        if (on) wahlDone(true);
        else wahlGo(i);
      });
      if (on || hot === 'boot' + i) {
        const y =
          WL - 18 - [42, 60, 54, 45, 50][i] + Math.round(Math.abs(Math.sin((T - wahl.at) * 3)) * 3);
        for (let j = 0; j < 4; j++)
          Q(c, X - 3 + j, y + j, 7 - j * 2, 1, on ? '#ffe0a0' : 'rgba(255,224,160,0.45)');
      }
    });
    const ls = wrap(wahl.frage ? FRAGE : b.text, 200),
      mehr = wahl.frage ? '' : wahlMehr(),
      h = 24 + ls.length * 11 + (mehr ? 13 : 0),
      py = Math.min(184, 233 - h);
    paper(c, W / 2 - 112, py, 224, h);
    centerText(c, wahl.frage ? 'Ganz von vorn beginnen?' : b.name, W / 2, py + 5, '#a83a2c', '');
    if (mehr) centerText(c, mehr, W / 2, py + 19 + ls.length * 11, '#8a6a4c', '');
    ls.forEach((l, i) => centerText(c, l, W / 2, py + 17 + i * 11, INK, ''));
    const by = 238,
      nr = runden() > 0;
    for (const [k, l, id, X, bw, act] of [
      ['<', '', 'links', 88, 24, () => wahlGo(wahl.i - 1)],
      [
        'Leer',
        wahl.from === 'hut' ? 'Nehmen' : 'Losfahren',
        'los',
        nr ? 126 : 185,
        110,
        () => wahlDone(true),
      ],
      ...(nr ? [['N', wahl.frage ? 'Ja, von vorn' : 'Von vorn', 'neu', 246, 108, neueRunde]] : []),
      ['>', '', 'rechts', 368, 24, () => wahlGo(wahl.i + 1)],
    ]) {
      wood(c, X, by, bw, 20, { hot: hot === id, v: 2 });
      const kw = keycap(c, X + 7, by + 4, k);
      if (l) text(c, l, X + 13 + kw, by + 4);
      zone(id, X, by, bw, 20, act);
    }
  }

  // ==================== Lagerraum: je Boot eigene Haut, eigener Aufbau, eigener Bauch ====================
  // haut(a, y, s, k, fs, f, wl): Material und Helligkeit der Bordwand. rand: Material der Reling. tuer: [Mitte y, Radius]. auf(o): Aufbau. leben(c, ds): was sich bewegt
  Object.assign(
    RAMP,
    Object.fromEntries(
      Object.entries({
        marine: '0e1022 161c36 222c50 324070 4c609a 7488ba a8bade',
        leinen: '3a3038 645458 8d8276 b5a791 d3c6ac eae0c4 fff6dc',
        jib: '2e1220 4c1e2c 6c2e38 8c3e44 b0564e d07a62 f0ac88',
        perle: '26283c 40465e 686e8a 929ab4 b8c0d6 dce2ee ffffff',
        petrol: '101a22 1a2a34 28404a 3a5a64 54808a 7ca8ac b4d4cc',
        weiss: '2a3a3c 4a605e 748c84 9cb4a8 c4d4c8 e4eee0 fffff4',
        jade: '0e2226 143236 1d4a47 2d6a60 469080 74bc9c b8ecc0',
        dachrot: '2a0e16 5e2028 7e2c34 a03c3a c4563e e2805a f8b890',
        bauch: '3a3230 6a5a40 94804c c4ac70 e0cc94 fff0c4 fffbe6',
        horn: '4a382c 7a6040 b0905c d0b67e f0e2b0 fff6d8 ffffff',
        flamme: '4e1624 8e2c34 b03c38 cc4a3c ec8048 f8c468 fff0b0',
        lack: '200c16 3a1420 5e2028 862e34 a8403a cc5e44 f0946a',
        rosa: '2e1424 562238 8c3c58 c05c7c e87a9a f8b0c0 ffe0e4',
        wandS: '10121e 191e2e 262e42 38425a 505c74 707c90 98a4b0',
        wandG: '101818 182622 24382e 364e3c 4e6a4c 6e8a60 98ae80',
        wandD: '140a12 200e18 321620 48202a 5e2e32 7a4440 9c6250',
      }).map(([k, v]) => [k, v.split(' ').map((h) => parseInt(h, 16))]),
    ),
  );
  /* gerundete Enden: r(t) fällt von 1 auf 0, je größer n, desto bauchiger */
  const rundung = (t, n) => (1 - clamp(t, 0, 1) ** n) ** (1 / n),
    deck0 = (a) => FORM0.deck(a),
    FORMEN = {
      segler: {
        x0: 12,
        x1: 250,
        rand: 238,
        deck: (a) =>
          deck0(a) - (a < 34 ? 7 * ((34 - a) / 22) ** 1.5 : 0) - (a > 226 ? (a - 226) * 0.14 : 0),
        keel: (a) =>
          a < 62
            ? 220 - 106 * ((62 - a) / 50) ** 1.25
            : a > 198
              ? 220 - 156 * ((a - 198) / 52) ** 0.85
              : 220,
      }, // schlank: langer hohler Bug, überhängendes Heck
      baum: {
        x0: 15,
        x1: 262,
        deck: (a) =>
          deck0(a) +
          (a > 186 ? (vn(a / 9, 3, 810) - 0.5) * 9 * smooth((a - 186) / 24) : 0) -
          (a < 36 ? 5 * smooth((36 - a) / 12) - (vn(a / 6, 4, 811) - 0.5) * 6 : 0),
        keel: (a) =>
          (a < 66
            ? 112 + 108 * rundung((66 - a) / 51, 2.1)
            : a > 194
              ? 84 + 136 * rundung((a - 194) / 68, 1.75)
              : 220) +
          (vn(a / 13, 5, 812) - 0.5) * 11 +
          (vn(a / 5, 6, 813) - 0.5) * 4,
      }, // ausgehöhlter Stamm
      glas: {
        x0: 14,
        x1: 264,
        deck: (a) => 104 - (a > 105 ? 13 * ((a - 105) / 157) ** 1.5 : 0),
        keel: (a) =>
          a < 64
            ? 110 + 111 * rundung((64 - a) / 50, 2.5)
            : a > 202
              ? 98 + 123 * rundung((a - 202) / 62, 2.5)
              : 221,
      }, // Hausboot: breit, rund, niedriger Bug
      drache: {
        x0: 14,
        x1: 242,
        rand: 222,
        randAb: 31,
        kielAb: 230,
        deck: (a) => deck0(Math.min(a, 222)),
        keel: (a) =>
          a < 64
            ? 94 + 126 * rundung((64 - a) / 50, 2.1)
            : a > 194
              ? 84 + 136 * rundung((a - 194) / 48, 2.2)
              : 220,
      },
    }; // die Brust steigt in den Hals, das Heck in den Schweif
  const brust = (y) => 194 + 48 * rundung((y - 84) / 136, 2.2);
  const plankHaut = (m) => (a, y, s, k, fs, f, wl) => {
    const but = Math.floor((a + k * 41) / 66),
      bx = (a + k * 41) % 66,
      g1 = vn(a / 19, s * 2.6, 760),
      worn = vn(a / 9, y / 4, 761);
    let mat = m,
      b =
        0.07 +
        (fs < 0.1 ? -0.2 : fs < 0.24 ? 0.07 : fs > 0.88 ? -0.07 : 0) +
        (g1 < 0.3 ? -0.07 : g1 > 0.74 ? 0.06 : 0) +
        (hash(k, but) - 0.5) * 0.12 +
        (bx === 0 ? -0.2 : 0);
    if ((bx === 4 || bx === 62) && fs > 0.4 && fs < 0.6) b += 0.2;
    if (worn > 0.86 && !wl) {
      mat = 'wood';
      b -= 0.02;
    }
    return [mat, b];
  };
  const bogen = (o, cy, r, mat = 'wood') => {
    const inside = (a, y, q2) =>
      y < 104 && (y > cy ? Math.abs(a - 129) < q2 : Math.hypot(a - 129, (y - cy) * 0.9) < q2);
    for (let y = cy - r - 8; y < 105; y++)
      for (let a = 104; a < 154; a++)
        if (inside(a, y, r + 4) && !inside(a, y, r))
          o.px(
            a,
            y,
            (a - 129) / 26,
            y < cy ? -0.5 : 0,
            mat,
            0.1 +
              (Math.floor(Math.atan2(y - cy, a - 129) * 4 + (y > cy ? y / 9 : 0)) % 2
                ? 0.05
                : -0.05),
          );
    o.hole((a, y) => inside(a, y, r));
  };
  const bretter = (o, x0, x1, xf, y0, mat, step = 7.5) => {
    for (let a = x0; a < x1; a++)
      for (let y = Math.floor(y0(a)); y < deckY(a) + 1; y++) {
        const fr = a >= xf,
          u = (a + Math.sin(y / 23) * 1.2) / (fr ? step - 2 : step),
          f = u - Math.floor(u),
          g1 = vn(a / 3, y / 15, 765);
        o.px(
          a,
          y,
          fr ? 0.55 : (f - 0.5) * 0.4,
          0,
          mat,
          (fr ? 0.12 : 0.05) +
            (f < 0.12 ? -0.17 : f < 0.26 ? 0.05 : 0) +
            (g1 < 0.28 ? -0.07 : g1 > 0.75 ? 0.06 : 0) -
            (y < y0(a) + 9 ? 0.16 : 0) +
            (a === xf ? 0.2 : 0),
        );
      }
  };
  const reling = (o, mat = 'ochre', posts = [196, 218, 240]) => {
    for (const a of posts)
      o.tube(
        [
          [a, deckY(a), 1.9],
          [a, deckY(a) - 13, 1.6],
        ],
        'bark',
        { b: 0.08 },
      );
    for (let i = 0; i < posts.length - 1; i++) {
      const a = posts[i],
        b = posts[i + 1];
      o.tube(
        [
          [a, deckY(a) - 11, 0.9],
          [(a + b) / 2, deckY((a + b) / 2) - 7, 0.9],
          [b, deckY(b) - 11, 0.9],
        ],
        mat,
        { b: 0 },
      );
    }
  };
  const heckseil = (o) => {
      for (const a of [70, 88])
        o.tube(
          [
            [a, deckY(a), 1.9],
            [a, deckY(a) - 13, 1.6],
          ],
          'bark',
          { b: 0.08 },
        );
      o.tube(
        [
          [70, 93, 0.9],
          [79, 97, 0.9],
          [88, 93, 0.9],
        ],
        'ochre',
      );
    },
    laternenmast = (o) =>
      o.tube(
        [
          [250, deckY(250), 2.2],
          [250, 44, 1.8],
          [253, 35, 1.5],
          [260, 33, 1.2],
          [265, 36, 1],
        ],
        'bark',
        { b: 0.08 },
      );
  const fenderBig = (o, a) => {
    const y = deckY(a) + 14;
    o.tube(
      [
        [a, deckY(a), 0.9],
        [a, y - 6, 0.9],
      ],
      'ochre',
    );
    o.ell(a, y, 5, 7, 'ochre', { tex: (u, v, x2, b) => ({ b: b % 3 === 0 ? -0.14 : 0 }) });
  };
  const rund = (o, X, Y, r, mat, m2 = 'gold') => {
    o.shade(X + 1, Y + 2, r + 4, r + 4, 0.14);
    o.ell(X, Y, r + 2.4, r + 2.4, mat, { b: 0.08 });
    o.ell(X, Y, r, r, m2, { flat: -0.3, b: 0.3 });
    for (let i = -r; i <= r; i++) {
      o.px(X, Y + i, 0, 0, 'dark', 0.06);
      o.px(X + i, Y, 0, 0, 'dark', 0.06);
    }
  };
  const AUF = {
    kutter: {
      haut: plankHaut('hull'),
      rand: ['cabin', 'cabin', 'hull'],
      tuer: [60, 17],
      lat: [265, 41],
      rauch: [111, -2],
      rumpf(o) {
        for (let a = 34; a < 58; a++)
          for (let y = 124; y < 136; y++) {
            const e = a < 36 || a > 55 || y < 125 || y > 134;
            o.px(a, y, 0, y < 126 ? -0.6 : 0, 'wood', 0.16 + slabTex(a, y).b - (e ? 0.1 : 0));
          }
        for (const [a, y] of [
          [37, 127],
          [53, 127],
          [37, 132],
          [53, 132],
        ])
          o.px(a, y, 0, -0.6, 'cream', 0.2);
        fenderBig(o, 208);
        fenderBig(o, 226);
      }, // geflickt, zwei Fender
      auf(o) {
        const roofY = (a) => 27 - (a - 86) * 0.085;
        bretter(o, 98, 176, 160, roofY, 'cabin');
        bogen(o, 60, 17);
        o.cyl(103, 4, 17, 25, 'cabin', {
          tex: (i, j) => ({
            b: (j % 6 === 0 ? -0.18 : (i + (((j / 6) | 0) % 2) * 4) % 8 === 0 ? -0.14 : 0) - 0.02,
          }),
        });
        o.cyl(100, 0, 23, 5, 'red', { tex: (i, j) => ({ b: j === 4 ? -0.2 : 0.05 }) });
        for (let a = 84; a < 190; a++) {
          const y = Math.round(roofY(a)),
            hh = 7 + Math.round(vn(a / 9, 3, 766));
          for (let j = 0; j < hh; j++)
            o.px(
              a,
              y + j,
              0,
              j < 2 ? -0.8 : j > hh - 3 ? 0.7 : 0,
              'cabin',
              (a % 17 === 0 ? -0.16 : 0) + (j < 2 ? 0.08 : -0.1),
            );
          const m = vn(a / 7, 5, 767);
          if (m > 0.42)
            for (let j = -Math.round(m * 2.4); j < 2 + m * 2; j++)
              o.px(a, y + j, 0, -0.6, 'moss', hash(a, j) * 0.16);
        }
        for (const [a, h1] of [
          [131, 9],
          [136, 12],
          [180, 9],
          [185, 7],
          [91, 8],
        ]) {
          o.tube(
            [
              [a, roofY(a), 0.7],
              [a + 1, roofY(a) - h1, 0.6],
            ],
            'leaf',
          );
          o.ell(a + 1, roofY(a) - h1, 2, 2.2, a % 3 ? 'autumn' : 'cream', { b: 0.06 });
          o.ell(a + 2, roofY(a) - h1 * 0.4, 2.2, 1.2, 'leaf');
        }
        PROP.vine(
          o,
          [
            [183, 20, 1],
            [180, 36, 0.9],
            [184, 52, 0.7],
          ],
          'leaf',
          5,
        );
        PROP.vine(
          o,
          [
            [88, 30, 0.9],
            [90, 46, 0.7],
          ],
          'autumn',
          5,
        );
        {
          const p = [];
          for (let i = 0; i <= 14; i++) {
            const a = (i / 14) * 6.2832;
            p.push([168 + Math.cos(a) * 5, 62 + Math.sin(a) * 8, 2.1]);
          }
          o.shade(171, 64, 9, 12, 0.16);
          o.tube(p, 'cream', {
            b: 0.04,
            tex: (s, l) => (Math.floor(l / 6) % 2 ? { m: 'red' } : {}),
          });
        }
        {
          const y = roofY(158) - 1;
          o.shade(158, y + 2, 14, 4, 0.16);
          o.ell(156, y - 4, 11, 5.4, 'autumn', {
            b: 0.12,
            fur: 0.06,
            tex: (u, v, a) => ({ b: a % 5 === 0 ? -0.14 : 0 }),
          });
          o.ell(167, y - 7, 5, 4.4, 'autumn', { b: 0.16 });
          for (const s of [164, 169])
            o.tube(
              [
                [s, y - 10, 1.6],
                [s + (s > 166 ? 1 : -1), y - 13, 0.6],
              ],
              'autumn',
              { b: 0.12 },
            );
          o.ell(168, y - 5, 2.4, 1.6, 'cream', { b: 0.2 });
        } // die Katze
        reling(o);
        heckseil(o);
        laternenmast(o);
      },
      leben(c) {
        const y = 20,
          w = Math.sin(T * 0.9);
        for (let k = 0; k < 13; k++)
          Q(
            c,
            146 - k * 0.8,
            y - 1 - Math.round(k * 0.5 * Math.max(0, w)) + (w < 0 ? Math.round(k * 0.4) : 0),
            2,
            2,
            k > 9 ? '#f6c878' : '#a04c2e',
          );
        for (const a of [165, 169]) Q(c, a, 13, 2, 1, '#2a121c');
        const z = (T * 0.35) % 1;
        text(c, 'z', 172 + z * 7, 2 - z * 6, `rgba(240,226,192,${(1 - z).toFixed(2)})`, '');
      },
    },
    segler: {
      form: FORMEN.segler,
      haut: (() => {
        const h = plankHaut('marine');
        return (a, y, s, k, fs, f, wl) =>
          s > 0.95 && s < 1.5 && a < 210
            ? ['gold', s < 1.08 || s > 1.4 ? -0.1 : 0.06 + (Math.floor(a / 9) % 7 === 0 ? -0.1 : 0)]
            : h(a, y, s, k, fs, f, wl);
      })(),
      rand: ['marine', 'perle', 'marine'],
      tuer: [80, 14],
      lat: [264, 57],
      wand: ['wandS', 'wandS'],
      rumpf(o) {
        rund(o, 44, 132, 6, 'gold');
      },
      auf(o) {
        const roofY = (a) => 58 - (a - 90) * 0.03;
        bretter(o, 98, 186, 168, roofY, 'cabin', 9);
        bogen(o, 80, 14);
        rund(o, 158, 80, 5.5, 'gold');
        for (let a = 86; a < 200; a++) {
          const y = Math.round(roofY(a));
          for (let j = -2; j < 6; j++)
            o.px(
              a,
              y + j,
              0,
              j < 0 ? -0.8 : j > 3 ? 0.7 : 0,
              'cabin',
              (a % 19 === 0 ? -0.16 : 0) + (j < 0 ? 0.18 : -0.1),
            );
        }
        o.cyl(168, 44, 18, 13, 'leather', {
          box: true,
          tex: (i, j) => ({ b: j % 5 === 4 ? -0.18 : i < 2 || i > 15 ? -0.08 : 0.04 }),
        });
        for (let k = 0; k < 3; k++)
          o.ell(104, 54 - k * 2.6, 10 - k, 2.6, 'ochre', {
            b: k % 2 ? -0.08 : 0.06,
            tex: (u, v, a) => ({ b: a % 3 === 0 ? -0.13 : 0 }),
          });
        o.tube(
          [
            [152, -4, 3.6],
            [152, 30, 3.8],
            [152, 57, 4.2],
          ],
          'wood',
          { tex: barkTex, b: 0.14 },
        );
        for (const y of [12, 40]) o.cyl(148, y, 9, 3, 'dark', { b: 0.14 });
        o.tube(
          [
            [152, 48, 2.2],
            [112, 46, 2.2],
            [74, 43, 1.8],
          ],
          'wood',
          { b: 0.14 },
        );
        o.shade(208, 86, 11, 5, 0.18);
        o.cyl(200, 63, 16, 23, 'leather', {
          round: 1,
          round2: 1,
          tex: (i, j) =>
            j === 5 || j === 6 || j === 17 || j === 18
              ? { m: 'stone', b: 0.06 }
              : { b: i % 5 === 0 ? -0.14 : 0.04 },
        });
        o.ell(208, 63, 7.6, 2.4, 'leather', { b: 0.16 });
        reling(o, 'perle', [220, 238]);
        heckseil(o); // Der Bug läuft in einem Schwung nach oben aus und endet in einer goldenen Schnecke. Daran hängt die Laterne
        o.tube(
          [
            [208, deckY(208) + 7.4, 7.2],
            [220, deckY(220) + 6, 6.4],
            [232, deckY(232) + 4.2, 5.6],
            [244, 67, 4.8],
            [251, 56, 3.8],
            [257, 47, 2.6],
          ],
          'marine',
          {
            b: 0.1,
            tex: (s, l) =>
              s < -0.42
                ? { m: 'perle', b: 0.1 }
                : s > 0.3 && s < 0.75
                  ? { m: 'gold', b: 0.04 }
                  : { b: s > 0.75 ? -0.14 : 0 },
          },
        );
        o.tube(
          [
            [256, 48, 2.6],
            [259, 42, 2.4],
            [264, 40, 2.2],
            [267, 44, 2],
            [265, 48, 1.7],
            [262, 46, 1.2],
          ],
          'gold',
          { b: 0.18 },
        );
        o.ell(256, 49, 3.8, 2.2, 'gold', { a: 0.5, b: 0.24 });
      },
      leben(c, ds) {
        const f = segelPics(),
          n = f.length,
          w = (Math.sin(T * 0.55) * 0.5 + 0.5) * (n - 1);
        c.drawImage(f[Math.round(w)], 0, 0);
        for (let j = 0; j < 4; j++)
          Q(c, 264 + ds(j / 4), 51 + j, 1, 1, j & 1 ? '#906434' : '#f2d27a');
        for (let k = 0; k < 7; k++) {
          const a = 96 + k * 8;
          Q(c, a, 45, 1, 6 + Math.round(Math.sin(T * 1.6 + k) * 1), 1, '#9a7454');
          Q(c, a, 44, 1, 5 + Math.round(Math.sin(T * 1.6 + k)), '#b8a890');
        }
      },
    },
    baum: {
      form: FORMEN.baum,
      haut: (a, y, s, k, fs, f, wl) => {
        const v = s * 1.15 + vn(a / 34, s * 0.8, 780) * 2.6,
          g1 = v - Math.floor(v),
          g2 = vn(a / 13, v * 3, 781);
        return [
          vn(a / 11, y / 5, 782) > 0.8 && s < 3 ? 'moss' : g2 > 0.62 ? 'wood' : 'bark',
          0.08 + (g1 < 0.16 ? -0.24 : g1 < 0.34 ? 0.08 : 0) + (g2 < 0.3 ? -0.08 : 0),
        ];
      },
      rand: ['bark', 'bark', 'bark'],
      tuer: [66, 16],
      lat: [265, 41],
      wand: ['bark', 'bark'],
      rumpf(o) {
        for (const [a, y, r] of [
          [43, 134, 7],
          [232, 108, 8],
        ]) {
          o.ell(a, y, r + 3, r + 1, 'wood', { b: 0.1 });
          o.ell(a, y, r, r - 1.5, 'dark', { flat: -0.7, b: -0.2 });
        }
        for (const [a, y, r] of [
          [52, 118, 6],
          [33, 122, 4],
          [246, 94, 5],
          [219, 98, 5],
        ]) {
          o.shade(a, y + 3, r * 1.3, 4, 0.18);
          o.ell(a, y, r, 2.8, 'ochre', { b: 0.12, clip: (p, q2) => q2 <= y + 1 });
          for (let i = -r + 1; i < r; i++) o.px(a + i, y + 2, 0, 0.3, 'cream', 0);
        }
        for (let i = 0; i < 70; i++) {
          const a = 28 + hash(i, 783) * 232,
            y = deckY(a) + 1 + hash(i, 784) * 6;
          o.ell(a, y, 3.4, 2.2, 'moss', { b: 0.04 + hash(i, 785) * 0.16 });
        }
        for (const p of [
          [
            [238, 92, 7],
            [250, 104, 6],
            [256, 128, 4.4],
            [246, 152, 3.4],
            [252, 182, 2.2],
            [246, 204, 1],
          ],
          [
            [246, 116, 5],
            [238, 146, 4],
            [226, 178, 3],
            [232, 208, 1.8],
            [226, 230, 0.8],
          ],
          [
            [204, 200, 6],
            [196, 218, 4.4],
            [202, 232, 2.4],
            [198, 242, 1],
          ],
          [
            [152, 214, 6],
            [138, 221, 4.4],
            [142, 233, 2.6],
            [136, 242, 1],
          ],
          [
            [96, 212, 6],
            [106, 221, 4.4],
            [100, 234, 2.4],
            [106, 242, 1],
          ],
          [
            [60, 200, 6],
            [48, 214, 4.4],
            [52, 230, 2.6],
            [44, 241, 1],
          ],
          [
            [26, 108, 7],
            [15, 128, 5],
            [20, 156, 3.8],
            [10, 184, 2.4],
            [15, 206, 1],
          ],
          [
            [34, 136, 5],
            [30, 170, 4],
            [36, 196, 2.8],
            [28, 222, 1.2],
          ],
        ])
          o.tube(p, 'bark', { tex: barkTex, b: 0.12 });
      },
      auf(o) {
        {
          const X = 249,
            Y = 82;
          o.shade(X - 6, Y + 6, 24, 24, 0.12);
          o.ell(X, Y, 19, 17, 'bark', {
            b: 0.08,
            tex: (u, v, a, b) => {
              const an = Math.atan2(v, u),
                d = Math.hypot(u, v) * 4 + an / 6.283 + (vn(a / 5, b / 5, 814) - 0.5) * 0.7,
                f = d - Math.floor(d);
              return { m: f > 0.6 ? 'wood' : 'bark', b: f < 0.22 ? -0.26 : f < 0.45 ? 0.08 : 0 };
            },
          });
          for (const p of [
            [
              [236, 72, 6],
              [242, 61, 5],
              [254, 62, 3.6],
              [262, 54, 1.4],
            ],
            [
              [262, 88, 5],
              [266, 100, 3.6],
              [260, 112, 2.4],
              [264, 124, 1],
            ],
            [
              [232, 92, 6],
              [242, 101, 5],
              [256, 98, 3],
            ],
          ])
            o.tube(p, 'bark', { tex: barkTex, b: 0.14 });
          for (const [a, b] of [
            [240, 68],
            [246, 65],
            [234, 74],
            [256, 70],
          ])
            o.ell(a, b, 4.4, 2.6, 'moss', { b: 0.16 });
          PROP.shroom(o, 238, 67, 4, 'red');
        } // der Knoten am Bug
        const cx = (y) => 132 + Math.sin(y / 30) * 3,
          hw = (y) => 25 + 24 * clamp((y - 20) / 84, 0, 1) ** 2.6;
        for (let y = 10; y < 106; y++)
          for (let a = Math.round(cx(y) - hw(y)); a <= cx(y) + hw(y); a++) {
            if (y > deckY(a) + 1) continue;
            const e = (a - cx(y)) / hw(y),
              v = e * 5.4 + vn(y / 26, e * 3, 786) * 1.6,
              f = v - Math.floor(v),
              g1 = vn(e * 14, y / 9, 787);
            o.px(
              a,
              y,
              e * 0.8 + (f - 0.5) * 0.35,
              0,
              g1 > 0.66 ? 'wood' : 'bark',
              0.08 + (f < 0.16 ? -0.22 : f < 0.32 ? 0.07 : 0) + (g1 < 0.3 ? -0.08 : 0),
            );
          }
        for (const p of [
          [
            [96, 100, 7],
            [84, 102, 5],
            [74, 104, 2],
          ],
          [
            [170, 92, 7],
            [186, 88, 5],
            [200, 82, 2],
          ],
          [
            [116, 40, 8],
            [98, 24, 6],
            [76, 14, 4],
          ],
          [
            [150, 42, 8],
            [172, 24, 6],
            [204, 12, 4],
          ],
          [
            [134, 30, 8],
            [138, 10, 6],
            [142, -6, 5],
          ],
        ])
          o.tube(p, 'bark', { tex: barkTex, b: 0.08 });
        bogen(o, 66, 16);
        for (const [a, b, c1] of [
          [104, 60, 5],
          [156, 78, 5],
          [160, 84, 4],
        ])
          PROP.shroom(o, a, b, c1, a > 110 ? 'ochre' : 'red');
        for (const a of [168, 180])
          o.tube(
            [
              [a, 86, 1.4],
              [a - 3, 20, 1.2],
            ],
            'wood',
            { b: 0.2 },
          );
        for (let y = 28; y < 86; y += 8)
          o.tube(
            [
              [168 - (86 - y) * 0.045, y, 1.2],
              [180 - (86 - y) * 0.045, y, 1.2],
            ],
            'wood',
            { b: 0.24 },
          ); // Leiter ins Laub
        const wolke = [
          [84, 14, 21, 11],
          [112, 8, 25, 14],
          [146, 6, 28, 15],
          [180, 10, 26, 13],
          [206, 17, 18, 10],
          [96, 24, 16, 8],
          [188, 25, 16, 7],
        ];
        for (const [a, b, r1, r2] of wolke) o.ell(a, b, r1, r2, 'autumn', { fur: 0.14, b: -0.22 });
        for (let i = 0; i < 330; i++) {
          const [a, b, r1, r2] = wolke[i % 7],
            an = hash(i, 788) * 6.283,
            d = Math.sqrt(hash(i, 789)) * 1.06,
            X = a + Math.cos(an) * r1 * d,
            Y = b + Math.sin(an) * r2 * d;
          o.ell(
            X,
            Y,
            3.6,
            2.3,
            hash(i, 790) > 0.86 ? 'ochre' : hash(i, 790) < 0.14 ? 'red' : 'autumn',
            { a: hash(i, 791) * 3, b: 0.32 - (Y + 6) * 0.012 + (hash(i, 792) - 0.5) * 0.24 },
          );
        }
        reling(o, 'moss');
        heckseil(o);
        laternenmast(o);
        PROP.vine(
          o,
          [
            [250, 40, 1],
            [248, 54, 0.9],
            [251, 66, 0.7],
          ],
          'autumn',
          5,
        );
      },
      leben(c, ds) {
        for (const [a, y, l, i] of [
          [86, 25, 10, 0],
          [160, 22, 9, 1],
          [206, 27, 12, 2],
        ]) {
          const s = Math.round(Math.sin(T * 0.9 + i * 1.6) * 1.6);
          for (let j = 0; j < l; j++) Q(c, a + Math.round((s * j) / l), y + j, 1, 1, '#523a3a');
          lampPic(c, a + s, y + l + 1, 17);
        }
        if (T % 5.3 > 0.18)
          for (const a of [229, 234]) {
            Q(c, a, 106, 2, 3, '#ffd860');
            Q(c, a + (Math.floor(T / 2.3) & 1), 107, 1, 1, '#1a1218');
          }
        for (let i = 0; i < 8; i++) {
          const u = (T * 0.07 + i / 8) % 1,
            X = 80 + hash(i, 793) * 140 - u * 26 + Math.sin(u * 14 + i) * 5,
            Y = 22 + u * 78;
          if (Y < deckY(X) - 1) Q(c, X, Y, 3, 2, ['#c87238', '#e49c4c', '#a04c2e'][i % 3]);
        }
      },
    },
    glas: {
      form: FORMEN.glas,
      haut: plankHaut('petrol'),
      rand: ['weiss', 'weiss', 'petrol'],
      tuer: [66, 15],
      lat: [265, 41],
      wand: ['wandG', 'wood'],
      rumpf(o) {
        for (let a = 72; a < 206; a++) {
          const y0 = Math.round(deckY(a)) + 8;
          for (let j = 0; j < 11; j++)
            o.px(
              a,
              y0 + j,
              0,
              j < 2 ? -0.7 : 0,
              'leather',
              slabTex(a, j + 40).b + (j === 5 ? -0.16 : 0) + ((a - 72) % 33 === 0 ? -0.2 : 0),
            );
          o.shade(a, y0 + 13, 1.5, 4, 0.14);
        }
        for (let i = 0; i < 74; i++) {
          const a = 74 + hash(i, 794) * 130,
            y = deckY(a) + 7 - hash(i, 795) * 5;
          o.ell(a, y, 3, 2, 'leaf', { a: hash(i, 796) * 3, b: 0.06 + hash(i, 797) * 0.2 });
        }
        for (let i = 0; i < 27; i++) {
          const a = 76 + i * 4.8,
            y = deckY(a) + 3 - hash(i, 798) * 5;
          o.ell(a, y, 2.4, 2.2, ['rosa', 'gold', 'cream', 'autumn', 'plum'][i % 5], { b: 0.2 });
          o.px(a, y, 0, 0, i % 5 === 1 ? 'red' : 'gold', 0.3);
        }
      },
      auf(o) {
        const x0 = 92,
          x1 = 186,
          mid = 139,
          giebel = (a) => 10 + Math.abs(a - mid) * 0.72;
        for (let a = x0; a < x1; a++)
          for (let y = Math.floor(giebel(a)); y < deckY(a) + 1; y++) {
            const g1 = vn(a / 7, y / 6, 799),
              dach = y < 44;
            o.px(
              a,
              y,
              0,
              dach ? -0.3 : 0,
              y > 88 ? 'bark' : 'glass',
              (dach ? 0.02 : -0.1) + (g1 < 0.4 ? -0.08 : g1 > 0.66 ? 0.05 : 0),
            );
          }
        PROP.pot(o, 104, 102, 10, 8, 'leaf', 9, 12);
        PROP.pot(o, 172, 100, 11, 9, 'leaf', 9, 13);
        PROP.vine(
          o,
          [
            [98, 100, 1],
            [101, 76, 1],
            [97, 52, 0.8],
          ],
          'leaf',
          4,
        );
        PROP.vine(
          o,
          [
            [178, 98, 1],
            [174, 68, 1],
            [180, 48, 0.8],
          ],
          'leaf',
          4,
        );
        PROP.vine(
          o,
          [
            [162, 100, 1],
            [160, 70, 1],
            [164, 50, 0.8],
          ],
          'leaf',
          4,
        );
        for (const [a, y] of [
          [101, 64],
          [96, 74],
          [104, 78],
          [175, 60],
          [181, 70],
          [172, 77],
          [163, 62],
          [158, 78],
        ]) {
          o.ell(a, y, 3.4, 3.2, 'red', { b: 0.24 });
          o.ell(a, y - 3, 1.6, 0.9, 'leaf', { b: 0.2 });
        }
        o.tube(
          [
            [139, 14, 0.7],
            [139, 25, 0.7],
          ],
          'ochre',
        );
        o.ell(139, 28, 9, 4, 'leather', { b: 0.1 });
        for (let i = 0; i < 12; i++)
          o.ell(130 + i * 1.6, 25 + (i % 3) * 3, 3, 2, i % 4 === 1 ? 'rosa' : 'leaf', { b: 0.16 });
        for (let k = 0; k < 5; k++)
          for (let i = 0; i < 13; i++) {
            const [a, y] = [
              [108, 62],
              [170, 58],
              [122, 34],
              [152, 34],
              [100, 88],
            ][k];
            o.px(a + 6 - (i >> 1), y - 6 + i, 0, -0.5, 'weiss', 0.2);
          }
        for (const a of [x0, 110, 152, 168, x1])
          o.tube(
            [
              [a, a === x0 || a === x1 ? 43 : giebel(a) + 1, 1.7],
              [a, deckY(a), 1.7],
            ],
            'weiss',
            { b: 0.12 },
          );
        o.tube(
          [
            [88, 45, 2.4],
            [190, 45, 2.4],
          ],
          'weiss',
          { b: 0.18 },
        );
        o.tube(
          [
            [88, 46, 2.6],
            [139, 9, 2.6],
          ],
          'weiss',
          { b: 0.14 },
        );
        o.tube(
          [
            [190, 46, 2.6],
            [139, 9, 2.6],
          ],
          'weiss',
          { b: 0.2 },
        );
        for (const a of [113, 126, 152, 165])
          o.tube(
            [
              [a, giebel(a), 1.2],
              [a, 44, 1.2],
            ],
            'weiss',
            { b: 0.06 },
          );
        o.tube(
          [
            [93, 86, 1.6],
            [110, 86, 1.6],
          ],
          'weiss',
          { b: 0.1 },
        );
        o.tube(
          [
            [152, 82, 1.6],
            [185, 80, 1.6],
          ],
          'weiss',
          { b: 0.1 },
        );
        o.ell(139, 7, 4, 3, 'gold', { b: 0.14 });
        o.tube(
          [
            [139, 6, 1.4],
            [139, -3, 0.6],
          ],
          'gold',
          { b: 0.16 },
        );
        bogen(o, 66, 15, 'weiss');
        PROP.vine(
          o,
          [
            [90, 104, 1.2],
            [87, 80, 1],
            [92, 58, 0.9],
            [100, 46, 0.7],
          ],
          'leaf',
          4,
        );
        for (const [a, y] of [
          [86, 92],
          [91, 82],
          [85, 72],
          [92, 63],
          [97, 51],
          [88, 101],
        ]) {
          o.ell(a, y, 3.4, 3.1, 'rosa', { b: 0.14 });
          o.ell(a - 0.5, y - 0.5, 1.3, 1.2, 'rosa', { b: 0.4 });
        }
        o.tube(
          [
            [212, 95, 1.2],
            [213, 66, 1.1],
            [211, 42, 1],
          ],
          'leaf',
          { b: 0.1 },
        );
        for (const [a, y, s] of [
          [217, 66, -0.5],
          [206, 76, 0.5],
        ])
          o.ell(a, y, 5, 2.2, 'leaf', { a: s, b: 0.12 });
        for (let i = 0; i < 12; i++) {
          const n = (i / 12) * 6.283;
          o.ell(211 + Math.cos(n) * 6.4, 39 + Math.sin(n) * 6.4, 3, 1.7, 'gold', { a: n, b: 0.14 });
        }
        o.ell(211, 39, 4, 4, 'leather', {
          b: -0.06,
          tex: (u, v, a, b) => ({ b: (a + b) % 2 ? -0.1 : 0.04 }),
        });
        o.shade(197, 99, 9, 4, 0.16);
        o.cyl(191, 86, 11, 11, 'stone', { b: 0.12 });
        o.tube(
          [
            [201, 93, 1.6],
            [207, 85, 1.2],
          ],
          'stone',
          { b: 0.12 },
        );
        o.tube(
          [
            [192, 86, 0.9],
            [196, 79, 0.9],
            [201, 86, 0.9],
          ],
          'stone',
          { b: 0.12 },
        ); // Gießkanne
        reling(o, 'leaf', [222, 240]);
        heckseil(o);
        laternenmast(o);
      },
      leben(c) {
        for (let i = 0; i < 13; i++) {
          const X = 96 + (Math.sin(T * 0.31 + i * 2.2) + 1) * 44,
            Y = 22 + (Math.cos(T * 0.43 + i * 1.7) + 1) * 36,
            a = Math.max(0, Math.sin(T * 1.4 + i * 2.1));
          if (Y < 10 + Math.abs(X - 139) * 0.72 + 4 || a < 0.1) continue;
          Q(c, X, Y, 2, 1, `rgba(244,255,150,${a.toFixed(2)})`);
          glow(c, Math.round(X), Math.round(Y), 7, '220,246,130', 0.04 * a);
        }
        for (const [i, col, c2] of [
          [0, '#e87a9a', '#f8b0c0'],
          [1, '#e8be68', '#fff0c0'],
        ]) {
          const X = 224 + Math.sin(T * 0.6 + i * 3) * 20,
            Y = 42 + Math.sin(T * 1.2 + i * 2) * 10,
            k = Math.floor(T * 8 + i) & 1;
          Q(c, X, Y, 1, 4, '#12101e');
          Q(c, X - 3 + k, Y - 1, 3 - k, 3, col);
          Q(c, X + 1, Y - 1, 3 - k, 3, c2);
        }
      },
      lampe(c, X, Y) {
        Q(c, X - 3, Y, 7, 2, '#75493a');
        Q(c, X - 4, Y + 2, 9, 10, 'rgba(180,220,196,0.3)');
        Q(c, X - 4, Y + 2, 1, 10, 'rgba(230,250,236,0.6)');
        for (let i = 0; i < 5; i++)
          if (Math.sin(T * 2 + i * 1.9 + X) > -0.2)
            Q(
              c,
              X - 2 + Math.round((Math.sin(T * 0.7 + i * 2) + 1) * 2.4),
              Y + 4 + i * 1.5,
              1,
              1,
              '#f4ff96',
            );
        glow(c, X, Y + 7, 26, '226,240,140', 0.045);
      },
    },
    drache: {
      form: FORMEN.drache,
      haut: (a, y, s, k, fs, f, wl) => {
        if (y > 88) {
          const d = brust(y) - a,
            w = 13 + Math.max(0, y - 110) * 0.02;
          if (d < w && a > 214)
            return [
              'bauch',
              (y % 8 < 1.3 ? -0.3 : 0.12) - (d < 1.5 ? 0.16 : 0) - Math.max(0, y - 140) * 0.005,
              0.25,
            ];
          if (d < w + 1.6 && a > 212) return ['jade', -0.26];
        }
        const h0 = y - deckY(a),
          row = Math.floor(h0 / 7),
          v = h0 / 7 - row,
          z = a + (row & 1) * 6,
          u = (z % 12) / 12 - 0.5,
          d = Math.hypot(u * 1.7, v - 0.05),
          t = hash(Math.floor(z / 12), row + 800);
        return [
          'jade',
          (d > 0.86 ? -0.24 : d > 0.66 ? 0.2 : 0.1 - v * 0.06) + (t - 0.5) * 0.2,
          u * 0.9,
        ];
      },
      rand: ['jade', 'gold', 'jade'],
      tuer: [80, 13],
      lat: [260, 57],
      wand: ['wandD', 'wandD'],
      rumpf(o) {
        // Schweif: wächst aus dem Heck. Unten laufen die Schuppen des Rumpfs weiter, nach oben werden sie zu Ringen. Die Bordkante beginnt erst davor
        const sw = [
            [30, 128, 17],
            [23, 114, 14],
            [17, 100, 10],
            [13, 87, 7],
            [13, 74, 5],
            [18, 61, 3.6],
            [24, 51, 2.6],
          ],
          haut = this.haut;
        for (const [a, y, dx, dy] of [
          [9, 106, -8, 2],
          [8, 93, -7, -1],
          [8, 80, -7, -4],
          [10, 68, -6, -6],
          [16, 57, -6, -6],
        ])
          o.tube(
            [
              [a + 4, y, 3.2],
              [a + dx * 0.4, y + dy * 0.4, 2.4],
              [a + dx, y + dy, 0.8],
            ],
            'flamme',
            { b: 0.1 },
          );
        o.tube(sw, 'jade', {
          clip: (a, y) => y < deckY(a) + 1 || (a < 18 && y < 124),
          tex: (s, l, a, y) => {
            if (y > 84) {
              const [, b, X] = haut(a, y, 0, 0, 0, 0, false);
              return { b: s > 0.62 && y < 103 ? 0.18 : b, X: X * 0.5 };
            }
            return { b: (s > 0.45 ? 0.2 : 0.08) + (Math.floor(l) % 7 < 1 && s < 0.45 ? -0.24 : 0) };
          },
        });
        o.ell(30, deckY(30) + 1, 4.4, 4.4, 'gold', { b: 0.18 });
        o.ell(30, deckY(30) + 1, 1.7, 1.7, 'dachrot', { b: 0.2 });
        o.tube(
          [
            [36, 109, 1.4],
            [105, 109, 1.4],
            [150, deckY(150) + 5, 1.4],
            [190, deckY(190) + 5, 1.4],
            [220, deckY(220) + 5, 1.4],
          ],
          'gold',
          { b: 0.06, tex: (s, l) => ({ b: Math.floor(l) % 12 < 2 ? -0.24 : 0 }) },
        );
        for (const a of [48, 82, 116, 150, 182]) {
          const y = deckY(a) + 14;
          o.shade(a + 1, y + 3, 11, 10, 0.2);
          o.ell(a, y, 8.4, 8.4, 'gold', { b: 0.02 });
          o.ell(a, y, 7, 7, 'dachrot', { b: 0.2 });
          o.ell(a, y, 3.4, 3.4, 'gold', { b: 0.2 });
          o.ell(a - 0.5, y - 0.5, 1.4, 1.4, 'horn', { b: 0.4 });
          for (let i = 0; i < 8; i++) {
            const n = (i / 8) * 6.283 + 0.39;
            o.px(a + Math.cos(n) * 5.3, y + Math.sin(n) * 5.3, 0, -0.4, 'gold', 0.3);
          }
        }
      },
      auf(o) {
        // Pagode wie draußen: schmale Wände, breite geschwungene Dächer, rechts vom Laternenlicht beschienen
        bretter(o, 98, 167, 153, () => 56, 'lack', 12);
        for (const a of [99, 153, 165])
          o.tube(
            [
              [a, 56, 2.4],
              [a, deckY(a), 2.4],
            ],
            'dachrot',
            { b: a > 150 ? 0.16 : 0 },
          );
        bogen(o, 80, 13, 'gold');
        const fenster = (x0, y0, w, h, b) => {
          for (let y = -1; y <= h; y++)
            for (let a = -1; a <= w; a++) {
              const e = a < 0 || y < 0 || a === w || y === h,
                g1 = a % 4 === 3 || y % 6 === 5;
              o.px(
                x0 + a,
                y0 + y,
                0,
                0,
                e ? 'dark' : g1 ? 'lack' : 'ochre',
                e ? 0 : g1 ? -0.06 : b - Math.abs(y - h / 2) * 0.012,
              );
            }
        };
        fenster(102, 70, 7, 23, 0.34);
        fenster(156, 68, 7, 19, 0.4);
        for (let y = 24; y < 44; y++)
          for (let a = 116; a < 149; a++)
            o.px(
              a,
              y,
              a > 141 ? 0.5 : 0,
              0,
              'lack',
              (a % 8 === 0 ? -0.14 : 0) + (a > 141 ? 0.16 : -0.04),
            );
        fenster(127, 30, 11, 9, 0.46);
        const C = 132,
          dach = (cy, h, w0, w1) => {
            for (let y = 0; y < h; y++) {
              const u = y / (h - 1),
                w = Math.round(w0 + (w1 - w0) * u ** 1.9);
              for (let i = -w; i <= w; i++) {
                const lift = Math.round(24 * Math.max(0, Math.abs(i) / w1 - 0.6) ** 1.5),
                  k = i / (0.5 + u * 0.5) / 7 + 60,
                  f = k - Math.floor(k),
                  Y = cy + y - lift,
                  li = i / w1;
                o.px(
                  C + i,
                  Y,
                  (f - 0.5) * 1.2,
                  -0.4,
                  u > 0.88 ? 'gold' : 'dachrot',
                  (f < 0.15 ? -0.22 : f > 0.42 && f < 0.62 ? 0.1 : 0) +
                    li * 0.26 +
                    (u > 0.88 ? 0.06 : (y + (Math.floor(k) & 1) * 2) % 5 === 4 ? -0.1 : 0.06),
                );
                if (y === h - 1) {
                  for (let j = 1; j < 4; j++) o.px(C + i, Y + j, 0, 0.7, 'dark', 0);
                  if (f > 0.3 && f < 0.6)
                    for (let j = 0; j < 2; j++) o.px(C + i, Y + j, 0, -0.4, 'gold', 0.3);
                }
              }
            }
            for (const s of [-1, 1]) {
              o.tube(
                [
                  [C + s * (w1 - 5), cy + h - 9, 2.4],
                  [C + s * (w1 + 1), cy + h - 13, 2.2],
                  [C + s * (w1 + 4), cy + h - 20, 1.6],
                ],
                'gold',
                { b: 0.14 + s * 0.06 },
              );
              o.ell(C + s * (w1 + 4), cy + h - 21, 2.4, 2.4, 'horn', { b: 0.14 });
            }
          };
        dach(37, 21, 17, 52);
        dach(8, 20, 3, 31);
        o.cyl(C - 6, 7, 13, 3, 'gold', { b: 0.14 });
        o.ell(C, 5, 4.4, 3.6, 'gold', { b: 0.16 });
        o.tube(
          [
            [C, 3, 2],
            [C, -4, 1.2],
          ],
          'horn',
          { b: 0.1 },
        );
        heckseil(o);
        // Hals: freier S-Bogen, dunkler Rücken, Schuppen, helle Bauchplatten
        o.tube(
          [
            [208, 112, 17],
            [226, 98, 17.5],
            [241, 78, 16],
            [240, 60, 14.5],
            [228, 46, 13],
            [218, 36, 11],
          ],
          'jade',
          {
            clip: (a, y) => y < 88 + Math.max(0, a - 206) * 0.55 && a > 199,
            b: 0.06,
            tex: (s, l) => {
              if (s > 0.38) {
                const d = Math.floor(l) % 8;
                return { m: 'bauch', b: d < 1.3 ? -0.3 : d < 3 ? 0.2 : 0.1, Y: d < 3 ? -0.3 : 0 };
              }
              if (s > 0.32) return { b: -0.3 };
              const row = Math.floor(l / 6),
                v = (l / 6) % 1,
                k = ((((s * 2.4 + (row & 1) * 0.5) % 1) + 1) % 1) - 0.5,
                d = Math.hypot(k * 1.6, v);
              return { b: d > 0.86 ? -0.22 : d > 0.62 ? 0.2 : 0.04 };
            },
          },
        );
      },
      leben(c) {
        const F = drachePics(),
          nod = Math.round(Math.sin(T * 0.8 - 0.7) * 0.8);
        c.drawImage(F.maehne[Math.floor(T * F.fps) % F.maehne.length], 0, 0);
        const zu = T % 4.7 < 0.16;
        c.drawImage(F.kopf, 0, nod);
        if (zu) {
          Q(c, 230, 33 + nod, 13, 6, '#2d6a60');
          Q(c, 230, 38 + nod, 13, 1, '#0e2226');
        } else {
          const b = Math.floor(T / 3.1) & 1;
          Q(c, 236 + b, 34 + nod, 2, 5, '#0e1820');
          glow(c, 237, 36 + nod, 9, '255,216,96', 0.035);
        }
        for (let b = 0; b < 2; b++) {
          let X = b ? 262 : 266,
            Y = (b ? 45 : 34) + nod;
          for (let k = 0; k < (b ? 34 : 20); k++) {
            if (b) {
              X += k < 8 ? 0.45 : -0.05 - (k - 8) * 0.045;
              Y += 0.92;
            } else {
              X -= k < 7 ? 0 : 0.16 * (k - 6);
              Y -= k < 12 ? 1 : 0.35;
            }
            const w = Math.sin(T * 1.8 - k * 0.26 + b * 2) * k * 0.07;
            Q(c, X + w, Y, k < 5 ? 2 : 1, 1, k > 15 ? '#fff0c4' : '#d8b870');
          }
        }
        {
          const a = (T * 0.32) % 1;
          if (a < 0.6)
            for (let i = 0; i < 4; i++)
              disc2(
                c,
                Math.round(264 + Math.sin(i * 2 + T) * 2 - a * 5),
                Math.round(29 - a * 34 - i * 3),
                2 - (i >> 1),
                `rgba(236,240,244,${(0.4 * (1 - a / 0.6)).toFixed(2)})`,
              );
        }
        {
          const s = Math.round(Math.sin(T * 1.1) * 1.4),
            X = 80,
            Y = 50;
          Q(c, X, Y - 5, 1, 5, '#906434');
          this.lampe(c, X + s, Y, 0.7);
        }
        for (let j = 0; j < 5; j++) Q(c, 260, 52 + nod + j, 1, 1, j & 1 ? '#906434' : '#f2d27a');
      },
      lampe(c, X, Y, k = 1) {
        const f = Math.floor(T * 5 + X) % 2;
        Q(c, X - 2, Y, 5, 1, '#dcb050');
        for (let j = 0; j < 9; j++) {
          const w = j === 0 || j === 8 ? 3 : 4 + (j > 1 && j < 7 ? 1 : 0);
          Q(c, X - w, Y + 1 + j, w * 2 + 1, 1, j % 3 === 2 ? '#a8403a' : '#d8583c');
          Q(c, X - 2, Y + 1 + j, 5, 1, j > 1 && j < 7 ? (f ? '#ffd27a' : '#ffc468') : '#ec8048');
        }
        Q(c, X - 2, Y + 10, 5, 1, '#dcb050');
        Q(c, X, Y + 11, 1, 4, '#dcb050');
        glow(c, X, Y + 5, Math.round(25 * k), '255,170,96', 0.05);
      },
    },
  };
  // Weiche Fläche mit gewölbtem Rand: pts ist der Umriss, r die Breite der Wölbung
  function relief(o, pts, mat, p = {}) {
    const n = pts.length,
      P = [],
      R = p.r || 6;
    for (let i = 0; i < n; i++) {
      const a = pts[(i + n - 1) % n],
        b = pts[i],
        c = pts[(i + 1) % n],
        e = pts[(i + 2) % n],
        m = Math.max(2, Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) / 2));
      for (let k = 0; k < m; k++) {
        const t = k / m,
          f = (j) =>
            0.5 *
            (2 * b[j] +
              (c[j] - a[j]) * t +
              (2 * a[j] - 5 * b[j] + 4 * c[j] - e[j]) * t * t +
              (3 * b[j] - a[j] - 3 * c[j] + e[j]) * t * t * t);
        P.push([f(0), f(1)]);
      }
    }
    const xs = P.map((q2) => q2[0]),
      ys = P.map((q2) => q2[1]);
    for (let y = Math.floor(Math.min(...ys)); y <= Math.max(...ys); y++)
      for (let x2 = Math.floor(Math.min(...xs)); x2 <= Math.max(...xs); x2++) {
        let inn = false,
          best = 1e9,
          bx = 0,
          by = 0;
        for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
          const [ax, ay] = P[i],
            [cx, cy] = P[j];
          if (ay > y !== cy > y && x2 < ((cx - ax) * (y - ay)) / (cy - ay) + ax) inn = !inn;
          const vx = cx - ax,
            vy = cy - ay,
            t = clamp(((x2 - ax) * vx + (y - ay) * vy) / (vx * vx + vy * vy || 1), 0, 1),
            dx = x2 - ax - vx * t,
            dy = y - ay - vy * t,
            d = dx * dx + dy * dy;
          if (d < best) {
            best = d;
            bx = dx;
            by = dy;
          }
        }
        if (!inn) continue;
        const d = Math.sqrt(best) || 0.01,
          k = Math.max(0, 1 - d / R) * 0.9,
          t = p.tex ? p.tex(x2, y, d) || {} : {};
        o.px(
          x2,
          y,
          (-bx / d) * k + (t.X || 0),
          (-by / d) * k + (t.Y || 0),
          t.m || mat,
          (p.b || 0) + (d < 1 ? (p.kante ?? -0.2) : 0) + (t.b || 0),
        );
      }
  }
  // Kopf und Mähne des Drachen: eigene Bilder, damit er nicken und die Mähne wehen kann. Der Kopf folgt Punkt für Punkt der kleinen Vorlage aus spiel-fundboot-boote.js, hier mal 3,5
  let dracheCache = null;
  function drachePics() {
    if (dracheCache) return dracheCache;
    const o = sculpt(270, 90),
      K = (c, r2) => [197 + c * 3.5, 1 + r2 * 3.5],
      V = (l) => l.map(([c, r2]) => K(c, r2)),
      G2 = (l) => l.map(([c, r2, w]) => [...K(c, r2), w]);
    const horn = (l, b) =>
      o.tube(G2(l), 'horn', {
        b,
        tex: (s, q2) => ({ b: (Math.floor(q2) % 5 === 0 ? -0.16 : 0) + (s < -0.4 ? -0.14 : 0.04) }),
      });
    for (const [d, b] of [
      [0, -0.04],
      [5.4, 0.08],
    ]) {
      horn(
        [
          [4.6 + d, 7.4, 3.6],
          [4 + d, 5, 3],
          [2.7 + d, 2.8, 2.3],
          [2.1 + d, 0.2, 1],
        ],
        b,
      );
      horn(
        [
          [4.3 + d, 5.2, 2.2],
          [5.5 + d, 4.2, 1.8],
          [5.9 + d, 2.6, 0.9],
        ],
        b + 0.04,
      );
    }
    // Maul, Zunge, Unterkiefer
    relief(
      o,
      V([
        [6, 12.6],
        [18.8, 12.6],
        [17, 15.2],
        [14.5, 16.6],
        [8.5, 17],
      ]),
      'lack',
      { b: -0.08, r: 5 },
    );
    o.tube(
      G2([
        [8, 15.6, 2.2],
        [11, 15.3, 2.4],
        [14, 14.8, 1.8],
        [15.8, 14.2, 1.1],
      ]),
      'flamme',
      { b: -0.2 },
    );
    relief(
      o,
      V([
        [2.6, 12],
        [6, 13.4],
        [7.8, 15.6],
        [10.6, 16.2],
        [13.8, 15.8],
        [15.8, 15.2],
        [16.3, 16.4],
        [15, 17.7],
        [12.4, 18.6],
        [9, 19.1],
        [6, 18.4],
        [3.8, 16.4],
      ]),
      'jade',
      { r: 7, b: 0.02, tex: (a, y) => ({ b: vn(a / 4, y / 3, 820) > 0.7 ? 0.07 : 0 }) },
    );
    o.tube(
      G2([
        [8.4, 18.4, 1.6],
        [12, 17.9, 1.8],
        [15.4, 16.8, 1.4],
      ]),
      'bauch',
      { b: -0.02, tex: (s, l) => ({ b: Math.floor(l) % 5 === 0 ? -0.2 : 0 }) },
    );
    const zahn = (c, r2, w, h) => {
      const [X, Y] = K(c, r2),
        n = Math.abs(h);
      for (let j = 0; j < n; j++) {
        const e = w * (1 - j / n);
        for (let i = -Math.round(e); i <= Math.round(e); i++)
          o.px(X + i - j * 0.12, Y + Math.sign(h) * j, (i / (e + 1)) * 0.5, -0.2, 'horn', 0.12);
      }
    };
    zahn(9.6, 15.9, 1.3, -5);
    zahn(12.6, 15.7, 1.2, -4);
    zahn(14.9, 15.2, 1.6, -8);
    // Oberkopf: Schädel, lange Schnauze, aufgeworfene Nase
    relief(
      o,
      V([
        [4.4, 6.9],
        [7.4, 6],
        [11, 6.2],
        [13.4, 7.9],
        [15.8, 8.7],
        [17.4, 8],
        [19, 7.4],
        [20.2, 8.5],
        [20.8, 10.2],
        [20.4, 12],
        [18.8, 13.1],
        [16.4, 12.9],
        [14, 13.5],
        [11.4, 13.1],
        [9, 13.6],
        [7, 14.3],
        [5, 14.9],
        [3, 13.6],
        [1.9, 11.2],
        [2.5, 8.6],
      ]),
      'jade',
      {
        r: 9,
        b: 0.12,
        tex: (a, y) => {
          const c = (a - 197) / 3.5,
            r2 = (y - 1) / 3.5,
            sc = c < 8.5 && ((a + (Math.floor(y / 4) & 1) * 3) % 6 === 0 || y % 4 === 0);
          return {
            b:
              (c > 12 && r2 < 9.9 ? 0.16 : 0) -
              (c < 4.2 ? 0.14 : c < 7 ? 0.05 : 0) -
              (sc ? 0.1 : 0) +
              (r2 > 12 && c > 8 ? -0.05 : 0),
          };
        },
      },
    );
    for (const [c, r2] of [
      [13.2, 10.6],
      [14.6, 10.9],
      [16, 11],
    ])
      o.tube(
        G2([
          [c + 0.5, r2 - 1.5, 0.6],
          [c - 0.1, r2, 0.9],
          [c + 0.3, r2 + 1.2, 0.6],
        ]),
        'jade',
        { b: -0.24 },
      );
    o.tube(
      G2([
        [7.6, 13.9, 1.4],
        [10.4, 13.1, 1.3],
        [14, 13.3, 1.3],
        [16.6, 12.7, 1.3],
        [19.2, 12.7, 1.2],
      ]),
      'jade',
      { b: 0.26 },
    ); // Falten und Lippe
    zahn(8.8, 13.8, 1.2, 4);
    zahn(11, 13.6, 1.8, 8);
    zahn(13.2, 13.7, 1.3, 5);
    zahn(15.3, 13.3, 1.2, 4);
    zahn(17.4, 13.2, 2, 9);
    o.ell(...K(18.6, 9.9), 4, 3.4, 'jade', { b: 0.26 });
    o.ell(...K(19.1, 10.5), 2, 1.5, 'dark', { b: -0.1 }); // Nüster
    // Auge und Braue
    relief(
      o,
      V([
        [7.6, 9],
        [10.4, 8.6],
        [13.2, 10],
        [12, 11.4],
        [9.4, 11.4],
      ]),
      'dark',
      { b: -0.1, r: 3 },
    );
    relief(
      o,
      V([
        [9.4, 9.5],
        [11, 9.4],
        [12.7, 10.2],
        [11.6, 10.9],
        [10, 10.9],
      ]),
      'gold',
      { b: 0.4, r: 9, kante: 0 },
    );
    relief(
      o,
      V([
        [4.8, 6.6],
        [7.4, 7.2],
        [10, 7.5],
        [12.6, 8.6],
        [13.9, 10],
        [11.4, 9.6],
        [8.4, 9.1],
        [6, 8.6],
      ]),
      'gold',
      { b: 0.16, r: 4, tex: (a) => ({ b: a % 5 === 0 ? -0.14 : 0.02 }) },
    );
    relief(
      o,
      V([
        [3.4, 9.6],
        [5.4, 10.6],
        [6.6, 12.4],
        [5.4, 14.4],
        [3.6, 13.8],
        [2.4, 11.8],
      ]),
      'jade',
      { b: -0.02, r: 5, kante: -0.1 },
    );
    for (const [a, b, c2, d] of [
      [3.6, 14.6, 1, 16.4],
      [4.8, 16.2, 2.8, 18.6],
      [7, 18, 5.4, 20.4],
      [9.6, 18.6, 8.6, 21],
    ]) {
      o.tube(
        G2([
          [a, b, 3],
          [(a + c2) / 2 - 0.2, (b + d) / 2, 2.4],
          [c2, d, 0.7],
        ]),
        'flamme',
        { b: 0.14 },
      );
    } // Backe und Bart
    const kopf = o.bake(
      [
        { x: 262, y: 58, z: 26, r: 44, i: 0.5 },
        { x: 236, y: -30, z: 60, r: 130, i: 0.62 },
        { x: 190, y: 0, z: 40, r: 80, i: 0.16 },
      ],
      0.2,
      0.08,
    );
    const N = 12,
      maehne = Array.from({ length: N }, (_, n) => {
        const m = sculpt(270, 110),
          ph = (n / N) * 6.283,
          lock = (X, Y, l, dir, w, i, b) => {
            const pts = [];
            for (let k = 0; k <= 5; k++) {
              const u = k / 5,
                wv = Math.sin(ph - u * 1.6 + i * 0.4) * u * u * 2.6,
                an = dir + Math.sin(u * 2.6 + i) * 0.22;
              pts.push([
                X + Math.cos(an) * l * u + Math.sin(an) * wv * 0.4,
                Y + Math.sin(an) * l * u + wv - u * u * l * 0.16,
                Math.max(0.6, w * (1 - u ** 1.6)),
              ]);
            }
            m.tube(
              pts.map(([a, y, q2]) => [a, y, q2 + 1]),
              'dark',
              { b: -0.02 },
            );
            m.tube(pts, 'flamme', {
              b,
              tex: (s, q2) => {
                const u = q2 / l;
                return {
                  b:
                    (u < 0.3 ? -0.16 : u < 0.6 ? 0.06 : u < 0.82 ? 0.24 : 0.4) +
                    (s > 0.35 ? -0.12 : s < -0.3 ? 0.08 : 0),
                };
              },
            });
          };
        const L = [
          [203, 88, 18],
          [210, 82, 22],
          [216, 74, 25],
          [220, 66, 27],
          [220, 57, 28],
          [216, 48, 30],
          [211, 40, 30],
          [207, 32, 27],
          [206, 25, 22],
        ];
        L.forEach(([X, Y, l], i) => {
          lock(X, Y + 3, l * 0.86, Math.PI - 0.42 + i * 0.03, 4.6, i + 3, -0.12);
          lock(X + 2, Y, l, Math.PI - 0.16 + i * 0.05, 4.4, i, 0.04);
        });
        for (const [d, l, i] of [
          [-2.2, 17, 0],
          [-1.75, 21, 1.4],
          [-1.25, 18, 2.8],
          [-0.8, 12, 4],
        ])
          lock(22, 52, l, d, 3.4, i, 0.1);
        return m.bake(
          [
            { x: 236, y: -30, z: 60, r: 150, i: 0.5 },
            { x: 20, y: 0, z: 40, r: 80, i: 0.4 },
          ],
          0.26,
          0.05,
        );
      });
    return (dracheCache = { kopf, maehne, fps: 2.4 });
  }
  let segelCache = null;
  function segelPics() {
    if (segelCache) return segelCache;
    return (segelCache = [0, 1, 2, 3].map((n) => {
      const o = sculpt(270, 60),
        ph = n * 0.5;
      for (let y = 0; y < 43; y++) {
        const u = (y + 60) / 104,
          l = Math.round(26 + y * 0.98 + Math.sin(u * Math.PI) * (5 + n));
        for (let i = 0; i < l; i++) {
          const v = i / l,
            a = 148 - i,
            yy = y + Math.round(-Math.sin(v * Math.PI) * 1.6),
            sx = Math.sin(v * 7 + u * 5 - ph) * 0.5,
            mx = a - 112,
            my = y - 17;
          let m = 'leinen',
            b =
              0.16 +
              v * 0.16 -
              (y > 38 ? 0.12 : 0) +
              (y % 15 === 14 ? -0.16 : 0) +
              (i > l - 3 ? 0.2 : 0);
          const d = Math.hypot(mx, my);
          if (d < 13 && Math.hypot(mx - 5, my + 3) > 10) {
            m = 'marine';
            b += 0.12;
          }
          const px = a - 128,
            py = y - 24;
          if (px >= 0 && px < 14 && py >= 0 && py < 13) {
            const e = px === 0 || px === 13 || py === 0 || py === 12;
            m = e && (px + py) % 3 === 0 ? 'dark' : ((px >> 2) + (py >> 2)) & 1 ? 'red' : 'autumn';
            b = 0.12;
          }
          o.px(a, yy, sx - 0.25, -0.2, m, b);
          o.px(a, yy + 1, sx - 0.25, -0.2, m, b);
        }
      }
      for (let y = 0; y < 50; y++) {
        const L = 158 + Math.round(y * y * 0.006),
          Rr = Math.round(204 + y * 1.06 + Math.sin((y / 50) * 3) * (2 + n));
        for (let a = L; a <= Rr; a++) {
          const v = (a - L) / (Rr - L),
            sx = Math.sin(v * 6 + y / 12 - ph) * 0.5,
            X = a - 192,
            Y = y - 24;
          let m = 'jib',
            b = 0.08 + v * 0.2 + (y % 16 === 15 ? -0.16 : 0) + (a > Rr - 2 ? 0.3 : 0);
          if (
            ((Math.abs(X) < 2 || Math.abs(Y) < 2) && Math.abs(X) + Math.abs(Y) < 10) ||
            Math.abs(X) + Math.abs(Y) < 5
          ) {
            m = 'gold';
            b = 0.3;
          }
          o.px(a, y - Math.round(v * 2), sx + 0.2, -0.2, m, b);
          o.px(a, y - Math.round(v * 2) + 1, sx + 0.2, -0.2, m, b);
        }
      }
      return o.bake(
        [
          { x: 60, y: -60, z: 110, r: 240, i: 0.5, tint: 0x5a6ea8 },
          { x: 258, y: 56, z: 30, r: 44, i: 0.6 },
          { x: 129, y: 70, z: 30, r: 40, i: 0.36 },
        ],
        0.2,
      );
    }));
  }
  // Was im Bauch nur dieses Boot hat
  const BAUCH = {
    segler(o) {
      for (const a of [190]) {
        const y = 138;
        o.tube(
          Array.from({ length: 13 }, (_, i) => [
            a + Math.cos((i / 6) * Math.PI) * 9,
            y + Math.sin((i / 6) * Math.PI) * 9,
            2.2,
          ]),
          'gold',
          { b: 0 },
        );
        o.ell(a, y, 7.4, 7.4, 'teal', {
          flat: 0.2,
          b: 0.1,
          tex: (u, v) => ({ b: v > 0.2 ? -0.1 : 0.06 }),
        });
      }
      for (const [y, r] of [
        [190, 6],
        [181, 5.4],
      ]) {
        o.tube(
          [
            [180, y + 3, r],
            [214, y - 3, r],
          ],
          'leinen',
          { b: 0, tex: (s, l) => ({ b: Math.floor(l) % 11 < 2 ? -0.2 : 0 }) },
        );
      }
    },
    baum(o) {
      for (const p of [
        [
          [58, 112, 4],
          [52, 134, 3],
          [58, 156, 2],
          [54, 172, 1],
        ],
        [
          [206, 96, 5],
          [212, 124, 3.4],
          [205, 150, 2],
          [210, 170, 1],
        ],
        [
          [116, 110, 3],
          [112, 122, 1.4],
        ],
        [
          [178, 104, 4],
          [184, 122, 2.4],
          [180, 140, 1],
        ],
      ])
        o.tube(p, 'bark', { tex: barkTex, b: 0.14 });
      for (const [a, y, r, m] of [
        [184, 193, 7, 'red'],
        [193, 195, 5, 'red'],
        [198, 190, 4, 'ochre'],
      ])
        PROP.shroom(o, a, y, r, m);
      for (let i = 0; i < 9; i++)
        o.ell(178 + hash(i, 801) * 24, 200 + hash(i, 802) * 3, 2.6, 2.2, 'leather', { b: 0.12 });
    }, // Nüsse
    glas(o) {
      for (const [a, y, n, s, l] of [
        [186, 194, 11, 15, 'leaf'],
        [199, 192, 7, 10, 'autumn'],
      ])
        PROP.pot(o, a, y, 12, 9, l, n, s);
      for (const [x0, x1, y] of [[176, 214, 158]]) {
        for (let a = x0; a < x1; a++)
          for (let j = 0; j < 4; j++)
            o.px(a, y + j, 0, j < 1 ? -0.8 : 0, 'wood', slabTex(a, j).b + 0.04);
        for (let i = 0; i < 4; i++) PROP.pot(o, x0 + 6 + i * 9, y, 6, 5, 'leaf', 5, 5);
      }
      PROP.vine(
        o,
        [
          [60, 112, 1],
          [56, 130, 0.9],
          [60, 150, 0.7],
        ],
        'leaf',
        5,
      );
      PROP.vine(
        o,
        [
          [208, 100, 1],
          [212, 120, 0.9],
          [207, 142, 0.7],
        ],
        'leaf',
        5,
      );
    },
    drache(o) {
      for (let i = 0; i < 60; i++) {
        const a = 172 + hash(i, 805) * 44,
          y = 201 - Math.max(0, 1 - Math.abs(a - 192) / 24) * 9 * hash(i, 806);
        o.ell(a, y, 2.8, 1.8, 'gold', { b: 0.06 + hash(i, 807) * 0.24 });
      }
      for (const [a, l] of [[190, 46]]) {
        const y0 = deckY(a) + 8;
        for (let y = 0; y < l; y++)
          for (let i = -8; i <= 8; i++) {
            const r = Math.hypot(i, y - l / 2);
            o.px(
              a + i,
              y0 + y,
              Math.sin(i / 3 + y / 9) * 0.3,
              0,
              y < 3 || y > l - 4 || (r < 6 && r > 3) || r < 1.6 ? 'gold' : 'lack',
              0.06,
            );
          }
      }
      o.shade(188, 196, 16, 5, 0.2);
      for (let j = 0; j < 14; j++)
        for (let i = -13 + (j >> 3); i <= 13 - (j >> 3); i++)
          o.px(
            188 + i,
            182 + j,
            i / 20,
            j < 3 ? -0.6 : 0,
            i % 9 === 0 || j === 0 || j === 5 ? 'gold' : 'lack',
            0.04,
          );
      for (let i = 0; i < 16; i++)
        o.ell(178 + hash(i, 803) * 20, 181 - hash(i, 804) * 4, 2.4, 1.6, 'gold', { b: 0.2 });
    },
  }; // die Schatztruhe des Drachen
  // ==================== Vorspann ====================
  // Ganz: Leuchtturm, das Licht erlischt, Fahrt unter Wasser, Ankunft am Steg, Titel. Wer schon gespielt hat, sieht nur Ankunft und Titel. Jede Taste und jeder Klick überspringt ihn
  let intro = null;
  const INTRO_END = 18.2,
    SHORT_AT = 11.4;
  const TITLE = 'FUNDBOOT',
    titlePics = [];
  function bakeTitle() {
    if (titlePics.length) return;
    const rope = { tex: (s, l) => ({ b: Math.floor(l / 2) % 3 === 0 ? -0.2 : 0.06 }) };
    const F = {
      F: (o) => {
        o.tube(
          [
            [7, 5, 3.4],
            [6, 18, 3.6],
            [7, 36, 3.6],
          ],
          'wood',
          { tex: barkTex, b: 0.12 },
        );
        o.tube(
          [
            [7, 6, 3.2],
            [15, 5, 3],
            [23, 6, 2.6],
          ],
          'wood',
          { tex: barkTex, b: 0.14 },
        );
        o.tube(
          [
            [7, 20, 3],
            [14, 20, 2.7],
            [19, 19, 2.4],
          ],
          'wood',
          { tex: barkTex, b: 0.12 },
        );
      },
      U: (o) => {
        o.tube(
          [
            [6, 4, 3.3],
            [6, 22, 3.5],
            [9, 33, 3.6],
            [15, 36, 3.6],
            [21, 33, 3.5],
            [24, 22, 3.4],
            [24, 4, 3.1],
          ],
          'wood',
          { tex: barkTex, b: 0.12 },
        );
      },
      N: (o) => {
        o.tube(
          [
            [6, 37, 3.4],
            [6, 20, 3.4],
            [6, 5, 3.2],
          ],
          'wood',
          { tex: barkTex, b: 0.12 },
        );
        o.tube(
          [
            [24, 37, 3.4],
            [24, 20, 3.3],
            [24, 4, 3],
          ],
          'wood',
          { tex: barkTex, b: 0.08 },
        );
        o.tube(
          [
            [6, 6, 3.1],
            [15, 21, 3.1],
            [24, 36, 3.1],
          ],
          'wood',
          { tex: barkTex, b: 0.16 },
        );
      },
      D: (o) => {
        o.tube(
          [
            [7, 5, 3.3],
            [15, 6, 3.2],
            [23, 13, 3.4],
            [24, 22, 3.5],
            [21, 31, 3.4],
            [14, 36, 3.3],
            [7, 36, 3.3],
          ],
          'wood',
          { tex: barkTex, b: 0.12 },
        );
        o.tube(
          [
            [7, 36, 3.4],
            [6, 20, 3.5],
            [7, 5, 3.4],
          ],
          'wood',
          { tex: barkTex, b: 0.14 },
        );
      },
      B: (o) => {
        o.tube(
          [
            [7, 5, 3.1],
            [16, 5, 3],
            [22, 11, 3],
            [16, 19, 2.9],
            [8, 20, 2.7],
          ],
          'wood',
          { tex: barkTex, b: 0.12 },
        );
        o.tube(
          [
            [8, 20, 2.8],
            [18, 21, 3],
            [24, 28, 3.3],
            [18, 36, 3.2],
            [7, 36, 3.2],
          ],
          'wood',
          { tex: barkTex, b: 0.12 },
        );
        o.tube(
          [
            [7, 36, 3.4],
            [6, 20, 3.4],
            [7, 5, 3.3],
          ],
          'wood',
          { tex: barkTex, b: 0.14 },
        );
      },
      O: (o) => {
        const R0 = 13.5;
        o.ell(15, 21, 15.4, 15.4, 'cream', {
          b: 0.12,
          tex: (u, v) => {
            const r = Math.hypot(u, v),
              a = Math.atan2(v, u);
            if (r < 0.52) return false;
            const k = (r - 0.76) / 0.24,
              red = ((a / Math.PI) * 2 + 8.5) % 1 < 0.46;
            return {
              m: red ? 'red' : 'cream',
              X: Math.cos(a) * k * 0.8,
              Y: Math.sin(a) * k * 0.8,
              b: red ? 0.16 : 0.12,
            };
          },
        });
        for (let k = 0; k < 4; k++) {
          const a = (k * Math.PI) / 2 + 0.36;
          o.tube(
            [
              [15 + Math.cos(a) * 15.6, 21 + Math.sin(a) * 15.6, 0.9],
              [15 + Math.cos(a + 0.7) * 17, 21 + Math.sin(a + 0.7) * 17, 0.8],
              [15 + Math.cos(a + 1.35) * 15.6, 21 + Math.sin(a + 1.35) * 15.6, 0.9],
            ],
            'paper',
            rope,
          );
        }
      },
      M: (o) => {
        o.ell(15, 21, 15.6, 15.6, 'cream', {
          b: 0.3,
          tex: (u, v) => {
            const c = [
              [-0.35, -0.3, 0.26],
              [0.3, 0.1, 0.3],
              [-0.2, 0.45, 0.2],
              [0.35, -0.5, 0.16],
              [0.05, -0.05, 0.1],
            ].some(([a, b, r]) => Math.hypot(u - a, v - b) < r);
            return { X: u * 0.5, Y: v * 0.5, b: c ? -0.06 : 0.3 };
          },
        });
      },
      T: (o) => {
        o.tube(
          [
            [3, 6, 2.9],
            [15, 5, 3.4],
            [27, 6, 2.8],
          ],
          'wood',
          { tex: barkTex, b: 0.14 },
        );
        o.tube(
          [
            [15, 6, 3.4],
            [15, 22, 3.5],
            [16, 37, 3.6],
          ],
          'wood',
          { tex: barkTex, b: 0.12 },
        );
      },
    };
    const order = ['F', 'U', 'N', 'D', 'B', 'O', 'M', 'T'];
    order.forEach((ch, i) => {
      const o = sculpt(36, 44, 2);
      F[ch](o);
      if (ch !== 'O' && ch !== 'M') {
        for (let k = 0; k < 5; k++) {
          const up3 = hash(k, i + 62) < 0.6,
            a = up3
              ? 4 + hash(i, k + 61) * 20
              : ({ F: 7, T: 15, N: k % 2 ? 6 : 24 }[ch] || 15) + (hash(i, k + 61) - 0.5) * 3,
            b = up3 ? 3 + hash(i, k + 63) * 3 : 35 + hash(i, k + 63) * 2;
          o.ell(a, b, 2 + hash(k, i + 64) * 2, 1.4, 'moss', { b: 0.1 });
        }
      }
      const im = o.bake(
          [
            { x: -4, y: -18, z: 40, r: 74, i: 1.05 },
            { x: 34, y: 60, z: 14, r: 34, i: 0.35, tint: 0x7a94d8 },
          ],
          0.16,
        ),
        c = document.createElement('canvas');
      c.width = im.width + 2;
      c.height = im.height + 2;
      const k = c.getContext('2d'),
        d = im.getContext('2d').getImageData(0, 0, im.width, im.height).data,
        on = (x2, y) =>
          x2 >= 0 && y >= 0 && x2 < im.width && y < im.height && d[(y * im.width + x2) * 4 + 3] > 0;
      k.fillStyle = '#120c1c';
      for (let y = -1; y <= im.height; y++)
        for (let x2 = -1; x2 <= im.width; x2++)
          if (!on(x2, y) && (on(x2 - 1, y) || on(x2 + 1, y) || on(x2, y - 1) || on(x2, y + 1)))
            k.fillRect(x2 + 1, y + 1, 1, 1);
      k.drawImage(im, 1, 1);
      titlePics.push(c);
    });
  }
  function startIntro(full) {
    bakeTitle();
    keys.clear();
    hold = false;
    dir = 0;
    intro = { t: full && !light() ? 0 : SHORT_AT, full: full && !light(), said: -1 };
    if (calm()) intro = { t: 15, full: false, said: -1, calm: true };
    ui = 'intro';
    sayT = 0;
    stepIntro(0);
  }
  function welcome() {
    say(
      light() && !glassAtHand()
        ? 'Es ist Tag. Willst du in den Nebel, hat der Händler etwas für dich (H).'
        : S.fahrten || S.tage
          ? 'Willkommen zurück.'
          : 'Fahr nach links hinaus und halte an, wo es schimmert.',
      7,
    );
  }
  function endIntro() {
    if (!intro) return;
    startChange(BOOTE.indexOf(bootNow()));
    intro = null;
    ui = null;
    x = HOME;
    dv = dvT = 0;
    S.intro = true;
    store();
    welcome();
    if (bootFrei()) openBoote('start');
  }
  const LINES = [
    [0.7, 4.0, 'Früher fand hier jedes Boot nach Hause.'],
    [4.9, 8.3, 'Dann ging das Licht aus. Und der Nebel behielt, was verloren ging.'],
    [9.3, 12.6, 'Bis jemand anfing, es zurückzubringen.'],
  ];
  const beamOn = () => {
      if (fin) return finBeam();
      if (!intro) return lit() && !light() ? 0.85 : 0;
      if (!intro.full) return 0;
      const t = intro.t;
      return t < 4
        ? 1
        : t < 5.1
          ? (hash(Math.floor(t * 13), 77) < 0.5 ? 0.15 : 0.9) * (1 - (t - 4) / 1.4)
          : 0;
    },
    introClear = () =>
      fin
        ? finClear()
        : !intro
          ? 0.8 * moodK.klar
          : intro.full
            ? 1 - smooth((intro.t - 3.9) / 2.2)
            : 0;
  function stepIntro(dt) {
    const I = intro;
    if (!I) return;
    I.t += dt;
    const t = I.t;
    if (I.calm) x = HOME;
    else if (I.full)
      x = t < 5.4 ? -945 + smooth(t / 6) * 14 : -931 + (HOME + 931) * smooth((t - 5.4) / 7.4);
    else x = -190 + (HOME + 190) * smooth((t - SHORT_AT) / 2.6);
    dv = dvT = I.full ? smooth((t - 5.6) / 1.5) * (1 - smooth((t - 10.1) / 1.7)) : 0;
    const l = I.full ? LINES.findIndex((v) => t >= v[0] && t < v[1]) : -1;
    if (l >= 0 && l !== I.said) {
      I.said = l;
      live(LINES[l][2]);
    }
    if (t > 13 && I.said !== 9) {
      I.said = 9;
      live('Fundboot');
    }
    if (t >= INTRO_END) endIntro();
  }
  // Was verloren ging: drei Stücke liegen am Grund, halb eingesunken. Zieht die Kamera vorbei, schimmern sie auf wie die Fundstellen im Spiel
  const RELICS = [
    ['taucherhelm', -704],
    ['nebelhorn', -356],
    ['nachtlicht', -30],
  ];
  function drawRelics(yl) {
    if (!intro || !intro.full || dv < 0.1) return;
    const G = UW.ground,
      Y0 = UY + Math.round((1 - dv) * UK.ground);
    g.save();
    g.beginPath();
    g.rect(0, yl + 2, W, H - yl);
    g.clip();
    RELICS.forEach(([id, wx], n) => {
      const f = findOf(id);
      if (!f) return;
      const lx = Math.round(G.at(wx)),
        sx = lx + off(G, x),
        im = rasterOf2(f),
        w = im.width,
        h = im.height;
      if (sx < -60 || sx > W + 60) return;
      let gr = 0;
      for (let i = 0; i < 9; i++) gr += (gy[lx + Math.round(((i - 4) * w) / 9)] || 60) / 9;
      const base = Y0 + Math.round(gr),
        y = base - h + 4,
        k = smooth(1.25 - Math.abs(sx - W / 2) / 150),
        X = Math.round(sx - w / 2),
        pu = 0.75 + 0.25 * Math.sin(T * 3 + n);
      rings(
        g,
        sx,
        y + h / 2,
        [
          [30, 0.05],
          [21, 0.08],
          [13, 0.12],
        ],
        '255,220,150',
        k * pu,
      );
      g.drawImage(rasterOfIntro(f), X, y);
      g.globalAlpha = 0.85 * k;
      g.drawImage(im, X, y);
      g.globalAlpha = 1;
      for (let i = -5; i < w + 5; i++) {
        const edge = Math.max(0, -i, i - w + 1),
          top =
            clamp(Y0 + (gy[lx - (w >> 1) + i] || 99), base - 2, base + 2) +
            Math.round(edge * 0.7 + noise(i / 4 + n * 9, 953) * 2),
          b = hash(i + n * 40, 951);
        g.fillStyle = '#0a171c';
        g.fillRect(X + i, top, 1, Math.max(1, base + 6 - top));
        g.fillStyle = b < 0.6 ? '#1a3230' : '#12262a';
        g.fillRect(X + i, top, 1, 1);
        if (b < 0.3) {
          const l = 3 + Math.floor(hash(i, n + 952) * 6);
          for (let q2 = 0; q2 < l; q2++) {
            g.fillStyle = q2 > l - 3 ? '#2c6a46' : '#143c2e';
            g.fillRect(
              X + i + Math.round(Math.sin(T * 1.2 + i + q2 * 0.4) * q2 * 0.12),
              top - q2,
              1,
              1,
            );
          }
        }
      } // Schlamm und Gras davor
      for (let i = 0; i < 7; i++) {
        const u = (T * 0.35 + i / 7 + n * 0.2) % 1;
        g.fillStyle = `rgba(255,240,190,${(0.9 * k * Math.sin(Math.PI * u)).toFixed(2)})`;
        g.fillRect(
          Math.round(sx + Math.sin(i * 2.4 + u * 4) * (w * 0.55)),
          Math.round(y + h * 0.6 - u * 34),
          1,
          i % 2 ? 1 : 2,
        );
      }
      const gl = Math.max(0, k - 0.55) * 2;
      if (gl > 0) {
        const a = X + Math.round(w * 0.68),
          b = y + 4,
          l = 1 + Math.round(3 * gl * pu);
        g.fillStyle = `rgba(255,252,226,${Math.min(1, gl).toFixed(2)})`;
        g.fillRect(a - l, b, l * 2 + 1, 1);
        g.fillRect(a, b - l, 1, l * 2 + 1);
      }
    });
    g.restore();
  }
  const relicPics = new Map(),
    rasterOf2 = (f) => {
      let c = relicPics.get(f.id);
      if (!c) relicPics.set(f.id, (c = rasterOf(f)));
      return c;
    };
  const sinkPics = new Map();
  function rasterOfIntro(f) {
    let c = sinkPics.get(f.id);
    if (c) return c;
    c = rasterOf(f);
    const k = c.getContext('2d');
    k.globalCompositeOperation = 'source-atop';
    k.fillStyle = 'rgba(12,46,54,0.55)';
    k.fillRect(0, 0, c.width, c.height);
    sinkPics.set(f.id, c);
    return c;
  }
  // Der Lichtkegel, als der Turm noch brannte: dreht sich, streift das Wasser und blendet kurz, wenn er herschaut
  function drawBeam(ywS) {
    const k = beamOn();
    if (k <= 0.02) return;
    const X = boat.beacon[0] + off(A.shore, x),
      Y = boat.beacon[1] + ywS - WL,
      a = (fin ? fin.t : intro ? intro.t : T) * (intro ? 1.05 : 0.8) + 0.5,
      c = Math.cos(a),
      front = Math.max(0, Math.sin(a));
    g.fillStyle = `rgba(255,226,150,${(0.9 * k).toFixed(2)})`;
    g.fillRect(X - 4, Y - 5, 9, 11);
    g.fillStyle = `rgba(255,250,226,${k.toFixed(2)})`;
    g.fillRect(X - 2, Y - 3, 5, 7);
    g.globalCompositeOperation = 'lighter';
    for (const s of [1, -1]) {
      const reach = c * s * 380,
        d = Math.sign(reach),
        n = Math.abs(reach),
        near = s * Math.sin(a) > 0 ? 1 : 0.55;
      for (let i = 6; i < n; i += 2) {
        const u = i / n,
          hw = Math.round(2 + i * 0.13 * (near > 0.9 ? 1.25 : 1)),
          al = 0.42 * k * near * (1 - u) ** 0.8;
        for (const [m, q2] of [
          [1, 0.45],
          [0.55, 0.6],
        ]) {
          const h = Math.round(hw * m);
          g.fillStyle = `rgba(255,218,146,${(al * q2).toFixed(3)})`;
          g.fillRect(X + d * i, Math.round(Y + i * 0.09) - h, 2, h * 2 + 1);
        }
      }
    }
    g.globalCompositeOperation = 'source-over';
    for (const [r, al] of [
      [44, 0.05],
      [28, 0.09],
      [16, 0.14],
      [9, 0.3],
    ])
      disc2(
        g,
        X,
        Y,
        Math.round(r * (0.7 + 0.6 * front ** 4)),
        `rgba(255,232,176,${(al * k * (0.5 + front ** 4)).toFixed(3)})`,
      );
  }
  function drawTitle(k0, out, ywS) {
    const w = 33,
      X0 = Math.round(W / 2 - (titlePics.length * w) / 2) - 2;
    g.globalAlpha = 0.34 * smooth(k0 / 1.2) * out;
    for (let y = 0; y < 92; y++) {
      const u = Math.abs(y - 46) / 46;
      g.fillStyle = `rgba(10,8,24,${(1 - u * u).toFixed(2)})`;
      g.fillRect(0, 26 + y, W, 1);
    }
    g.globalAlpha = 1;
    titlePics.forEach((im, i) => {
      const u = clamp((k0 - i * 0.13) / 1.1, 0, 1),
        e = 1 + 2.1 * (u - 1) ** 3 + 1.1 * (u - 1) ** 2,
        X = X0 + i * w,
        bob = u >= 1 ? Math.round(Math.sin(T * 1.2 + i * 0.6) * 1.2) : 0,
        Y = Math.round(ywS + 4 + (50 - ywS - 4) * e) + bob;
      if (u <= 0) return;
      if (i === 6) {
        g.globalAlpha = out;
        glow(g, X + 18, Y + 23, 40, '236,226,190', 0.05);
      }
      g.save();
      g.beginPath();
      g.rect(0, 0, W, ywS);
      g.clip();
      g.globalAlpha = out;
      g.drawImage(im, X, Y);
      g.restore();
      for (let r = 0; r < im.height; r++) {
        const yy = 2 * ywS - (Y + im.height - 1 - r) - 0,
          src = im.height - 1 - r;
        if (yy <= ywS || yy >= H) continue;
        const wob = Math.round(Math.sin(yy * 0.5 + T * 1.6) * Math.min(2.4, 0.4 + (yy - ywS) / 40));
        g.globalAlpha = 0.3 * out;
        g.drawImage(im, 0, src, im.width, 1, X + wob, yy, im.width, 1);
      }
      g.globalAlpha = 1;
      if (u > 0.05 && u < 0.75)
        for (let k = 0; k < 6; k++) {
          const v = (u - 0.05) / 0.7;
          g.fillStyle = `rgba(214,236,240,${(0.85 * (1 - v)).toFixed(2)})`;
          g.fillRect(
            Math.round(X + 17 + (k - 2.5) * (3 + v * 9)),
            Math.round(ywS - Math.sin(Math.PI * v) * (6 + ((k * 5) % 13))),
            1,
            2,
          );
        }
      if ((u > 0.6 && u < 1) || (u >= 1 && k0 < i * 0.13 + 3))
        for (let k = 0; k < 2; k++) {
          const v = (k0 * 0.9 + k * 0.5 + i * 0.37) % 1;
          g.fillStyle = `rgba(190,224,232,${(0.6 * (1 - v)).toFixed(2)})`;
          g.fillRect(X + 8 + k * 14, Math.round(Y + 40 + v * v * 40), 1, 2);
        }
    });
  }
  function drawIntro() {
    zones = [];
    const I = intro,
      t = I.t,
      ywS = WL - Math.round(VF.shore * dv * DUP),
      yl = Math.round(H + 6 - dv * (H + 6 - UY));
    if (I.full) drawRelics(yl);
    // Titel: Buchstabe für Buchstabe aus dem Wasser gehoben, darunter das Spiegelbild
    const t0 = I.full ? 12.6 : 13.2,
      out = smooth((INTRO_END - t) / 0.7);
    if (t > t0 || I.calm) drawTitle(I.calm ? 9 : t - t0, out, ywS);
    // Balken und Text
    const bar = I.full ? smooth(t / 0.8) * (1 - smooth((t - 12.4) / 1)) : 0;
    if (bar > 0) {
      g.fillStyle = '#05060c';
      g.fillRect(0, 0, W, Math.round((18 + 10 * smooth((t - 4.1) / 0.7)) * bar));
      const h = Math.round((38 - 28 * smooth((t - 4.1) / 0.7)) * bar);
      g.fillRect(0, H - h, W, h);
    }
    if (I.full)
      for (const [a, b, s] of LINES)
        if (t > a && t < b) {
          g.globalAlpha = Math.min(smooth((t - a) / 0.5), smooth((b - t) / 0.4));
          const ls = wrap(s, 300);
          ls.forEach((l, i) =>
            centerText(g, l, W / 2, (a < 4 ? H - 25 : 8) - (ls.length - 1) * 5.5 + i * 11),
          );
          g.globalAlpha = 1;
        }
    const hint = I.full && t < 5 ? smooth((t - 1.5) / 0.6) * smooth((5 - t) / 0.5) * 0.6 : 0;
    if (hint > 0) {
      g.globalAlpha = hint;
      const s = 'Taste: überspringen';
      text(g, s, W - textW(s) - 10, 3);
      g.globalAlpha = 1;
    }
    if (t > 15.2 && out > 0.9) {
      g.globalAlpha = 0.6 + 0.4 * Math.sin(T * 3);
      centerText(g, 'Taste drücken', W / 2, 246);
      g.globalAlpha = 1;
    }
    if ((t < 0.9 && I.full) || (!I.full && !I.calm && t < SHORT_AT + 0.6)) {
      g.fillStyle = `rgba(5,6,12,${(1 - smooth((t - (I.full ? 0 : SHORT_AT)) / (I.full ? 0.9 : 0.6))).toFixed(2)})`;
      g.fillRect(0, 0, W, H);
    }
  }
  // ==================== Das Ende: Das Leuchtfeuer brennt wieder ====================
  // S.feuer: 0 = noch nicht, 1 = steht auf dem Boot. Nach dem Anzünden beginnt die nächste Runde (nextRound)
  let fin = null;
  const FIN_END = 33,
    FIRE_X = -885,
    allPieces = () => {
      const l = IT.finds.filter((f) => f.einmalig);
      return l.length > 0 && l.every((f) => S.buch[f.id]);
    },
    lit = () => mood === 'klar' || S.klar === S.fahrten;
  function giveFire(last) {
    if (S.feuer || !allPieces()) return false;
    S.feuer = 1;
    store();
    hutMsg = `${last ? 'Das war das letzte Stück!' : 'Alle vier Stücke sind da!'} Zusammen ergeben sie ein neues Leuchtfeuer. Es steht auf deinem Boot, bring es zum Leuchtturm.`;
    hutMsgT = 14;
    talk = 3;
    live(hutMsg);
    return true;
  }
  const canLight = () => S.feuer === 1 && x < FIRE_X && ph === 'idle' && !ui && !ghostT && !light();
  function startFinale(demo) {
    bakeTitle();
    keys.clear();
    hold = false;
    dir = 0;
    vel = 0;
    fin = { t: 0, x0: demo ? -930 : x, demo: demo ? { x, face, mad, dawn } : null, said: -1 };
    ui = 'finale';
    sayT = 0;
    mad = 0;
    dv = dvT = 0;
    face = -1;
    stepFinale(0);
  }
  function endFinale() {
    const F = fin;
    if (!F) return;
    fin = null;
    ui = null;
    dv = dvT = 0;
    dawn = dawnGoal();
    moonP = moonGoal();
    veilT = T;
    if (F.demo) {
      x = F.demo.x;
      face = F.demo.face;
      mad = F.demo.mad;
      turnK = face > 0 ? 1 : 0;
      return;
    }
    {
      const n = bootZahl();
      S.runden = runden() + 1;
      nextRound();
      ST = stats();
      S.neuesBoot = bootZahl() > n;
    }
    S.klar = S.fahrten;
    x = HOME;
    face = 1;
    turnK = 1;
    mad = 0;
    vel = 0;
    oil = ST.oel;
    away = false;
    newTrip(tripSeed());
    store();
    say('Das Leuchtfeuer brennt. Heute Nacht bleibt der Nebel fern.', 8);
    openBoote('ende');
  }
  const FIN_LINES = [
    [4.2, 7.6, 'Das Licht brennt wieder.'],
    [8.4, 13.2, 'Und alle, die der Nebel behalten hatte, finden nach Hause.'],
    [18.8, 22.8, 'Danke, dass du alles zurückgebracht hast.'],
  ];
  const finBeam = () => {
      if (!fin) return 0;
      const t = fin.t;
      return t < 2.7
        ? 0
        : t < 3.5
          ? hash(Math.floor(t * 14), 79) < 0.5
            ? 0.2
            : 0.8
          : 1 - smooth((t - 6.9) / 0.6) * (1 - smooth((t - 12.2) / 0.7));
    },
    finClear = () => (!fin ? 0 : fin.t >= CUT ? 1 : smooth((fin.t - 3.8) / 3.6));
  function stepFinale(dt) {
    const F = fin;
    if (!F) return;
    F.t += dt;
    const t = F.t;
    x =
      t < CUT
        ? t < 12
          ? F.x0 + (-940 - F.x0) * smooth(t / 1.6)
          : -940 + cruise(t - 12.9, 42)
        : HOME - 84 * (1 - glide((t - CUT) / 4.4));
    if (t > 11.9) face = 1;
    turnK = clamp(turnK + (face > 0 ? dt : -dt) / 1.8, 0, 1);
    pitch += ((t > 13.2 && t < 19.4 ? 0.8 : 0) - pitch) * Math.min(1, dt * 2);
    windWeg += pitch * dt;
    if (t >= CUT) {
      turnK = 1;
      dawn = Math.max(dawn, 0.3 + 0.7 * smooth((t - 17.4) / 7));
      if (dawn > 0.5) moonP = Math.max(moonP, 0.95);
    }
    const l = FIN_LINES.findIndex((v) => t >= v[0] && t < v[1]);
    if (l >= 0 && l !== F.said) {
      F.said = l;
      live(FIN_LINES[l][2]);
    }
    if (t >= FIN_END) endFinale();
  }
  // Feuerkorb: vorn auf dem Boot, solange er noch nicht im Turm brennt
  function flame(c, X, Y, s = 1) {
    const f = Math.floor(T * 9);
    glow(c, X, Y - 3, 15 * s, '255,196,110', 0.07);
    for (let j = 0; j < 8 * s; j++) {
      const u = j / (8 * s),
        w = Math.round((u < 0.3 ? 2 + u * 3 : 3 * (1 - u)) * s),
        o = Math.round((hash(f, j >> 1) - 0.5) * 2 * u);
      Q(c, X - w + o, Y - j, w * 2 + 1, 1, u < 0.35 ? '#ffe9a8' : u < 0.7 ? '#ffb45c' : '#e8783a');
      if (u < 0.6) Q(c, X - (w >> 1) + o, Y - j, (w >> 1) * 2 + 1, 1, '#fffbe0');
    }
  }
  const fireAt = (bx) => [face > 0 ? bx + 37 : bx + 9, WL - 17];
  function drawFire(c, bx) {
    if (!(S.feuer === 1 && !(fin && fin.demo) && !fin) && !(fin && fin.t < 0.9)) return;
    const [X, Y] = fireAt(bx);
    flame(c, X, Y - 3, 1.8);
    Q(c, X - 5, Y - 3, 11, 1, '#8a7a94');
    Q(c, X - 4, Y - 2, 9, 3, '#3a2c3c');
    Q(c, X - 2, Y + 1, 5, 1, '#241a2c');
    Q(c, X - 3, Y + 2, 1, 3, '#3a2c3c');
    Q(c, X + 3, Y + 2, 1, 3, '#3a2c3c');
  }
  function drawFirePrompt() {
    drawVeil();
    if (!canLight()) return;
    const s = 'Leuchtfeuer anzünden',
      w = textW(s) + 44,
      X = Math.round(W / 2 - w / 2),
      Y = 58;
    wood(g, X, Y, w, 20, { hot: hot === 'fire' });
    keycap(g, X + 7, Y + 4, 'Leer');
    text(g, s, X + 36, Y + 4);
    zone('fire', X, Y, w, 20, () => startFinale());
  }
  // ----- Die Verlorenen: die vier Boote, die man danach selbst fahren darf, jedes mit eigenen Leuten. Erst grün und durchscheinend, im Lichtstrahl bekommen sie ihre Farben zurück -----
  const SW = 116,
    SH = 88,
    SB = 75,
    SO = 26,
    CUT = 16.9; // Größe der Bilder, Wasserlinie und Heck darin; Schnitt zum Hafen
  // x0: linker Rand am Turm, lane: wie weit vorn, hit: wann das Licht trifft, v: Tempo beim Aufbruch, bx: Liegeplatz, from/arr: Anfahrt im Hafen
  const SHIPS = [
    { x0: -18, lane: 24, hit: 7.9, v: 35, go: 0.9, bx: -21, d: 150, from: 17.6, arr: 24.2 },
    { x0: 116, lane: 38, hit: 8.9, v: 38, go: 0.5, bx: 116, d: 215, from: 17, arr: 22.8 },
    { x0: 280, lane: 30, hit: 10, v: 42, go: 0.2, bx: 45, d: 175, from: 17.3, arr: 23.5 },
    { x0: 366, lane: 14, hit: 11, v: 46, go: 0, bx: 296, d: 260, from: 16.6, arr: 21.8 },
  ];
  function person(c, x, y, coat, hi, hat, wave, up) {
    Q(c, x, y - 3, 5, 3, '#241a2c');
    Q(c, x, y - 9, 5, 6, coat);
    Q(c, x, y - 9, 1, 6, hi);
    Q(c, x + 1, y - 12, 4, 3, '#e8c8a0');
    Q(c, x, y - 14, 5, 2, hat);
    Q(c, x + 1, y - 15, 3, 1, hat);
    if (wave) {
      Q(c, x + 5, y - 12 - up, 1, 4 + up, coat);
      Q(c, x + 5 + (up ? 1 : 0), y - 13 - up, 1, 2, '#e8c8a0');
    } else Q(c, x + 5, y - 8, 1, 3, hi);
  }
  // Wer das Steuer hat. Fährt der Spieler selbst eines dieser Boote, kommt an seiner Stelle das Startboot heim
  const LEUTE = {
      segler: ['#d8583c', '#f08a60', '#e8c050'],
      baum: ['#7a5aa0', '#a884c8', '#e8dcbe'],
      glas: ['#e0a83c', '#f8d070', '#3c5a8a'],
      drache: ['#4c62a4', '#7c96cc', '#fffaec'],
      kutter: ['#5c9a6a', '#94c888', '#a04a3c'],
    },
    shipBoat = (i) => {
      const b = BOOTE[[1, 2, 3, 4][i]];
      return b.id === bootNow().id ? BOOTE[0] : b;
    };
  let shipPics = null;
  function shipPic(i, wave, ghost) {
    shipPics = shipPics || SHIPS.map(() => ({ m: mk(), gh: mk(), at: -9, key: '' }));
    const p = shipPics[i],
      b = shipBoat(i),
      up = wave ? Math.floor(T * 3.2 + i * 0.4) & 1 : 0,
      key = b.id + wave + up + ghost;
    if (key === p.key && T >= p.at && T - p.at < 0.1) return p;
    p.key = key;
    p.at = T;
    const c = p.m.getContext('2d');
    c.clearRect(0, 0, SW, SH);
    const [coat, hi, hat] = LEUTE[b.id];
    paintBoat(
      c,
      b,
      SO,
      SB - 7,
      T + i * 2.3,
      1,
      0,
      () => person(c, SO + 4, SB - 7, coat, hi, hat, wave, up),
      0,
    );
    if (ghost) {
      const k = p.gh.getContext('2d'),
        im = c.getImageData(0, 0, SW, SH),
        d = im.data;
      for (let j = 0; j < d.length; j += 4)
        if (d[j + 3]) {
          const l = Math.min(
            1,
            ((d[j] * 0.3 + d[j + 1] * 0.59 + d[j + 2] * 0.11) / 255) ** 0.8 * 1.15,
          );
          d[j] = 14 + 120 * l;
          d[j + 1] = 44 + 200 * l;
          d[j + 2] = 44 + 140 * l;
          d[j + 3] = Math.min(d[j + 3], 205);
        }
      k.putImageData(im, 0, 0);
    }
    return p;
  }
  const cruise = (t, v) => (t <= 0 ? 0 : v * (t - 1.3 * (1 - Math.exp(-t / 1.3)))),
    glide = (u) => 1 - (1 - clamp(u, 0, 1)) ** 2.4; // weich anfahren, weich ausgleiten
  const harbour = () => fin && fin.t >= CUT,
    shipAt = (s, t) =>
      t < CUT
        ? s.x0 + cruise(t - 12.7 - s.go, s.v) - 0.82 * (x + 940)
        : s.bx - s.d * (1 - glide((t - s.from) / (s.arr - s.from))) + 0.82 * (HOME - x);
  // Der Nebel weicht vom Turm aus nach außen
  const finFog = (c) => {
    if (!fin || fin.t < 3.4) return 0;
    if (fin.t >= CUT) return 1;
    const X = boat.beacon[0] + off(A.shore, x),
      R = (fin.t - 3.4) * 118 - 30;
    return smooth((R - Math.abs(c - X) + (noise(c / 30 + T * 0.4, 977) - 0.5) * 90) / 170);
  };
  function drawShips(ywS) {
    const t = fin.t;
    if (t < 3.4) return;
    [...SHIPS.keys()]
      .sort((a, b) => SHIPS[a].lane - SHIPS[b].lane)
      .forEach((i) => {
        const s = SHIPS[i],
          X = Math.round(shipAt(s, t)),
          warm = t >= CUT ? 1 : smooth((t - s.hit) / 0.9),
          a = t >= CUT ? 1 : finFog(X + 50) * (0.8 + 0.2 * warm);
        if (a <= 0.01 || X > W + 4 || X < -SW) return;
        const wv =
            t < CUT ? t > s.hit + 0.5 && t < s.hit + 3.4 : t > s.arr - 1.2 && t < s.arr + 3.5,
          pic = shipPic(i, wv, warm < 1),
          [lx, ly] = lampAt(shipBoat(i)),
          bob = Math.round(Math.sin(T * 1.1 + i * 2) * 0.9),
          Y = ywS + s.lane + bob; // Y: Wasserlinie dieses Boots
        for (const [im, k] of [
          [pic.gh, 1 - warm],
          [pic.m, warm],
        ]) {
          if (k <= 0.01) continue;
          g.globalAlpha = a * k;
          g.drawImage(im, 0, 0, SW, SB, X, Y - SB, SW, SB);
          for (let r = 1; r < 62; r++) {
            const wob = Math.round(Math.sin(r * 0.6 + T * 1.7 + i) * (0.4 + r / 18));
            g.globalAlpha = a * k * 0.42 * (1 - r / 62);
            g.drawImage(im, 0, SB - r, SW, 1, X + wob, Y + r, SW, 1);
          }
        }
        g.globalAlpha = 1;
        const v =
          t < CUT
            ? clamp((t - 12.7 - s.go) / 2, 0, 1)
            : clamp(2 * (1 - (t - s.from) / (s.arr - s.from)), 0, 1);
        for (let j = 0; j < 9; j++) {
          if (hash(j, Math.floor(T * 5) + i * 31) < 0.45) continue;
          g.fillStyle = `rgba(226,244,240,${(0.5 * a * v).toFixed(2)})`;
          g.fillRect(
            Math.round(j < 3 ? X + SO + 44 + j : X + SO + 2 - (j - 3) * 4),
            Y + (j & 1),
            j < 3 ? 1 : 3,
            1,
          );
        }
        glow(
          g,
          X + SO + lx + 1,
          Y - 5 + ly,
          17,
          warm > 0.5 ? '255,206,130' : '156,242,176',
          0.05 * a * (0.5 + Math.abs(warm - 0.5)),
        );
        const h = t - s.hit;
        if (h > 0 && h < 1.8)
          for (let k = 0; k < 16; k++) {
            const u = h / 1.8 - hash(k, i + 961) * 0.3;
            if (u < 0) continue;
            g.fillStyle = `rgba(255,232,170,${(0.95 * Math.sin(Math.PI * Math.min(1, u * 1.2))).toFixed(2)})`;
            g.fillRect(
              Math.round(X + SO + 24 + (hash(k, i + 962) - 0.5) * 54),
              Math.round(Y - 6 - u * (18 + hash(k, i + 963) * 34)),
              k % 4 ? 1 : 2,
              k % 4 ? 1 : 2,
            );
          }
      });
  } // das Grün fällt als Funken ab
  // Der Strahl sucht: Er wandert von Boot zu Boot und ruht kurz auf jedem
  function drawSearch(ywS, bX, bY) {
    const t = fin.t,
      k = smooth((t - 6.9) / 0.6) * (1 - smooth((t - 12.2) / 0.7));
    if (k <= 0.01) return;
    let tx = -40,
      ty = ywS + 10;
    const pts = [
      [6.6, -60, ywS + 6],
      ...SHIPS.map((s) => [s.hit, s.x0 + SO + 24, ywS + s.lane - 8]),
      [12.9, 560, ywS - 10],
    ];
    for (let i = 0; i < pts.length - 1; i++) {
      const [a, X0, Y0] = pts[i],
        [b, X1, Y1] = pts[i + 1];
      if (t >= a) {
        const u = smooth((t - a - 0.3) / (b - a - 0.3));
        tx = X0 + (X1 - X0) * u;
        ty = Y0 + (Y1 - Y0) * u;
      }
    }
    const L = Math.hypot(tx - bX, ty - bY),
      nx = -(ty - bY) / L,
      ny = (tx - bX) / L;
    g.globalCompositeOperation = 'lighter';
    for (const [hw, al] of [
      [30, 0.1],
      [21, 0.12],
      [11, 0.1],
    ]) {
      const P = [
          [bX + nx * 2, bY + ny * 2],
          [tx + nx * hw, ty + ny * hw * 0.5],
          [tx - nx * hw, ty - ny * hw * 0.5],
          [bX - nx * 2, bY - ny * 2],
        ],
        y0 = Math.floor(Math.min(...P.map((p) => p[1]))),
        y1 = Math.ceil(Math.max(...P.map((p) => p[1])));
      for (let y = y0; y <= y1; y++) {
        let l = 1e9,
          r = -1e9;
        for (let e = 0; e < 4; e++) {
          const [ax, ay] = P[e],
            [cx, cy] = P[(e + 1) % 4];
          if (y < ay === y < cy) continue;
          const X = ax + ((cx - ax) * (y - ay)) / (cy - ay);
          l = Math.min(l, X);
          r = Math.max(r, X);
        }
        if (r > l) {
          g.fillStyle = `rgba(255,218,146,${(al * k * (1 - 0.45 * clamp((y - bY) / (ty - bY + 1), 0, 1))).toFixed(3)})`;
          g.fillRect(Math.round(l), y, Math.max(1, Math.round(r - l)), 1);
        }
      }
      for (let yy = -Math.round(hw / 3); yy <= hw / 3; yy++) {
        const w = Math.round(hw * 1.25 * Math.sqrt(1 - (yy / (hw / 3 + 0.5)) ** 2));
        g.fillStyle = `rgba(255,224,160,${(al * k).toFixed(3)})`;
        g.fillRect(Math.round(tx) - w, Math.round(ty + 8 + yy), w * 2, 1);
      }
    }
    g.globalCompositeOperation = 'source-over';
    Q(g, bX - 4, bY - 5, 9, 11, `rgba(255,226,150,${0.9 * k})`);
    Q(g, bX - 2, bY - 3, 5, 7, `rgba(255,250,226,${k})`);
    glow(g, bX, bY, 30, '255,232,176', 0.06 * k);
  }
  // Der Händler wartet auf dem Steg und winkt mit der Laterne
  function drawKeeper(ywS) {
    const X = Math.round(boat.jetty[0] + 46 + off(A.shore, x)),
      Y = ywS - 6,
      up = Math.floor(T * 2.4) & 1,
      on = fin.t > 19.5 ? up : 0;
    Q(g, X - 3, Y - 3, 2, 3, '#241a2c');
    Q(g, X + 1, Y - 3, 2, 3, '#241a2c');
    Q(g, X - 4, Y - 11, 8, 8, '#2f6a50');
    Q(g, X + 3, Y - 11, 1, 8, '#1f4a3a');
    Q(g, X - 4, Y - 12, 8, 2, '#b8443c');
    Q(g, X - 2, Y - 10, 2, 4, '#d8983c');
    Q(g, X - 4, Y - 18, 8, 6, '#d8d4d0');
    Q(g, X - 3, Y - 18, 2, 5, '#2a2430');
    Q(g, X + 1, Y - 18, 2, 5, '#2a2430');
    Q(g, X - 4, Y - 19, 2, 1, '#2a2430');
    Q(g, X + 2, Y - 19, 2, 1, '#2a2430');
    Q(g, X - 1, Y - 13, 2, 1, '#14101c');
    Q(g, X - 3, Y - 16, 2, 1, '#f0c860');
    Q(g, X + 1, Y - 16, 2, 1, '#f0c860');
    Q(g, X - 6, Y - 13 - on * 3, 2, 5 + on * 3, '#2f6a50');
    const lx = X - 7,
      ly = Y - 17 - on * 4;
    Q(g, lx, ly - 1, 3, 1, '#12101e');
    Q(g, lx, ly, 3, 4, '#ffdf96');
    Q(g, lx + 1, ly + 1, 1, 2, '#fff4c8');
    glow(g, lx + 1, ly + 2, 13, '255,206,130', 0.07);
  }
  let veilT = -9;
  const drawVeil = () => {
    const a = 1 - smooth((T - veilT) / 1.2);
    if (a > 0.01 && T >= veilT) {
      g.fillStyle = `rgba(5,6,12,${a.toFixed(3)})`;
      g.fillRect(0, 0, W, H);
    }
  }; // nach dem Ende blendet das Spiel wieder auf
  // Alles, was in der Welt liegt, wird mitten im Bild gemalt: hinter Nebel, Gras und Bäumen im Vordergrund
  function drawFinWorld(ywS) {
    if (!fin) return;
    const t = fin.t,
      bx = bxAt(x),
      bX = boat.beacon[0] + off(A.shore, x),
      bY = boat.beacon[1];
    if (t >= 0.9 && t < 2.8) {
      const u = smooth((t - 0.9) / 1.8),
        [X0, Y0] = fireAt(bx),
        at = (v) => [X0 + (bX - X0) * v, Y0 - 4 + (bY - Y0 + 4) * v - Math.sin(Math.PI * v) * 26];
      for (let k = 14; k > 0; k--) {
        const v = u - k * 0.018;
        if (v < 0) continue;
        const [a, b] = at(v);
        g.fillStyle = `rgba(255,${200 - k * 6},${120 - k * 5},${(0.7 * (1 - k / 15)).toFixed(2)})`;
        g.fillRect(
          Math.round(a + (hash(k, Math.floor(T * 8)) - 0.5) * 3),
          Math.round(b + k * 0.3),
          k < 6 ? 2 : 1,
          k < 6 ? 2 : 1,
        );
      }
      const [a, b] = at(u);
      glow(g, Math.round(a), Math.round(b), 18, '255,214,140', 0.12);
      flame(g, Math.round(a), Math.round(b) + 3);
    }
    if (t > 3.3 && t < 5.4) {
      const u = (t - 3.3) / 2.1;
      for (const [r, a] of [
        [150, 0.05],
        [96, 0.08],
        [54, 0.12],
      ])
        disc2(
          g,
          bX,
          bY,
          Math.round(r * (0.3 + smooth(u * 2) * 0.9)),
          `rgba(255,232,176,${(a * (1 - u)).toFixed(3)})`,
        );
    }
    if (t > 4 && t < 12) {
      const X = boat.bell[0] + off(A.shore, x),
        Y = boat.bell[1] + 4;
      for (let n = 0; n < 5; n++) {
        const u = (t - 4 - n * 1.5) / 1.4;
        if (u < 0 || u >= 1) continue;
        const r = 8 + u * 26;
        for (let a = -0.7; a <= 0.7; a += 0.05)
          for (const d of [-1, 1]) {
            g.fillStyle = `rgba(255,226,160,${(0.8 * (1 - u)).toFixed(2)})`;
            g.fillRect(Math.round(X + d * Math.cos(a) * r), Math.round(Y + Math.sin(a) * r), 1, 1);
          }
      }
    } // im alten Turm schlägt die Glocke dazu
    drawShips(ywS);
    drawSearch(ywS, bX, bY);
  }
  function drawFinale() {
    zones = [];
    const t = fin.t,
      ywS = WL;
    const out = 1;
    if (t > 25) {
      drawTitle(t - 25, out, ywS);
      const k = smooth((t - 27.2) / 0.8) * out;
      if (k > 0) {
        g.globalAlpha = k;
        for (const [a, b] of [
          [-1, 0],
          [1, 0],
          [0, -1],
          [0, 1],
          [1, 1],
          [-1, 1],
        ])
          centerText(g, 'Alle wieder zu Hause.', W / 2 + a, 100 + b, '#1c1428');
        centerText(g, 'Alle wieder zu Hause.', W / 2, 100, '#fff6d8');
        const n = IT.finds.filter((f) => S.buch[f.id]).length;
        centerText(
          g,
          `${n} von ${IT.finds.length} Funden, ${S.fahrten} ${S.fahrten === 1 ? 'Fahrt' : 'Fahrten'}`,
          W / 2,
          246,
        );
        g.globalAlpha = 1;
      }
    }
    {
      const a =
        t < CUT
          ? smooth((t - CUT + 1) / 0.9)
          : Math.max(1 - smooth((t - CUT - 0.15) / 1.3), smooth((t - FIN_END + 0.9) / 0.8));
      if (a > 0.01) {
        g.fillStyle = `rgba(5,6,12,${a.toFixed(3)})`;
        g.fillRect(0, 0, W, H);
      }
    } // Abblende vor dem Hafen und am Schluss
    const bar = smooth(t / 0.8) * (1 - smooth((t - 23.4) / 1));
    if (bar > 0) {
      g.fillStyle = '#05060c';
      g.fillRect(0, 0, W, Math.round(14 * bar));
      g.fillRect(0, H - Math.round(30 * bar), W, 40);
    }
    for (const [a, b, s] of FIN_LINES)
      if (t > a && t < b) {
        g.globalAlpha = Math.min(smooth((t - a) / 0.5), smooth((b - t) / 0.4));
        centerText(g, s, W / 2, H - 21);
        g.globalAlpha = 1;
      }
  }
  // ---------- Fahrt: wo heute etwas schimmert ----------
  const DOCK = 60,
    PIER = 105,
    HOME = 109,
    FAR_X = -950,
    xOf = (d) => DOCK - (d / 100) * (DOCK - FAR_X),
    bxAt = (xx) => 196 + Math.round(PIVOT * Math.max(0, xx) + 44 * smooth(-xx / 260));
  const spotScr = (s) => s.sx + 0.82 * (80 - x),
    spotAt = (xs) => bxAt(xs) + 78 - 0.82 * (80 - xs); // so gesetzt, dass die Schnur trifft, wenn das Boot hinausfahrend bei xs hält
  const SAFE = [-190, -390, -590, -790],
    overX = () =>
      oil > 0 && mood === 'klar' ? -1 : (oil > 0 ? SAFE[ST.licht] - 60 * moodK.still : -40) - x,
    madRate = (o) =>
      Math.min(0.5, 0.004 + 0.0112 * (o / 100) ** 3) / (1 + 0.25 * clamp(ST.ruhe, 0, 4)); // bis zu welcher Stelle die Laterne den Nebel abhält; Wahnsinn je Sekunde, o Punkte dahinter
  let spots = [],
    away = false,
    note = '';
  // Am Tag: ohne Nebel, nur bis zur Boje (DAY_X), wenige einfache Funde. Tag und Nacht haben je Fahrt eigene Stellen, damit ein Wechsel nichts zurückholt
  const DAY = { weit: 32, wert: 15, stellen: 4 };
  for (const k in DAY) {
    const v = +((ITEMS || {}).tag || {})[k];
    if (Number.isFinite(v) && v >= 0) DAY[k] = v;
  }
  DAY.weit = clamp(DAY.weit, 12, 100);
  const DAY_X = DOCK - ((DOCK - FAR_X) * DAY.weit) / 100,
    tripSeed = () => S.fahrten * 7919 + 13 + (S.tage || 0) * 104729;
  let spotsDay = false,
    other = null,
    curSeed = 0,
    sun = false,
    night = false,
    edgeT = 0;
  function dayTrip(seed) {
    const r = rng(seed + 501),
      can = IT.finds.filter((f) => !f.einmalig && f.wert <= DAY.wert && autoFit([], f.id)),
      got = new Set();
    spots = [];
    for (let i = 0; i < DAY.stellen; i++) {
      const d = 7 + ((i + 0.15 + r() * 0.7) / DAY.stellen) * (DAY.weit - 8),
        l = can.filter((f) => !got.has(f.id) && d >= f.ort[0] && d <= f.ort[1]);
      let sum = l.reduce((a, f) => a + f.haeufig, 0) * r(),
        pick = null;
      for (const f of l) {
        sum -= f.haeufig;
        if (sum <= 0) {
          pick = f;
          break;
        }
      }
      if (!pick) continue;
      got.add(pick.id);
      spots.push({
        sx: spotAt(xOf(d)),
        dep: 0.63 + 0.33 * (pick.tiefe[0] + r() * (pick.tiefe[1] - pick.tiefe[0])),
        ids: [pick.id],
        heavy: pick.schwer || 0,
      });
    }
  }
  function swapSpots() {
    const keep = spots,
      m = mood,
      o = other;
    if (o) {
      spots = o;
      spotsDay = !spotsDay;
    } else newTrip(curSeed, m);
    other = keep;
    spot = null;
    if (!spotsDay && S.tipp && !spots.some((s) => s.tip)) addTip();
  }
  // Stimmung je Fahrt: etwa jede zweite ist besonders, nie zweimal dieselbe nacheinander
  const MOODS = {
    stern: 'Sternschnuppennacht! Da fällt sicher auch etwas ins Wasser.',
    still: 'Windstille. Der Nebel liegt dünn, heute kommst du weiter hinaus.',
    gluh: 'Die Glühwürmchen schwärmen. Heute schimmert es öfter.',
    klar: 'Klare Nacht. Das Leuchtfeuer hält den Nebel fern.',
  };
  const moodRaw = (n) =>
      n < 1 || hash(n, 4711) < 0.45 ? '' : Object.keys(MOODS)[Math.floor(hash(n, 4712) * 3)],
    moodOf = (n) =>
      q.has('mood') ? q.get('mood') : moodRaw(n) && moodRaw(n) === moodRaw(n - 1) ? '' : moodRaw(n);
  let mood = '';
  const moodK = { stern: 0, still: 0, gluh: 0, klar: 0 };
  if (q.get('mood') in moodK) moodK[q.get('mood')] = 1;
  // Flaschenpost: nennt eine Stelle, an der etwas Besseres liegt. Nur Stellen, die mit der jetzigen Laterne zu schaffen sind
  const MARKS = [
    [-125, 'bei der kleinen Insel'],
    [-300, 'vor dem Laternenbaum'],
    [-440, 'hinter der Insel mit dem Laternenbaum'],
    [-580, 'beim Steintor im Wasser'],
    [-690, 'am Lichterpfad'],
    [-840, 'beim alten Turm'],
  ];
  function readLetter() {
    if (S.tipp) return;
    const n = S.fahrten * 31 + Math.floor(S.glimmer),
      way = MARKS.filter((m) => m[0] >= SAFE[ST.licht] - 120),
      m = way[Math.floor(hash(n, 51) * way.length)],
      d = ((DOCK - m[0]) / (DOCK - FAR_X)) * 100,
      can = IT.finds
        .filter(
          (f) =>
            !f.einmalig &&
            f.id !== 'flaschenpost' &&
            f.wert >= 18 &&
            f.ort[0] <= d + 30 &&
            autoFit([], f.id),
        )
        .sort((a, b) => (S.buch[a.id] ? 1 : 0) - (S.buch[b.id] ? 1 : 0) || b.wert - a.wert);
    if (!can.length) return;
    const f = can[Math.floor(hash(n, 52) * Math.min(3, can.length))];
    S.tipp = { x: m[0], id: f.id };
    store();
    addTip();
    note = `Auf dem Zettel in der Flasche ist ein Kreuz: ${m[1]}.${spotsDay ? ' Such dort in der Nacht.' : ''}`;
  }
  function addTip() {
    if (spotsDay) return;
    const f = S.tipp && findOf(S.tipp.id);
    if (S.tipp && !f) S.tipp = null;
    if (f) {
      const sx = spotAt(S.tipp.x);
      spots = spots.filter((s) => Math.abs(s.sx - sx) > 24 || s.wreck);
      spots.push({ sx, dep: 0.86, ids: [f.id], heavy: Math.min(2, f.schwer || 0), tip: true });
    }
  }
  function newTrip(seed, m) {
    curSeed = seed;
    other = null;
    spotsDay = light();
    mood = m !== undefined ? m : S.klar === S.fahrten ? 'klar' : moodOf(S.fahrten);
    if (spotsDay) return dayTrip(seed);
    const r = rng(seed);
    spots = [];
    const N = clamp(12 + ST.schimmer + (mood === 'gluh' ? 3 : 0), 3, 21),
      mine = new Set([
        ...Object.keys(S.buch),
        ...S.ladung.map((o) => o.id),
        ...(S.wrack ? S.wrack.ids : []),
      ]),
      room4 = IT.finds.filter((f) => autoFit([], f.id)),
      free = (f) => !f.einmalig || !mine.has(f.id);
    for (let i = 0; i < N + 2; i++) {
      const d = i < N ? 5 + ((i + 0.15 + r() * 0.7) / N) * 86 : 92.5 + (i - N) * 4 + r() * 1.8,
        can = room4.filter((f) => free(f) && d >= f.ort[0] && d <= f.ort[1]);
      let sum = can.reduce((a, f) => a + f.haeufig, 0) * r(),
        pick = null;
      for (const f of can) {
        sum -= f.haeufig;
        if (sum <= 0) {
          pick = f;
          break;
        }
      }
      if (!pick) continue;
      mine.add(pick.id);
      const z = pick.tiefe[0] + r() * (pick.tiefe[1] - pick.tiefe[0]);
      spots.push({
        sx: spotAt(xOf(d)),
        dep: 0.63 + 0.33 * z,
        ids: [pick.id],
        heavy: pick.schwer || 0,
      });
    }
    if (S.wrack && S.wrack.ids.some(findOf))
      spots.push({
        sx: spotAt(S.wrack.x),
        dep: 0.86,
        ids: [...S.wrack.ids],
        heavy: 1,
        wreck: true,
      });
    const r2 = rng(seed + 99),
      put2 = (a, b, o) => {
        for (let k = 0; k < 12; k++) {
          const sx = spotAt(xOf(a + r2() * (b - a)));
          if (spots.some((s) => Math.abs(s.sx - sx) < 20)) continue;
          spots.push({ sx, heavy: 0, ...o });
          return;
        }
      };
    for (const f of room4)
      if (mood && f.stimmung === mood)
        for (let k = 0; k < 2; k++)
          put2(k ? 40 : 16, k ? 88 : 40, {
            dep: 0.8 + r2() * 0.12,
            ids: [f.id],
            heavy: Math.min(2, f.schwer || 0),
          });
    if (q.has('angler') || (S.fahrten >= 2 && r2() < 0.5)) {
      const far = spotAt(SAFE[ST.licht] - 80),
        can = spots.filter(
          (s) => !s.wreck && s.sx > far && s.sx < spotAt(-90) && !(findOf(s.ids[0]) || {}).einmalig,
        ),
        s = can[Math.floor(r2() * can.length)];
      if (s)
        Object.assign(s, {
          ids: [],
          heavy: 0,
          fake: true,
          sx0: s.sx,
          w: r2() * 6,
          dep: 0.76 + r2() * 0.12,
        });
    }
    addTip();
  }
  newTrip(q.has('seed') ? +q.get('seed') : Date.now() & 0xffffff);
  // ---------- Bergen ----------
  let ph = 'idle',
    pt = 0,
    dep = 0,
    hold = false,
    spot = null,
    tension = 0,
    jerk = 0,
    jerkIn = 2,
    vel = 0,
    hangSpot = null,
    splashes = [],
    ghostT = 0,
    bellOff = false,
    homeward = false;
  settleCargo();
  shownGlim = S.glimmer;
  const go = (p) => {
      ph = p;
      pt = 0;
    },
    lureScr = () => {
      const bx = bxAt(x);
      return face > 0 ? bx + 5 - 38 : bx + 41 + 38;
    },
    tol = () => 0.04 + 0.013 * ST.haken,
    sight = () => (light() ? 240 : oil > 0 ? [75, 115, 165, 240][ST.licht] : 28);
  const nearSpot = () => {
    const l = lureScr();
    let best = null,
      bd = 20;
    for (const s of spots) {
      const d = Math.abs(spotScr(s) - l);
      if (d < bd) {
        bd = d;
        best = s;
      }
    }
    return best;
  };
  function rodNow() {
    const S1 = (v) => smooth(v);
    if (ph === 'cast')
      return pt < 0.4
        ? { st: 'idle', th: 0.58 + 1.32 * S1(pt / 0.4), bend: 0 }
        : {
            st: 'fly',
            u: clamp((pt - 0.4) / 0.6, 0, 1),
            th: 1.9 - 1.55 * S1((pt - 0.4) / 0.4),
            bend: 2 * Math.sin(Math.PI * clamp((pt - 0.4) / 0.4, 0, 1)),
          };
    if (ph === 'sink')
      return {
        st: 'out',
        k: 0,
        th: 0.5,
        bend: 0.5,
        sag: 3,
        dep,
        under: false,
        bob: Math.round(Math.sin(T * 2) * 0.6),
      };
    if (ph === 'bite' && enc) return encRod();
    if (ph === 'haul')
      return {
        st: 'out',
        k: smooth(1 - dep / 0.4),
        th: 0.62 + (jerk > 0 ? Math.sin(T * 40) * 0.05 : 0.1),
        bend: 2 + tension * 4 + (jerk > 0 ? Math.sin(T * 31) : 0),
        sag: 0,
        dep,
        under: true,
        bob: 0,
      };
    if (ph === 'back')
      return {
        st: 'out',
        k: smooth(pt / 0.5),
        th: 0.7,
        bend: 0.5,
        sag: 0,
        dep: dep * (1 - smooth(pt / 0.5)),
        under: false,
        bob: 0,
      };
    if (ph === 'hang')
      return { st: 'hang', th: 1.08 - 0.18 * S1(pt / 0.4), bend: 1.5, hl: S1(pt / 0.5) };
    return { st: 'idle', th: 0.58, bend: 0 };
  }
  function pressLine() {
    if (ui || ghostT) return;
    if (canLight()) return startFinale();
    if (ph === 'idle') {
      if (Math.abs(vel) > 14) return say('Erst anhalten, dann auswerfen.');
      if (x > DOCK) return say('So nah am Steg liegt nichts. Fahr nach links hinaus.');
      spot = nearSpot();
      dep = 0;
      vel = 0;
      dvT = 1;
      go('cast');
      sound.play('cast');
    }
  }
  function stepGame(dt) {
    for (const k in moodK) moodK[k] = clamp(moodK[k] + (mood === k ? dt : -dt) / 3, 0, 1);
    if (note) {
      say(note, 9);
      note = '';
    }
    for (const s of spots)
      if (s.fake && s !== spot) {
        s.w += dt;
        s.sx = s.sx0 + Math.sin(s.w * 0.55) * 13;
      } // der falsche Schimmer wandert: daran erkennt man ihn
    pt += dt;
    sound.dive(dvT === 1 && ph !== 'cast');
    splashes = splashes.filter((s) => T - s.t < 0.9);
    if (ghostT) {
      ghostT += dt;
      mad = 1;
      x = clamp(x - 5 * dt, FAR_X, 111);
      if (ghostT > 4.8) {
        ghostT = 0;
        mad = 0;
        x = HOME;
        vel = 0;
        face = 1;
        oil = ST.oel;
        away = false;
        const broken = shatterGlass() && light();
        newTrip((S.fahrten++, tripSeed()));
        say(
          (broken ? 'Das Mondglas ist zersprungen, es ist Tag. ' : '') +
            (S.wrack
              ? 'Du wachst am Steg auf. Die Ladung liegt noch dort draußen und schimmert grün.'
              : 'Du wachst am Steg auf.'),
          7,
        );
      }
      return;
    }
    const day = light();
    if (ph === 'idle' && day !== spotsDay) swapSpots();
    const atEdge = day && ph === 'idle' && dir < 0 && x >= DAY_X - 3 && x < DAY_X + 3;
    if (atEdge && T > edgeT) {
      edgeT = T + 9;
      say(
        glassAtHand()
          ? 'Hinter der Boje hängt auch am Tag Nebel. Mit dem Mondglas (M) wird es Nacht.'
          : 'Hinter der Boje hängt auch am Tag Nebel. Der Händler hat etwas, das dich hineinbringt.',
        6,
      );
    }
    const want =
      ph === 'idle' && !ui
        ? day && x < DAY_X - 3
          ? 78
          : dir *
            (day && dir < 0 ? clamp((x - DAY_X) / 14, 0, 1) : 1) *
            31 *
            (1 + 0.18 * clamp(ST.tempo, 0, 3))
        : 0;
    vel += (want - vel) * (1 - Math.exp(-dt * (want ? 2.2 : 3.5)));
    x = clamp(x + vel * dt, FAR_X, 111);
    if (x >= 111 || x <= FAR_X) vel = 0;
    if (Math.abs(vel) > 4) face = vel > 0 ? 1 : -1;
    sound.sail(Math.abs(vel) / 31, !bootNow().segelt);
    windWeg += pitch * dt;
    turnK = clamp(turnK + (face > 0 ? dt : -dt) / 1.8, 0, 1);
    pitch += (clamp(Math.abs(vel) / 34, 0, 1) - pitch) * Math.min(1, dt * 3);
    if (ph === 'cast' && pt > 1) {
      splashes.push({ t: T, big: 1 });
      sound.play('splash');
      go('sink');
    } else if (ph === 'sink') {
      const inWin = spot && Math.abs(dep - spot.dep) < tol();
      if (hold) dep = Math.min(1, dep + dt * (dep < 0.55 ? 0.5 : 0.13));
      else if (inWin && dep > 0.5 && spot.fake) {
        hold = false;
        startEnc();
        go('bite');
      } else if (inWin && dep > 0.5) {
        hangSpot = spot;
        tension = 0;
        jerk = 0;
        jerkIn = 0.9;
        splashes.push({ t: T, big: 0.5 });
        sound.play('bite');
        go('haul');
        say(
          spot.heavy
            ? 'Etwas hängt am Haken! Halten zieht. Ruckt es, kurz loslassen.'
            : 'Etwas hängt am Haken! Halten zieht es herauf.',
          4,
        );
      } else if (pt > 0.5) {
        dep -= dt * (dep < 0.5 ? 0.4 : 0.09);
        if (dep <= 0.02) {
          dvT = 0;
          go('back');
        }
      }
    } else if (ph === 'haul') {
      const hv = hangSpot.heavy;
      if (hv) {
        if (jerk > 0) {
          jerk -= dt;
          if (jerk <= 0) jerkIn = 1.5 + Math.random() * 1.5 - hv * 0.25;
        } else if ((jerkIn -= dt) <= 0) {
          jerk = 0.7 + hv * 0.15;
          sound.play('jerk');
        }
      }
      if (hold) sound.reel(jerk > 0 ? 1 : 0);
      if (hold) dep -= dt * (dep < 0.5 ? 0.42 : jerk > 0 ? 0.03 : 0.17 - hv * 0.02);
      tension = clamp(
        tension + dt * (hold && jerk > 0 ? (0.9 + hv * 0.25) / (1 + 0.25 * ST.schnur) : -0.7),
        0,
        1,
      );
      if (tension >= 1) {
        say('Losgerissen. Es sinkt zurück und schimmert weiter.', 4);
        hangSpot = null;
        dvT = 0;
        sound.play('lost');
        go('back');
      } else if (dep <= 0.02) {
        splashes.push({ t: T, big: 1 });
        sound.play('splash');
        sound.play('catch');
        dvT = 0;
        go('hang');
        landed();
      }
    } else if (ph === 'bite') {
      stepEnc(dt);
    } else if (ph === 'back' && pt > 0.5) {
      dep = 0;
      hangSpot = null;
      go('idle');
    } else if (ph === 'hang' && pt > 1.3) {
      const s = hangSpot;
      hangSpot = null;
      go('idle');
      if (s) openPack(s.ids, s);
    }
    // Öl, Nebel und die Seele des Boots
    const out = x < PIER;
    if (out) {
      away = true;
      if (day && !sun) {
        sun = true;
        S.tage = (S.tage || 0) + 1;
        store();
        if (!night) say('Ruhiges Wasser, kein Nebel. Bis zur Boje kannst du fahren.', 6);
      }
      if (!day && !night) {
        night = true;
        S.fahrten++;
        store();
        if (S.feuer === 1 && !day)
          say('Das Leuchtfeuer flackert. Es will zum Leuchtturm, ganz nach links.', 7);
        else if (mood && !day) say(MOODS[mood], 7);
      }
      oil = Math.max(0, oil - dt * (day ? 0 : 1));
      if (!day && oil > 0 && oil < 25 && oil + dt >= 25)
        say('Das Öl geht zur Neige. Zeit umzukehren.', 5);
    } else {
      sun = night = false;
      oil = Math.min(ST.oel, oil + dt * 60);
      if (away) {
        away = false;
        homeward = false;
        const broken = shatterGlass() && light();
        newTrip(tripSeed());
        if (broken)
          say(
            `Das Mondglas ist zersprungen, es ist wieder Tag. ${S.ladung.length ? 'In der Hütte kannst du alles zurückgeben (H).' : 'Der Händler hat noch eins für dich (H).'}`,
            7,
          );
        else if (S.ladung.length) say('Am Steg. In der Hütte kannst du alles zurückgeben (H).', 6);
      }
    }
    // Gefahr: Der Nebel wird nach links immer dichter. Jede Lampenstufe hält ihn bis zu ihrer Grenze ab (SAFE), dahinter steigt der Wahnsinn mit jedem Stück Weg steil an
    const over = overX(),
      m0 = mad;
    if (!q.has('mad'))
      mad = clamp(mad + (over > 0 && out && !day ? dt * madRate(over) : -dt / 7), 0, 1);
    if (m0 < 0.15 && mad >= 0.15 && out)
      say(
        oil > 0 && ST.licht < 3
          ? 'Die Laterne flackert. Für so dichten Nebel ist sie zu schwach.'
          : 'Die Laterne flackert. Der Nebel greift nach dem Boot.',
        5,
      );
    if (mad >= 1) loseBoat();
  }
  function landed() {
    spots = spots.filter((o) => o !== hangSpot);
    if (hangSpot && hangSpot.tip) {
      S.tipp = null;
      store();
    }
    if (hangSpot && hangSpot.ids.includes('flaschenpost')) readLetter();
  }
  function loseBoat() {
    ghostT = 0.001;
    enc = null;
    dvT = 0;
    go('idle');
    hangSpot = null;
    hold = false;
    vel = 0;
    const ids = [...S.ladung.map((o) => o.id), ...(S.wrack ? S.wrack.ids : [])];
    S.wrack = ids.length ? { x: clamp(x, FAR_X + 10, DOCK - 40), ids } : null;
    S.ladung = [];
    store();
    say('Der Nebel hat das Boot geholt.', 5);
  }
  // ---------- im Bild: Schimmer, Spannung, Hinweis ----------
  function rings(c, cx, cy, list, rgb, k) {
    for (const [r, a] of list)
      disc2(c, Math.round(cx), Math.round(cy), r, `rgba(${rgb},${(a * k).toFixed(3)})`);
  }
  function drawSpots(ywS, yl, depY, bx) {
    if (light() !== spotsDay && ph === 'idle') return;
    for (const s of spots) {
      const sx = Math.round(spotScr(s));
      if (sx < -12 || sx > W + 12) continue;
      const far = Math.abs(sx - bx - 23),
        vis = clamp((sight() - far) / 30 + 0.5, 0, 1);
      if (vis <= 0 || s === hangSpot) continue;
      const rgb = s.wreck ? '156,242,176' : s.fake ? '222,246,178' : '255,220,150',
        pu = 0.6 + 0.4 * Math.sin(T * 2.2 + s.sx);
      if (s.tip && dv < 0.95)
        for (let j = 0; j < 30; j++) {
          const a =
            vis * (1 - dv) * 0.3 * (1 - j / 30) * (0.75 + 0.25 * Math.sin(T * 1.7 - j * 0.3));
          g.fillStyle = `rgba(255,236,176,${a.toFixed(3)})`;
          g.fillRect(sx - 1 - (j < 8 ? 1 : 0), Math.round(ywS + 5 - j), j < 8 ? 4 : 2, 1);
        } // die Stelle aus der Flaschenpost: ein schmaler Lichtschein steht darüber
      if (dv < 0.95) {
        const k = vis * pu * (1 - dv);
        rings(
          g,
          sx,
          ywS + 7,
          [
            [8, 0.12],
            [5, 0.2],
            [2, 0.5],
          ],
          rgb,
          k,
        );
        for (let i = 0; i < 4; i++) {
          const u = (T * 0.4 + i / 4 + s.sx) % 1;
          g.fillStyle = `rgba(255,246,216,${(0.8 * k * Math.sin(Math.PI * u)).toFixed(2)})`;
          g.fillRect(
            sx + Math.round(Math.sin(i * 2.4 + s.sx) * 6),
            Math.round(ywS + 6 - u * 9),
            1,
            i % 2 ? 1 : 2,
          );
        }
      }
      const y = depY(s.dep);
      if (dv > 0.3 && y > yl) {
        const on = s === spot && ph === 'sink' && Math.abs(dep - s.dep) < tol(),
          k = vis * (on ? 1.5 : 0.8 * pu);
        rings(
          g,
          sx,
          y,
          on
            ? [
                [13, 0.12],
                [8, 0.22],
                [4, 0.5],
              ]
            : [
                [10, 0.1],
                [6, 0.18],
                [2, 0.6],
              ],
          rgb,
          k,
        );
        if (on) {
          g.fillStyle = '#fff6d8';
          for (const [a, b] of [
            [-9, 0],
            [9, 0],
            [0, -9],
            [0, 9],
          ])
            g.fillRect(sx + a, Math.round(y) + b, 1, 1);
        }
      }
    }
  }
  function drawBeacon(ywS) {
    if (beamOn() > 0.02) {
      if (dv < 0.95) drawBeam(ywS);
      return;
    }
    if (light() || dv > 0.6) return;
    const X = boat.beacon[0] + off(A.shore, x),
      Y = boat.beacon[1] + ywS - WL,
      u = (T % 7) / 1.8;
    if (X < -40 || X > W + 40) return;
    const k = (0.3 + 0.7 * (u < 1 ? Math.sin(Math.PI * u) : 0)) * (1 - dv / 0.6);
    rings(
      g,
      X,
      Y,
      [
        [26, 0.05],
        [16, 0.09],
        [8, 0.16],
        [3, 0.5],
      ],
      '156,242,176',
      k,
    );
  } // der Leuchtturm glimmt durch den Nebel
  // ==================== Der Angler am Haken: zwei Szenen, der Biss und das Tauziehen ====================
  // Gemeinsamer Auftakt: Die kleinen Fische fliehen, es wird dunkel, nur der Schimmer leuchtet. Dann geht dahinter ein Auge auf
  let enc = null; // die laufende Begegnung
  const BIG = 1.7,
    GONE = 1.75, // sein Licht geht aus
    STRIKE = 2.1, // er kommt von unten
    SNAP = 2.3, // die Zähne schlagen zu
    OVER = 4.3,
    HOOKED = 2.15; // Tauziehen: Er hat den Haken
  // Beim ersten Mal der Biss, danach meist die andere Szene als zuletzt
  function startEnc(kind) {
    deepReady();
    const last = S.anglerZuletzt,
      other = last === 'biss' ? 'zug' : 'biss';
    if (!kind) kind = last && Math.random() < 0.3 ? last : other;
    enc = {
      kind,
      t: 0,
      d: face,
      quake: 0, // das Bild ruckt
      dip: 0, // so tief liegt das Heck
      dipV: 0,
      bend: 0,
      bubbles: [],
      done: {},
      held: 0,
      tug: 0,
      end: '',
      endT: 0,
    };
    S.anglerZuletzt = kind;
    sayT = 0;
    sound.play('gloom');
  }
  // einmal, sobald die Zeit da ist
  const once = (at, name, run) => {
    if (enc.t < at || enc.done[name]) return;
    enc.done[name] = true;
    run();
  };
  function burst(n, X, Y, wide, power) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2,
        v = power * (0.3 + Math.random());
      enc.bubbles.push({
        x: X + (Math.random() - 0.5) * wide,
        y: Y + (Math.random() - 0.5) * wide * 0.5,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v * 0.7,
        r: Math.random() < 0.25 ? 2 : Math.random() < 0.5 ? 1 : 0,
        t: 0,
        long: 0.7 + Math.random() * 1.1,
      });
    }
  }
  const hookAt = () => enc?.hook || draw.hook || [spotScr(spot), 208];
  function endEnc(text, long = 6) {
    const e = enc;
    enc = null;
    spots = spots.filter((s) => s !== spot);
    spot = null;
    hold = false;
    dvT = 0;
    if (mad < 0.7) mad += 0.08;
    S.angler = (S.angler || 0) + 1;
    store();
    say(text, long);
    if (e.end === 'riss') dep = 0;
    go('back');
  }
  function stepEnc(dt) {
    const E = enc,
      [hx, hy] = hookAt();
    E.t += dt;
    E.quake = Math.max(0, E.quake - dt * 2.4);
    // Das Boot federt auf dem Wasser zurück
    const pull = E.kind === 'zug' && E.t > HOOKED && !E.end ? 2 + E.tug * 3 : 0;
    E.dipV += ((pull - E.dip) * 90 - E.dipV * 7) * dt;
    E.dip += E.dipV * dt;
    for (const b of E.bubbles) {
      b.t += dt;
      b.vx *= 1 - 2.5 * dt;
      b.vy += (-34 - b.vy) * 2.2 * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
    }
    E.bubbles = E.bubbles.filter((b) => b.t < b.long);
    once(0.55, 'beat1', () => sound.play('beat'));
    once(1.25, 'beat2', () => sound.play('beat'));
    if (E.kind === 'biss') {
      once(STRIKE, 'up', () => burst(16, hx - E.d * 30, 268, 60, 40));
      once(SNAP, 'snap', () => {
        E.quake = 1;
        E.dipV = 150;
        E.bend = 1;
        burst(46, hx, hy, 26, 150);
        splashes.push({ t: T, big: 1.6 });
        sound.play('snap');
      });
      once(2.75, 'chew', () => {
        E.quake = 0.4;
        E.dipV += 60;
        burst(12, hx, hy, 20, 60);
        sound.play('jerk');
      });
      E.bend = E.t > SNAP ? Math.max(0, 1 - Math.max(0, E.t - 3.1) * 2.5) : 0;
      if (E.t > OVER)
        endEnc(
          S.angler
            ? [
                'Zugeschnappt! Der Haken ist noch dran, gerade so.',
                'Schon wieder der Angler. Er sieht zufrieden aus.',
              ][S.angler % 2]
            : 'Das war kein Schimmer, das war sein Köder! Echte Schimmer bleiben an ihrem Platz.',
          7,
        );
    } else stepTug(dt, hx, hy);
  }
  // Tauziehen: Er zerrt den Haken fort. Flammt sein Licht auf, reißt er mit aller Kraft; wer gerade dann loslässt, ist ihn los
  const FLARE = [0.95, 0.75]; // so lange zieht er ruhig, so lange reißt er
  function stepTug(dt, hx, hy) {
    const E = enc;
    once(HOOKED, 'hook', () => {
      E.quake = 0.45;
      E.dipV = 70;
      burst(16, hx, hy, 14, 70);
      sound.play('snap');
      say('Er hat den Haken! Leertaste hält dagegen. Flammt sein Licht auf: loslassen!', 9);
    });
    if (E.t < HOOKED) {
      hold = false;
      return;
    }
    if (E.end) {
      E.endT += dt;
      E.bend = Math.max(0, E.bend - dt * 6);
      if (E.endT > 1.25)
        endEnc(
          {
            frei: 'Losgelassen! Er purzelt rückwärts ins Dunkle.',
            riss: 'Die Leine ist gerissen. Den Haken nimmt er als Andenken mit.',
            satt: 'Er verliert die Lust und trollt sich.',
          }[E.end],
        );
      return;
    }
    const z = E.t - HOOKED - 0.5,
      round = FLARE[0] + FLARE[1],
      u = z < 0 ? 0 : z % round,
      flare = z >= 0 && u > FLARE[0];
    if (flare && !E.flare) {
      E.quake = 0.35;
      E.held = 0;
      E.caught = hold;
      sound.play('strain');
      burst(8, hx, hy, 12, 50);
    }
    const over = E.flare && !flare;
    E.flare = flare;
    E.tug += ((flare ? 1 : 0.35) - E.tug) * Math.min(1, dt * 9);
    E.bend = 0.45 + E.tug * 0.6;
    if (hold) sound.reel(flare ? 1 : 0.5);
    // Das Boot treibt mit, dagegenhalten bremst
    const way = -E.d * (flare ? 34 : 13) * (hold ? 0.35 : 1);
    x = clamp(x + way * dt, FAR_X, Math.max(x, DOCK - 20));
    const finish = (how) => {
      E.end = how;
      E.hook = [hx, hy]; // er bleibt, wo er war, auch wenn der Haken hochschnellt
      E.quake = how === 'satt' ? 0.1 : 0.7;
      E.dipV = how === 'satt' ? -20 : -90; // das Heck schnellt hoch
      burst(how === 'satt' ? 6 : 34, hx, hy, 18, 110);
      if (how !== 'satt') splashes.push({ t: T, big: 1.2 });
      sound.play(how === 'riss' ? 'lost' : 'splash');
      sayT = 0;
    };
    if (flare) {
      if (hold) {
        E.held += dt;
        E.caught = true;
        if (E.held > 0.6) finish('riss');
      } else if (E.caught) finish('frei');
    } else if (over && z > round * 2 - 0.1) finish('satt');
  }
  // Die Rute, solange er da ist
  function encRod() {
    const E = enc,
      b = E.bend,
      gone = E.end === 'riss' ? smooth(E.endT / 0.4) : 0;
    return {
      st: 'out',
      k: 0,
      th: 0.5 + (b > 0.1 ? Math.sin(T * 38) * 0.05 : 0) + gone * 0.5,
      bend: 0.5 + b * 9 - gone * 3 * Math.sin(E.endT * 22) * Math.exp(-E.endT * 4),
      sag: b > 0.1 ? 0 : 3,
      dep: dep * (1 - gone * 0.97),
      under: b > 0.1,
      bob: 0,
    };
  }

  // ---------- im Bild ----------
  const cloth = mk(); // Leinwand für den Fisch: So wird er im Ganzen durchsichtig und dreht sich im Ganzen
  // p: { S, op, lamp, body, eye, rot, fins }. S: Größe, op: Maul 0..2, lamp: Licht 0..1, body: wie viel man vom Körper sieht, eye: wie weit das Auge offen ist
  function drawBeast(c, X, Y, d, p) {
    const { S = 1, op, lamp, body = 1, eye = 1, rot = 0, fins = T * 3.1, wag = 1 } = p,
      sk = (S > 1 ? (op > 1 ? 1 : 0) : op * 2 + (Math.sin(fins) > 0 ? 1 : 0)) * 2,
      set = S > 1 ? bigPics : anglerPics,
      w = 240,
      h = 180,
      a0 = AX * S,
      b0 = AY * S,
      from = Math.round(44 * S),
      wav = (k) =>
        Math.round(
          Math.sin(T * 2.3 * wag * 1.6 + (k / S) * 0.13) *
            Math.min(4, (k / S) ** 2 * 0.0042) *
            S *
            Math.min(2, wag),
        );
    c.save();
    c.translate(Math.round(X), Math.round(Y));
    c.scale(d, 1);
    if (rot) c.rotate(rot);
    if (body > 0.01) {
      cloth.width = w;
      cloth.height = h;
      const k = cloth.getContext('2d'),
        put = (im) => {
          k.drawImage(
            im,
            from,
            0,
            im.width - from,
            im.height,
            120 - a0 + from,
            90 - b0,
            im.width - from,
            im.height,
          );
          for (let a = Math.floor(from) - 2; a >= 0; a -= 2)
            k.drawImage(
              im,
              a,
              0,
              2,
              im.height,
              120 - a0 + a,
              90 - b0 + wav(from - a),
              2,
              im.height,
            );
        };
      put(set[sk]);
      k.globalAlpha = clamp(lamp, 0, 1);
      put(set[sk + 1]);
      k.globalAlpha = 1;
      c.globalAlpha = clamp(body, 0, 1);
      c.drawImage(cloth, -120, -90);
      for (let i = 0; i < 9; i++) {
        const e = 0.25 + 0.75 * Math.max(0, Math.sin(T * 1.6 + i * 0.7));
        Q(
          c,
          (2 - i * 3.6) * S,
          (2 + Math.sin(i * 0.7) * 3) * S,
          i % 3 ? 1 : 2,
          1,
          `rgba(120,232,214,${e.toFixed(2)})`,
        );
      }
      c.globalAlpha = 1;
    }
    const ex0 = Math.round(13.5 * S),
      ey0 = Math.round(-12 * S),
      eh = 2.5 * S * eye;
    if (eye > 0.05) {
      for (let b = -Math.ceil(eh); b <= eh; b++) {
        const hw = Math.round(2.2 * S * Math.sqrt(Math.max(0, 1 - (b / (eh + 0.4)) ** 2)));
        Q(c, ex0 - hw, ey0 + b, hw * 2 + 1, 1, '#a8e8c4');
        if (hw > 1) Q(c, ex0 - hw + 1, ey0 + b, hw * 2 - 1, 1, '#e4ffe0');
      }
      Q(c, ex0 + 1, ey0 - eh * 0.8, Math.max(1, Math.round(S * 0.9)), eh * 1.6 + 1, '#0a0c14');
      glow(c, ex0, ey0, 8 * S, '150,240,200', 0.1 * eye);
    }
    const sx = Math.sin(T * 1.3) * 1.6,
      ex = (43 + sx * 0.5) * S,
      ey = (-5 + Math.sin(T * 1.9)) * S;
    c.globalAlpha = Math.max(body, lamp * 0.35);
    stalk(c, 8 * S, -17 * S, 12 * S, -28 * S, 42 * S, -27 * S, ex, ey - 4 * S, S);
    c.globalAlpha = 1;
    lantern(c, ex, ey, lamp, S);
    c.restore();
  }
  function stalk(c, a0, b0, a1, b1, a2, b2, a3, b3, S) {
    const B = (p0, p1, p2, p3, t) => {
      const k = 1 - t;
      return k * k * k * p0 + 3 * k * k * t * p1 + 3 * k * t * t * p2 + t * t * t * p3;
    };
    const n = Math.round(60 * S);
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      Q(
        c,
        B(a0, a1, a2, a3, t),
        B(b0, b1, b2, b3, t),
        t < 0.45 ? 1 + S : S,
        t < 0.3 ? 1 + S : S,
        i % 7 < 2 ? '#8e5c60' : '#4a3044',
      );
    }
  }
  function lantern(c, X, Y, lamp, S) {
    const on = lamp > 0.08,
      rx = Math.round(X),
      ry = Math.round(Y),
      r = Math.round(4 * Math.min(S, 1.5));
    disc2(c, rx, ry, r, on ? '#4e9c84' : '#152a30');
    if (on) {
      disc2(c, rx, ry, r - 1, lamp > 0.9 ? '#d4ffe4' : '#9cf2c8');
      disc2(c, rx, ry, Math.max(1, r - 3), '#f6fff0');
      for (let k = -1; k < 2; k++)
        for (let j = 0; j < 7; j++)
          Q(
            c,
            rx + k * 2 + Math.sin(T * 2 - j * 0.5 + k) * 1.3,
            ry + r + j,
            1,
            1,
            `rgba(156,242,200,${((0.75 - j * 0.1) * lamp).toFixed(2)})`,
          );
      glow(c, rx, ry, 13 * S, '156,242,200', 0.13 * lamp);
      glow(c, rx, ry, 40 * S, '130,232,196', 0.05 * lamp);
    }
  }
  // Schwarze Tiefe: unter Wasser fast ganz, darüber nur gedämpft
  function dusk(k, yl) {
    if (k <= 0) return;
    g.fillStyle = `rgba(4,5,16,${(0.42 * k).toFixed(3)})`;
    g.fillRect(0, 0, W, yl);
    for (let y = yl, n = 0; y < H; y += 4, n++) {
      g.fillStyle = `rgba(2,6,12,${(k * Math.min(0.95, 0.66 + n * 0.03)).toFixed(3)})`;
      g.fillRect(0, y, W, 4);
    }
  }
  function drawEnc(yl) {
    if (!enc || yl >= H) return;
    const E = enc,
      t = E.t,
      d = E.d,
      [hx, hy] = hookAt(),
      endAt = E.kind === 'zug' ? (E.end ? t - E.endT : 1e9) : 3.3,
      hell =
        E.kind === 'biss' ? smooth((t - SNAP) / 0.12) * 0.45 : smooth((t - HOOKED) / 0.4) * 0.5;
    dusk(smooth(t / 0.9) * (1 - hell) * (1 - smooth((t - endAt) / 0.9)), yl + 1);
    g.save();
    g.beginPath();
    g.rect(0, yl + 2, W, H - yl);
    g.clip();
    // Die kleinen Fische fliehen
    if (t < 1.3)
      for (let i = 0; i < 26; i++) {
        const a = hash(i, 801) * Math.PI * 2,
          r0 = 8 + hash(i, 802) * 58,
          go2 = Math.max(0, t - hash(i, 803) * 0.28),
          r = r0 + go2 * go2 * 420,
          X = hx + Math.cos(a) * r,
          Y = hy + Math.sin(a) * (r0 * 0.4 + go2 * 40),
          f = Math.cos(a) > 0 ? 1 : -1,
          al = smooth(t / 0.15) * (1 - smooth((t - 0.8) / 0.5));
        g.fillStyle = `rgba(${i % 4 ? '150,196,190' : '226,240,214'},${(al * 0.9).toFixed(2)})`;
        g.fillRect(Math.round(X), Math.round(Y), 4, 2);
        g.fillRect(
          Math.round(X) + (f > 0 ? -2 : 5),
          Math.round(Y) - (Math.floor(T * 16 + i) % 2),
          1,
          3,
        );
      }
    const beat = (at) => Math.exp(-(((t - at) / 0.13) ** 2)),
      calmLamp = 0.5 + 0.4 * (beat(0.6) + beat(1.3)) + 0.05 * Math.sin(T * 5.3);
    if (E.kind === 'biss') {
      const S = BIG;
      if (t < STRIKE) {
        const dark = smooth((t - GONE) / 0.08),
          eye = smooth((t - 0.95) / 0.35) * (1 - smooth((t - GONE - 0.02) / 0.1));
        // erst nur Licht und Auge, dann ahnt man die Zähne
        drawBeast(g, hx - d * 43 * S, hy + 11, d, {
          S,
          op: 0,
          lamp: calmLamp * (1 - dark),
          body: 0.42 * smooth((t - 1.25) / 0.4) * (1 - dark),
          eye,
        });
      } else {
        const u = clamp((t - STRIKE) / (SNAP - STRIKE), 0, 1),
          e = u * u,
          after = t - SNAP,
          chew = after > 0 ? Math.exp(-after * 1.6) : 0,
          leave = Math.max(0, t - 3.15),
          hit = after > 0 ? Math.max(0, 1 - after / 0.16) : 0,
          X = hx - d * 38 - d * 46 * (1 - e) + d * Math.sin(T * 34) * 4 * chew,
          Y = hy + 9 + 125 * (1 - e) + Math.sin(T * 27) * 2 * chew;
        if (hit)
          for (const [q, a] of [
            [90, 0.1],
            [62, 0.16],
            [36, 0.24],
          ])
            disc2(
              g,
              hx,
              hy,
              Math.round(q * (1.5 - hit * 0.5)),
              `rgba(190,255,222,${(a * hit).toFixed(3)})`,
            ); // der Schlag
        if (leave <= 0)
          drawBeast(g, X, Y, d, {
            S,
            op: after < 0 ? 2 : 0,
            lamp: after < 0 ? 0 : clamp(after * 3, 0, 0.85),
            body: 1,
            rot: -0.95 * (1 - e) + (after > 0 ? Math.sin(T * 24) * 0.12 * chew : 0),
            wag: 3,
          });
        // satt dreht er um und taucht ab
        else
          drawBeast(g, X - d * leave * leave * 210, Y + leave * leave * 44, -d, {
            S,
            op: 0,
            lamp: 0.7,
            body: 1 - smooth((leave - 0.55) / 0.5),
            eye: 1,
            rot: 0.22 * smooth(leave / 0.4),
            wag: 4,
          });
      }
    } else {
      // Tauziehen
      const eye = smooth((t - 0.95) / 0.35),
        on = smooth((t - 1.75) / 0.4),
        X0 = hx - d * 43,
        Y0 = hy + 8,
        X1 = hx - d * 27,
        Y1 = hy - 2,
        z = E.tug * (E.end ? 0 : 1),
        yank = Math.sin(T * (E.flare ? 26 : 9)) * (E.flare ? 3.4 : 1.6) * (t > HOOKED ? 1 : 0),
        u = E.endT;
      let X = X0 + (X1 - X0) * on + d * yank,
        Y = Y0 + (Y1 - Y0) * on + Math.sin(T * 13) * 1.4 * z,
        rot =
          t > HOOKED ? Math.sin(T * (E.flare ? 21 : 7)) * (E.flare ? 0.16 : 0.07) - 0.12 * z : 0,
        lamp = t < HOOKED ? calmLamp : E.flare ? 1 : 0.32 + 0.06 * Math.sin(T * 5),
        op = t > 1.7 && t < HOOKED ? 2 : t < HOOKED ? 0 : E.flare ? 1 : 0,
        body = Math.max(0.3 * smooth((t - 1.25) / 0.4), on),
        dd = d,
        eyeK = eye;
      if (E.end === 'frei') {
        rot = -u * 7.5 * Math.exp(-u * 0.7);
        X -= d * (90 * (1 - Math.exp(-u * 3)));
        Y += 14 * u;
        lamp = Math.floor(T * 14) % 3 ? 0.05 : 0.5;
        op = 2;
        body = 1 - smooth((u - 0.7) / 0.5);
        eyeK = body;
      } else if (E.end) {
        const w = Math.max(0, u - (E.end === 'satt' ? 0.45 : 0.15));
        op = E.end === 'satt' && u < 0.45 ? 2 : 0; // er gähnt
        rot = 0;
        if (w > 0) dd = -d;
        X -= d * w * w * 190;
        Y += w * w * 30;
        lamp = 0.6;
        body = 1 - smooth((w - 0.5) / 0.4);
        eyeK = body;
      }
      drawBeast(g, X, Y, dd, { op, lamp, body, eye: eyeK, rot, wag: E.end || t > HOOKED ? 3 : 1 });
      if (E.flare && !E.end) glow(g, X + d * 43, Y - 5, 60, '190,255,220', 0.06);
    }
    for (const b of E.bubbles) {
      const al = (1 - b.t / b.long) * 0.9;
      g.fillStyle = `rgba(190,232,236,${al.toFixed(2)})`;
      const X = Math.round(b.x),
        Y = Math.round(b.y);
      if (b.r < 2) g.fillRect(X, Y, 1 + b.r, 1 + b.r);
      else {
        g.fillRect(X - 1, Y - 2, 3, 1);
        g.fillRect(X - 1, Y + 2, 3, 1);
        g.fillRect(X - 2, Y - 1, 1, 3);
        g.fillRect(X + 2, Y - 1, 1, 3);
      }
    }
    g.restore();
  }
  function drawMood(ywS) {
    const k = moodK.gluh * (1 - dv) * (light() ? 0 : 1);
    if (k < 0.02) return;
    for (let i = 0; i < 46; i++) {
      const sp = W + 40,
        wx = Math.round(
          ((((hash(i, 931) * sp - 0.82 * x + Math.sin(T * (0.3 + hash(i, 932) * 0.4) + i) * 16) %
            sp) +
            sp) %
            sp) -
            20,
        ),
        h = 5 + hash(i, 933) ** 1.5 * 52,
        wy = Math.round(ywS - h + Math.sin(T * 0.8 + i * 1.3) * 5),
        pu = Math.max(0, Math.sin(T * (0.9 + hash(i, 934)) + i * 2.3)) * k;
      if (pu < 0.05) continue;
      disc2(g, wx, wy, 6, `rgba(240,250,120,${(0.12 * pu).toFixed(3)})`);
      disc2(g, wx, wy, 3, `rgba(244,250,130,${(0.34 * pu).toFixed(3)})`);
      g.fillStyle = `rgba(255,255,206,${Math.min(1, pu * 1.4).toFixed(2)})`;
      g.fillRect(wx, wy, 2, 2);
      if (h < 34) {
        g.fillStyle = `rgba(226,246,130,${(0.6 * pu).toFixed(2)})`;
        g.fillRect(wx + Math.round(Math.sin(T * 2 + i) * 1.4) - 1, Math.round(ywS + h * 0.9), 4, 1);
      }
    }
  }
  function drawBuoy(ywS) {
    const k = part(0.45, 0.8) * (1 - dv);
    if (k <= 0.02) return;
    const X = Math.round(spotScr({ sx: spotAt(DAY_X) - 94 })),
      b = Math.round(Math.sin(T * 1.3)),
      Y = Math.round(ywS + 6) + b;
    if (X < -12 || X > W + 12) return;
    g.globalAlpha = k;
    for (const [a, c, w, h, col] of [
      [-1, -17, 2, 2, '#ffe6a0'],
      [-2, -15, 4, 2, '#5a3a3c'],
      [-2, -13, 4, 4, '#d8583c'],
      [-3, -9, 6, 3, '#f0e6d2'],
      [-4, -6, 8, 4, '#d8583c'],
      [-5, -2, 10, 2, '#8e3230'],
      [1, -13, 1, 4, '#a83e34'],
      [2, -9, 1, 3, '#c4b8a8'],
      [3, -6, 1, 4, '#a83e34'],
    ]) {
      g.fillStyle = col;
      g.fillRect(X + a, Y + c, w, h);
    }
    g.fillStyle = '#eef6f2';
    g.fillRect(X - 7, Y, 3, 1);
    g.fillRect(X + 4, Y, 4, 1);
    for (let i = 1; i < 14; i += 2) {
      g.globalAlpha = k * 0.4 * (1 - i / 14);
      g.fillStyle = i < 5 ? '#8e3230' : i < 8 ? '#f0e6d2' : '#d8583c';
      g.fillRect(X - 3 + Math.round(Math.sin(i + T * 2)), Y + i, 6, 1);
    }
    g.globalAlpha = 1;
  } // so weit geht es am Tag
  function drawHints(bx, ywS) {
    drawBeacon(ywS);
    drawBuoy(ywS);
    drawMood(ywS);
    if (ph === 'haul' && hangSpot && hangSpot.heavy) {
      const X0 = bx + (face > 0 ? -4 : 32),
        Y0 = ywS - 38;
      g.fillStyle = '#12101e';
      g.fillRect(X0 - 1, Y0 - 1, 22, 5);
      g.fillStyle = '#34325a';
      g.fillRect(X0, Y0, 20, 3);
      g.fillStyle = tension > 0.65 ? '#e8583a' : jerk > 0 ? '#ffc070' : '#8fd6a0';
      g.fillRect(X0, Y0, Math.round(20 * tension), 3);
      if (jerk > 0 && Math.floor(T * 8) % 2) {
        g.fillStyle = '#ffc070';
        g.fillRect(X0 + 9, Y0 - 9, 2, 4);
        g.fillRect(X0 + 9, Y0 - 4, 2, 1);
      }
    }
  }
  function picture(c, f, x0, y0, k = 1) {
    f.bild.forEach((row, j) =>
      [...row].forEach((ch, i) => {
        if (f.farben[ch]) {
          c.fillStyle = f.farben[ch];
          c.fillRect(x0 + i * k, y0 + j * k, k, k);
        }
      }),
    );
  }
  const wide = (f) => Math.max(...f.bild.map((r) => r.length));
  function drawLure(cx, y, a) {
    const f = hangSpot && findOf(hangSpot.ids.find(findOf));
    if (f) {
      g.globalAlpha = a;
      picture(g, f, Math.round(cx - wide(f) / 2), Math.round(y));
      g.globalAlpha = 1;
    } else {
      g.fillStyle = `rgba(214,222,232,${a})`;
      g.fillRect(cx, y, 1, 4);
      g.fillRect(cx - 2, y + 4, 2, 1);
      g.fillRect(cx - 3, y + 2, 1, 2);
    }
  }
  // ---------- Anzeige und Hütte ----------
  let sayT = 0,
    sayTxt = '',
    sayAge = 0;
  function say(t, s = 3.5) {
    sayTxt = t;
    sayT = s;
    sayAge = 0;
    live(t);
  }
  const hud = () => {},
    docked = () => x >= PIER; // erst wenn der Bug am Steg liegt
  const EFF_TXT = {
      licht: 'hellere Laterne',
      oel: (v) => `${v} Sekunden mehr Öl`,
      breite: (v) => `${v} Spalte${v > 1 ? 'n' : ''} mehr`,
      hoehe: (v) => `${v} Reihe${v > 1 ? 'n' : ''} mehr`,
      haken: 'der Haken trifft leichter',
      schnur: 'festere Schnur',
      tempo: 'das Boot fährt schneller',
      ruhe: 'der Nebel holt dich später',
      schimmer: (v) => `${v} Fundstelle${v > 1 ? 'n' : ''} mehr je Fahrt`,
      kompass: 'zeigt den nächsten Schimmer',
      mondglas: 'wechselt zwischen Tag und Nebelnacht',
    },
    effTxt = (w) =>
      Object.entries(w || {})
        .map(([k, v]) => (typeof EFF_TXT[k] === 'function' ? EFF_TXT[k](v) : EFF_TXT[k]))
        .join(', ');
  const lockedBy = (u) =>
    Object.entries(u.braucht || {})
      .map(([id, n]) => {
        const o = IT.upgrades.find((v) => v.id === id);
        return o && (S.ausbauten[id] || 0) < n ? `${o.name} Stufe ${n}` : '';
      })
      .concat(
        [(u.stufen[S.ausbauten[u.id] || 0] || {}).material].map((id) => {
          const f = id && findOf(id);
          return f && !S.buch[id] ? `${f.name} aus dem Nebel` : '';
        }),
      )
      .filter(Boolean)
      .join(', '); // fehlt der verlangte Ausbau in der Liste, sperrt er nichts
  // ---------- Claude: Mond, Holz, Glocke ----------
  function set(o) {
    const was = isDay(),
      a0 = app,
      g0 = glass,
      l0 = light();
    if ('clock' in o) clock = o.clock;
    if ('used' in o) used = o.used;
    if ('prog' in o) {
      if (o.prog === 0 && prog > 0) shuffleLamps(Math.floor(Math.random() * 1e6));
      prog = o.prog;
    }
    want = 'app' in o ? o.app : want || app;
    if ('glass' in o) glass = o.glass;
    if (was && !isDay() && S.leih === 2 && !ST.mondglas) glass = false; // es ist von selbst Nacht geworden, die Fahrt geht einfach weiter
    if (was && !isDay() && clock < 30) {
      moonP = -0.08;
      if (woodN < 0.5) restack(Math.floor(T * 10));
    }
    app = isDay() || used >= 100 ? 'done' : want;
    if (app !== a0 || o.ring) {
      askT = 0;
      bellOff = false;
    }
    if (glass !== g0) {
      takeSnap();
      flash = 0;
      dawn = dawnGoal();
    }
    if (!l0 && light())
      say(
        x < DAY_X - 3
          ? 'Es wird hell. Das Boot fährt von selbst zurück bis zur Boje.'
          : x < PIER
            ? 'Es wird hell, der Nebel zieht ab. Du kannst in Ruhe weitersuchen.'
            : 'Es ist Tag. Bis zur Boje kannst du in Ruhe hinausfahren.',
        7,
      );
    else if (l0 && !light())
      say(
        x < PIER
          ? 'Es wird Nacht. Der Nebel kommt, und tiefer draußen schimmert es.'
          : 'Der Nebel ist da. Du kannst hinausfahren.',
        5,
      );
  }
  const bellRings = () => !bellOff && used < 100 && !isDay();
  // Das gesprungene Mondglas des Händlers, für wen am Tag in den Nebel will und das echte noch nicht hat.
  // S.leih: 1 = dabei, 2 = hochgehalten. Es macht einmal Nacht und zerspringt am Steg
  const glassAtHand = () => ST.mondglas || (S.leih && (isDay() || glass));
  function lendGlass() {
    if (ST.mondglas || S.leih || !isDay()) return false;
    S.leih = 1;
    store();
    return true;
  }
  function shatterGlass() {
    if (S.leih !== 2) return false;
    delete S.leih;
    store();
    if (glass && !ST.mondglas) set({ glass: false });
    return true;
  }
  const toggleGlass = () => {
    if (!glassAtHand() || ghostT || ui || flash <= WIPE) return;
    if (dir || Math.abs(vel) > 14) return say('Erst anhalten, dann das Mondglas heben.');
    if (!ST.mondglas) {
      if (glass)
        return say('Einmal Nacht, mehr gibt das Glas nicht her. Am Steg zerspringt es.', 5);
      S.leih = 2;
      store();
    }
    set({ glass: !glass });
  };
  // ---------- Eingabe ----------
  const onControl = (e) =>
      e.target.closest('[role=separator]') ||
      ((e.key === ' ' || e.key === 'Enter') && e.target.closest('button')),
    keys = new Set(),
    steer = () => {
      dir = ui ? 0 : (keys.has('r') ? 1 : 0) - (keys.has('l') ? 1 : 0);
    },
    sideOf = (e) =>
      ({
        ArrowLeft: 'l',
        a: 'l',
        A: 'l',
        ArrowRight: 'r',
        d: 'r',
        D: 'r',
        ArrowUp: 'u',
        w: 'u',
        W: 'u',
        ArrowDown: 'n',
        s: 'n',
        S: 'n',
      })[e.key];
  on(host.keys, 'keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || onControl(e)) return;
    if (ui === 'finale') {
      e.preventDefault();
      if (!e.repeat && fin.t > 3 && !/^(Shift|Control|Alt|Meta|CapsLock|Tab)/.test(e.key))
        endFinale();
      return;
    }
    if (ui === 'intro') {
      e.preventDefault();
      if (!e.repeat && !/^(Shift|Control|Alt|Meta|CapsLock|Tab)/.test(e.key)) endIntro();
      return;
    }
    const s = sideOf(e),
      k = e.key.toLowerCase(),
      enter = k === ' ' || k === 'enter',
      done = () => e.preventDefault();
    if (options) {
      done();
      const ids = optionIds(),
        n = ids.length;
      if (isSlider(options.focus) && (s === 'l' || s === 'r')) {
        const id = options.focus;
        slide(id, soundOption(id) + (s === 'l' ? -0.1 : 0.1));
        slideDone(id);
      } else if (s) {
        const step = s === 'l' || s === 'u' ? n - 1 : 1;
        options.focus = ids[(ids.indexOf(options.focus) + step) % n];
        hot = null;
      } else if (e.repeat) return;
      else if (enter) actOption(options.focus);
      else if (k === 'o' || k === 'escape') closeOptions();
      return;
    }
    if (k === 'o') {
      done();
      if (!e.repeat) openOptions();
      return;
    }
    if (ui === 'pack') {
      done();
      if (s) {
        pack.cx += s === 'r' ? 1 : s === 'l' ? -1 : 0;
        pack.cy += s === 'n' ? 1 : s === 'u' ? -1 : 0;
        clampHand();
      } else if (e.repeat) return;
      else if (enter) packPut();
      else if (k === 'r') packTurn();
      else if (k === 'x') packDrop();
      else if (k === 'escape' || k === 'l' || k === 'i') packDone();
      return;
    }
    if (ui === 'book') {
      if (e.repeat) return done();
      if (s) {
        const n = Math.ceil(IT.finds.length / 8);
        bookPage = (bookPage + (s === 'l' || s === 'u' ? n - 1 : 1)) % n;
        done();
      } else if (enter || k === 'escape' || k === 'h') {
        ui = 'hut';
        done();
      }
      return;
    }
    if (ui === 'boote') {
      done();
      if (s) wahlGo(wahl.i + (s === 'l' || s === 'u' ? -1 : 1));
      else if (e.repeat) return;
      else if (enter) wahlDone(true);
      else if (k === 'n') neueRunde();
      else if (k === 'escape' && wahl.frage) wahl.frage = false;
      else if (k === 'escape' || (k === 'b' && wahl.from === 'hut')) wahlDone(false);
      return;
    }
    if (ui === 'hut') {
      if (s) {
        hutKey(s === 'l' || s === 'u' ? -1 : 1);
        done();
      } else if (e.repeat) return;
      else if (enter) {
        focusByKey = true;
        const z = hutZone();
        if (z) z.act();
        done();
      } else if (k === 'b' && bootFrei()) {
        done();
        openBoote('hut');
      } else if (k === 'h' || k === 'escape') {
        closeHut();
        done();
      }
      return;
    }
    if (s === 'l' || s === 'r') {
      keys.add(s);
      steer();
      done();
    } else if (k === ' ') {
      done();
      if (!e.repeat) {
        hold = true;
        pressLine();
      }
    } else if (e.repeat) return;
    else if (k === 'h') {
      done();
      openHut();
    } else if (k === 'm') toggleGlass();
    else if ((k === 'i' || k === 'l') && ph === 'idle' && !ghostT) {
      done();
      openPack([], 'look');
    }
  });
  on(host.keys, 'keyup', (e) => {
    const s = sideOf(e);
    if (s) {
      keys.delete(s);
      steer();
    } else if (e.key === ' ') hold = false;
  });
  on(window, 'blur', () => {
    keys.clear();
    dir = 0;
    hold = false;
  });
  const artXY = (e) => {
    const r = cv.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * W, ((e.clientY - r.top) / r.height) * H];
  };
  function hover(px, py) {
    const z = hit(px, py);
    hot = z ? z.id : null;
    if (options) {
      const on = optionIds().includes(hot);
      cv.style.cursor = on ? 'pointer' : 'default';
      if (on) options.focus = hot;
      else hot = null;
      return z;
    }
    cv.style.cursor = z && z.id !== 'grid' ? 'pointer' : 'default';
    if (ui === 'hut' && z && z.id !== 'bell' && (hutFocus !== z.id || focusByKey)) {
      hutFocus = z.id;
      focusByKey = false;
      hutMsgT = Math.min(hutMsgT, 0.01);
    }
    if (ui === 'pack' && z && z.id === 'grid' && !pack.end) {
      const [X, Y] = packXY(),
        m = pack.hand ? cellsOf(findOf(pack.hand.id), pack.hand.r) : { w: 1, h: 1 };
      pack.cx = Math.round((px - X) / CELL - m.w / 2);
      pack.cy = Math.round((py - Y) / CELL - m.h / 2);
      clampHand();
    }
    return z;
  }
  cv.addEventListener('pointermove', (e) => {
    if (dragging) slideTo(dragging, artXY(e)[0]);
    else if (!hold && !dir) hover(...artXY(e));
  });
  cv.addEventListener('pointerleave', () => {
    hot = null;
  });
  cv.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    if (ui === 'pack' && !options) packTurn();
  });
  cv.addEventListener(
    'wheel',
    (e) => {
      if (ui === 'pack' && !options) {
        e.preventDefault();
        packTurn();
      }
    },
    { passive: false },
  );
  cv.addEventListener('pointerdown', (e) => {
    if (e.button > 0) return;
    if (ui === 'intro') return endIntro();
    if (ui === 'finale') {
      if (fin.t > 3) endFinale();
      return;
    }
    const [px, py] = artXY(e),
      z = hover(px, py);
    if (options && z && isSlider(z.id)) {
      dragging = z.id;
      cv.setPointerCapture(e.pointerId);
      return slideTo(z.id, px);
    }
    if (z) return z.act();
    if (ui || ghostT) return;
    cv.setPointerCapture(e.pointerId);
    const bellX = boat.jetty[0] + 10 + off(A.shore, x),
      hutX = boat.win[0] + off(A.shore, x);
    if (
      (app === 'ask' || app === 'done') &&
      Math.abs(px - bellX) < 14 &&
      Math.abs(py - (WL - 32)) < 14
    ) {
      bellOff = true;
      return say('Die Glocke schweigt.', 2);
    }
    if (Math.abs(px - hutX) < 40 && py > WL - 50 && py < WL) return openHut();
    if (ph !== 'idle') hold = true;
    else if (px < W * 0.33) dir = -1;
    else if (px > W * 0.67) dir = 1;
    else {
      hold = true;
      pressLine();
    }
  });
  for (const n of ['pointerup', 'pointercancel'])
    cv.addEventListener(n, () => {
      if (dragging) slideDone(dragging);
      dragging = null;
      hold = false;
      steer();
    });
  // ---------- Takt ----------
  let last = performance.now();
  function frame(now) {
    const dt = clamp((now - last) / 1000, 0, 0.05);
    last = now;
    countFps(now);
    if (!paused) {
      T += dt;
      if (!options) {
        // Am Steg stößt Holz an Holz, weiter draußen bleibt nur die Glockenboje. In der Hütte leiser
        sound.background(smooth((x + 150) / 200), hutOpen() ? 0.45 : 1);
        if (!ui) stepGame(dt);
        stepUi(dt);
      }
      if (!isDay()) {
        clock = Math.min(300, clock + dt / 60);
        if (isDay()) {
          clock = 299.99;
          set({ clock: 300 });
        }
      }
      dv += (dvT - dv) * (1 - Math.exp(-dt * 2));
      if (Math.abs(dvT - dv) < 0.004) dv = dvT;
      if (isDay() || glass || dawn < 0.4) moonP += (moonGoal() - moonP) * (1 - Math.exp(-dt * 1.1));
      {
        const dg = dawnGoal(),
          wait = dg === 1 && dawn >= 0.3 && moonP < 0.9;
        if (!wait) dawn += clamp(dg - dawn, -dt / 5, dt / 7);
      }
      askT += dt;
      flash += dt;
      {
        const wg = Math.ceil(20 * (1 - used / 100));
        woodN += clamp(wg - woodN, -dt * 5, dt * 7);
      }
      if (sayT > 0) {
        sayT -= dt;
        sayAge += dt;
      }
    }
    draw();
    if (!stopped) requestAnimationFrame(frame);
  }
  if (!q.has('x')) x = HOME;
  if (host.quiet) bellOff = true;
  if (!paused) welcome();
  if (q.has('intro') || !['x', 'still', 'test'].some((k) => q.has(k))) {
    startIntro(q.has('intro') || !S.intro);
    if (+q.get('intro')) {
      intro.t = +q.get('intro');
      stepIntro(0);
    }
  }
  if (q.has('ende')) {
    startFinale(true);
    fin.t = +q.get('ende') || 0;
    const T0 = fin.t;
    face = T0 > 11.6 ? 1 : -1;
    turnK = face > 0 ? 1 : 0;
    stepFinale(0);
  }
  // den Lagerraum vorab malen, damit der erste Fund nicht stockt
  await holdInOf.ahead(bootNow().id);
  await holdPicOf.ahead(bootNow().id);
  await air();
  if (bootNow().id === 'drache') drachePics();
  await air();
  tuneSound();
  await air();
  draw();
  await air();
  ready = true;
  setTimeout(bakeAhead, 600);
  // ---------- start ----------
  requestAnimationFrame(frame);
  return {
    set,
    problems: [...problems],
    stop() {
      stopped = true;
      listening.abort();
      sound.stop();
      fogGl?.gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}
