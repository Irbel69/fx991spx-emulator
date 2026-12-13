// Numeric core for the Estadística and Distribución modes.
// Pure functions, no UI. Errors are thrown as CalcError (ERROR Cálculo).
import { mathErr } from './value';

// ======================================================================
// Statistics
// ======================================================================

export type RegType = 'lin' | 'quad' | 'log' | 'exp' | 'abx' | 'pow' | 'inv';
export type StatType = '1var' | RegType;

export interface StatData {
  x: number[];
  /** y values (two-variable types only) */
  y?: number[];
  /** frequencies (absent = all 1) */
  f?: number[];
}

export interface Sums {
  n: number; sx: number; sx2: number; sy: number; sy2: number;
  sxy: number; sx3: number; sx2y: number; sx4: number;
}

const sq = (v: number) => v * v;

/** frequency of row i (validated) */
function freqOf(d: StatData, i: number): number {
  const f = d.f ? d.f[i] : 1;
  if (!isFinite(f) || f < 0) throw mathErr();
  return f;
}

export function sums(d: StatData): Sums {
  const s: Sums = { n: 0, sx: 0, sx2: 0, sy: 0, sy2: 0, sxy: 0, sx3: 0, sx2y: 0, sx4: 0 };
  for (let i = 0; i < d.x.length; i++) {
    const f = freqOf(d, i), x = d.x[i], y = d.y ? d.y[i] : 0;
    s.n += f; s.sx += f * x; s.sx2 += f * x * x; s.sy += f * y; s.sy2 += f * y * y;
    s.sxy += f * x * y; s.sx3 += f * x * x * x; s.sx2y += f * x * x * y; s.sx4 += f * x * x * x * x;
  }
  return s;
}

/** mean / population variance / sample variance using a two-pass algorithm (more stable than Σx²) */
function moments(vals: number[], d: StatData) {
  let n = 0, sum = 0;
  for (let i = 0; i < vals.length; i++) { const f = freqOf(d, i); n += f; sum += f * vals[i]; }
  if (n <= 0) throw mathErr();
  const mean = sum / n;
  let ss = 0;
  for (let i = 0; i < vals.length; i++) ss += freqOf(d, i) * sq(vals[i] - mean);
  return { n, mean, ss };
}

export function mean(vals: number[], d: StatData) { return cleanStat(moments(vals, d).mean); }
export function popVar(vals: number[], d: StatData) { const m = moments(vals, d); return cleanStat(m.ss / m.n); }
export function sampVar(vals: number[], d: StatData) {
  const m = moments(vals, d);
  if (m.n <= 1) throw mathErr();
  return cleanStat(m.ss / (m.n - 1));
}

/** min / max over rows with non-zero frequency */
export function minMax(vals: number[], d: StatData): [number, number] {
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < vals.length; i++) {
    if (freqOf(d, i) === 0) continue;
    lo = Math.min(lo, vals[i]); hi = Math.max(hi, vals[i]);
  }
  if (lo === Infinity) throw mathErr();
  return [lo, hi];
}

/**
 * Quartiles and median as computed by CASIO ClassWiz:
 * the data are split in a lower and an upper half (the median itself is excluded
 * when n is odd); Q1 / Q3 are the medians of those halves. Frequencies must be integers.
 */
export function quartiles(d: StatData): { q1: number; med: number; q3: number } {
  const pairs: [number, number][] = [];
  let n = 0;
  for (let i = 0; i < d.x.length; i++) {
    const f = freqOf(d, i);
    if (!Number.isInteger(f)) throw mathErr();
    if (f > 0) { pairs.push([d.x[i], f]); n += f; }
  }
  if (n === 0) throw mathErr();
  pairs.sort((a, b) => a[0] - b[0]);
  const cum: number[] = [];
  let c = 0;
  for (const [, f] of pairs) { c += f; cum.push(c); }
  /** k-th element (1-based) of the expanded sorted data */
  const at = (k: number) => {
    let lo = 0, hi = cum.length - 1;
    while (lo < hi) { const m = (lo + hi) >> 1; if (cum[m] >= k) hi = m; else lo = m + 1; }
    return pairs[lo][0];
  };
  /** median of positions a..b (1-based, inclusive) */
  const medOf = (a: number, b: number) => {
    const len = b - a + 1;
    if (len % 2) return at(a + (len - 1) / 2);
    return (at(a + len / 2 - 1) + at(a + len / 2)) / 2;
  };
  const med = medOf(1, n);
  if (n === 1) return { q1: med, med, q3: med };
  const h = Math.floor(n / 2);
  return { q1: medOf(1, h), med, q3: medOf(n - h + 1, n) };
}

