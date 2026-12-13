import { Node, Row, Tpl } from '../editor/model';
import { info, CONSTANTS, CONVERSIONS } from '../editor/tokens';
import {
  Value, Num, CalcError, num, numFromLiteral, fromQ, fromExact, asNum, asReal, mathErr, synErr, argErr, dimErr,
  nAdd, nSub, nMul, nDiv, nNeg, nPow, nSqrt, nAbs, nArg, nConj, vAdd, vNeg, vMul, vDiv,
  det, inverse, transpose, identity, dot, cross, vNorm, mat, vec, isNum, Mat, roundTiny,
} from './value';
import { exQ } from './exact';
import { recognize } from './format';
import { Q, gcd as bgcd } from './rational';

export type AngleUnit = 'D' | 'R' | 'G';

export interface EvalCtx {
  angle: AngleUnit;
  complex: boolean;
  /** Base-N mode: radix for literals and integer arithmetic */
  base?: 2 | 8 | 10 | 16;
  getVar(name: string): Value;
  /** rounding used by Rnd( according to display format */
  rnd(x: number): number;
  /** variable overrides (integration variable etc.) */
  locals?: Record<string, Value>;
  /** extra results set by Pol/Rec/÷R */
  pairs?: [string, Num][];
  /** set when the expression contains DMS input */
  dms?: boolean;
  /** extra functions provided by a mode (e.g. statistics) */
  extFunc?: (name: string, args: Value[]) => Value | undefined;
  extVar?: (name: string) => Value | undefined;
}

type Item = { k: 'tok'; v: string } | { k: 'tpl'; t: Tpl };

export function evaluate(row: Row, ctx: EvalCtx): Value {
  const p = new Parser(row, ctx);
  const v = p.parseTop();
  return v;
}

/** Evaluate an expression which may contain a relation; returns boolean for relations */
export function evaluateRel(row: Row, ctx: EvalCtx): { value?: Value; rel?: boolean; lhs?: Value; rhs?: Value } {
  const p = new Parser(row, ctx);
  return p.parseRelTop();
}

/** split a row at top-level ':' tokens */
export function splitColon(row: Row): Row[] {
  const out: Row[] = [[]];
  for (const n of row) {
    if (n.t === 'tok' && n.v === ':') out.push([]);
    else out[out.length - 1].push(n);
  }
  return out;
}

export function toRad(x: number, u: AngleUnit) { return u === 'D' ? x * Math.PI / 180 : u === 'G' ? x * Math.PI / 200 : x; }
export function fromRad(x: number, u: AngleUnit) { return u === 'D' ? x * 180 / Math.PI : u === 'G' ? x * 200 / Math.PI : x; }

const OPERAND_START = new Set(['digit', 'var', 'func', 'open', 'neg', 'prefixop']);

class Parser {
  items: Item[];
  pos = 0;
  constructor(row: Row, public ctx: EvalCtx) {
    this.items = row.map((n: Node) => (n.t === 'tok' ? { k: 'tok', v: n.v } : { k: 'tpl', t: n }));
  }
  peek(): Item | undefined { return this.items[this.pos]; }
  peekTok(): string | undefined { const i = this.peek(); return i && i.k === 'tok' ? i.v : undefined; }
  cls(i?: Item) {
    if (!i) return undefined;
    if (i.k === 'tpl') return i.t.k === 'pow' || i.t.k === 'sci' || i.t.k === 'rec' ? 'postfix' : 'tpl';
    if (this.ctx.base === 16 && /^[A-F]$/.test(i.v)) return 'digit';
    return info(i.v).cls;
  }
  err(): never { throw new CalcError('ERROR Sintaxis', this.pos); }

