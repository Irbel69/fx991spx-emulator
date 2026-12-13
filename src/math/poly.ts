// Equation solving for the Ecuación/Func and Inecuación modes:
// linear systems (exact on rationals) and polynomial roots up to degree 4
// (exact rational / surd roots where possible, numeric otherwise).
import { Num, num, nAdd, nSub, nMul, nDiv, nNeg, nSqrt, fromQ, mathErr } from './value';
import { Q, qApprox } from './rational';
import { isRational, ratOf } from './exact';

export const isRat = (n: Num) => n.im === 0 && !!n.ex && isRational(n.ex);
const qOf = (n: Num): Q => ratOf(n.ex!);
const isZeroNum = (n: Num) => n.re === 0 && n.im === 0;

// ======================= linear systems =======================
export type LinResult = { kind: 'one'; x: Num[] } | { kind: 'none' } | { kind: 'inf' };

/** Solve A·x = b (n×n). Exact (fractions) when every coefficient is rational. */
export function solveLinear(A: Num[][], b: Num[]): LinResult {
  const n = A.length;
  if (A.every(r => r.every(isRat)) && b.every(isRat)) {
    const M = A.map((r, i) => [...r.map(qOf), qOf(b[i])]);
    const res = gaussQ(M, n);
    if (res.kind !== 'one') return res;
    return { kind: 'one', x: res.x.map(fromQ) };
  }
  const M = A.map((r, i) => [...r.map(v => v.re), b[i].re]);
  const res = gaussF(M, n);
  if (res.kind !== 'one') return res;
  return { kind: 'one', x: res.x.map(v => num(cleanF(v))) };
}

type G<T> = { kind: 'one'; x: T[] } | { kind: 'none' } | { kind: 'inf' };

function gaussQ(M: Q[][], n: number): G<Q> {
  let row = 0;
  const pivCols: number[] = [];
  for (let col = 0; col < n && row < n; col++) {
    let p = -1;
    for (let r = row; r < n; r++) if (!M[r][col].isZero()) { p = r; break; }
    if (p < 0) continue;
    [M[p], M[row]] = [M[row], M[p]];
    const pv = M[row][col];
    for (let j = col; j <= n; j++) M[row][j] = M[row][j].div(pv);
    for (let r = 0; r < n; r++) {
      if (r === row || M[r][col].isZero()) continue;
      const f = M[r][col];
      for (let j = col; j <= n; j++) M[r][j] = M[r][j].sub(f.mul(M[row][j]));
    }
    pivCols.push(col);
    row++;
  }
  for (let r = row; r < n; r++) if (!M[r][n].isZero()) return { kind: 'none' };
  if (row < n) return { kind: 'inf' };
  const x = new Array<Q>(n);
  pivCols.forEach((c, r) => (x[c] = M[r][n]));
  return { kind: 'one', x };
}

function gaussF(M: number[][], n: number): G<number> {
  const scale = Math.max(1e-300, ...M.flat().map(Math.abs));
  const eps = scale * 1e-11;
  let row = 0;
  const pivCols: number[] = [];
  for (let col = 0; col < n && row < n; col++) {
    let p = row;
    for (let r = row + 1; r < n; r++) if (Math.abs(M[r][col]) > Math.abs(M[p][col])) p = r;
    if (Math.abs(M[p][col]) <= eps) { for (let r = row; r < n; r++) M[r][col] = 0; continue; }
    [M[p], M[row]] = [M[row], M[p]];
    const pv = M[row][col];
    for (let j = col; j <= n; j++) M[row][j] /= pv;
    for (let r = 0; r < n; r++) {
      if (r === row) continue;
      const f = M[r][col];
      if (f === 0) continue;
      for (let j = col; j <= n; j++) M[r][j] -= f * M[row][j];
      M[r][col] = 0;
    }
    pivCols.push(col);
    row++;
  }
  for (let r = row; r < n; r++) if (Math.abs(M[r][n]) > eps) return { kind: 'none' };
  if (row < n) return { kind: 'inf' };
  const x = new Array<number>(n);
  pivCols.forEach((c, r) => (x[c] = M[r][n]));
  return { kind: 'one', x };
}

