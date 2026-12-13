import { Q, squareFree } from './rational';

/** Exact real value: a + b·√r (r square-free) or c·π */
export type Exact =
  | { k: 's'; a: Q; b: Q; r: bigint }
  | { k: 'p'; c: Q };

export const exQ = (q: Q): Exact => ({ k: 's', a: q, b: Q.ZERO, r: 1n });
export const exInt = (n: number | bigint) => exQ(Q.of(n));

export type Surd = { k: 's'; a: Q; b: Q; r: bigint };
export function isRational(e: Exact): boolean {
  return e.k === 's' && e.b.isZero();
}
/** rational value of an exact known to be rational */
export const ratOf = (e: Exact): Q => (e as Surd).a;

function norm(e: Exact | null): Exact | null {
  if (!e) return null;
  if (e.k === 's') {
    if (e.a.big() || e.b.big() || e.r > 10n ** 12n) return null;
    if (e.b.isZero()) return { k: 's', a: e.a, b: Q.ZERO, r: 1n };
    if (e.r === 1n) return { k: 's', a: e.a.add(e.b), b: Q.ZERO, r: 1n };
  } else if (e.c.big()) return null;
  else if (e.c.isZero()) return exQ(Q.ZERO);
  return e;
}

export function exToNumber(e: Exact): number {
  if (e.k === 'p') return e.c.toNumber() * Math.PI;
  return e.a.toNumber() + e.b.toNumber() * Math.sqrt(Number(e.r));
}

export function exNeg(e: Exact): Exact {
  return e.k === 'p' ? { k: 'p', c: e.c.neg() } : { k: 's', a: e.a.neg(), b: e.b.neg(), r: e.r };
}

export function exAdd(x: Exact, y: Exact): Exact | null {
  if (x.k === 'p' && y.k === 'p') return norm({ k: 'p', c: x.c.add(y.c) });
  if (x.k === 'p') return isRational(y) && ratOf(y).isZero() ? x : null;
  if (y.k === 'p') return isRational(x) && ratOf(x).isZero() ? y : null;
  if (x.b.isZero()) return norm({ k: 's', a: x.a.add(y.a), b: y.b, r: y.r });
  if (y.b.isZero()) return norm({ k: 's', a: x.a.add(y.a), b: x.b, r: x.r });
  if (x.r === y.r) return norm({ k: 's', a: x.a.add(y.a), b: x.b.add(y.b), r: x.r });
  return null;
}
export const exSub = (x: Exact, y: Exact) => exAdd(x, exNeg(y));

function scale(e: Exact, q: Q): Exact | null {
  return e.k === 'p' ? norm({ k: 'p', c: e.c.mul(q) }) : norm({ k: 's', a: e.a.mul(q), b: e.b.mul(q), r: e.r });
}

export function exMul(x: Exact, y: Exact): Exact | null {
  if (isRational(x)) return scale(y, ratOf(x));
  if (isRational(y)) return scale(x, ratOf(y));
  if (x.k === 'p' || y.k === 'p') return null;
  if (x.a.isZero() && y.a.isZero()) {
    const [s, r] = squareFree(x.r * y.r);
    return norm({ k: 's', a: Q.ZERO, b: x.b.mul(y.b).mul(new Q(s)), r });
  }
  if (x.r === y.r) {
    const r = new Q(x.r);
    return norm({
      k: 's',
      a: x.a.mul(y.a).add(x.b.mul(y.b).mul(r)),
      b: x.a.mul(y.b).add(y.a.mul(x.b)),
      r: x.r,
    });
  }
  return null;
}

export function exInv(x: Exact): Exact | null {
  if (x.k === 'p') return null;
  if (x.b.isZero()) return x.a.isZero() ? null : exQ(Q.ONE.div(x.a));
  // 1/(a+b√r) = (a-b√r)/(a²-b²r)
  const den = x.a.mul(x.a).sub(x.b.mul(x.b).mul(new Q(x.r)));
  if (den.isZero()) return null;
  return norm({ k: 's', a: x.a.div(den), b: x.b.neg().div(den), r: x.r });
}

export function exDiv(x: Exact, y: Exact): Exact | null {
  if (x.k === 'p' && y.k === 'p') return y.c.isZero() ? null : exQ(x.c.div(y.c));
  const inv = exInv(y);
  return inv ? exMul(x, inv) : null;
}

export function exSqrt(x: Exact): Exact | null {
  if (!isRational(x) || ratOf(x).sign() < 0) return null;
  const q = ratOf(x);
  const [s, r] = squareFree(q.n * q.d);
  return norm({ k: 's', a: Q.ZERO, b: new Q(s, q.d), r });
}

export function exPowInt(x: Exact, n: number): Exact | null {
  if (!Number.isInteger(n) || Math.abs(n) > 64) return null;
  if (n === 0) return exInt(1);
  let base: Exact | null = n < 0 ? exInv(x) : x;
  if (!base) return null;
  let res: Exact | null = exInt(1);
  for (let i = 0; i < Math.abs(n); i++) {
    res = exMul(res!, base);
    if (!res) return null;
  }
  return res;
}
