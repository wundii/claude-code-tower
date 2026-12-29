/* Fundboot: die vier Boote zum Aussuchen, dazu kommt das Startboot. Jedes Boot hat Rumpfmaße, Figur und Buglaterne des Startboots.
   Koordinaten: x 0 = Heck, 48 = Bug, y 0 = Deck am Heck, y 7 = Wasserlinie, nach oben negativ.
   bau(p) malt das feste Bild, leben(p, t, fahrt, weg) die bewegten Teile.
   weg ist die aufsummierte Fahrt: Wellen laufen mit t + weg, nie mit t * fahrt, sonst springen sie beim Anfahren und Stoppen. p(x, y, breite, höhe, farbe) */
const H = (a, b) => {
  let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const cl = (v, a, b) => Math.max(a, Math.min(b, v)),
  INK = '#1a1422',
  DUNKEL = '#12101e';
const top = (x, rise = 12, st = 0) =>
  (x <= 15 ? 0 : -Math.round(rise * ((Math.min(x, 46) - 15) / 31) ** 1.5) + (x > 46 ? x - 46 : 0)) -
  (st && x < 9 ? Math.round(st * ((9 - x) / 9) ** 2) : 0);
const bot = (x) => (x < 3 ? 4 + x * 2 : x > 39 ? Math.round(11 - (x - 39) * 2.5) : 11);
// Rumpf wie beim Startboot: helle Deckkante, dunkle Fuge, Bauch, helle Bugfläche, dunkles Wasserband. f: [Kante, Fuge, Bauch, Bug, Planke]
const rumpf = (p, f, o = {}) => {
  for (let x = 0; x <= 48; x++) {
    const y0 = top(x, o.rise, o.heck),
      y1 = bot(x) + 2;
    for (let y = y0; y < y1; y++) {
      const d = y - y0,
        bow = x > 36 && x - y * 0.4 > 40;
      let c =
        d === 0 ? f[0] : d === 1 ? f[1] : y >= 6 ? INK : y === 5 ? '#2a1820' : bow ? f[3] : f[2];
      if (d > 1 && y < 5 && d % 4 === 1 && !bow && H(x >> 3, d + 7) > 0.18) c = f[4];
      if (o.fn && d > 1 && y < 5) c = o.fn(x, y, d, bow, c) || c;
      p(x, y, 1, 1, c);
    }
  }
  if (!o.ohneKluese) {
    p(42, -6, 2, 2, DUNKEL);
    p(42, -7, 2, 1, f[0]);
  }
};
const kugel = (p, cx, cy, rx, ry, r, mod) => {
  for (let y = -Math.ceil(ry); y <= ry; y++)
    for (let x = -Math.ceil(rx); x <= rx; x++) {
      const u = x / (rx + 0.3),
        v = y / (ry + 0.3),
        q = u * u + v * v;
      if (q > 1) continue;
      const z = Math.sqrt(1 - q);
      let l = u * 0.42 - v * 0.6 + z * 0.52;
      if (mod) {
        const m = mod(x, y, u, v, l);
        if (m === null) continue;
        if (typeof m === 'string') {
          p(cx + x, cy + y, 1, 1, m);
          continue;
        }
        l += m || 0;
      }
      p(cx + x, cy + y, 1, 1, r[cl(Math.floor(((l + 0.26) / 1.24) * r.length), 0, r.length - 1)]);
    }
};
const strich = (p, x0, y0, x1, y1, c, w = 1) => {
  const n = Math.max(1, Math.round(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
  for (let i = 0; i <= n; i++)
    p(Math.round(x0 + ((x1 - x0) * i) / n), Math.round(y0 + ((y1 - y0) * i) / n), w, 1, c);
};
// die erleuchtete Bogentür des Startboots, b breit, h hoch, unten auf y
const tuer = (p, x, y, b = 6, h = 12) => {
  p(x - 1, y - h + 2, b + 2, h - 2, DUNKEL);
  p(x, y - h + 1, b, 1, DUNKEL);
  p(x + 1, y - h, b - 2, 1, DUNKEL);
  p(x, y - h + 3, b, h - 3, '#b88a48');
  p(x, y - h + 2, b, 2, '#d8aa5c');
  p(x + 1, y - h + 1, b - 2, 1, '#d8aa5c');
  p(x + (b >> 1) - 1, y - h + 4, 2, Math.max(2, Math.round(h * 0.3)), '#ffe9a0');
  p(x, y - Math.max(2, Math.round(h * 0.3)), b, Math.max(2, Math.round(h * 0.3)), '#7a5c34');
};
const laterne = (p, x = 48, y = -18, arm = 1) => {
  if (arm) {
    p(x - 3, y - 1, 1, 7, DUNKEL);
    p(x - 3, y - 2, 5, 1, DUNKEL);
  }
  p(x, y - 1, 3, 1, DUNKEL);
  p(x, y, 3, 4, '#ffdf96');
  p(x + 1, y + 1, 1, 2, '#fff4c8');
  p(x, y + 4, 3, 1, DUNKEL);
};
const lampe = (p, x, y, c = '#ffc870') => {
  p(x, y - 1, 1, 1, DUNKEL);
  p(x - 1, y, 3, 3, c);
  p(x, y + 1, 1, 1, '#fff4c8');
  p(x - 1, y + 3, 3, 1, DUNKEL);
};
const kiste = (p, x = 12, y = -3) => {
  p(x, y, 5, 3, '#40344e');
  p(x, y, 5, 1, '#6a5a78');
};
const rauch = (p, x, y, t, fahrt, c = '143,150,200', n = 4) => {
  for (let i = 0; i < n; i++) {
    const a = (t * 0.3 + i / n) % 1;
    p(
      x - a * (9 + fahrt * 8) + Math.sin(a * 6 + i) * 2,
      y - a * 13,
      2 + Math.round(a * 2),
      2 + Math.round(a),
      `rgba(${c},${(0.5 * (1 - a)).toFixed(2)})`,
    );
  }
};
const wimpel = (p, x, y, l, t, c, c2, dir = -1) => {
  for (let i = 0; i < l; i++) {
    const w = Math.round(Math.sin(t * 5 - i * 0.7) * Math.min(1, i / 3)),
      h = i < l * 0.45 ? 3 : i < l * 0.8 ? 2 : 1;
    p(x + dir * i, y + w, 1, h, i % 5 === 4 ? c2 : c);
  }
};
const funkel = (p, x, y, t, i, c) => {
  const a = Math.max(0, Math.sin(t * 1.4 + i * 2.1));
  if (a > 0.1) p(x, y, 1, 1, `rgba(${c},${a.toFixed(2)})`);
};
const schein = (p, x, y, r, rgb, a) => {
  for (const k of [1, 0.65, 0.35]) {
    const q = Math.round(r * k);
    for (let j = -q; j <= q; j++) {
      const w = Math.round(Math.sqrt(q * q - j * j));
      p(x - w, y + j, w * 2 + 1, 1, `rgba(${rgb},${a})`);
    }
  }
};

// ---- die vier gewählten Boote, voll ausgearbeitet ----
const TAU = Math.PI * 2,
  mitte = (a, b, u) => a + (b - a) * u;
const kurve = (P0, P1, P2, P3, u) => {
  const v = 1 - u,
    f = (k) =>
      v * v * v * P0[k] + 3 * v * v * u * P1[k] + 3 * v * u * u * P2[k] + u * u * u * P3[k],
    d = (k) =>
      3 * v * v * (P1[k] - P0[k]) + 6 * v * u * (P2[k] - P1[k]) + 3 * u * u * (P3[k] - P2[k]),
    l = Math.hypot(d(0), d(1)) || 1;
  return [f(0), f(1), d(0) / l, d(1) / l];
};
const pixel = (p, x0, y0, z, f) =>
  z.forEach((r, j) => {
    for (let i = 0; i < r.length; i++) if (f[r[i]]) p(x0 + i, y0 + j, 1, 1, f[r[i]]);
  });
const bullauge = (p, x, y) => {
  p(x, y - 1, 3, 4, DUNKEL);
  p(x - 1, y, 5, 2, DUNKEL);
  p(x, y, 3, 2, '#e0a850');
  p(x + 1, y, 1, 1, '#fff0b8');
};

const KUTTER = {
  id: 'kutter',
  name: 'Startboot',
  text: 'Schief, geflickt und durch nichts unterzukriegen.',
  bau(p) {
    // Kajüte aus Brettern, schiefes Dach, dicker Schornstein: alles wie immer, nur genauer hingesehen
    p(17, -24, 15, 26, '#3a2f4a');
    for (const x of [19, 30]) p(x, -22, 1, 24, '#2c2338');
    for (const [x, y] of [
      [18, -19],
      [18, -9],
      [20, -21],
      [20, -5],
    ])
      p(x, y, 1, 1, '#54466a');
    p(29, -24, 3, 26, '#4e4468');
    p(31, -24, 1, 26, '#6a5e86');
    p(17, -24, 1, 26, '#221a2e');
    p(18, -13, 2, 3, '#5a4650');
    p(18, -13, 1, 1, '#8a7a94');
    tuer(p, 22, -1, 6, 17);
    p(24, -15, 1, 10, '#8a6438');
    p(22, -11, 6, 1, '#8a6438');
    p(24, -13, 2, 2, '#fff4c8');
    p(21, -19, 8, 1, '#5e5078');
    p(20, -18, 1, 3, '#5e5078');
    for (let x = 13; x <= 37; x++) {
      const y = -25 - Math.round(((x - 13) / 24) * 3);
      p(x, y, 1, 4, INK);
      p(x, y, 1, 1, x > 27 ? '#9a8aa8' : '#75658a');
      p(x, y + 1, 1, 1, x % 5 === 3 ? '#2a2236' : '#463a58');
    }
    for (let x = 17; x < 32; x++) p(x, -21 - Math.round(((x - 13) / 24) * 3), 1, 1, '#1c1626');
    p(23, -28, 4, 2, '#5a4650');
    p(23, -28, 4, 1, '#a08898');
    for (const [x, w] of [
      [14, 4],
      [33, 3],
    ]) {
      const y = -26 - Math.round(((x - 13) / 24) * 3);
      p(x, y, w, 1, '#6a9a54');
      p(x + 1, y - 1, w - 2, 1, '#94bc70');
      p(x + 1, y + 1, 1, 2, '#4a7048');
    }
    p(18, -34, 5, 9, '#2e2638');
    p(21, -34, 1, 9, '#463a58');
    p(22, -34, 1, 9, '#5e5078');
    p(18, -30, 5, 1, '#1c1626');
    p(17, -35, 7, 2, '#6a3a44');
    p(17, -35, 7, 1, '#a06a74');
    p(18, -37, 1, 2, '#2a2234');
    p(22, -37, 1, 2, '#2a2234');
    p(16, -39, 8, 2, '#3a3046');
    p(17, -39, 6, 1, '#75658a');
    p(35, -11, 5, 6, '#6e4a38');
    p(39, -11, 1, 6, '#a87a54');
    p(35, -10, 5, 1, '#33262e');
    p(35, -7, 5, 1, '#33262e');
    p(35, -12, 5, 1, '#8a6248');
    p(13, -4, 4, 4, '#5a4650');
    p(13, -4, 4, 1, '#8a7a94');
    p(14, -6, 3, 2, '#c8a878');
    p(15, -6, 1, 1, '#6a4a3c');
    rumpf(p, ['#a08eac', '#4a3650', '#5a2e3c', '#7a4452', '#4a2634'], {
      fn: (x, y, d, bow) => {
        if (x > 18 && x < 26 && d > 1 && y > 0 && y < 4)
          return x === 19 || x === 25 ? '#3a2028' : y === 1 ? '#a06a5a' : '#84523f';
        return bow && y - d < -9 && d % 4 === 1 ? '#965a66' : null;
      },
    });
    for (const x of [20, 24]) p(x, 2, 1, 1, '#c8a090'); // geflickte Planke
    for (const x of [8, 15]) {
      p(x, 1, 1, 1, '#c8a878');
      p(x - 1, 2, 3, 3, '#a8885c');
      p(x, 2, 1, 1, '#d8c094');
      p(x - 1, 4, 3, 1, '#7a5e40');
    } // Fender aus Tau
    for (const [a, b, c] of [
      [-1, -2, 1],
      [0, -2, 0],
      [1, -2, 1],
      [-2, -1, 1],
      [2, -1, 1],
      [-2, 0, 0],
      [2, 0, 0],
      [-2, 1, 1],
      [2, 1, 1],
      [-1, 2, 1],
      [0, 2, 0],
      [1, 2, 1],
    ])
      p(32 + a, 0 + b, 1, 1, c ? '#f0e6d2' : '#d8583c'); // Rettungsring
    p(43, -5, 1, 5, '#8a8498');
    p(42, -4, 3, 1, '#a8a2b8');
    p(41, -1, 1, 1, '#8a8498');
    p(42, 0, 3, 1, '#8a8498');
    p(45, -1, 1, 1, '#a8a2b8');
    laterne(p);
  },
  leben(p, t, f) {
    rauch(p, 20, -40, t, f);
    const a = Math.sin(t * 1.1) > 0 ? 1 : 0,
      y = -29;
    p(28, y - 1 - a, 5, 2 + a, '#c87a44');
    p(27, y, 7, 1, '#a85c38');
    p(29, y - 1 - a, 1, 1, '#a85c38');
    p(31, y - 1 - a, 1, 1, '#a85c38');
    p(32, y - 3, 3, 3, '#d88e54');
    p(32, y - 4, 1, 1, '#d88e54');
    p(34, y - 4, 1, 1, '#d88e54');
    p(33, y - 2, 2, 1, '#8e4a30');
    p(34, y - 1, 1, 1, '#f0d8b8');
    const s = Math.max(0, Math.sin(t * 0.9)) * 2;
    p(26, y - Math.round(s), 1, 1 + Math.round(s), '#c87a44');
    p(25, y - Math.round(s), 1, 1, '#d88e54');
  },
}; // auf dem Dach schläft eine Katze

const SEGLER = {
  id: 'segler',
  segelt: true, // fährt ohne Motor
  name: 'Nachtsegler',
  text: 'Geflicktes Segel, niedrige Kajüte. Fährt auch, wenn die Kohle alle ist.',
  laterne: [54, -14],
  bau(p) {
    p(17, -11, 17, 13, '#4a3a4e');
    for (let x = 19; x < 33; x += 3) p(x, -11, 1, 11, '#3e3044');
    p(32, -11, 2, 11, '#705c78');
    p(17, -11, 1, 12, '#281e2e');
    for (let x = 14; x < 37; x++) {
      p(x, -14, 1, 3, INK);
      p(x, -14, 1, 1, x > 27 ? '#a894b0' : '#7c6c86');
    }
    p(14, -11, 23, 1, '#0e0c18');
    tuer(p, 20, -1, 5, 9);
    bullauge(p, 28, -8);
    p(16, -16, 4, 2, '#a8885c');
    p(17, -17, 2, 1, '#d8b888');
    p(31, -17, 4, 3, '#6a4634');
    p(31, -17, 4, 1, '#a87a54');
    p(31, -15, 4, 1, '#3a2c3c'); // Tauwerk und Kiste auf dem Dach
    p(37, -12, 4, 5, '#7a5238');
    p(40, -12, 1, 5, '#a87a54');
    p(37, -11, 4, 1, '#3a2c3c');
    p(37, -9, 4, 1, '#3a2c3c'); // Fass
    p(26, -56, 2, 43, '#5e4438');
    p(27, -56, 1, 43, '#a8805c');
    for (const y of [-50, -36, -19]) p(26, y, 2, 1, '#2a2030');
    p(26, -58, 2, 2, '#e8c878');
    strich(p, 27, -52, 16, -15, 'rgba(160,150,180,0.55)');
    rumpf(p, ['#c8d0e4', '#20263f', '#33416a', '#4e6298', '#27335a'], {
      heck: 3,
      fn: (x, y, d, bow) =>
        d === 2 ? (bow ? '#ecc878' : x % 9 === 8 ? '#8a6438' : '#c49a50') : null,
      ohneKluese: 1,
    });
    for (const x of [12, 20, 28]) bullauge(p, x, 3 - (x > 26 ? 1 : 0));
    for (const [x, y, h] of [
      [44, -11, 4],
      [45, -12, 4],
      [46, -13, 4],
      [47, -14, 4],
      [48, -15, 4],
      [49, -17, 5],
      [50, -19, 5],
    ]) {
      p(x, y, 1, h, '#4e6298');
      p(x, y, 1, 1, '#c8d0e4');
      p(x, y + h - 1, 1, 1, '#c49a50');
    } // der Bug läuft nach oben aus
    for (const [x, y, c] of [
      [51, -20, '#c49a50'],
      [51, -21, '#ecc878'],
      [52, -22, '#ecc878'],
      [53, -23, '#fff0b8'],
      [54, -23, '#fff0b8'],
      [55, -23, '#ecc878'],
      [56, -22, '#ecc878'],
      [57, -21, '#ecc878'],
      [57, -20, '#c49a50'],
      [56, -19, '#c49a50'],
      [55, -19, '#c49a50'],
      [54, -20, '#ecc878'],
    ])
      p(x, y, 1, 1, c);
    p(52, -21, 1, 1, '#c49a50'); // goldene Schnecke
    p(55, -18, 1, 1, '#8a7a94');
    p(55, -17, 1, 1, '#ecc878');
    p(55, -16, 1, 1, '#8a7a94');
    laterne(p, 54, -14, 0);
    p(54, -15, 3, 1, '#c49a50');
    p(53, -10, 5, 1, '#c49a50');
  },
  davor(p) {
    for (let x = 0; x < 14; x += 4) p(x, -5 - (x < 3 ? 1 : 0), 1, 5, '#5a4a62');
    p(0, -6, 14, 1, '#8a7a94');
  }, // Heckreling, vor der Figur
  leben(p, t, f, weg = t * f) {
    const wind = 0.6 + f,
      atem = Math.sin(t * 1.3) * 0.7,
      C = ['#8d8276', '#b5a791', '#d3c6ac', '#eae0c4', '#fff6dc'],
      RO = ['#642c36', '#8c3e44', '#b0564e', '#d07a62', '#f0ac88'];
    for (let y = -52; y < -18; y++) {
      const u = (y + 52) / 33,
        bau = Math.sin(u * Math.PI) * (2.6 + 1.6 * wind + atem),
        l = Math.round(1.5 + u * 14 + bau);
      for (let i = 0; i < l; i++) {
        const v = i / l,
          yy = y + Math.round(Math.sin(v * Math.PI) * -1.6),
          falte = Math.sin(v * 5.2 + u * 3 - t * 0.7 - weg) * 0.1;
        let s = 0.24 + v * 0.62 + falte - (u > 0.86 ? 0.14 : 0),
          c = C[cl(Math.floor(s * 5), 0, 4)];
        if (i >= l - 1) c = C[4];
        if (i === 0) c = C[0];
        if ((y + 52) % 7 === 6 && i > 0) c = C[cl(Math.floor(s * 5) - 1, 0, 3)];
        const mx = i - 6,
          my = y + 33,
          m = Math.hypot(mx, my);
        if (m < 4.3 && Math.hypot(mx + 2, my + 1.2) > 3.3) c = '#46588e';
        if (Math.abs(mx + 2) + Math.abs(my + 1) < 1.2) c = '#b4823c';
        const fx = i - 11,
          fy = y + 25;
        if (fx >= 0 && fx < 5 && fy >= 0 && fy < 5)
          c =
            (fx === 0 || fx === 4 || fy === 0 || fy === 4) && (fx + fy) & 1
              ? '#5e3a34'
              : (fx + fy * 2) % 4 < 2
                ? '#c8705a'
                : '#dc9068';
        const gx = i - 2,
          gy = y + 43;
        if (gx >= 0 && gx < 3 && gy >= 0 && gy < 3) c = '#7f9a86';
        p(25 - i, yy, 1, 2, c);
      }
      if (y === -25) for (let i = 2; i < l - 1; i += 3) p(25 - i, y + 1, 1, 2, '#8d8276');
    }
    p(6, -18, 21, 2, '#4a3440');
    p(6, -18, 21, 1, '#9a7454');
    for (const x of [10, 17]) p(x, -17, 1, 1, '#d8b888');
    for (let y = -50; y < -16; y++) {
      const u = (y + 50) / 34,
        L = 29 + Math.round(u * u * 5),
        Rr = Math.round(29 + u * 23 + Math.sin(u * Math.PI) * (1.2 + 1.4 * wind + atem * 0.6));
      for (let x = L; x <= Rr; x++) {
        const v = (x - L) / Math.max(1, Rr - L),
          s = 0.12 + v * 0.7 + Math.sin(v * 4 + u * 5 - t * 0.9 - weg) * 0.09;
        let c = RO[cl(Math.floor(s * 5), 0, 4)];
        if (x === Rr) c = '#fff0d0';
        if ((y + 50) % 8 === 7) c = RO[cl(Math.floor(s * 5) - 1, 0, 3)];
        const sx = x - 35,
          sy = y + 26;
        if (
          (Math.abs(sx) + Math.abs(sy) < 3 && (sx === 0 || sy === 0)) ||
          Math.abs(sx) + Math.abs(sy) < 2
        )
          c = '#f8dc90';
        p(x, y + Math.round(v * -1), 1, 2, c);
      }
    }
    strich(p, 28, -53, 56, -18, '#9a92ac');
    [
      [34, -46],
      [40, -38],
      [46, -31],
      [52, -23],
    ].forEach(([x, y], i) => {
      const a = 0.6 + 0.4 * Math.sin(t * 1.7 + i * 1.9);
      p(x, y, 1, 1, DUNKEL);
      p(x, y + 1, 1, 2, `rgba(255,214,130,${a.toFixed(2)})`);
      schein(p, x, y + 2, 4, '255,206,120', 0.05 * a);
    });
    wimpel(p, 25, -58, 13, t + weg * 0.5, '#d8583c', '#f8dc90');
  },
};

const DRACHE = {
  id: 'drache',
  name: 'Laternendrache',
  text: 'Grimmiger Blick, weiches Herz. Trägt die Laterne freiwillig.',
  laterne: [55, -27],
  G: ['#12292c', '#1d4644', '#2d6a60', '#469080', '#74bc9c', '#b8ecc0'],
  hals: (u) => kurve([39, -3], [56, -9], [38, -20], [47, -35], u),
  bau(p) {
    const G = this.G; // Pagode: zwei Stockwerke, Gitterfenster, geschwungene Dächer
    p(17, -15, 17, 16, '#5a2630');
    p(17, -15, 1, 16, '#2a1420');
    p(32, -15, 2, 16, '#94443c');
    for (const x of [18, 30]) {
      p(x, -12, 3, 8, DUNKEL);
      p(x, -11, 3, 6, '#d8a050');
      p(x + 1, -11, 1, 6, '#6a3428');
      p(x, -9, 3, 1, '#6a3428');
      p(x, -7, 3, 1, '#6a3428');
    }
    tuer(p, 22, -1, 6, 13);
    p(21, -26, 10, 8, '#4a1e2a');
    p(29, -26, 2, 8, '#94443c');
    p(23, -24, 5, 4, DUNKEL);
    p(24, -23, 3, 3, '#ffd27a');
    p(25, -23, 1, 3, '#8a5430');
    const dach = (cy, h, w0, w1) => {
      for (let y = 0; y < h; y++) {
        const u = y / (h - 1),
          w = Math.round(w0 + (w1 - w0) * u ** 1.9);
        for (let x = -w; x <= w; x++) {
          const e = x / (w + 0.5),
            auf = Math.round(3 * Math.max(0, Math.abs(x) / w1 - 0.62) ** 1.2 * 2.6),
            k = Math.round((x / (1 + u)) * 1.5 + 60) % 3;
          let c =
            k === 0
              ? e > 0.2
                ? '#a8403a'
                : '#5e2028'
              : e < -0.5
                ? '#7e2c34'
                : e < 0.1
                  ? '#a03c3a'
                  : e < 0.6
                    ? '#c4563e'
                    : '#e2805a';
          if (y === h - 1) c = e > 0 ? '#f0c870' : '#b8863c';
          p(25 + x, cy + y - auf, 1, 1, c);
          if (y === h - 1) p(25 + x, cy + h - auf, 1, 1, INK);
        }
      }
      for (const s of [-1, 1]) {
        p(25 + s * (w1 + 1) - (s < 0 ? 1 : 0), cy + h - 4, 2, 2, '#f0c870');
        p(25 + s * (w1 + 2), cy + h - 5, 1, 1, '#ffe6a0');
      }
    };
    dach(-22, 8, 6, 15);
    dach(-35, 9, 1, 9);
    p(24, -39, 3, 4, '#c89c4c');
    p(25, -42, 1, 4, '#f8dc90');
    p(23, -36, 5, 1, '#f0c870');
    rumpf(p, ['#dcc080', '#173634', G[2], G[3], G[1]], {
      rise: 9,
      heck: 4,
      ohneKluese: 1,
      fn: (x, y, d) => {
        if (d === 2) return x % 6 === 5 ? '#8a6438' : '#c89c4c';
        const r = y & 1,
          k = (x + ((y >> 1) & 1) * 2) & 3;
        return r
          ? k === 0
            ? G[1]
            : k === 2
              ? G[3]
              : G[2]
          : k === 0
            ? G[0]
            : k === 2
              ? G[4]
              : G[2];
      },
    });
    for (const x of [13, 20, 27, 34])
      kugel(p, x, 3 - (x > 30 ? 1 : 0), 2, 2, ['#6a2430', '#a83c38', '#d86a4c'], (a, b) =>
        a === 0 && b === 0 ? '#ffe6a0' : Math.abs(a) + Math.abs(b) === 1 ? '#c89c4c' : 0,
      );
    // Hals: S-Bogen, dunkler Rücken, Schuppen, helle Bauchplatten
    for (let i = 0; i <= 150; i++) {
      const u = i / 150,
        [X, Y, dx, dy] = this.hals(u),
        w = mitte(10.5, 6, u ** 0.7),
        nx = -dy,
        ny = dx;
      for (let s = 0; s <= 1.001; s += 0.07) {
        const q = (s - 0.5) * w,
          k = Math.floor(i / 5) % 2,
          z = Math.floor(s * 7);
        let c =
          s < 0.1
            ? G[0]
            : s < 0.24
              ? G[1]
              : s > 0.7
                ? i % 10 < 2
                  ? '#94804c'
                  : s > 0.9
                    ? '#fff0c4'
                    : '#e0cc94'
                : s > 0.64
                  ? G[1]
                  : (z + k) % 2
                    ? G[s > 0.44 ? 4 : 3]
                    : G[s > 0.44 ? 3 : 2];
        p(Math.round(X + nx * q), Math.round(Y + ny * q), 1, 1, c);
      }
    }
    pixel(
      p,
      41,
      -47,
      [
        '..h.....h............',
        '.Hh....Hh............',
        '.Hhh...Hhh...........',
        '..Hh.h..Hh.h.........',
        '..Hhhh..Hhhh.........',
        '...Hhh...Hhh.........',
        '....Hh334Hh4.........',
        '....2334444445.......',
        '...22333gggg445...55.',
        '..122333kkyyg4455555n',
        '..1223334kkk444444445',
        '..12233334444444444k4',
        '..112233333333334443.',
        '...112k2333w3w33w3w..',
        '...1122krrrwrwrrwr...',
        '....1122kRRrrrr......',
        '....111223kw3kw3.....',
        '.....1112233334......',
        '......1111222........',
      ],
      {
        h: '#f0e2b0',
        H: '#b0905c',
        1: G[1],
        2: G[2],
        3: G[3],
        4: G[4],
        5: G[5],
        k: '#0e1820',
        y: '#ffd860',
        g: '#f0c870',
        n: G[4],
        r: '#c84a44',
        R: '#7e2c34',
        w: '#fffaec',
      },
    );
    strich(p, 56, -31, 56, -29, '#8a7a94');
    laterne(p, 55, -27, 0);
    p(54, -28, 5, 1, '#c89c4c');
    p(56, -22, 1, 2, '#d8583c');
  },
  leben(p, t, f, weg = t * f) {
    const G = this.G,
      M = ['#8e2c34', '#cc4a3c', '#ec8048', '#f8c468'];
    for (let i = 0; i < 11; i++) {
      const u = 0.16 + i * 0.079,
        [X, Y, dx, dy] = this.hals(u),
        w = mitte(10.5, 6, u ** 0.7) / 2,
        x0 = X + dy * w,
        y0 = Y - dx * w,
        l = 5 + (i % 3) * 1.6 + f * 3;
      for (let k = 0; k < l; k++) {
        const a = k / l,
          y =
            y0 -
            k * (0.55 - f * 0.35) +
            Math.sin(t * 1.1 + weg * 0.9 - k * 0.35 + i * 0.4) * a * a * 1.7,
          d = a < 0.4 ? 3 : a < 0.75 ? 2 : 1;
        p(x0 - k * 0.9, y, 1, d, M[cl(Math.floor(a * 3 + (i & 1) * 0.7), 0, 3)]);
      }
    } // Mähne weht nach hinten
    for (let b = 0; b < 2; b++) {
      let X = 60,
        Y = -36 + b;
      for (let k = 0; k < 14; k++) {
        X += b ? 0.45 - k * 0.1 : 0.9 - k * 0.13;
        Y += b ? 0.95 : -0.5 + k * 0.1;
        p(
          X + Math.sin(t * 2 - k * 0.4 + b * 2) * k * 0.13,
          Y + Math.cos(t * 1.7 - k * 0.35) * k * 0.08,
          1,
          1,
          k > 10 ? '#fff0c4' : '#d8b870',
        );
      }
    } // Barthaare
    for (let k = 0; k <= 22; k++) {
      const a = k / 22,
        X = 1 - Math.sin(a * 3.4) * 9 - a * 2,
        Y = 1 - a * 15 + Math.sin(t * 1.5 - a * 3) * a * 2,
        w = Math.round(6 - a * 3.6);
      p(X - (w >> 1), Y, w, 2, k % 4 === 3 ? G[1] : G[3]);
      p(X + (w >> 1) - 1, Y, 1, 2, G[4]);
      if (k % 4 === 1) p(X - (w >> 1) - 1, Y, 1, 1, '#cc4a3c');
      if (k === 22)
        for (let j = 0; j < 7; j++)
          p(
            X - 2 + j * 0.8 + Math.sin(t * 1.1 + j * 0.3) * 0.6,
            Y - 1 - (j % 3) * 1.4,
            1,
            3,
            M[1 + (j % 3)],
          );
    } // Schweif
    if (t % 4.7 < 0.16) {
      p(50, -39, 4, 3, G[3]);
      p(50, -38, 4, 1, '#0e1820');
    } else p(51 + (Math.floor(t / 3.1) & 1), -38, 1, 1, '#fffbe0');
    {
      const a = (t * 0.32) % 1;
      if (a < 0.6)
        for (let i = 0; i < 4; i++)
          p(
            62 + a * 7 - f * a * 14 + Math.sin(i * 2 + t),
            -39 - a * 9 - i * 1.6,
            2 - (i >> 1),
            1,
            `rgba(236,240,244,${(0.7 * (1 - a / 0.6)).toFixed(2)})`,
          );
    }
  },
};

const BAUM = {
  id: 'baum',
  name: 'Wurzelboot',
  text: 'Niemand hat es gebaut. Es ist eines Tages einfach losgeschwommen.',
  bau(p) {
    const stamm = (y) => {
      const u = (y + 32) / 32;
      return [25 + Math.sin(u * 3.1) * 2, 2.8 + 6.6 * u ** 2.8];
    };
    for (let y = -32; y < 1; y++) {
      const [cx, w] = stamm(y);
      for (let x = Math.round(cx - w); x <= cx + w; x++) {
        const e = (x - cx) / w,
          r = Math.sin(((x - cx) * 1.5) / (0.6 + w * 0.12) + y * 0.16);
        p(
          x,
          y,
          1,
          1,
          e < -0.66
            ? '#2e2028'
            : e > 0.7
              ? '#b89878'
              : r > 0.55
                ? '#402c2a'
                : e > 0.15
                  ? '#7a5c46'
                  : '#5e4438',
        );
      }
    }
    for (const [x, s] of [
      [15, -1],
      [35, 1],
    ])
      for (let i = 0; i < 5; i++)
        p(x + s * i, top(x + s * i) - 2 + (i >> 1), 2, 3 - (i >> 1), s > 0 ? '#94745a' : '#402c2a');
    strich(p, 26, -20, 38, -31, '#7a5c46', 2);
    strich(p, 25, -23, 12, -33, '#402c2a', 2);
    strich(p, 27, -25, 33, -38, '#5e4438', 2);
    tuer(p, 22, -2, 6, 11);
    p(24, -20, 4, 4, '#1a1218');
    p(23, -19, 6, 2, '#1a1218');
    for (let y = -30; y < 0; y++) {
      p(17, y, 1, 1, '#8a6a50');
      p(20, y, 1, 1, '#b89878');
      if (y % 3 === 0) p(17, y, 4, 1, '#d8b888');
    }
    const B = ['#421a28', '#662830', '#8e3a34', '#b85638', '#d87c40', '#eea858'],
      laub = (cx, cy, rx, ry, k = 0) =>
        kugel(p, cx, cy, rx, ry, B, (x, y, u, v) =>
          u * u + v * v > 0.74 && H((cx + x) >> 1, (cy + y) >> 1) < 0.48
            ? null
            : (H((cx + x) >> 1, cy + y + 9) - 0.5) * 0.42 + k,
        );
    laub(25, -38, 17, 9, -0.38);
    laub(12, -35, 9, 6, -0.12);
    laub(39, -34, 9, 6, -0.1);
    laub(17, -42, 9, 7, -0.06);
    laub(35, -42, 9, 7);
    laub(26, -46, 11, 7, 0.02);
    p(22, -39, 9, 8, '#4a3230');
    p(23, -38, 7, 7, '#80624a');
    p(29, -38, 1, 7, '#b89878');
    for (let i = 0; i < 7; i++) {
      p(26 - i, -44 + i, 1, 2, '#3a5a54');
      p(27 + i, -44 + i, 1, 2, '#6fae94');
      if (i < 5) p(26 - i, -42 + i, i * 2 + 1, 1, '#5e4438');
    }
    p(24, -36, 4, 4, DUNKEL);
    p(25, -35, 2, 3, '#ffd27a');
    p(21, -31, 11, 1, '#b89878');
    laub(17, -34, 6, 4, -0.02);
    laub(34, -33, 6, 4, 0.04);
    laub(26, -29, 5, 2, -0.2);
    rumpf(p, ['#b89878', '#33242a', '#5e4438', '#80624a', '#402c2a'], {
      heck: 4,
      ohneKluese: 1,
      fn: (x, y, d, bow) => {
        const n = Math.sin(x * 0.32 + Math.sin(y * 0.9 + x * 0.05) * 1.3 + y * 0.9);
        return n > 0.8
          ? '#33242a'
          : n < -0.84
            ? '#94745a'
            : d === 2 && H(x >> 1, 3) > 0.45
              ? '#5c8a4c'
              : null;
      },
    });
    kugel(p, 9, 3, 3, 2, ['#33242a', '#8a6a50', '#b89878'], (x, y) =>
      Math.abs(x) + Math.abs(y) < 2 ? '#241a20' : 0,
    );
    kugel(p, 37, 1, 3, 2, ['#33242a', '#8a6a50', '#b89878'], (x, y) =>
      Math.abs(x) + Math.abs(y) < 2 ? '#241a20' : 0,
    );
    for (const [a, b, c, d] of [
      [43, -3, 47, 7],
      [1, 0, -3, 7],
    ])
      for (let i = 0; i <= 14; i++) {
        const u = i / 14,
          w = u < 0.7 ? 3 : 2;
        p(mitte(a, c, u ** 0.6), mitte(b, d, u), w, 1, i % 3 ? '#5e4438' : '#94745a');
      }
    for (const [x, y, n] of [
      [12, -3, 1],
      [15, 2, 0],
      [40, -4, 0],
      [43, -6, 1],
    ]) {
      p(x, y, 4, 1, '#d8a060');
      p(x + 1, y - 1, 2, 1, '#f0c888');
      if (n) p(x + 1, y + 1, 2, 1, '#8a6a50');
    }
    for (let x = 18; x < 45; x += 4) {
      const y = top(x);
      p(x, y - 1, 3, 1, '#6a9a54');
      p(x + 1, y - 2, 1, 1, '#a8cc78');
      if (x % 8 === 2) p(x + 2, y - 3, 1, 1, '#f0e0a0');
    }
    laterne(p);
  },
  leben(p, t, f) {
    [
      [10, -29, 5],
      [16, -29, 9],
      [34, -28, 6],
      [40, -28, 3],
    ].forEach(([x, y, l], i) => {
      const s = Math.sin(t * 1.4 + i * 1.7) * 0.9 - f * 1.6;
      strich(p, x, y, x + s, y + l, '#33242a');
      lampe(p, Math.round(x + s), y + l + 1, i & 1 ? '#ffb860' : '#ffd27a');
    });
    const zu = t % 5.3 < 0.18;
    for (const x of [24, 27]) p(x, -19, 1, zu ? 1 : 2, zu ? '#402c2a' : '#ffd860'); // jemand wohnt im Astloch
    for (let i = 0; i < 7; i++) {
      const a = (t * 0.12 + i / 7) % 1;
      p(
        10 + i * 5 - a * (14 + 16 * f) + Math.sin(a * 9 + i) * 3,
        -34 + a * 40,
        2,
        1,
        ['#d87c40', '#eea858', '#b85638'][i % 3],
      );
    }
    for (let i = 0; i < 9; i++)
      if (Math.sin(t * 2 + i * 2.3) > 0.3) p(8 + H(i, 3) * 36, -46 + H(i, 4) * 15, 2, 1, '#eea858');
    const h = Math.floor(t * 0.8) % 3 === 0 ? 1 : 0;
    p(41, -41 - h, 3, 2, '#5a78a8');
    p(43, -42 - h, 2, 2, '#5a78a8');
    p(45, -41 - h, 1, 1, '#f0c870');
    p(44, -42 - h, 1, 1, DUNKEL);
    p(42, -39 - h, 1, 1, '#e8dcbe');
  },
};

const GARTEN = {
  id: 'glas',
  name: 'Schwimmgarten',
  text: 'Tomaten im Winter, Glühwürmchen das ganze Jahr.',
  bau(p) {
    for (let y = -23; y < 1; y++)
      for (let x = 14; x < 37; x++)
        p(
          x,
          y,
          1,
          1,
          y > -8
            ? H(x, y) < 0.2
              ? '#6a4a34'
              : '#46322a'
            : y > -13
              ? H(x >> 1, y >> 1) < 0.4
                ? '#2c5a44'
                : '#3a7050'
              : H(x >> 1, y >> 1) < 0.25
                ? '#34685a'
                : '#264e4c',
        );
    for (let y = -35; y < -23; y++) {
      const w = Math.round((y + 36) * 1);
      for (let x = 25 - w; x <= 25 + w; x++) p(x, y, 1, 1, x > 25 ? '#5a948a' : '#34685e');
    }
    const ranke = (x, y, h, d, c, l, s) => {
      for (let i = 0; i < h; i++) {
        const X = Math.round(x + d * (i / h) + Math.sin(i * 0.7 + s) * 0.8);
        p(X, y - i, 1, 1, c);
        if (i % 3 === 1) {
          const k = i & 1 ? 1 : -1;
          p(X + (k > 0 ? 1 : -3), y - i - 1, 3, 2, c);
          p(X + (k > 0 ? 2 : -3), y - i - 2, 2, 1, l);
        }
      }
    };
    ranke(17, -6, 17, 1, '#3a7a4c', '#94d07c', 0);
    ranke(34, -6, 18, -1, '#3a7a4c', '#a8dc84', 2);
    ranke(20, -6, 10, 0, '#4c8a50', '#b8e090', 1);
    ranke(31, -6, 11, 1, '#4c8a50', '#b8e090', 3);
    for (const [x, y] of [
      [18, -11],
      [33, -13],
      [31, -9],
      [16, -17],
      [34, -19],
      [20, -14],
    ]) {
      p(x, y, 2, 2, '#d8482e');
      p(x + 1, y, 1, 1, '#ffb088');
      p(x, y - 1, 1, 1, '#94d07c');
    }
    p(25, -34, 1, 6, '#8a7a5c');
    p(22, -28, 7, 3, '#8a5a3c');
    p(22, -28, 7, 1, '#c08a5c');
    for (const [x, y] of [
      [21, -26],
      [23, -25],
      [26, -25],
      [28, -26],
      [22, -29],
      [27, -30],
      [24, -30],
    ]) {
      p(x, y, 2, 2, '#4c8a50');
      p(x, y, 1, 1, '#b8e090');
    }
    p(24, -31, 2, 1, '#e87a9a');
    p(28, -29, 1, 1, '#e87a9a');
    for (let y = -23; y < -6; y++)
      for (const x of [15, 32]) {
        const k = x + 7 - ((y + 30) % 9);
        if (k > x && k < x + 4) p(k, y, 1, 1, 'rgba(236,255,244,0.4)');
      }
    for (let y = -33; y < -24; y++) {
      const k = 27 + (y + 34) * 0.7;
      p(k, y, 2, 1, 'rgba(240,255,248,0.42)');
    }
    for (const x of [14, 19, 30, 36]) p(x, -23, 1, 24, x === 14 ? '#a4bcb0' : '#eaf4e8');
    p(14, -8, 23, 1, '#c4d4c8');
    for (let i = 0; i <= 13; i++) {
      p(12 + i, -23 - i, 1, 2, '#a4bcb0');
      p(38 - i, -23 - i, 1, 2, '#f8fff4');
    }
    for (const s of [-1, 1])
      for (let i = 0; i < 9; i++)
        p(25 + s * Math.round(i * 0.68), -34 + i + 2, 1, 1, s > 0 ? '#eaf4e8' : '#a4bcb0');
    p(12, -22, 27, 1, INK);
    p(12, -23, 27, 1, '#eaf4e8');
    p(24, -40, 3, 4, '#c49a50');
    p(25, -43, 1, 4, '#f0d084');
    p(23, -37, 5, 1, '#f0d084');
    tuer(p, 22, -2, 6, 13);
    p(21, -17, 8, 1, '#eaf4e8');
    p(12, -13, 2, 13, '#4c8a50');
    for (const [x, y, c] of [
      [11, -12, '#e87a9a'],
      [13, -9, '#f8b0c0'],
      [11, -6, '#e87a9a'],
      [13, -14, '#f8b0c0'],
      [12, -3, '#e87a9a'],
    ])
      p(x, y, 2, 2, c);
    rumpf(p, ['#c4d4c8', '#263840', '#40606a', '#608890', '#304a54'], {
      heck: 2,
      fn: (x, y, d) => (d === 2 ? (x % 7 === 6 ? '#8aa8a4' : '#a8c4b8') : null),
    });
    for (let x = 14; x < 34; x++) {
      const y = top(x) + 4;
      p(x, y, 1, 2, '#7a5238');
      p(x, y, 1, 1, '#a87a54');
    }
    for (let i = 0; i < 10; i++) {
      const x = 14 + i * 2,
        y = top(x) + 3;
      p(x, y, 2, 1, i & 1 ? '#4c8a50' : '#6aa85c');
      p(x + (i & 1), y - 1, 1, 1, ['#f8dc90', '#e8845a', '#b48ad0', '#fffaec'][i & 3]);
    } // Blumenkasten außen an der Bordwand
    for (const [x, h] of [[41, 10]]) {
      const y = top(x);
      p(x, y - h, 1, h, '#4c8a50');
      p(x - 2, y - h + 5, 2, 1, '#7ab868');
      p(x + 1, y - h + 7, 2, 1, '#7ab868');
      for (const [a, b] of [
        [0, -2],
        [0, 2],
        [-2, 0],
        [2, 0],
        [-1, -1],
        [1, -1],
        [-1, 1],
        [1, 1],
      ])
        p(x + a, y - h + b - 1, 1, 1, a > 0 || b < 0 ? '#ffe080' : '#e0a83c');
      p(x, y - h - 1, 1, 1, '#5a3428');
    }
    laterne(p);
  },
  leben(p, t) {
    schein(p, 25, -15, 15, '230,246,150', 0.035);
    for (let i = 0; i < 7; i++)
      funkel(
        p,
        16 + (Math.sin(t * 0.4 + i * 2) + 1) * 9,
        -19 + Math.cos(t * 0.5 + i) * 11,
        t,
        i,
        '244,255,150',
      );
    for (let i = 0; i < 4; i++)
      funkel(
        p,
        24 + Math.sin(t * 0.3 + i * 2) * 20,
        -36 + Math.cos(t * 0.6 + i * 3) * 6,
        t,
        i + 5,
        '244,255,150',
      );
    const X = 41 + Math.sin(t * 0.7) * 6,
      Y = -24 + Math.sin(t * 1.3) * 4,
      k = Math.floor(t * 8) & 1;
    p(X, Y, 1, 2, DUNKEL);
    p(X - 1, Y - 1 + k, 1, 2 - k, '#e87a9a');
    p(X + 1, Y - 1 + k, 1, 2 - k, '#f8b0c0');
    for (let i = 0; i < 3; i++) {
      const a = (t * 0.22 + i / 3) % 1;
      p(35 - a * 5, -37 - a * 9, 2, 1, `rgba(240,250,244,${(0.4 * (1 - a)).toFixed(2)})`);
    }
  },
};

// Die vier gewählten Boote.
export const BOATS = [KUTTER, SEGLER, BAUM, GARTEN, DRACHE];