  parseTop(): Value {
    if (!this.items.length) this.err();
    let v: Value;
    // ÷R only allowed at top level as single operation
    const ri = this.items.findIndex(i => i.k === 'tok' && i.v === '÷R');
    if (ri >= 0) {
      const a = new Parser(this.items.slice(0, ri).map(toNode), this.ctx).parseTop();
      const b = new Parser(this.items.slice(ri + 1).map(toNode), this.ctx).parseTop();
      const x = asReal(a), y = asReal(b);
      if (y === 0) throw mathErr();
      if (Number.isInteger(x) && Number.isInteger(y) && x >= 0 && y > 0 && x < 1e10 && y < 1e10) {
        const q = Math.floor(x / y), r = x - q * y;
        this.ctx.pairs = [['C', num(q)], ['R', num(r)]];
        return num(q);
      }
      return nDiv(asNum(a), asNum(b));
    }
    v = this.parseOr();
    if (this.pos < this.items.length) {
      const t = this.peekTok();
      if (t && t.startsWith('▶')) { this.pos++; this.ctx.pairs = undefined; (this.ctx as any).command = t; }
      if (this.pos < this.items.length) this.err();
    }
    return v;
  }
  parseRelTop() {
    const lhs = this.parseOr();
    const t = this.peekTok();
    if (t && info(t).cls === 'rel') {
      this.pos++;
      const rhs = this.parseOr();
      if (this.pos < this.items.length) {
        if (info(this.peekTok() ?? '+').cls === 'rel') throw synErr();
        this.err();
      }
      const a = asReal(lhs), b = asReal(rhs);
      const eq = Math.abs(a - b) <= 1e-12 * Math.max(1, Math.abs(a), Math.abs(b));
      const rel = t === '=' ? eq : t === '≠' ? !eq : t === '<' ? a < b && !eq : t === '>' ? a > b && !eq : t === '≤' ? a < b || eq : a > b || eq;
      return { rel, lhs, rhs };
    }
    if (this.pos < this.items.length) this.err();
    return { value: lhs };
  }

