import { Exact, exAdd, exMul, exDiv, exNeg, exPowInt, exSqrt, exToNumber, exQ, isRational, ratOf } from './exact';
import { Q, qFromDecimalString } from './rational';

export class CalcError extends Error {
  constructor(public kind: ErrKind, public pos?: number) { super(kind); }
}
export type ErrKind =
  | 'ERROR Cálculo' | 'ERR Rebosamiento' | 'ERROR Sintaxis' | 'ERROR Argumento'
  | 'ERROR Dimensión' | 'ERROR Variable' | 'Impos resolver' | 'ERROR Rango'
  | 'Tiempo agotado' | 'ERROR Redundante' | 'ERROR Memoria';

export const mathErr = () => new CalcError('ERROR Cálculo');
export const synErr = () => new CalcError('ERROR Sintaxis');
export const argErr = () => new CalcError('ERROR Argumento');
export const dimErr = () => new CalcError('ERROR Dimensión');

/** Scalar (complex) with optional exact real form */
export interface Num { t: 'n'; re: number; im: number; ex?: Exact }
export interface Mat { t: 'm'; r: number; c: number; d: number[][] }
export interface Vec { t: 'v'; d: number[] }
export type Value = Num | Mat | Vec;

export const MAX = 9.999999999e99;

export function num(re: number, im = 0, ex?: Exact): Num {
  if (Math.abs(re) < 1e-99 && !ex) re = 0;
  if (Math.abs(im) < 1e-99) im = 0;
  if (!isFinite(re) || !isFinite(im) || Math.abs(re) > MAX || Math.abs(im) > MAX) throw mathErr();
  return im === 0 && ex ? { t: 'n', re, im, ex } : { t: 'n', re, im };
}
export function fromExact(e: Exact | null, fallback: number): Num {
  if (e) {
    const v = exToNumber(e);
    if (isFinite(v)) return num(v, 0, e);
  }
  return num(fallback);
}
export function fromQ(q: Q): Num { return fromExact(exQ(q), q.toNumber()); }
export function numFromLiteral(s: string): Num {
  const q = qFromDecimalString(s);
  const v = parseFloat(s.replace('E', 'e'));
  if (q) return fromExact(exQ(q), v);
  return num(v);
}

export const ZERO = (): Num => fromExact(exQ(Q.ZERO), 0);
export const isNum = (v: Value): v is Num => v.t === 'n';
export function asNum(v: Value): Num { if (v.t !== 'n') throw dimErr(); return v; }
export function asReal(v: Value): number {
  const n = asNum(v);
  if (n.im !== 0) throw mathErr();
  return n.re;
}
export const isReal = (n: Num) => n.im === 0;

// ---------- scalar arithmetic ----------
function exOf(a: Num): Exact | undefined { return a.im === 0 ? a.ex : undefined; }

export function nAdd(a: Num, b: Num): Num {
  const ea = exOf(a), eb = exOf(b);
  const ex = ea && eb ? exAdd(ea, eb) : null;
  const re = a.re + b.re, im = a.im + b.im;
  return ex ? fromExact(ex, re) : num(cleanSum(re, a.re, b.re), im);
}
export function nSub(a: Num, b: Num): Num { return nAdd(a, nNeg(b)); }
export function nNeg(a: Num): Num {
  const ex = exOf(a);
  return ex ? fromExact(exNeg(ex), -a.re) : num(-a.re, -a.im);
}
export function nMul(a: Num, b: Num): Num {
  const ea = exOf(a), eb = exOf(b);
  const ex = ea && eb ? exMul(ea, eb) : null;
  if (ex) return fromExact(ex, a.re * b.re);
  return num(a.re * b.re - a.im * b.im, a.re * b.im + a.im * b.re);
}
export function nDiv(a: Num, b: Num): Num {
  if (b.re === 0 && b.im === 0) throw mathErr();
  const ea = exOf(a), eb = exOf(b);
  const ex = ea && eb ? exDiv(ea, eb) : null;
  if (ex) return fromExact(ex, a.re / b.re);
  const d = b.re * b.re + b.im * b.im;
  return num((a.re * b.re + a.im * b.im) / d, (a.im * b.re - a.re * b.im) / d);
}
function cleanSum(s: number, x: number, y: number) {
  // kill floating-point residue like 0.1+0.2-0.3
  const m = Math.max(Math.abs(x), Math.abs(y));
  return Math.abs(s) < m * 1e-14 ? 0 : s;
}