export interface RegResult {
  a: number; b: number; c?: number; r?: number;
}

/** Linear least squares on (u, v) with frequencies */
function linFit(u: number[], v: number[], d: StatData) {
  let n = 0, su = 0, sv = 0;
  for (let i = 0; i < u.length; i++) { const f = freqOf(d, i); n += f; su += f * u[i]; sv += f * v[i]; }
  if (n <= 0) throw mathErr();
  const mu = su / n, mv = sv / n;
  let suu = 0, svv = 0, suv = 0;
  for (let i = 0; i < u.length; i++) {
    const f = freqOf(d, i), du = u[i] - mu, dv = v[i] - mv;
    suu += f * du * du; svv += f * dv * dv; suv += f * du * dv;
  }
  if (suu === 0) throw mathErr();
  const b = suv / suu;
  const a = mv - b * mu;
  const den = Math.sqrt(suu * svv);
  if (den === 0) throw mathErr();
  let r = suv / den;
  r = Math.max(-1, Math.min(1, r));
  return { a, b, r };
}

function mapVals(vals: number[], fn: (x: number) => number, d: StatData): number[] {
  return vals.map((x, i) => {
    if (d.f && d.f[i] === 0) return 0;
    const v = fn(x);
    if (!isFinite(v)) throw mathErr();
    return v;
  });
}
const lnStrict = (x: number) => { if (x <= 0) throw mathErr(); return Math.log(x); };
const invStrict = (x: number) => { if (x === 0) throw mathErr(); return 1 / x; };

export function regression(type: RegType, d: StatData): RegResult {
  const xs = d.x, ys = d.y ?? [];
  switch (type) {
    case 'lin': { const { a, b, r } = linFit(xs, ys, d); return clean3({ a, b, r }); }
    case 'log': { const { a, b, r } = linFit(mapVals(xs, lnStrict, d), ys, d); return clean3({ a, b, r }); }
    case 'inv': { const { a, b, r } = linFit(mapVals(xs, invStrict, d), ys, d); return clean3({ a, b, r }); }
    case 'exp': { const l = linFit(xs, mapVals(ys, lnStrict, d), d); return clean3({ a: Math.exp(l.a), b: l.b, r: l.r }); }
    case 'abx': { const l = linFit(xs, mapVals(ys, lnStrict, d), d); return clean3({ a: Math.exp(l.a), b: Math.exp(l.b), r: l.r }); }
    case 'pow': { const l = linFit(mapVals(xs, lnStrict, d), mapVals(ys, lnStrict, d), d); return clean3({ a: Math.exp(l.a), b: l.b, r: l.r }); }
    case 'quad': return quadFit(d);
  }
}

function quadFit(d: StatData): RegResult {
  // centred normal equations: y = A + B(x−m) + C(x−m)² for stability
  let n = 0, sx = 0;
  for (let i = 0; i < d.x.length; i++) { const f = freqOf(d, i); n += f; sx += f * d.x[i]; }
  if (n <= 0) throw mathErr();
  const m = sx / n;
  let s1 = 0, s2 = 0, s3 = 0, s4 = 0, t0 = 0, t1 = 0, t2 = 0;
  for (let i = 0; i < d.x.length; i++) {
    const f = freqOf(d, i), u = d.x[i] - m, y = d.y![i];
    s1 += f * u; s2 += f * u * u; s3 += f * u * u * u; s4 += f * u * u * u * u;
    t0 += f * y; t1 += f * u * y; t2 += f * u * u * y;
  }
  const M = [[n, s1, s2], [s1, s2, s3], [s2, s3, s4]];
  const sol = solve3(M, [t0, t1, t2]);
  if (!sol) throw mathErr();
  const [A, B, C] = sol;
  // back to y = a + b x + c x²
  const c = C, b = B - 2 * C * m, a = A - B * m + C * m * m;
  return { a: cleanStat(a), b: cleanStat(b), c: cleanStat(c) };
}

