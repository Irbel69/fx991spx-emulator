import { Settings, NumFmt } from '../settings';
import { Exact, exQ, exToNumber } from './exact';
import { Q, qApprox, squareFree, gcd } from './rational';
import { Num, Value } from './value';

/** Try to find an exact form for a float (fraction, (a√b)/c, kπ). */
export function recognize(x: number, allowSurd = true, allowPi = true): Exact | null {
  if (!isFinite(x)) return null;
  if (Number.isInteger(x)) return Math.abs(x) < 1e15 ? exQ(Q.of(x)) : null;
  const q = qApprox(x, 1e7, 1e-12);
  if (q && q.digits() <= 10) return exQ(q);
  if (allowSurd) {
    const sq = qApprox(x * x, 1e5, 1e-11);
    if (sq && sq.digits() <= 8 && sq.sign() > 0) {
      const [s, r] = squareFree(sq.n * sq.d);
      if (r > 1n) {
        const b = new Q(x < 0 ? -s : s, sq.d);
        const e: Exact = { k: 's', a: Q.ZERO, b, r };
        if (Math.abs(exToNumber(e) - x) < 1e-11 * Math.max(1, Math.abs(x))) return e;
      }
    }
  }
  if (allowPi) {
    const p = qApprox(x / Math.PI, 1000, 1e-12);
    if (p && p.digits() <= 6 && !p.isZero()) return { k: 'p', c: p };
  }
  return null;
}

/** Can an exact form be displayed (digit limits)? */
function displayable(e: Exact): boolean {
  if (e.k === 'p') return e.c.digits() <= 10;
  if (e.b.isZero()) return e.a.digits() <= 10;
  return e.a.digits() + e.b.digits() + e.r.toString().length <= 12;
}

// ---------- HTML helpers ----------
export const fracHtml = (n: string, d: string) =>
  `<span class="frac"><span class="num">${n}</span><span class="den">${d}</span></span>`;
const sqrtHtml = (r: string) => `<span class="sqrt"><span class="rad">√</span><span class="body">${r}</span></span>`;
const minus = '−';

function qHtml(q: Q, s: Settings, linear: boolean): string {
  const neg = q.sign() < 0 ? minus : '';
  const a = q.abs();
  if (a.isInt()) return neg + a.n.toString();
  if (s.fracRes === 'ab/c' && a.n > a.d) {
    const w = a.n / a.d, r = a.n % a.d;
    if (linear) return `${neg}${w}⌟${r}⌟${a.d}`;
    return `${neg}${w}${fracHtml(r.toString(), a.d.toString())}`;
  }
  if (linear) return `${neg}${a.n}⌟${a.d}`;
  return neg + fracHtml(a.n.toString(), a.d.toString());
}

/** exact form → html; null if it cannot be shown */
export function exactHtml(e: Exact, s: Settings, linear = false): string | null {
  if (!displayable(e)) return null;
  if (e.k === 'p') {
    const c = e.c, neg = c.sign() < 0 ? minus : '';
    const a = c.abs();
    const nStr = a.n === 1n ? '' : a.n.toString();
    if (a.isInt()) return `${neg}${nStr}π`;
    if (linear) return `${neg}${nStr}π⌟${a.d}`;
    return neg + fracHtml(`${nStr}π`, a.d.toString());
  }
  if (e.b.isZero()) return qHtml(e.a, s, linear);
  // b√r part
  const b = e.b, neg = b.sign() < 0, ab = b.abs();
  const coef = ab.n === 1n ? '' : ab.n.toString();
  const root = linear ? `${coef}√(${e.r})` : `${coef}${sqrtHtml(e.r.toString())}`;
  let surd: string;
  if (ab.isInt()) surd = root;
  else surd = linear ? `${root}⌟${ab.d}` : fracHtml(root, ab.d.toString());
  if (e.a.isZero()) return (neg ? minus : '') + surd;
  // common denominator: (A ± B√r)/L
  const L = (e.a.d * ab.d) / gcd(e.a.d, ab.d);
  if (L > 1n) {
    const A = e.a.n * (L / e.a.d), B = ab.n * (L / ab.d);
    const Bs = B === 1n ? '' : B.toString();
    const top = `${A.toString().replace('-', minus)}${neg ? minus : '+'}${linear ? `${Bs}√(${e.r})` : `${Bs}${sqrtHtml(e.r.toString())}`}`;
    return linear ? `(${top})⌟${L}` : fracHtml(top, L.toString());
  }
  return qHtml(e.a, s, linear) + (neg ? minus : '+') + surd;
}

// ---------- decimal formatting ----------
export interface DecParts { mant: string; exp: number | null; }

function trimZeros(s: string) {
  if (!s.includes('.')) return s;
  return s.replace(/0+$/, '').replace(/\.$/, '');
}