export function nPow(a: Num, b: Num): Num {
  const ea = exOf(a), eb = exOf(b);
  if (ea && eb && isRational(eb) && ratOf(eb).isInt()) {
    const n = Number(ratOf(eb).n);
    if (n < 0 && a.re === 0) throw mathErr();
    const ex = exPowInt(ea, n);
    if (ex) return fromExact(ex, Math.pow(a.re, n));
  }
  if (ea && eb && isRational(eb) && ratOf(eb).eq(new Q(1n, 2n))) {
    const ex = exSqrt(ea);
    if (ex) return fromExact(ex, Math.sqrt(a.re));
  }
  if (a.im === 0 && b.im === 0) {
    const x = a.re, y = b.re;
    if (x === 0 && y <= 0) throw mathErr();
    if (x < 0 && !Number.isInteger(y)) {
      // odd-denominator rational exponent → real root (like Casio)
      const q = eb && isRational(eb) ? ratOf(eb) : null;
      if (q && q.d % 2n === 1n) {
        const r = Math.pow(-x, y);
        return num(q.n % 2n === 0n ? r : -r);
      }
      throw mathErr();
    }
    let r = Math.pow(x, y);
    if (Number.isInteger(y) && Number.isInteger(x) && Math.abs(r) < 1e15) r = Math.round(r);
    return num(r);
  }
  // complex: only integer exponent supported (like Casio)
  if (b.im !== 0 || !Number.isInteger(b.re)) throw mathErr();
  let n = b.re;
  let res = num(1);
  let base = n < 0 ? nDiv(num(1), a) : a;
  n = Math.abs(n);
  for (let i = 0; i < n; i++) res = nMul(res, base);
  return res;
}

export function nSqrt(a: Num, complex: boolean): Num {
  const ex = exOf(a);
  if (ex && a.re >= 0) {
    const e = exSqrt(ex);
    if (e) return fromExact(e, Math.sqrt(a.re));
  }
  if (a.im === 0) {
    if (a.re >= 0) return num(Math.sqrt(a.re));
    if (!complex) throw mathErr();
    const im = nSqrt(num(-a.re, 0, ex ? exNeg(ex) : undefined), false);
    return num(0, im.re);
  }
  const r = Math.hypot(a.re, a.im);
  const re = Math.sqrt((r + a.re) / 2);
  const im = Math.sign(a.im) * Math.sqrt((r - a.re) / 2);
  return num(re, im);
}

export function nAbs(a: Num): Num {
  if (a.im === 0) return a.re < 0 ? nNeg(a) : a;
  // |a+bi| exact when a,b exact rationals
  const sq = nAdd(nMul(num(a.re), num(a.re)), nMul(num(a.im), num(a.im)));
  return num(Math.hypot(a.re, a.im), 0, sq.ex ? exSqrt(sq.ex) ?? undefined : undefined);
}

export function nArg(a: Num): number { return Math.atan2(a.im, a.re); }
export function nConj(a: Num): Num { return num(a.re, -a.im); }

// ---------- matrices / vectors ----------
export function mat(d: number[][]): Mat { return { t: 'm', r: d.length, c: d[0].length, d }; }
export function vec(d: number[]): Vec { return { t: 'v', d }; }
const chk = (x: number) => { if (!isFinite(x) || Math.abs(x) > MAX) throw mathErr(); return x; };