/** remove floating-point residue (near-integers, tiny values) */
export function cleanF(x: number): number {
  if (!isFinite(x)) throw mathErr();
  const r = Math.round(x);
  if (Math.abs(x - r) < 1e-10 * Math.max(1, Math.abs(x))) return r === 0 ? 0 : r;
  return Number(x.toPrecision(14));
}

// ======================= polynomials =======================
type C = [number, number];
const cmul = (a: C, b: C): C => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
const cdiv = (a: C, b: C): C => { const d = b[0] * b[0] + b[1] * b[1]; return [(a[0] * b[0] + a[1] * b[1]) / d, (a[1] * b[0] - a[0] * b[1]) / d]; };
const cabs = (a: C) => Math.hypot(a[0], a[1]);

function hornerC(c: number[], z: C): C {
  let r: C = [0, 0];
  for (const k of c) { r = cmul(r, z); r[0] += k; }
  return r;
}
function hornerDC(c: number[], z: C): C {
  const n = c.length - 1;
  let r: C = [0, 0];
  for (let i = 0; i < n; i++) { r = cmul(r, z); r[0] += c[i] * (n - i); }
  return r;
}

/** All complex roots (with multiplicity) of a float polynomial, coefficients descending. */
export function numericRoots(c: number[]): C[] {
  const n = c.length - 1;
  if (n < 1) return [];
  const m = c.map(v => v / c[0]);
  if (n === 1) return [[-m[1], 0]];
  const R = 1 + Math.max(...m.slice(1).map(Math.abs));
  let z: C[] = Array.from({ length: n }, (_, k) => {
    const a = (2 * Math.PI * k) / n + 0.4;
    return [R * 0.7 * Math.cos(a), R * 0.7 * Math.sin(a)] as C;
  });
  for (let it = 0; it < 2000; it++) {
    let delta = 0;
    const nz = z.map((zi, i) => {
      let den: C = [1, 0];
      z.forEach((zj, j) => { if (j !== i) den = cmul(den, [zi[0] - zj[0], zi[1] - zj[1]]); });
      if (den[0] === 0 && den[1] === 0) den = [1e-12, 0];
      const step = cdiv(hornerC(m, zi), den);
      delta = Math.max(delta, cabs(step) / Math.max(1, cabs(zi)));
      return [zi[0] - step[0], zi[1] - step[1]] as C;
    });
    z = nz;
    if (delta < 1e-16) break;
  }
  // Newton polish on the original polynomial
  z = z.map(zi => {
    let x = zi;
    for (let k = 0; k < 8; k++) {
      const d = hornerDC(m, x);
      if (cabs(d) < 1e-300) break;
      const step = cdiv(hornerC(m, x), d);
      const nx: C = [x[0] - step[0], x[1] - step[1]];
      if (!(cabs(hornerC(m, nx)) < cabs(hornerC(m, x)))) break;
      x = nx;
    }
    return x;
  });
  return z;
}

function hornerQ(c: Q[], x: Q): Q {
  let r = Q.ZERO;
  for (const k of c) r = r.mul(x).add(k);
  return r;
}
/** divide by (x - r) exactly; assumes r is a root */
function deflateQ(c: Q[], r: Q): Q[] {
  const out: Q[] = [];
  let acc = Q.ZERO;
  for (let i = 0; i < c.length - 1; i++) { acc = acc.mul(r).add(c[i]); out.push(acc); }
  return out;
}
/** polynomial long division in Q; returns [quotient, remainder] */
function divQ(a: Q[], b: Q[]): [Q[], Q[]] {
  const r = a.slice();
  const q: Q[] = [];
  for (let i = 0; i + b.length <= r.length; i++) {
    const f = r[i].div(b[0]);
    q.push(f);
    for (let j = 0; j < b.length; j++) r[i + j] = r[i + j].sub(f.mul(b[j]));
  }
  return [q, r.slice(r.length - b.length + 1)];
}

function rationalCandidates(x: number): Q[] {
  const out: Q[] = [];
  for (const [den, tol] of [[1e6, 1e-9], [1e4, 1e-6], [1e3, 1e-4], [100, 1e-3]] as [number, number][]) {
    const q = qApprox(x, den, tol);
    if (q && !out.some(o => o.eq(q))) out.push(q);
  }
  return out;
}