function solve3(M: number[][], v: number[]): number[] | null {
  const A = M.map((r, i) => [...r, v[i]]);
  for (let col = 0; col < 3; col++) {
    let piv = col;
    for (let r = col + 1; r < 3; r++) if (Math.abs(A[r][col]) > Math.abs(A[piv][col])) piv = r;
    if (Math.abs(A[piv][col]) < 1e-300) return null;
    [A[col], A[piv]] = [A[piv], A[col]];
    for (let r = 0; r < 3; r++) if (r !== col) {
      const k = A[r][col] / A[col][col];
      for (let j = col; j < 4; j++) A[r][j] -= k * A[col][j];
    }
  }
  const scale = Math.max(...M.flat().map(Math.abs));
  // singular (e.g. fewer than 3 distinct x values)
  if (A.some((r, i) => Math.abs(r[i]) < scale * 1e-13)) return null;
  return A.map((r, i) => r[3] / r[i]);
}

/** estimated y for x */
export function estY(type: RegType, k: RegResult, x: number): number {
  const { a, b } = k;
  let v: number;
  switch (type) {
    case 'lin': v = a + b * x; break;
    case 'quad': v = a + b * x + k.c! * x * x; break;
    case 'log': if (x <= 0) throw mathErr(); v = a + b * Math.log(x); break;
    case 'exp': v = a * Math.exp(b * x); break;
    case 'abx': v = a * Math.pow(b, x); break;
    case 'pow': if (x < 0 && !Number.isInteger(b)) throw mathErr(); v = a * Math.pow(x, b); break;
    case 'inv': if (x === 0) throw mathErr(); v = a + b / x; break;
  }
  if (!isFinite(v)) throw mathErr();
  return cleanStat(v);
}

/** estimated x for y; for quadratic regression `root` selects x̂1 (+√) or x̂2 (−√) */
export function estX(type: RegType, k: RegResult, y: number, root: 1 | 2 = 1): number {
  const { a, b } = k;
  let v: number;
  switch (type) {
    case 'lin': if (b === 0) throw mathErr(); v = (y - a) / b; break;
    case 'quad': {
      const c = k.c!;
      if (c === 0) throw mathErr();
      const disc = b * b - 4 * c * (a - y);
      if (disc < 0) throw mathErr();
      const s = Math.sqrt(disc);
      v = (-b + (root === 1 ? s : -s)) / (2 * c);
      break;
    }
    case 'log': if (b === 0) throw mathErr(); v = Math.exp((y - a) / b); break;
    case 'exp': if (b === 0 || y / a <= 0) throw mathErr(); v = Math.log(y / a) / b; break;
    case 'abx': if (b <= 0 || b === 1 || y / a <= 0) throw mathErr(); v = Math.log(y / a) / Math.log(b); break;
    case 'pow': if (b === 0 || y / a < 0) throw mathErr(); v = Math.pow(y / a, 1 / b); break;
    case 'inv': if (y === a) throw mathErr(); v = b / (y - a); break;
  }
  if (!isFinite(v)) throw mathErr();
  return cleanStat(v);
}

/** round off floating noise well below the 15 internal digits */
export function cleanStat(x: number): number {
  if (!isFinite(x)) throw mathErr();
  if (x === 0) return 0;
  const r = Number(x.toPrecision(14));
  const i = Math.round(r);
  return Math.abs(i - r) < 1e-12 * Math.max(1, Math.abs(r)) ? i : r;
}
function clean3(k: RegResult): RegResult {
  return { a: cleanStat(k.a), b: cleanStat(k.b), r: k.r === undefined ? undefined : cleanStat(k.r) };
}

// ======================================================================
// Special functions
// ======================================================================

const SQRT2 = Math.SQRT2;
const SQRTPI = Math.sqrt(Math.PI);

/** erfc(x) for x ≥ 0 with near double precision */
function erfcPos(x: number): number {
  if (x < 2.5) return 1 - erfSeries(x);
  // continued fraction (modified Lentz)
  // erfc(x) = exp(−x²)/√π · 1/(x + (1/2)/(x + 1/(x + (3/2)/(x + 2/(x + ...)))))
  const tiny = 1e-300;
  let f = x, C = x, D = 0;
  for (let k = 1; k < 500; k++) {
    const ak = k / 2;
    D = x + ak * D; if (Math.abs(D) < tiny) D = tiny; D = 1 / D;
    C = x + ak / C; if (Math.abs(C) < tiny) C = tiny;
    const delta = C * D;
    f *= delta;
    if (Math.abs(delta - 1) < 1e-16) break;
  }
  return Math.exp(-x * x) / SQRTPI / f;
}
/** erf(x) via the positive series erf(x) = 2/√π e^{−x²} Σ 2ⁿx^{2n+1}/(1·3·…(2n+1)) */
function erfSeries(x: number): number {
  let term = x, sum = x;
  const x2 = x * x;
  for (let n = 1; n < 300; n++) {
    term *= 2 * x2 / (2 * n + 1);
    sum += term;
    if (term < sum * 1e-17) break;
  }
  return 2 / SQRTPI * Math.exp(-x2) * sum;
}
export function erf(x: number): number {
  if (x < 0) return -erf(-x);
  return x < 2.5 ? erfSeries(x) : 1 - erfcPos(x);
}
export function erfc(x: number): number {
  return x < 0 ? 2 - erfcPos(-x) : erfcPos(x);
}