  // ---------- precedence levels ----------
  parseOr(): Value {
    let a = this.parseAnd();
    for (;;) {
      const t = this.peekTok();
      if (t !== 'or' && t !== 'xor' && t !== 'xnor') return a;
      this.pos++;
      const b = this.parseAnd();
      const x = this.int(a), y = this.int(b);
      a = this.wrapInt(t === 'or' ? x | y : t === 'xor' ? x ^ y : ~(x ^ y));
    }
  }
  parseAnd(): Value {
    let a = this.parseAdd();
    while (this.peekTok() === 'and') {
      this.pos++;
      const b = this.parseAdd();
      a = this.wrapInt(this.int(a) & this.int(b));
    }
    return a;
  }
  parseAdd(): Value {
    let a = this.parseMul();
    for (;;) {
      const t = this.peekTok();
      if (t !== '+' && t !== '-') return a;
      this.pos++;
      const b = this.parseMul();
      if (this.ctx.base) a = this.wrapInt(t === '+' ? this.int(a) + this.int(b) : this.int(a) - this.int(b));
      else a = vAdd(a, b, t === '+' ? 1 : -1);
    }
  }
  parseMul(): Value {
    let a = this.parseDot();
    for (;;) {
      const t = this.peekTok();
      if (t !== '×' && t !== '÷') return a;
      this.pos++;
      const b = this.parseDot();
      if (this.ctx.base) {
        const x = this.int(a), y = this.int(b);
        if (t === '÷' && y === 0) throw mathErr();
        a = this.wrapInt(t === '×' ? x * y : Math.trunc(x / y));
      } else a = t === '×' ? vMul(a, b) : vDiv(a, b);
    }
  }
  parseDot(): Value {
    let a = this.parsePC();
    while (this.peekTok() === '•') {
      this.pos++;
      a = dot(a, this.parsePC());
    }
    return a;
  }
  parsePC(): Value {
    let a = this.parseImp();
    for (;;) {
      const t = this.peekTok();
      if (t !== 'nPr' && t !== 'nCr' && t !== '∠') return a;
      this.pos++;
      const b = this.parseImp();
      if (t === '∠') {
        const r = asReal(a), th = toRad(asReal(b), this.ctx.angle);
        if (!this.ctx.complex) throw synErr();
        a = num(roundTiny(r * Math.cos(th)), roundTiny(r * Math.sin(th)));
      } else {
        const n = asReal(a), r = asReal(b);
        if (!Number.isInteger(n) || !Number.isInteger(r) || n < 0 || r < 0 || r > n || n >= 1e10) throw mathErr();
        a = num(t === 'nPr' ? perm(n, r) : comb(n, r));
      }
    }
  }
  parseImp(): Value {
    let a = this.parseUnary();
    for (;;) {
      const i = this.peek();
      const c = this.cls(i);
      if (!i || !(c === 'tpl' || (c && OPERAND_START.has(c)))) return a;
      if (c === 'neg') return a; // "2 (−)3" is a syntax error on the real unit
      const b = this.parseUnary();
      a = this.ctx.base ? this.wrapInt(this.int(a) * this.int(b)) : vMul(a, b);
    }
  }
  parseUnary(): Value {
    const t = this.peekTok();
    if (t === 'neg') {
      this.pos++;
      const v = this.parseUnary();
      return this.ctx.base ? this.wrapInt(-this.int(v)) : vNeg(v);
    }
    if (t && t.startsWith('b:')) {
      this.pos++;
      const radix = { 'b:d': 10, 'b:h': 16, 'b:b': 2, 'b:o': 8 }[t]!;
      return this.parseLiteral(radix as 2 | 8 | 10 | 16);
    }
    return this.parsePostfix();
  }
  parsePostfix(): Value {
    let v = this.parsePrimary();
    for (;;) {
      const i = this.peek();
      if (!i) return v;
      if (i.k === 'tpl') {
        if (i.t.k === 'pow') { this.pos++; v = this.power(v, this.sub(i.t.rows[0])); continue; }
        return v;
      }
      const t = i.v;
      if (info(t).cls !== 'postfix') return v;
      this.pos++;
      v = this.applyPostfix(t, v);
    }
  }
  applyPostfix(t: string, v: Value): Value {
    switch (t) {
      case '²': return this.power(v, num(2, 0, exQ(Q.of(2))));
      case '³': return this.power(v, num(3, 0, exQ(Q.of(3))));
      case '⁻¹':
        if (v.t === 'm') return inverse(v);
        return nDiv(fromQ(Q.ONE), asNum(v));
      case '!': {
        const n = asReal(v);
        if (!Number.isInteger(n) || n < 0 || n > 69) throw mathErr();
        let r = 1; for (let k = 2; k <= n; k++) r *= k;
        return num(r);
      }
      case '%': return nDiv(asNum(v), fromQ(Q.of(100)));
      case '°': return num(fromRad(toRad(asReal(v), 'D'), this.ctx.angle));
      case 'ʳ': return num(fromRad(asReal(v), this.ctx.angle));
      case 'ᵍ': return num(fromRad(toRad(asReal(v), 'G'), this.ctx.angle));
    }
    if (t.startsWith('eng:')) {
      const e = { m: -3, 'μ': -6, n: -9, p: -12, f: -15, k: 3, M: 6, G: 9, T: 12, P: 15, E: 18 }[t.slice(4)]!;
      return nMul(asNum(v), fromQ(e >= 0 ? Q.of(10n ** BigInt(e)) : new Q(1n, 10n ** BigInt(-e))));
    }
    if (t.startsWith('cv:')) {
      const c = CONVERSIONS.find(c => c.code === t)!;
      return num(c.f(asReal(v)));
    }
    if (t === 'dms') return v; // stray
    throw synErr();
  }
  power(base: Value, e: Value): Value {
    if (base.t === 'm') {
      const n = asReal(e);
      if (!Number.isInteger(n) || n < 1) throw mathErr();
      let r: Value = base; for (let k = 1; k < n; k++) r = vMul(r, base);
      return r;
    }
    if (this.ctx.base) {
      const n = this.int(e); if (n < 0) throw mathErr();
      return this.wrapInt(Math.pow(this.int(base), n));
    }
    return nPow(asNum(base), asNum(e));
  }

  parsePrimary(): Value {
    const i = this.peek();
    if (!i) this.err();
    if (i.k === 'tpl') { this.pos++; return this.template(i.t); }
    const c = this.cls(i);
    const v = i.v;
    if (c === 'digit') return this.parseLiteral(this.ctx.base ?? 10);
    if (c === 'open') {
      this.pos++;
      const r = this.parseOr();
      if (this.peekTok() === ')') this.pos++;
      else if (this.pos < this.items.length) this.err();
      return r;
    }
    if (c === 'var') { this.pos++; return this.variable(v); }
    if (c === 'func') { this.pos++; return this.func(v); }
    this.err();
  }