function findRationalRoot(c: Q[]): Q | null {
  if (c[c.length - 1].isZero()) return Q.ZERO;
  const roots = numericRoots(c.map(q => q.toNumber()));
  for (const z of roots) {
    if (Math.abs(z[1]) > 1e-3 * Math.max(1, cabs(z))) continue;
    for (const q of rationalCandidates(z[0])) if (hornerQ(c, q).isZero()) return q;
  }
  return null;
}

/** exact roots of a·x²+b·x+c given as Num (exact forms propagate) */
function quadNum(a: Num, b: Num, c: Num, complex: boolean): Num[] {
  const D = nSub(nMul(b, b), nMul(nMul(fromQ(Q.of(4)), a), c));
  const two_a = nMul(fromQ(Q.of(2)), a);
  const mb = nNeg(b);
  if (D.re === 0 && D.im === 0) return [nDiv(mb, two_a)];
  if (D.re < 0 && D.im === 0) {
    if (!complex) return [];
    const re = nDiv(mb, two_a).re;
    const im = Math.abs(Math.sqrt(-D.re) / two_a.re);
    return [num(cleanF(re), cleanIm(im)), num(cleanF(re), -cleanIm(im))];
  }
  const sd = nSqrt(D, complex);
  return [nDiv(nAdd(mb, sd), two_a), nDiv(nSub(mb, sd), two_a)];
}
const cleanIm = (x: number) => Number(x.toPrecision(15));

export interface PolyOpts {
  /** keep complex roots (Ecuación/Func complex roots setting) */
  complex: boolean;
}

/**
 * Distinct roots of the polynomial c[0]·xⁿ + … + c[n] (n = 2..4), with exact
 * forms when possible. Order: real roots descending, then complex pairs
 * (positive imaginary part first). Throws ERROR Cálculo when c[0] = 0.
 */
export function polyRoots(c: Num[], o: PolyOpts = { complex: true }): Num[] {
  if (isZeroNum(c[0])) throw mathErr();
  let roots: Num[] = [];
  if (c.every(isRat)) roots = ratPolyRoots(c.map(qOf), o.complex);
  else if (c.length === 3) roots = quadNum(c[0], c[1], c[2], o.complex);
  else roots = floatRoots(c.map(v => v.re), o.complex);
  return sortRoots(dedupe(roots));
}

function ratPolyRoots(q: Q[], complex: boolean): Num[] {
  const out: Num[] = [];
  while (q.length > 3) {
    const r = findRationalRoot(q);
    if (!r) break;
    out.push(fromQ(r));
    q = deflateQ(q, r);
  }
  if (q.length === 3) return [...out, ...quadNum(fromQ(q[0]), fromQ(q[1]), fromQ(q[2]), complex)];
  if (q.length === 2) return [...out, fromQ(q[1].neg().div(q[0]))];
  if (q.length === 5) {
    // quartic without rational roots: try a factorisation into two rational quadratics
    const z = numericRoots(q.map(v => v.toNumber()));
    for (const [i, j, k, l] of [[0, 1, 2, 3], [0, 2, 1, 3], [0, 3, 1, 2]]) {
      const s = z[i][0] + z[j][0], si = z[i][1] + z[j][1];
      const p = cmul(z[i], z[j]);
      if (Math.abs(si) > 1e-6 * Math.max(1, Math.abs(s)) || Math.abs(p[1]) > 1e-6 * Math.max(1, Math.abs(p[0]))) continue;
      for (const sq of rationalCandidates(s)) for (const pq of rationalCandidates(p[0])) {
        const f = [Q.ONE, sq.neg(), pq];
        const [quo, rem] = divQ(q, f);
        if (rem.every(r => r.isZero())) {
          void k; void l;
          return [...out,
            ...quadNum(fromQ(f[0]), fromQ(f[1]), fromQ(f[2]), complex),
            ...quadNum(fromQ(quo[0]), fromQ(quo[1]), fromQ(quo[2]), complex)];
        }
      }
    }
  }
  return [...out, ...floatRoots(q.map(v => v.toNumber()), complex)];
}

function floatRoots(c: number[], complex: boolean): Num[] {
  const z = numericRoots(c);
  const out: Num[] = [];
  for (const [re, im] of z) {
    const mag = Math.max(1, Math.hypot(re, im));
    if (Math.abs(im) < 1e-9 * mag) out.push(num(cleanF(re)));
    else if (complex) out.push(num(cleanF(re), cleanIm(im)));
  }
  return out;
}

