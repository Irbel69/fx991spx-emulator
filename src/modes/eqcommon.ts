// Shared pieces of the Ecuación/Func and Inecuación modes:
// the coefficient editor, the "[2]-[4]" prompt and exact root formatting.
import { AppApi, Screen, View, Press, VAR_KEYS } from '../core';
import { Editor } from '../editor/model';
import { renderRow } from '../editor/render';
import { evaluate } from '../math/evaluator';
import { Num, CalcError, asNum, ZERO } from '../math/value';
import { realHtml, decHtml, complexHtml, recognize, fracHtml, hasExactForm } from '../math/format';
import { Q } from '../math/rational';
import { Settings, mathInput, exactOutput } from '../settings';
import { exprKey } from '../ui/exprinput';

const MINUS = '−';
const sqrtH = (r: string) => `<span class="sqrt"><span class="rad">√</span><span class="body">${r}</span></span>`;
const big = (b: bigint) => (b < 0n ? -b : b);
function lcm(a: bigint, b: bigint): bigint { let x = a, y = b; while (y) [x, y] = [y, x % y]; return (a / x) * b; }

/**
 * Real or complex solution value as the calculator shows it: surds with a
 * rational part over one common denominator, e.g. (−3−√21)/6.
 */
export function rootHtml(n: Num, s: Settings, exact: boolean, allowSurd = true): string {
  const linear = !mathInput(s);
  if (n.im !== 0) return complexHtml(n, s, exact && !linear, s.complexFmt === 'r∠θ', s.angle);
  if (!exact) return decHtml(n.re, s);
  const e = n.ex ?? recognize(n.re, allowSurd, false);
  if (!e) return decHtml(n.re, s);
  if (e.k === 'p') return decHtml(n.re, s);
  if (!e.b.isZero()) {
    if (!allowSurd || linear) return decHtml(n.re, s);
    const html = surdHtml(e.a, e.b, e.r);
    return html ?? decHtml(n.re, s);
  }
  if (linear && s.io !== 'LL') return decHtml(n.re, s);
  return realHtml(n, s, true, linear);
}

function surdHtml(a: Q, b: Q, r: bigint): string | null {
  const L = lcm(a.d, b.d);
  const A = a.n * (L / a.d), B = b.n * (L / b.d);
  const digits = big(A).toString().length + big(B).toString().length + r.toString().length + (L > 1n ? L.toString().length : 0);
  if (digits > 14) return null;
  const coef = big(B) === 1n ? '' : big(B).toString();
  let numer = '';
  if (A !== 0n) numer = (A < 0n ? MINUS : '') + big(A).toString() + (B < 0n ? MINUS : '+');
  else if (B < 0n) numer = MINUS;
  numer += coef + sqrtH(r.toString());
  if (L === 1n) return numer;
  if (A === 0n && B < 0n) return MINUS + fracHtml(coef + sqrtH(r.toString()), L.toString());
  return fracHtml(numer, L.toString());
}

/** can S⇔D switch this value between exact and decimal display? */
export function toggles(n: Num, s: Settings): boolean {
  if (n.im !== 0) return true;
  return hasExactForm(n, s);
}

/** Compact number for a narrow cell (coefficient editor, table): max `w` characters */
export function cellNum(x: number, s: Settings, w = 6): string {
  if (x === 0) return '0';
  const dec = s.decimal;
  const fmt = (t: string) => t.replace('-', MINUS).replace('.', dec);
  for (let p = 10; p >= 1; p--) {
    const v = Number(x.toPrecision(p));
    const ax = Math.abs(v);
    if (ax >= 1e-3 && ax < 10 ** (w - (v < 0 ? 1 : 0))) {
      const t = String(v);
      if (!t.includes('e') && t.length <= w) return fmt(t);
    }
  }
  // exponent form
  for (let p = Math.max(1, w - 4); p >= 1; p--) {
    const [m, e] = x.toExponential(p - 1).split('e');
    const t = `${m}E${parseInt(e, 10)}`;
    if (t.length <= w + 1 || p === 1) return fmt(t);
  }
  return fmt(String(x));
}