  parseLiteral(radix: 2 | 8 | 10 | 16): Value {
    let s = '';
    while (this.pos < this.items.length) {
      const i = this.items[this.pos];
      if (i.k !== 'tok') break;
      const ok = radix === 16 ? /^[0-9A-F]$/.test(i.v) : radix === 10 ? /^[0-9.]$/.test(i.v) : radix === 8 ? /^[0-7]$/.test(i.v) : /^[01]$/.test(i.v);
      if (!ok) { if (/^[0-9]$/.test(i.v)) throw mathErr(); break; }
      s += i.v; this.pos++;
    }
    if (!s) this.err();
    if (radix !== 10 || this.ctx.base) {
      if (s.includes('.')) { if (this.ctx.base) this.err(); }
      if (this.ctx.base || radix !== 10) {
        let n = parseInt(s, radix);
        if (radix !== 10 && n >= 2 ** 31) n -= 2 ** 32;
        return this.wrapInt(n);
      }
    }
    if ((s.match(/\./g) || []).length > 1) this.err();
    // recurring decimal template directly after literal
    const nx = this.peek();
    if (nx && nx.k === 'tpl' && nx.t.k === 'rec') {
      this.pos++;
      const rep = nx.t.rows[0].map(n => (n.t === 'tok' ? n.v : '')).join('');
      if (!/^\d+$/.test(rep)) this.err();
      return recurring(s, rep);
    }
    let val: Num = numFromLiteral(s.startsWith('.') ? '0' + s : s);
    // ×10^n template
    const sc = this.peek();
    if (sc && sc.k === 'tpl' && sc.t.k === 'sci') {
      this.pos++;
      const e = asReal(this.sub(sc.t.rows[0]));
      if (!Number.isInteger(e)) throw synErr();
      val = nMul(val, fromQ(e >= 0 ? Q.of(10n ** BigInt(e)) : new Q(1n, 10n ** BigInt(-e))));
    }
    // DMS: d°m°s°
    if (this.peekTok() === 'dms') {
      this.pos++;
      this.ctx.dms = true;
      let total = val;
      const parts = [60, 3600];
      for (const div of parts) {
        const save = this.pos;
        const ni = this.peek();
        if (ni && ni.k === 'tok' && /^[0-9.]$/.test(ni.v)) {
          const sub = this.parseLiteral(10) as Num;
          if (this.peekTok() === 'dms') { this.pos++; total = nAdd(total, nDiv(sub, fromQ(Q.of(div)))); continue; }
          // value without trailing mark (allowed for seconds)
          total = nAdd(total, nDiv(sub, fromQ(Q.of(div))));
          break;
        }
        this.pos = save;
        break;
      }
      return total;
    }
    return val;
  }

  variable(v: string): Value {
    if (this.ctx.locals && v in this.ctx.locals) return this.ctx.locals[v];
    if (v === 'π') return fromExact({ k: 'p', c: Q.ONE }, Math.PI);
    if (v === 'e') return num(Math.E);
    if (v === 'i') { if (!this.ctx.complex) throw synErr(); return num(0, 1); }
    if (v === 'Ran#') return fromQ(new Q(BigInt(Math.floor(Math.random() * 1000)), 1000n));
    if (v.startsWith('c:')) return num(CONSTANTS.find(c => c.code === v)!.value);
    const ext = this.ctx.extVar?.(v);
    if (ext) return ext;
    return this.ctx.getVar(v);
  }

  /** evaluate a sub row as full expression */
  sub(r: Row, locals?: Record<string, Value>): Value {
    const ctx = locals ? { ...this.ctx, locals: { ...(this.ctx.locals || {}), ...locals } } : this.ctx;
    const p = new Parser(r, ctx);
    if (!r.length) throw synErr();
    const v = p.parseOr();
    if (p.pos < p.items.length) p.err();
    if (ctx !== this.ctx) { if (ctx.dms) this.ctx.dms = true; }
    return v;
  }
  realSub(r: Row, locals?: Record<string, Value>) { return asReal(this.sub(r, locals)); }

