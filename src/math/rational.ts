// Exact rational numbers on BigInt, used to keep fraction / surd results exact.
export class Q {
  readonly n: bigint;
  readonly d: bigint;
  constructor(n: bigint, d: bigint = 1n) {
    if (d === 0n) throw new Error('Q: division by zero');
    if (d < 0n) { n = -n; d = -d; }
    const g = gcd(n < 0n ? -n : n, d);
    this.n = g > 1n ? n / g : n;
    this.d = g > 1n ? d / g : d;
  }
  static of(v: number | bigint): Q { return new Q(BigInt(v)); }
  static readonly ZERO = new Q(0n);
  static readonly ONE = new Q(1n);
  add(o: Q) { return new Q(this.n * o.d + o.n * this.d, this.d * o.d); }
  sub(o: Q) { return new Q(this.n * o.d - o.n * this.d, this.d * o.d); }
  mul(o: Q) { return new Q(this.n * o.n, this.d * o.d); }
  div(o: Q) { return new Q(this.n * o.d, this.d * o.n); }
  neg() { return new Q(-this.n, this.d); }
  isZero() { return this.n === 0n; }
  isInt() { return this.d === 1n; }
  sign() { return this.n < 0n ? -1 : this.n > 0n ? 1 : 0; }
  abs() { return this.n < 0n ? this.neg() : this; }
  eq(o: Q) { return this.n === o.n && this.d === o.d; }
  toNumber() { return Number(this.n) / Number(this.d); }
  /** total number of decimal digits in numerator and denominator */
  digits() { return absStr(this.n).length + (this.d === 1n ? 0 : this.d.toString().length); }
  big() { return absBig(this.n) > 10n ** 15n || this.d > 10n ** 15n; }
}

export function gcd(a: bigint, b: bigint): bigint {
  if (a < 0n) a = -a; if (b < 0n) b = -b;
  while (b) { [a, b] = [b, a % b]; }
  return a;
}
const absBig = (n: bigint) => (n < 0n ? -n : n);
const absStr = (n: bigint) => absBig(n).toString();

/** Exact rational from a JS float only if it is a short terminating decimal. */
export function qFromDecimalString(s: string): Q | null {
  // s like "12.345" or "1.2E-3"
  const m = /^(\d*)(?:\.(\d*))?(?:E([+-]?\d+))?$/.exec(s);
  if (!m) return null;
  const intPart = m[1] || '0';
  const frac = m[2] || '';
  let exp = m[3] ? parseInt(m[3], 10) : 0;
  if (intPart.length + frac.length > 20 || Math.abs(exp) > 30) return null;
  let n = BigInt(intPart + frac);
  let d = 10n ** BigInt(frac.length);
  if (exp > 0) n *= 10n ** BigInt(exp);
  if (exp < 0) d *= 10n ** BigInt(-exp);
  return new Q(n, d);
}

/** Best rational approximation via continued fractions with bounded denominator. */
export function qApprox(x: number, maxDen = 1e7, relTol = 1e-11): Q | null {
  if (!isFinite(x)) return null;
  if (Number.isInteger(x) && Math.abs(x) < 1e15) return Q.of(x);
  const sign = x < 0 ? -1 : 1;
  let v = Math.abs(x);
  let h0 = 0, h1 = 1, k0 = 1, k1 = 0;
  for (let i = 0; i < 40; i++) {
    const a = Math.floor(v);
    const h2 = a * h1 + h0, k2 = a * k1 + k0;
    if (k2 > maxDen) break;
    h0 = h1; h1 = h2; k0 = k1; k1 = k2;
    if (Math.abs(h1 / k1 - Math.abs(x)) <= relTol * Math.max(1, Math.abs(x))) {
      return new Q(BigInt(sign * h1), BigInt(k1));
    }
    const f = v - a;
    if (f < 1e-15) break;
    v = 1 / f;
  }
  return null;
}

/** Integer square-root and square-free decomposition: n = a^2 * b */
export function squareFree(n: bigint): [bigint, bigint] {
  if (n < 0n) throw new Error('neg');
  let a = 1n, b = n;
  if (n > 10n ** 12n) return [1n, n];
  for (let p = 2n; p * p <= b; p++) {
    while (b % (p * p) === 0n) { b /= p * p; a *= p; }
  }
  return [a, b];
}