export function decParts(x: number, fmt: NumFmt, engOff: number | null = null): DecParts {
  if (x === 0 || Object.is(x, -0)) {
    if (fmt.k === 'Fix') return { mant: (0).toFixed(fmt.n), exp: null };
    if (fmt.k === 'Sci') return { mant: (0).toFixed(Math.max(0, (fmt.n || 10) - 1)), exp: 0 };
    return { mant: '0', exp: null };
  }
  if (engOff !== null) {
    // ENG display: exponent multiple of 3, shifted by engOff steps
    let e = Math.floor(Math.log10(Math.abs(Number(x.toPrecision(10)))) / 3) * 3;
    e += engOff * 3;
    const m = x / Math.pow(10, e);
    const intDigits = Math.max(1, Math.floor(Math.log10(Math.abs(m))) + 1);
    let mant = m.toFixed(Math.max(0, 10 - intDigits));
    if (fmt.k === 'Fix') mant = m.toFixed(fmt.n);
    else mant = trimZeros(mant);
    return { mant, exp: e };
  }
  const ax = Math.abs(Number(x.toPrecision(10)));
  if (fmt.k === 'Sci') {
    const n = fmt.n || 10;
    const [m, e] = x.toExponential(n - 1).split('e');
    return { mant: m, exp: parseInt(e, 10) };
  }
  if (fmt.k === 'Fix') {
    if (ax >= 1e10) return sciNorm(x);
    const s = x.toFixed(fmt.n);
    if (Number(s) === 0 && ax !== 0 && fmt.n < 9 && ax < Math.pow(10, -fmt.n) / 2) return { mant: s.replace('-', ''), exp: null };
    return { mant: s, exp: null };
  }
  const lo = fmt.n === 1 ? 1e-2 : 1e-9;
  if (ax < lo || ax >= 1e10) return sciNorm(x);
  const pr = Number(x.toPrecision(10));
  const decimals = Math.max(0, 9 - Math.floor(Math.log10(Math.abs(pr))));
  const s = pr.toFixed(Math.min(20, decimals));
  return { mant: trimZeros(s), exp: null };
}
function sciNorm(x: number): DecParts {
  const [m, e] = x.toExponential(9).split('e');
  return { mant: trimZeros(m), exp: parseInt(e, 10) };
}

const ENG_SYM: Record<number, string> = { [-15]: 'f', [-12]: 'p', [-9]: 'n', [-6]: 'μ', [-3]: 'm', 3: 'k', 6: 'M', 9: 'G', 12: 'T', 15: 'P', 18: 'E' };

export function decHtml(x: number, s: Settings, engOff: number | null = null): string {
  const eng = engOff !== null;
  const p = decParts(x, s.numFmt, engOff ?? (s.engSym ? 0 : null));
  let mant = p.mant.replace('-', minus);
  const [ip, fp] = mant.split('.');
  let ipS = ip;
  if (s.digitSep) ipS = ip.replace(/\B(?=(\d{3})+(?!\d))/g, s.decimal === '.' ? ',' : '.');
  mant = fp !== undefined ? ipS + s.decimal + fp : ipS;
  if (p.exp === null || (p.exp === 0 && !eng && s.numFmt.k !== 'Sci')) return mant;
  if (s.engSym && ENG_SYM[p.exp] && !eng) return mant + ENG_SYM[p.exp];
  if (s.engSym && p.exp === 0) return mant;
  return `${mant}<span class="x10">×10<sup>${p.exp < 0 ? minus + -p.exp : p.exp}</sup></span>`;
}

/** Format a real number. exactMode: try exact output (fraction / surd / π). */
export function realHtml(n: Num, s: Settings, exactMode: boolean, linear = false): string {
  if (exactMode) {
    const e = n.ex ?? recognize(n.re);
    if (e) {
      const h = exactHtml(e, s, linear);
      if (h) return h;
    }
  }
  return decHtml(n.re, s);
}

export function hasExactForm(n: Num, s: Settings): boolean {
  if (n.im !== 0) return false;
  const e = n.ex ?? recognize(n.re);
  if (!e) return false;
  if (e.k === 's' && e.b.isZero() && e.a.isInt()) return false;
  return exactHtml(e, s) !== null;
}

export function complexHtml(n: Num, s: Settings, exactMode: boolean, polar: boolean, angle: 'D' | 'R' | 'G'): string {
  if (polar && (n.im !== 0 || n.re !== 0)) {
    const r = Math.hypot(n.re, n.im);
    let th = Math.atan2(n.im, n.re);
    th = angle === 'D' ? th * 180 / Math.PI : angle === 'G' ? th * 200 / Math.PI : th;
    return `${realHtml({ t: 'n', re: r, im: 0 }, s, exactMode)}∠${realHtml({ t: 'n', re: th, im: 0 }, s, exactMode)}`;
  }
  if (n.im === 0) return realHtml(n, s, exactMode);
  const re = n.re !== 0 ? realHtml({ t: 'n', re: n.re, im: 0 }, s, exactMode) : '';
  const imAbs = Math.abs(n.im);
  let im = imAbs === 1 ? '' : realHtml({ t: 'n', re: imAbs, im: 0 }, s, exactMode);
  const sign = n.im < 0 ? minus : re ? '+' : '';
  return `${re}${sign}${im}<i class="ii">i</i>`;
}

export function valueHtml(v: Value, s: Settings, exactMode: boolean, complex = false): string {
  if (v.t === 'n') return complex || v.im !== 0
    ? complexHtml(v, s, exactMode, s.complexFmt === 'r∠θ', s.angle)
    : realHtml(v, s, exactMode);
  const rows = v.t === 'm' ? v.d : [v.d];
  return `<span class="matrix">${rows.map(r => `<span class="mrow">${r.map(x => `<span class="mcell">${decHtml(x, s)}</span>`).join('')}</span>`).join('')}</span>`;
}

/** sexagesimal display d°m's" */
export function dmsHtml(x: number, s: Settings): string {
  const neg = x < 0; x = Math.abs(x);
  let d = Math.floor(x);
  let mF = (x - d) * 60;
  let m = Math.floor(mF + 1e-9);
  let sec = (mF - m) * 60;
  sec = Math.round(sec * 1e6) / 1e6;
  if (sec >= 60) { sec -= 60; m++; }
  if (m >= 60) { m -= 60; d++; }
  const secStr = trimZeros(sec.toFixed(Math.max(0, 7 - String(d).length))).replace('.', s.decimal);
  return `${neg ? minus : ''}${d}°${m}'${secStr}"`;
}