// ---------------------------------------------------------------------------
/** "Título / Pregunta? / [2]-[4]" dialog choosing a number with a digit key */
export class RangePrompt implements Screen {
  constructor(private app: AppApi, private title: string, private q: string, private min: number, private max: number,
    private done: (n: number) => void, private root = false) {}
  onKey(p: Press) {
    if (p.shift || p.alpha) return;
    if (p.key === 'AC' && !this.root) { this.app.pop(); return; }
    const m = /^D(\d)$/.exec(p.key);
    if (!m) return;
    const n = +m[1];
    if (n < this.min || n > this.max) return;
    if (!this.root) this.app.pop();
    this.done(n);
  }
  onTap(act: string) { if (act.startsWith('n:')) this.onKey({ key: 'D' + act.slice(2), shift: false, alpha: false }); }
  render(): View {
    const keys = [];
    for (let i = this.min; i <= this.max; i++) keys.push(`<span class="kbox" data-act="n:${i}">${i}</span>`);
    return {
      html: `<div class="mtitle">${this.title}</div><div class="eq-q">${this.q}</div><div class="eq-keys">${keys.join('')}</div>`,
      cls: 'menu',
    };
  }
}

// ---------------------------------------------------------------------------
export interface Term {
  /** coefficient index (cell) */
  i: number;
  /** text after the cell, e.g. 'x²', 'y=' */
  after?: string;
  /** show sign separately before the cell (cell then shows |value|) */
  signed?: boolean;
  /** literal text before the cell */
  before?: string;
}

/**
 * Coefficient editor: shows the equation with one cell per coefficient,
 * the selected cell is highlighted, values are typed as expressions.
 */
export abstract class CoefScreen implements Screen {
  vals: Num[] = [];
  sel = 0;
  ed: Editor | null = null;

  constructor(public app: AppApi) {}

  abstract count(): number;
  /** lines of terms */
  abstract layout(): { lines: Term[][]; header?: string; brace?: boolean; size?: string; suffix?: string };
  abstract solve(): void;
  abstract optn(): void;

  reset(n = this.count()) { this.vals = Array.from({ length: n }, () => ZERO()); this.sel = 0; this.ed = null; }

  commit(): boolean {
    if (!this.ed) return true;
    if (this.ed.isEmpty()) { this.ed = null; return true; }
    try {
      const v = asNum(evaluate(this.ed.root, this.app.evalCtx({ complex: false })));
      if (v.im !== 0) throw new CalcError('ERROR Cálculo');
      this.vals[this.sel] = v;
      this.ed = null;
      return true;
    } catch (e) {
      const kind = e instanceof CalcError ? e.kind : 'ERROR Sintaxis';
      this.app.error(kind, () => { /* keep editing */ }, () => { this.ed = null; });
      return false;
    }
  }

  move(d: number) {
    const n = this.count();
    this.sel = Math.max(0, Math.min(n - 1, this.sel + d));
  }

  onKey(p: Press) {
    const k = p.key, plain = !p.shift && !p.alpha;
    if (this.app.sto) { this.app.sto = false; return; }
    if (k === 'AC') {
      if (this.ed) this.ed = null;
      else this.vals = this.vals.map(() => ZERO());
      return;
    }
    if (plain && k === 'OPTN') { if (!this.ed) this.optn(); return; }
    if (plain && k === 'EQ') {
      if (this.ed) {
        if (this.commit()) this.move(1);
        return;
      }
      this.solve();
      return;
    }
    if (plain && (k === 'UP' || k === 'DOWN' || ((k === 'LEFT' || k === 'RIGHT') && !this.ed))) {
      if (this.ed && (k === 'UP' || k === 'DOWN') && this.ed.vertical(k === 'UP' ? -1 : 1)) return;
      if (this.ed && !this.commit()) return;
      const lay = this.layout();
      if (k === 'LEFT' || k === 'RIGHT') { this.move(k === 'LEFT' ? -1 : 1); return; }
      // vertical: same column in the previous / next line
      let li = 0, col = 0;
      lay.lines.forEach((ln, a) => ln.forEach((t, b) => { if (t.i === this.sel) { li = a; col = b; } }));
      const nl = li + (k === 'UP' ? -1 : 1);
      if (nl < 0 || nl >= lay.lines.length) return;
      const line = lay.lines[nl];
      this.sel = line[Math.min(col, line.length - 1)].i;
      return;
    }
    if (!this.ed) {
      if (plain && k === 'DEL') return;
      const ed = new Editor();
      if (exprKey(ed, p, {}) && !ed.isEmpty()) this.ed = ed;
      return;
    }
    exprKey(this.ed, p, {});
  }