  args(): Value[] {
    const out: Value[] = [];
    if (this.peekTok() === ')') { this.pos++; return out; }
    for (;;) {
      out.push(this.parseOr());
      const t = this.peekTok();
      if (t === ',') { this.pos++; continue; }
      if (t === ')') { this.pos++; break; }
      if (this.pos >= this.items.length) break;
      this.err();
    }
    return out;
  }

  func(f: string): Value {
    const a = this.args();
    const ctx = this.ctx;
    const n1 = () => { if (a.length !== 1) throw synErr(); return a[0]; };
    const r1 = () => asReal(n1());
    const trig = (fn: (x: number) => number, x: number) => {
      const r = toRad(x, ctx.angle);
      if (Math.abs(x) >= (ctx.angle === 'D' ? 9e9 : ctx.angle === 'R' ? 157079632.7 : 1e10)) throw mathErr();
      return exactish(roundTiny(cleanTrig(fn(r))));
    };
    switch (f) {
      case 'sin(': return trig(Math.sin, r1());
      case 'cos(': return trig(Math.cos, r1());
      case 'tan(': {
        const x = r1();
        const deg = ctx.angle === 'D' ? x : ctx.angle === 'G' ? x * 0.9 : x * 180 / Math.PI;
        if (Math.abs(((deg % 180) + 180) % 180 - 90) < 1e-9) throw mathErr();
        return trig(Math.tan, x);
      }
      case 'asin(': case 'acos(': {
        const x = r1(); if (x < -1 || x > 1) throw mathErr();
        return exactish(fromRad(f === 'asin(' ? Math.asin(x) : Math.acos(x), ctx.angle));
      }
      case 'atan(': return exactish(fromRad(Math.atan(r1()), ctx.angle));
      case 'sinh(': return num(Math.sinh(r1()));
      case 'cosh(': return num(Math.cosh(r1()));
      case 'tanh(': return num(Math.tanh(r1()));
      case 'asinh(': return num(Math.asinh(r1()));
      case 'acosh(': { const x = r1(); if (x < 1) throw mathErr(); return num(Math.acosh(x)); }
      case 'atanh(': { const x = r1(); if (x <= -1 || x >= 1) throw mathErr(); return num(Math.atanh(x)); }
      case 'log(': {
        if (a.length === 2) return logb(asReal(a[0]), asReal(a[1]));
        const x = r1(); if (x <= 0) throw mathErr();
        return exactLog10(x);
      }
      case 'ln(': { const x = r1(); if (x <= 0) throw mathErr(); return num(cleanInt(Math.log(x))); }
      case 'Abs(': {
        const v = n1();
        if (v.t === 'v') return num(vNorm(v));
        if (v.t === 'm') throw dimErr();
        return nAbs(v);
      }
      case 'Pol(': {
        if (a.length !== 2) throw synErr();
        const x = asReal(a[0]), y = asReal(a[1]);
        const r = Math.hypot(x, y);
        const th = num(fromRad(Math.atan2(y, x), ctx.angle));
        const rr = nSqrt(nAdd(nMul(asNum(a[0]), asNum(a[0])), nMul(asNum(a[1]), asNum(a[1]))), false);
        ctx.pairs = [['r', rr.re === r ? rr : num(r)], ['θ', th]];
        return rr;
      }
      case 'Rec(': {
        if (a.length !== 2) throw synErr();
        const r = asReal(a[0]), th = toRad(asReal(a[1]), ctx.angle);
        const x = num(roundTiny(cleanTrig(Math.cos(th)) * r)), y = num(roundTiny(cleanTrig(Math.sin(th)) * r));
        ctx.pairs = [['x', x], ['y', y]];
        return x;
      }
      case 'Int(': { const v = asNum(n1()); return fromQ(Q.of(BigInt(Math.trunc(v.re)))); }
      case 'Intg(': { const v = asNum(n1()); return fromQ(Q.of(BigInt(Math.floor(v.re + 1e-12 * Math.abs(v.re) * 0)))); }
      case 'RanInt#(': {
        if (a.length !== 2) throw synErr();
        const lo = asReal(a[0]), hi = asReal(a[1]);
        if (!Number.isInteger(lo) || !Number.isInteger(hi) || lo >= hi) throw mathErr();
        return num(lo + Math.floor(Math.random() * (hi - lo + 1)));
      }
      case 'GCD(': case 'LCM(': {
        if (a.length !== 2) throw synErr();
        const x = asReal(a[0]), y = asReal(a[1]);
        if (!Number.isInteger(x) || !Number.isInteger(y) || Math.abs(x) >= 1e10 || Math.abs(y) >= 1e10) throw mathErr();
        const g = Number(bgcd(BigInt(x), BigInt(y)));
        return num(f === 'GCD(' ? g : g === 0 ? 0 : Math.abs(x * y) / g);
      }
      case 'Rnd(': return num(ctx.rnd(r1()));
      case 'Conjg(': return nConj(asNum(n1()));
      case 'Arg(': return num(fromRad(nArg(asNum(n1())), ctx.angle));
      case 'ReP(': return num(asNum(n1()).re);
      case 'ImP(': return num(asNum(n1()).im);
      case 'det(': { const m = n1(); if (m.t !== 'm') throw dimErr(); return num(det(m)); }
      case 'Trn(': { const m = n1(); if (m.t !== 'm') throw dimErr(); return transpose(m); }
      case 'Ide(': return identity(r1());
      case 'RREF(': case 'Ref(': { const m = n1(); if (m.t !== 'm') throw dimErr(); return rowEchelon(m, f === 'RREF('); }
      case 'Angle(': {
        if (a.length !== 2 || a[0].t !== 'v' || a[1].t !== 'v') throw dimErr();
        const c = asReal(dot(a[0], a[1])) / (vNorm(a[0]) * vNorm(a[1]));
        if (!isFinite(c)) throw mathErr();
        return num(fromRad(Math.acos(Math.max(-1, Math.min(1, c))), ctx.angle));
      }
      case 'UnitV(': { const v = n1(); if (v.t !== 'v') throw dimErr(); const l = vNorm(v); if (!l) throw mathErr(); return vec(v.d.map(x => x / l)); }
      case 'Cross(': { if (a.length !== 2 || a[0].t !== 'v' || a[1].t !== 'v') throw dimErr(); return cross(a[0], a[1]); }
      case 'Not(': return this.wrapInt(~this.int(n1()));
      case 'Neg(': return this.wrapInt(-this.int(n1()));
      case 'Simp(': return n1();
    }
    const ext = ctx.extFunc?.(f, a);
    if (ext) return ext;
    throw synErr();
  }