/** standard normal cumulative Φ(z) */
export function phi(z: number): number {
  return z < 0 ? 0.5 * erfcPos(-z / SQRT2) : 1 - 0.5 * erfcPos(z / SQRT2);
}
/** upper tail 1 − Φ(z), accurate for large z */
export function phiUpper(z: number): number { return phi(-z); }

/** inverse of Φ: Acklam's rational approximation refined by Newton (Halley) steps */
export function phiInv(p: number): number {
  if (!(p > 0 && p < 1)) throw mathErr();
  const a = [-3.969683028665376e1, 2.209460984245205e2, -2.759285104469687e2, 1.38357751867269e2, -3.066479806614716e1, 2.506628277459239];
  const b = [-5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2, 6.680131188771972e1, -1.328068155288572e1];
  const c = [-7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996, 3.754408661907416];
  const pl = 0.02425;
  let x: number;
  if (p < pl) {
    const q = Math.sqrt(-2 * Math.log(p));
    x = (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  } else if (p <= 1 - pl) {
    const q = p - 0.5, r = q * q;
    x = (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
  } else {
    const q = Math.sqrt(-2 * Math.log(1 - p));
    x = -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  for (let i = 0; i < 3; i++) {
    // work on the smaller tail for precision
    const e = p < 0.5 ? phi(x) - p : (1 - p) - phiUpper(x);
    const u = e * Math.sqrt(2 * Math.PI) * Math.exp(x * x / 2);
    const dx = u / (1 + x * u / 2);
    x -= dx;
    if (Math.abs(dx) < 1e-16 * Math.max(1, Math.abs(x))) break;
  }
  return x;
}

/** log Γ(x) for x > 0 (Lanczos, g = 7) */
const LG = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
  12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
export function lgamma(x: number): number {
  if (x < 0.5) return Math.log(Math.PI / Math.abs(Math.sin(Math.PI * x))) - lgamma(1 - x);
  x -= 1;
  let a = LG[0];
  const t = x + 7.5;
  for (let i = 1; i < 9; i++) a += LG[i] / (x + i);
  return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
}
const LF: number[] = [0];
for (let i = 1; i <= 1000; i++) LF[i] = LF[i - 1] + Math.log(i);
/** ln(n!) exact-ish for integers */
export function lfact(n: number): number { return n <= 1000 ? LF[n] : lgamma(n + 1); }

/** regularised incomplete beta I_x(a, b) (continued fraction) */
export function betaInc(x: number, a: number, b: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const lbt = lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log1p(-x);
  const bt = Math.exp(lbt);
  if (x < (a + 1) / (a + b + 2)) return bt * betacf(x, a, b) / a;
  return 1 - bt * betacf(1 - x, b, a) / b;
}
function betacf(x: number, a: number, b: number): number {
  const tiny = 1e-300;
  const qab = a + b, qap = a + 1, qam = a - 1;
  let c = 1, d = 1 - qab * x / qap;
  if (Math.abs(d) < tiny) d = tiny;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= 10000; m++) {
    const m2 = 2 * m;
    let aa = m * (b - m) * x / ((qam + m2) * (a + m2));
    d = 1 + aa * d; if (Math.abs(d) < tiny) d = tiny;
    c = 1 + aa / c; if (Math.abs(c) < tiny) c = tiny;
    d = 1 / d; h *= d * c;
    aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2));
    d = 1 + aa * d; if (Math.abs(d) < tiny) d = tiny;
    c = 1 + aa / c; if (Math.abs(c) < tiny) c = tiny;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < 1e-16) break;
  }
  return h;
}