  onTap(act: string) {
    if (act.startsWith('cf:')) {
      if (this.ed && !this.commit()) return;
      this.sel = +act.slice(3);
    }
  }

  cellHtml(t: Term): string {
    const s = this.app.settings;
    const v = this.vals[t.i];
    const selected = t.i === this.sel;
    let sign = '';
    let body: string;
    if (selected && this.ed) {
      body = renderRow(this.ed.root, { linear: !mathInput(s), cursor: this.ed.cursorRef() });
      if (t.signed) sign = '+';
    } else {
      let x = v.re;
      if (t.signed) { sign = x < 0 ? MINUS : '+'; x = Math.abs(x); }
      body = cellNum(x, s);
    }
    const cls = `cf${selected ? ' sel' : ''}${selected && this.ed ? ' editing' : ''}`;
    return `${t.before ?? ''}${sign ? `<span class="cfs">${sign}</span>` : ''}<span class="${cls}" data-act="cf:${t.i}">${body}</span>${t.after ? `<span class="cfv">${t.after}</span>` : ''}`;
  }

  render(): View {
    const lay = this.layout();
    const lines = lay.lines.map(ln => `<div class="cfl">${ln.map(t => `<span class="cft">${this.cellHtml(t)}</span>`).join('')}</div>`).join('');
    const head = lay.header ? `<div class="cfh">${lay.header}</div>` : '';
    const body = lay.brace ? `<div class="cfbr"><span class="brace">{</span><div>${lines}</div></div>` : `<div class="cfw">${lines}${lay.suffix ?? ''}</div>`;
    return { html: `<div class="coef" style="font-size:${lay.size ?? '3.6cqw'}">${head}${body}</div>`, cls: 'eqn' };
  }
}

// ---------------------------------------------------------------------------
export interface SolItem {
  label: string;
  value: Num;
  /** caption above the label (e.g. Mínimo) */
  caption?: string;
  allowSurd?: boolean;
}

/** Solution display: one value at a time, ▲▼ / = to step, AC back to the editor */
export class SolutionScreen implements Screen {
  i = 0;
  exact: boolean;
  constructor(private app: AppApi, private items: SolItem[]) {
    this.exact = exactOutput(app.settings);
  }
  onKey(p: Press) {
    const k = p.key, plain = !p.shift && !p.alpha;
    const app = this.app;
    if (app.sto) {
      app.sto = false;
      const name = !p.shift ? VAR_KEYS[k] : undefined;
      if (name) app.setVar(name, this.items[this.i].value);
      return;
    }
    if (k === 'AC') { app.pop(); return; }
    if (plain && k === 'STO') { app.sto = true; return; }
    if (plain && k === 'EQ') {
      if (this.i + 1 < this.items.length) this.i++;
      else app.pop();
      return;
    }
    if (plain && k === 'DOWN') { if (this.i + 1 < this.items.length) this.i++; return; }
    if (plain && k === 'UP') { if (this.i > 0) this.i--; return; }
    if (plain && k === 'SD') { if (toggles(this.items[this.i].value, app.settings)) this.exact = !this.exact; return; }
    if (p.shift && k === 'EQ') { this.exact = false; return; }
  }
  render(): View {
    const it = this.items[this.i];
    const s = this.app.settings;
    const val = rootHtml(it.value, s, this.exact, it.allowSurd !== false);
    const cap = it.caption ? `<span class="eq-cap">${it.caption}</span>` : '';
    return {
      html: `<div class="line in eq-lbl">${cap}${it.label}</div><div class="line out">${val}</div>`,
      cls: 'calc',
      ind: { up: this.i > 0, down: this.i < this.items.length - 1 },
    };
  }
}

export const sub = (s: string | number) => `<sub>${s}</sub>`;
export const vx = (n?: number) => `<i>x</i>${n !== undefined ? sub(n) : ''}=`;