function same(a: Num, b: Num): boolean {
  const m = Math.max(1, Math.hypot(a.re, a.im));
  return Math.abs(a.re - b.re) < 1e-9 * m && Math.abs(a.im - b.im) < 1e-9 * m;
}
function dedupe(r: Num[]): Num[] {
  const out: Num[] = [];
  for (const x of r) {
    const i = out.findIndex(y => same(x, y));
    if (i < 0) out.push(x);
    else if (!out[i].ex && x.ex) out[i] = x; // prefer the exact representative
  }
  // complex roots come in conjugate pairs: make them exact mirrors
  return out;
}
function sortRoots(r: Num[]): Num[] {
  const real = r.filter(x => x.im === 0).sort((a, b) => b.re - a.re);
  const cplx = r.filter(x => x.im !== 0).sort((a, b) => b.re - a.re || b.im - a.im);
  return [...real, ...cplx];
}

/** vertex of y = ax²+bx+c: [x, y] (exact when possible) */
export function quadExtremum(a: Num, b: Num, c: Num): [Num, Num] {
  if (isZeroNum(a)) throw mathErr();
  const x = nDiv(nNeg(b), nMul(fromQ(Q.of(2)), a));
  const y = nSub(c, nDiv(nMul(b, b), nMul(fromQ(Q.of(4)), a)));
  return [x, y];
}

/** evaluate polynomial (descending float coefficients) */
export function polyVal(c: number[], x: number): number {
  let r = 0;
  for (const k of c) r = r * x + k;
  return r;
}

// ======================= inequalities =======================
export type IneqOp = '>' | '<' | '≧' | '≦';

/** One connected part of the solution set */
export interface IneqPart {
  /** lower bound (null = −∞) */
  lo: Num | null; loIncl: boolean;
  /** upper bound (null = +∞) */
  hi: Num | null; hiIncl: boolean;
}
export type IneqResult = { kind: 'all' } | { kind: 'none' } | { kind: 'parts'; parts: IneqPart[] };

/** Solve c[0]xⁿ+…+c[n] (op) 0 over the reals. */
export function solveIneq(c: Num[], op: IneqOp): IneqResult {
  if (isZeroNum(c[0])) throw mathErr();
  const roots = polyRoots(c, { complex: false }).sort((a, b) => a.re - b.re);
  const f = c.map(v => v.re);
  const strict = op === '>' || op === '<';
  const want = op === '>' || op === '≧' ? 1 : -1;
  const ok = (x: number) => Math.sign(polyVal(f, x)) === want;
  // pieces: I0, r1, I1, r2, …, rn, In
  type Piece = { root?: Num; sat: boolean };
  const pieces: Piece[] = [];
  const n = roots.length;
  const test = (i: number) => {
    if (n === 0) return 0;
    if (i === 0) return roots[0].re - Math.max(1, Math.abs(roots[0].re));
    if (i === n) return roots[n - 1].re + Math.max(1, Math.abs(roots[n - 1].re));
    return (roots[i - 1].re + roots[i].re) / 2;
  };
  for (let i = 0; i <= n; i++) {
    pieces.push({ sat: ok(test(i)) });
    if (i < n) pieces.push({ root: roots[i], sat: !strict });
  }
  if (pieces.every(p => p.sat)) return { kind: 'all' };
  if (!pieces.some(p => p.sat)) return { kind: 'none' };
  const parts: IneqPart[] = [];
  let i = 0;
  while (i < pieces.length) {
    if (!pieces[i].sat) { i++; continue; }
    let j = i;
    while (j + 1 < pieces.length && pieces[j + 1].sat) j++;
    const first = pieces[i], last = pieces[j];
    const part: IneqPart = { lo: null, loIncl: false, hi: null, hiIncl: false };
    if (i > 0) {
      if (first.root) { part.lo = first.root; part.loIncl = true; }
      else { part.lo = pieces[i - 1].root!; part.loIncl = false; }
    }
    if (j < pieces.length - 1) {
      if (last.root) { part.hi = last.root; part.hiIncl = true; }
      else { part.hi = pieces[j + 1].root!; part.hiIncl = false; }
    }
    parts.push(part);
    i = j + 1;
  }
  return { kind: 'parts', parts };
}
