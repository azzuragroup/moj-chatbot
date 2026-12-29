/**
 * Kształty z punktów na stronę główną: każdy to tablica [x, y, z, x, y, z, …] w zakresie około −1…1.
 * Czysta geometria bez przeglądarki (testowana w Node). Oś y rośnie w dół, jak na ekranie.
 */
type P = [number, number, number];
type Odcinek = [P, P];

/** Rozkłada n punktów równo po długości odcinków. */
function naOdcinkach(odcinki: Odcinek[], n: number): number[] {
  const dl = odcinki.map(([a, b]) => Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]));
  const suma = dl.reduce((s, d) => s + d, 0);
  const out: number[] = [];
  let nr = 0;
  let przed = 0;
  for (let i = 0; i < n; i++) {
    const s = ((i + 0.5) / n) * suma;
    while (nr < odcinki.length - 1 && s > przed + dl[nr]) przed += dl[nr++];
    const t = dl[nr] ? (s - przed) / dl[nr] : 0;
    const [a, b] = odcinki[nr];
    out.push(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t);
  }
  return out;
}

const lamana = (p: P[], zamknij = false): Odcinek[] => {
  const o: Odcinek[] = p.slice(1).map((b, i) => [p[i], b]);
  return zamknij ? [...o, [p[p.length - 1], p[0]]] : o;
};

/** Prostokąt z zaokrąglonymi rogami. */
function ramka(w: number, h: number, r: number, z: number, cx = 0, cy = 0): P[] {
  const p: P[] = [];
  const rogi = [
    [w - r, -h + r, -90],
    [w - r, h - r, 0],
    [-w + r, h - r, 90],
    [-w + r, -h + r, 180],
  ];
  for (const [x, y, k] of rogi)
    for (let i = 0; i <= 6; i++) {
      const a = ((k + i * 15) * Math.PI) / 180;
      p.push([cx + x + Math.cos(a) * r, cy + y + Math.sin(a) * r, z]);
    }
  return p;
}

const X = 0.62;
const Z = 0.92;
const DOL = 0.72;
const OKAP = -0.12;
const KALENICA = -0.78;

/** Stalowy szkielet domu: ramy, słupki i dach dwuspadowy. */
export function szkielet(n: number): number[] {
  const o: Odcinek[] = [];
  for (let i = 0; i <= 5; i++) {
    const z = -Z + (i / 5) * 2 * Z;
    o.push(...lamana([[-X, DOL, z], [-X, OKAP, z], [0, KALENICA, z], [X, OKAP, z], [X, DOL, z]], true));
    if (i === 0 || i === 5) for (const x of [-0.31, 0, 0.31]) o.push([[x, DOL, z], [x, OKAP - (1 - Math.abs(x) / X) * (OKAP - KALENICA), z]]);
  }
  for (const [x, y] of [[-X, DOL], [-X, OKAP], [0, KALENICA], [X, OKAP], [X, DOL], [-X, 0.3], [X, 0.3], [-X / 2, (OKAP + KALENICA) / 2], [X / 2, (OKAP + KALENICA) / 2]]) o.push([[x, y, -Z], [x, y, Z]]);
  return naOdcinkach(o, n);
}

/** Ten sam dom gotowy: ściany i dach z gęstych rzędów, z oknami i drzwiami. */
export function gotowyDom(n: number): number[] {
  const o: Odcinek[] = [];
  const rzedy = 15;
  for (let i = 0; i <= rzedy; i++) {
    const y = DOL + (OKAP - DOL) * (i / rzedy);
    const okno = y < 0.42 && y > 0.06;
    for (const x of [-X, X])
      for (const [a, b] of okno ? [[-Z, -0.6], [-0.2, 0.2], [0.6, Z]] : [[-Z, Z]]) o.push([[x, y, a], [x, y, b]]);
    for (const z of [-Z, Z])
      for (const [a, b] of y > 0.1 ? [[-X, -0.16], [0.16, X]] : [[-X, X]]) o.push([[a, y, z], [b, y, z]]);
    const t = i / rzedy;
    for (const s of [-1, 1]) o.push([[s * (X + 0.08) * (1 - t), OKAP + 0.05 + (KALENICA - OKAP - 0.05) * t, -Z - 0.08], [s * (X + 0.08) * (1 - t), OKAP + 0.05 + (KALENICA - OKAP - 0.05) * t, Z + 0.08]]);
  }
  return naOdcinkach(o, n);
}

/** Dymek rozmowy z trzema kropkami. */
export function dymek(n: number): number[] {
  const o: Odcinek[] = [];
  for (const z of [-0.16, -0.05, 0.05, 0.16]) {
    o.push(...lamana(ramka(0.95, 0.6, 0.26, z, 0, -0.12), true));
    o.push(...lamana([[-0.55, 0.47, z], [-0.72, 0.86, z], [-0.16, 0.48, z]]));
  }
  for (const x of [-0.42, 0, 0.42])
    for (const r of [0.04, 0.08, 0.12]) for (const z of [-0.08, 0.08]) o.push(...lamana(ramka(r, r, r, z, x, -0.12), true));
  return naOdcinkach(o, n);
}