export function vAdd(a: Value, b: Value, sign = 1): Value {
  if (a.t === 'n' && b.t === 'n') return sign > 0 ? nAdd(a, b) : nSub(a, b);
  if (a.t === 'm' && b.t === 'm') {
    if (a.r !== b.r || a.c !== b.c) throw dimErr();
    return mat(a.d.map((row, i) => row.map((x, j) => chk(x + sign * b.d[i][j]))));
  }
  if (a.t === 'v' && b.t === 'v') {
    if (a.d.length !== b.d.length) throw dimErr();
    return vec(a.d.map((x, i) => chk(x + sign * b.d[i])));
  }
  throw dimErr();
}
export function vNeg(a: Value): Value {
  if (a.t === 'n') return nNeg(a);
  if (a.t === 'm') return mat(a.d.map(r => r.map(x => -x)));
  return vec(a.d.map(x => -x));
}
export function vMul(a: Value, b: Value): Value {
  if (a.t === 'n' && b.t === 'n') return nMul(a, b);
  if (a.t === 'n') { const s = asReal(a); return scaleV(b, s); }
  if (b.t === 'n') { const s = asReal(b); return scaleV(a, s); }
  if (a.t === 'm' && b.t === 'm') return matMul(a, b);
  if (a.t === 'm' && b.t === 'v') {
    // matrix × column vector
    if (a.c !== b.d.length) throw dimErr();
    const r = matMul(a, mat(b.d.map(x => [x])));
    return vec(r.d.map(row => row[0]));
  }
  if (a.t === 'v' && b.t === 'm') {
    if (b.r !== 1) throw dimErr();
    return matMul(mat(a.d.map(x => [x])), b);
  }
  throw dimErr();
}
function scaleV(v: Value, s: number): Value {
  if (v.t === 'm') return mat(v.d.map(r => r.map(x => chk(x * s))));
  if (v.t === 'v') return vec(v.d.map(x => chk(x * s)));
  return v;
}
export function vDiv(a: Value, b: Value): Value {
  if (a.t === 'n' && b.t === 'n') return nDiv(a, b);
  if (b.t === 'n') { const s = asReal(b); if (s === 0) throw mathErr(); return scaleV(a, 1 / s); }
  throw dimErr();
}
export function matMul(a: Mat, b: Mat): Mat {
  if (a.c !== b.r) throw dimErr();
  const d: number[][] = [];
  for (let i = 0; i < a.r; i++) {
    d.push([]);
    for (let j = 0; j < b.c; j++) {
      let s = 0;
      for (let k = 0; k < a.c; k++) s += a.d[i][k] * b.d[k][j];
      d[i].push(chk(s));
    }
  }
  return mat(d);
}
export function det(a: Mat): number {
  if (a.r !== a.c) throw dimErr();
  const n = a.r;
  const m = a.d.map(r => r.slice());
  let d = 1;
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let k = i + 1; k < n; k++) if (Math.abs(m[k][i]) > Math.abs(m[p][i])) p = k;
    if (Math.abs(m[p][i]) < 1e-300) return 0;
    if (p !== i) { [m[p], m[i]] = [m[i], m[p]]; d = -d; }
    d *= m[i][i];
    for (let k = i + 1; k < n; k++) {
      const f = m[k][i] / m[i][i];
      for (let j = i; j < n; j++) m[k][j] -= f * m[i][j];
    }
  }
  return roundTiny(d);
}
export function inverse(a: Mat): Mat {
  if (a.r !== a.c) throw dimErr();
  const n = a.r;
  const m = a.d.map((r, i) => [...r, ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))]);
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let k = i + 1; k < n; k++) if (Math.abs(m[k][i]) > Math.abs(m[p][i])) p = k;
    if (Math.abs(m[p][i]) < 1e-13) throw mathErr();
    [m[p], m[i]] = [m[i], m[p]];
    const pv = m[i][i];
    for (let j = 0; j < 2 * n; j++) m[i][j] /= pv;
    for (let k = 0; k < n; k++) if (k !== i) {
      const f = m[k][i];
      for (let j = 0; j < 2 * n; j++) m[k][j] -= f * m[i][j];
    }
  }
  return mat(m.map(r => r.slice(n).map(roundTiny)));
}
export function transpose(a: Mat): Mat { return mat(a.d[0].map((_, j) => a.d.map(r => r[j]))); }
export function identity(n: number): Mat {
  if (!(n >= 1 && n <= 4 && Number.isInteger(n))) throw argErr();
  return mat(Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))));
}
export function roundTiny(x: number) { return Math.abs(x) < 1e-13 ? 0 : x; }
export function dot(a: Value, b: Value): Num {
  if (a.t !== 'v' || b.t !== 'v' || a.d.length !== b.d.length) throw dimErr();
  return num(a.d.reduce((s, x, i) => s + x * b.d[i], 0));
}
export function cross(a: Vec, b: Vec): Vec {
  if (a.d.length !== b.d.length) throw dimErr();
  if (a.d.length === 2) return vec([0, 0, a.d[0] * b.d[1] - a.d[1] * b.d[0]]);
  if (a.d.length !== 3) throw dimErr();
  const [x1, y1, z1] = a.d, [x2, y2, z2] = b.d;
  return vec([y1 * z2 - z1 * y2, z1 * x2 - x1 * z2, x1 * y2 - y1 * x2]);
}
export const vNorm = (a: Vec) => Math.hypot(...a.d);