  template(t: Tpl): Value {
    const R = t.rows;
    switch (t.k) {
      case 'frac': {
        const a = this.sub(R[0]), b = this.sub(R[1]);
        return this.ctx.base ? this.wrapInt(Math.trunc(this.int(a) / nz(this.int(b)))) : vDiv(a, b);
      }
      case 'mixed': {
        const w = asNum(this.sub(R[0])), n = asNum(this.sub(R[1])), d = asNum(this.sub(R[2]));
        const f = nDiv(n, d);
        return w.re < 0 ? nSub(w, f) : nAdd(w, f);
      }
      case 'sqrt': {
        const v = this.sub(R[0]);
        return nSqrt(asNum(v), this.ctx.complex);
      }
      case 'cbrt': return realRoot(asNum(this.sub(R[0])), 3);
      case 'root': {
        const n = this.realSub(R[0]), x = asNum(this.sub(R[1]));
        if (n === 0) throw mathErr();
        return realRoot(x, n);
      }
      case 'pow10': return nPow(fromQ(Q.of(10)), asNum(this.sub(R[0])));
      case 'exp': {
        const e = asNum(this.sub(R[0]));
        if (e.im) throw mathErr();
        return num(Math.exp(e.re));
      }
      case 'logab': return logb(this.realSub(R[0]), this.realSub(R[1]));
      case 'abs': {
        const v = this.sub(R[0]);
        if (v.t === 'v') return num(vNorm(v));
        return nAbs(asNum(v));
      }
      case 'integ': {
        const a = this.realSub(R[1]), b = this.realSub(R[2]);
        return num(integrate(x => this.realSub(R[0], { x: num(x) }), a, b));
      }
      case 'diff': {
        const a = this.realSub(R[1]);
        return num(derivative(x => this.realSub(R[0], { x: num(x) }), a));
      }
      case 'sum': case 'prod': {
        const a = this.realSub(R[1]), b = this.realSub(R[2]);
        if (!Number.isInteger(a) || !Number.isInteger(b) || a > b || b - a > 1e6) throw mathErr();
        let acc: Num = t.k === 'sum' ? fromQ(Q.ZERO) : fromQ(Q.ONE);
        for (let k = a; k <= b; k++) {
          const v = asNum(this.sub(R[0], { x: fromQ(Q.of(k)) }));
          acc = t.k === 'sum' ? nAdd(acc, v) : nMul(acc, v);
        }
        return acc;
      }
      case 'sci': return nPow(fromQ(Q.of(10)), asNum(this.sub(R[0])));
      case 'rec': throw synErr();
      case 'pow': throw synErr();
    }
  }