/** regularised upper incomplete gamma Q(a, x) */
export function gammaQ(a: number, x: number): number {
  if (x <= 0) return 1;
  const gln = lgamma(a);
  if (x < a + 1) {
    // series for P
    let ap = a, sum = 1 / a, del = sum;
    for (let n = 0; n < 100000; n++) { ap++; del *= x / ap; sum += del; if (Math.abs(del) < Math.abs(sum) * 1e-17) break; }
    return 1 - sum * Math.exp(-x + a * Math.log(x) - gln);
  }
  const tiny = 1e-300;
  let b = x + 1 - a, c = 1 / tiny, d = 1 / b, h = d;
  for (let i = 1; i < 100000; i++) {
    const an = -i * (i - a);
    b += 2;
    d = an * d + b; if (Math.abs(d) < tiny) d = tiny;
    c = b + an / c; if (Math.abs(c) < tiny) c = tiny;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < 1e-16) break;
  }
  return Math.exp(-x + a * Math.log(x) - gln) * h;
}

// ======================================================================
// Distributions (CASIO Distribución mode)
// ======================================================================

const isInt = (x: number) => Number.isInteger(x);

/** Normal probability density */
export function normPD(x: number, sigma: number, mu: number): number {
  if (!(sigma > 0)) throw mathErr();
  const z = (x - mu) / sigma;
  return Math.exp(-z * z / 2) / (sigma * Math.sqrt(2 * Math.PI));
}

/** Normal cumulative probability between lower and upper */
export function normCD(lo: number, hi: number, sigma: number, mu: number): number {
  if (!(sigma > 0)) throw mathErr();
  if (lo > hi) [lo, hi] = [hi, lo];
  const a = (lo - mu) / sigma, b = (hi - mu) / sigma;
  // use the tail that keeps precision
  if (a >= 0) return Math.max(0, phiUpper(a) - phiUpper(b));
  if (b <= 0) return Math.max(0, phi(b) - phi(a));
  return 1 - phi(a) - phiUpper(b);
}

/** Inverse normal, left tail */
export function invNorm(area: number, sigma: number, mu: number): number {
  if (!(sigma > 0) || !(area > 0 && area < 1)) throw mathErr();
  return mu + sigma * phiInv(area);
}

function checkBinom(N: number, p: number) {
  if (!isInt(N) || N < 0 || N >= 1e10 || !(p >= 0 && p <= 1)) throw mathErr();
}

/** binomial probability P(X = x) */
export function binomPD(x: number, N: number, p: number): number {
  checkBinom(N, p);
  if (!isInt(x) || x < 0 || x > N) throw mathErr();
  if (p === 0) return x === 0 ? 1 : 0;
  if (p === 1) return x === N ? 1 : 0;
  const l = lfact(N) - lfact(x) - lfact(N - x) + x * Math.log(p) + (N - x) * Math.log1p(-p);
  return Math.exp(l);
}

/** binomial cumulative P(X ≤ x) */
export function binomCD(x: number, N: number, p: number): number {
  checkBinom(N, p);
  if (!isInt(x) || x < 0 || x > N) throw mathErr();
  if (x === N) return 1;
  if (p === 0) return 1;
  if (p === 1) return 0;
  if (x <= 2000) {
    let s = 0;
    for (let k = 0; k <= x; k++) s += binomPD(k, N, p);
    return Math.min(1, s);
  }
  // P(X ≤ x) = I_{1−p}(N − x, x + 1)
  return Math.min(1, Math.max(0, betaInc(1 - p, N - x, x + 1)));
}

function checkPois(lambda: number) { if (!(lambda > 0) || lambda >= 1e8) throw mathErr(); }

export function poissonPD(x: number, lambda: number): number {
  checkPois(lambda);
  if (!isInt(x) || x < 0 || x >= 1e10) throw mathErr();
  return Math.exp(-lambda + x * Math.log(lambda) - lfact(x));
}

export function poissonCD(x: number, lambda: number): number {
  checkPois(lambda);
  if (!isInt(x) || x < 0 || x >= 1e10) throw mathErr();
  if (x <= 2000) {
    let s = 0;
    for (let k = 0; k <= x; k++) s += poissonPD(k, lambda);
    return Math.min(1, s);
  }
  return Math.min(1, Math.max(0, gammaQ(x + 1, lambda)));
}

/** P(t), Q(t), R(t) of the statistics mode (rounded to 5 decimals as on the calculator) */
export const round5 = (v: number) => Math.round(v * 1e5) / 1e5;
export const distP = (t: number) => round5(phi(t));
export const distQ = (t: number) => round5(Math.abs(phi(t) - 0.5));
export const distR = (t: number) => round5(phiUpper(t));
