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