  // ---------- Base-N helpers ----------
  int(v: Value): number {
    const x = asReal(v);
    if (!this.ctx.base) {
      if (!Number.isInteger(x)) throw mathErr();
      return x;
    }
    return x | 0;
  }
  wrapInt(n: number): Num {
    if (!this.ctx.base) return num(n);
    if (!Number.isFinite(n)) throw mathErr();
    // 32-bit two's complement range
    if (n > 2147483647 || n < -2147483648) {
      if (this.ctx.base === 10) throw mathErr();
      n = ((n % 2 ** 32) + 2 ** 32) % 2 ** 32;
      if (n >= 2 ** 31) n -= 2 ** 32;
    }
    return num(n | 0);
  }
}

/** attach an exact form (fraction, surd, kπ) when the float matches one closely */
function exactish(x: number): Num {
  const e = recognize(x);
  return e ? num(x, 0, e) : num(x);
}
function toNode(i: Item): Node { return i.k === 'tok' ? { t: 'tok', v: i.v } : i.t; }
const nz = (x: number) => { if (x === 0) throw mathErr(); return x; };

function cleanTrig(x: number) {
  // snap values like 0.49999999999999994 to 0.5
  const r = Math.round(x * 1e12) / 1e12;
  return Math.abs(r - x) < 1e-14 ? r : x;
}
function cleanInt(x: number) { const r = Math.round(x); return Math.abs(r - x) < 1e-13 ? r : x; }

function exactLog10(x: number): Num {
  const l = Math.log10(x);
  const r = Math.round(l);
  if (Math.abs(l - r) < 1e-13 && Math.abs(Math.pow(10, r) - x) <= 1e-12 * x) return fromQ(Q.of(r));
  return num(l);
}
function logb(b: number, x: number): Num {
  if (b <= 0 || b === 1 || x <= 0) throw mathErr();
  const v = Math.log(x) / Math.log(b);
  return num(cleanInt(v));
}
function realRoot(x: Num, n: number): Num {
  if (x.im) throw mathErr();
  if (Number.isInteger(n)) {
    if (x.re < 0 && n % 2 === 0) throw mathErr();
    let r = Math.sign(x.re) * Math.pow(Math.abs(x.re), 1 / n);
    const rr = Math.round(r);
    if (Math.abs(rr - r) < 1e-9 && Math.pow(rr, n) === x.re) r = rr;
    if (n === 2) return nSqrt(x, false);
    return num(r);
  }
  if (x.re < 0) throw mathErr();
  return num(Math.pow(x.re, 1 / n));
}

function recurring(nonrep: string, rep: string): Num {
  // value = nonrep + 0.000rep rep rep ... where rep starts right after nonrep digits
  const [ip, fp = ''] = nonrep.split('.');
  const k = fp.length, m = rep.length;
  // x = (ip.fp rep - ip.fp) / (10^k (10^m - 1)) + ip.fp
  const base = BigInt((ip || '0') + fp);
  const full = BigInt((ip || '0') + fp + rep);
  const den = (10n ** BigInt(k)) * (10n ** BigInt(m) - 1n);
  const q = new Q(full - base, den);
  return fromQ(q);
}