/** Koperty jedna za drugą, najpilniejsza z przodu. */
export function koperty(n: number): number[] {
  const o: Odcinek[] = [];
  [0, 1, 2].forEach((i) => {
    const s = 0.86 - i * 0.1;
    const cy = 0.08 - i * 0.36;
    const z = 0.5 - i * 0.5;
    for (const dz of i === 0 ? [0, 0.04, 0.08] : [0]) {
      o.push(...lamana(ramka(s, s * 0.6, 0.06, z + dz, 0, cy), true));
      o.push(...lamana([[-s, cy - s * 0.54, z + dz], [0, cy + s * 0.12, z + dz], [s, cy - s * 0.54, z + dz]]));
    }
  });
  return naOdcinkach(o, n);
}

/** Telefon z rolką: ekran, trójkąt odtwarzania i pasek postępu. */
export function telefon(n: number): number[] {
  const o: Odcinek[] = [];
  for (const z of [-0.09, -0.03, 0.03, 0.09]) o.push(...lamana(ramka(0.52, 0.98, 0.14, z), true));
  o.push(...lamana(ramka(0.45, 0.88, 0.08, 0.09), true));
  for (let i = 0; i < 9; i++) {
    const k = 0.26 * (1 - i / 9);
    o.push(...lamana([[-0.6 * k + 0.02, -k, 0.12], [1.1 * k + 0.02, 0, 0.12], [-0.6 * k + 0.02, k, 0.12]], true));
  }
  for (const [y, w] of [[0.6, 0.34], [0.69, 0.2], [0.78, 0.34]]) o.push([[-0.34, y, 0.1], [-0.34 + 2 * w, y, 0.1]]);
  return naOdcinkach(o, n);
}

/** Słupki rosnące w prawo i linia trendu. */
export function wykres(n: number): number[] {
  const o: Odcinek[] = [];
  const h = [0.35, 0.55, 0.45, 0.8, 1.05, 1.4];
  h.forEach((v, i) => {
    const x = -0.95 + i * 0.34;
    for (const z of [-0.12, 0.12]) o.push(...lamana([[x, 0.8, z], [x, 0.8 - v, z], [x + 0.22, 0.8 - v, z], [x + 0.22, 0.8, z]], true));
    for (const dx of [0, 0.22]) o.push([[x + dx, 0.8 - v, -0.12], [x + dx, 0.8 - v, 0.12]]);
  });
  const trend: P[] = h.map((v, i) => [-0.84 + i * 0.34, 0.8 - v - 0.18, 0]);
  for (const z of [-0.02, 0, 0.02]) o.push(...lamana(trend.map(([x, y]) => [x, y, z] as P)));
  o.push([[-1.05, 0.8, 0.2], [1.1, 0.8, 0.2]], [[-1.05, 0.8, -0.2], [1.1, 0.8, -0.2]]);
  return naOdcinkach(o, n);
}

// ---------- Kształty przy tytułach stron w aplikacji ----------

const kolo = (r: number, z: number, cx = 0, cy = 0): Odcinek[] => lamana(Array.from({ length: 48 }, (_, i): P => [cx + Math.cos((i / 48) * 2 * Math.PI) * r, cy + Math.sin((i / 48) * 2 * Math.PI) * r, z]), true);

/** Zegar: historia rozmów. */
export function zegar(n: number): number[] {
  const o: Odcinek[] = [];
  for (const z of [-0.1, 0, 0.1]) o.push(...kolo(0.86, z));
  o.push(...kolo(0.76, 0.1));
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * 2 * Math.PI;
    o.push([[Math.cos(a) * 0.62, Math.sin(a) * 0.62, 0.1], [Math.cos(a) * 0.7, Math.sin(a) * 0.7, 0.1]]);
  }
  for (const d of [-0.02, 0.02]) o.push([[d, 0, 0.12], [d, -0.52, 0.12]], [[0, d, 0.12], [0.36, 0.2 + d, 0.12]]);
  return naOdcinkach(o, n);
}

/** Otwarta książka: baza wiedzy. */
export function ksiazka(n: number): number[] {
  const o: Odcinek[] = [];
  for (const s of [-1, 1])
    for (const g of [0, 0.05, 0.1]) {
      const luk = (y: number): P[] => Array.from({ length: 13 }, (_, i) => [s * (i / 12) * 0.95, y - Math.sin((i / 12) * Math.PI) * 0.16 + g, 0]);
      o.push(...lamana(luk(-0.5)), ...lamana(luk(0.62)), [[s * 0.95, -0.5 + g, 0], [s * 0.95, 0.62 + g, 0]]);
      if (g === 0) for (const y of [-0.24, -0.04, 0.16, 0.36]) o.push(...lamana(luk(y).slice(2, 11)));
    }
  o.push([[0, -0.5, 0], [0, 0.72, 0]], [[0, -0.5, 0.02], [0, 0.72, 0.02]]);
  return naOdcinkach(o, n);
}