function perm(n: number, r: number) { let p = 1; for (let k = 0; k < r; k++) p *= n - k; if (!isFinite(p) || p > 1e100) throw mathErr(); return p; }
function comb(n: number, r: number) {
  r = Math.min(r, n - r);
  let c = 1; for (let k = 1; k <= r; k++) c = (c * (n - r + k)) / k;
  if (!isFinite(c)) throw mathErr();
  return Math.round(c);
}

// Gauss–Kronrod (7-15) adaptive integration
const XGK = [0.991455371120813, 0.949107912342759, 0.864864423359769, 0.741531185599394, 0.586087235467691, 0.405845151377397, 0.207784955007898, 0];
const WGK = [0.022935322010529, 0.063092092629979, 0.104790010322250, 0.140653259715525, 0.169004726639267, 0.190350578064785, 0.204432940075298, 0.209482141084728];
const WG = [0.129484966168870, 0.279705391489277, 0.381830050505119, 0.417959183673469];
function gk(f: (x: number) => number, a: number, b: number): [number, number] {
  const c = (a + b) / 2, h = (b - a) / 2;
  const fc = f(c);
  let k = fc * WGK[7], g = fc * WG[3];
  for (let j = 0; j < 7; j++) {
    const dx = h * XGK[j];
    const f1 = f(c - dx), f2 = f(c + dx);
    k += WGK[j] * (f1 + f2);
    if (j % 2 === 1) g += WG[(j - 1) / 2] * (f1 + f2);
  }
  return [k * h, Math.abs((k - g) * h)];
}
export function integrate(f: (x: number) => number, a: number, b: number, tol = 1e-10): number {
  if (a === b) return 0;
  let evals = 0;
  const rec = (a: number, b: number, depth: number): number => {
    if (++evals > 4000) throw new CalcError('Tiempo agotado');
    const [v, e] = gk(f, a, b);
    if (e <= Math.max(tol, Math.abs(v) * 1e-12) || depth > 30) return v;
    const m = (a + b) / 2;
    return rec(a, m, depth + 1) + rec(m, b, depth + 1);
  };
  const r = rec(a, b, 0);
  if (!isFinite(r)) throw mathErr();
  return cleanNum(r);
}
export function derivative(f: (x: number) => number, a: number): number {
  // Richardson-extrapolated central difference
  let h = Math.max(1e-3, Math.abs(a) * 1e-3);
  const D = (h: number) => (f(a + h) - f(a - h)) / (2 * h);
  let prev = [D(h)];
  let best = prev[0];
  for (let i = 1; i < 6; i++) {
    h /= 2;
    const cur = [D(h)];
    for (let j = 1; j <= i; j++) cur[j] = cur[j - 1] + (cur[j - 1] - prev[j - 1]) / (Math.pow(4, j) - 1);
    best = cur[i];
    prev = cur;
  }
  if (!isFinite(best)) throw mathErr();
  return cleanNum(best);
}
function cleanNum(x: number) {
  const r = Math.round(x);
  if (Math.abs(x - r) < 1e-9 * Math.max(1, Math.abs(x))) return r;
  const p = parseFloat(x.toPrecision(12));
  return p;
}

function rowEchelon(m: Mat, reduced: boolean): Mat {
  const d = m.d.map(r => r.slice());
  let lead = 0;
  for (let r = 0; r < m.r && lead < m.c; r++) {
    let i = r;
    while (Math.abs(d[i][lead]) < 1e-12) {
      i++;
      if (i === m.r) { i = r; lead++; if (lead === m.c) return mat(d.map(row => row.map(roundTiny))); }
    }
    [d[i], d[r]] = [d[r], d[i]];
    const lv = d[r][lead];
    d[r] = d[r].map(x => x / lv);
    for (let k = reduced ? 0 : r + 1; k < m.r; k++) if (k !== r) {
      const f = d[k][lead];
      d[k] = d[k].map((x, j) => x - f * d[r][j]);
    }
    lead++;
  }
  return mat(d.map(row => row.map(roundTiny)));
}

/** helper for modes: evaluate a row to a real number */
export function evalReal(row: Row, ctx: EvalCtx): number { return asReal(evaluate(row, ctx)); }
export { isNum };