/** Kartka z tekstem i zdjęciem: artykuły. */
export function kartka(n: number): number[] {
  const o: Odcinek[] = [];
  for (const z of [-0.1, 0, 0.1]) o.push(...lamana([[-0.62, -0.92, z], [0.34, -0.92, z], [0.62, -0.64, z], [0.62, 0.92, z], [-0.62, 0.92, z]], true));
  o.push(...lamana([[0.34, -0.92, 0.1], [0.34, -0.64, 0.1], [0.62, -0.64, 0.1]]));
  o.push(...lamana(ramka(0.44, 0.24, 0.04, 0.12, 0, -0.22), true), ...lamana([[-0.4, -0.02, 0.12], [-0.12, -0.3, 0.12], [0.08, -0.1, 0.12], [0.22, -0.22, 0.12], [0.4, -0.02, 0.12]]));
  for (const [y, w] of [[-0.66, 0.6], [0.22, 0.88], [0.38, 0.88], [0.54, 0.88], [0.7, 0.5]]) for (const d of [0, 0.02]) o.push([[-0.44, y + d, 0.12], [-0.44 + w, y + d, 0.12]]);
  return naOdcinkach(o, n);
}

/** Globus: podróże. */
export function globus(n: number): number[] {
  const o: Odcinek[] = [];
  const pkt = (a: number, b: number): P => [Math.cos(a) * Math.cos(b) * 0.88, Math.sin(b) * 0.88, Math.sin(a) * Math.cos(b) * 0.88];
  const krok = Array.from({ length: 33 }, (_, i) => i / 32);
  for (let i = 0; i < 12; i++) o.push(...lamana(krok.map((t) => pkt((i / 12) * 2 * Math.PI, (t - 0.5) * Math.PI))));
  for (const b of [-0.9, -0.45, 0, 0.45, 0.9]) o.push(...lamana(krok.map((t) => pkt(t * 2 * Math.PI, b))));
  return naOdcinkach(o, n);
}

/** Tarcza strzelnicza ze strzałą: misje agenta. */
export function cel(n: number): number[] {
  const o: Odcinek[] = [];
  for (const r of [0.2, 0.24, 0.52, 0.56, 0.84, 0.88]) o.push(...kolo(r, 0));
  for (const d of [-0.02, 0, 0.02]) o.push([[d, d, 0.02], [0.86 + d, -0.86 + d, 0.5]]);
  o.push(...lamana([[0.72, -0.72, 0.42], [0.74, -0.98, 0.5], [0.94, -1.06, 0.6]]), ...lamana([[0.72, -0.72, 0.42], [0.98, -0.74, 0.5], [1.06, -0.94, 0.6]]));
  return naOdcinkach(o, n).map((v) => v * 0.86);
}

/** Dwie karty obok siebie: porównanie. */
export function karty(n: number): number[] {
  const o: Odcinek[] = [];
  for (const [x, z0] of [[-0.52, -0.12], [0.52, 0.12]]) {
    for (const z of [z0 - 0.05, z0, z0 + 0.05]) o.push(...lamana(ramka(0.42, 0.78, 0.1, z, x), true));
    for (const [y, w] of [[-0.5, 0.36], [-0.22, 0.58], [-0.04, 0.58], [0.14, 0.58], [0.32, x < 0 ? 0.24 : 0.5], [0.5, x < 0 ? 0 : 0.58]]) if (w) for (const d of [0, 0.02]) o.push([[x - 0.29, y + d, z0 + 0.06], [x - 0.29 + w, y + d, z0 + 0.06]]);
  }
  return naOdcinkach(o, n);
}

/** Osoba: profil. */
export function osoba(n: number): number[] {
  const o: Odcinek[] = [];
  for (const z of [-0.1, -0.03, 0.03, 0.1]) {
    o.push(...kolo(0.34, z, 0, -0.46));
    const barki = Array.from({ length: 25 }, (_, i): P => [-Math.cos((i / 24) * Math.PI) * 0.8, 0.82 - Math.sin((i / 24) * Math.PI) * 0.78, z]);
    o.push(...lamana(barki, true));
  }
  return naOdcinkach(o, n);
}

/** Tarcza ze znakiem zgody: panel i bezpieczeństwo. */
export function tarcza(n: number): number[] {
  const o: Odcinek[] = [];
  const bok = (s: number): P[] => Array.from({ length: 15 }, (_, i) => [s * 0.72 * Math.sqrt(Math.max(0, 1 - (i / 14) ** 2.2)), -0.2 + (i / 14) * 1.12, 0]);
  for (const z of [-0.12, 0, 0.12])
    for (const k of [1, 0.88]) {
      const p: P[] = [[0, -0.92, 0], [0.72, -0.66, 0], ...bok(1), ...bok(-1).reverse(), [-0.72, -0.66, 0]];
      o.push(...lamana(p.map(([x, y]): P => [x * k, y * k, z]), true));
    }
  for (const d of [-0.04, 0, 0.04]) o.push(...lamana([[-0.32, 0.02 + d, 0.14], [-0.08, 0.26 + d, 0.14], [0.36, -0.28 + d, 0.14]]));
  return naOdcinkach(o, n);
}
