// Matriz (MAT) and Vector (VCT) modes.
//
// Structure (as on the fx-991SP X II):
//  - entering the mode shows the "Definir matriz/vector" list (MatA..MatD / VctA..VctD),
//    then the dimension dialogs, then the element editor;
//  - AC leaves the editor to the calculation screen (an expression calculator like Calcular);
//  - OPTN opens the mode menu (define / edit / variables / commands);
//  - matrix / vector results are shown on the MatAns / VctAns screen and stored in MatAns / VctAns.
import { AppApi, Screen, View, Press, VAR_KEYS } from '../core';
import { Editor, Row, Node, tok, clone } from '../editor/model';
import { renderRow } from '../editor/render';
import { info, registerToken } from '../editor/tokens';
import { evaluate, EvalCtx } from '../math/evaluator';
import { Value, Mat, Vec, CalcError, mat, vec, num, nAbs, asReal, synErr, dimErr, mathErr, argErr, identity, vMul, cross, vNorm, roundTiny } from '../math/value';
import { decParts } from '../math/format';
import { Settings, mathInput } from '../settings';
import { exprKey } from '../ui/exprinput';
import { MenuScreen } from '../ui/menu';
import { CalcMode } from './calc';

export type MVKind = 'mat' | 'vct';

// ---------------------------------------------------------------------------
// Mode specific command tokens.
// The shared token catalogue has Spanish-looking names ('Identidad(', 'Ángulo(', 'VectUnit(', 'RREF(')
// and the shared evaluator's Abs()/Ref() differ from the real unit (Abs(Mat) → error, Ref without
// partial pivoting). The real calculator shows the English command names (see the manual's screenshot
// "Angle(VctA, VctB)"), so this mode uses its own tokens, evaluated through EvalCtx.extFunc.
// ---------------------------------------------------------------------------
export const T = {
  abs: 'mv:Abs(', ide: 'mv:Identity(', ref: 'mv:Ref(', rref: 'mv:Rref(', angle: 'mv:Angle(', unitv: 'mv:UnitV(',
} as const;
registerToken(T.abs, 'func', 'Abs(');
registerToken(T.ide, 'func', 'Identity(');
registerToken(T.ref, 'func', 'Ref(');
registerToken(T.rref, 'func', 'Rref(');
registerToken(T.angle, 'func', 'Angle(');
registerToken(T.unitv, 'func', 'UnitV(');

/** Row echelon form with partial pivoting (as the calculator does: Ref of [[1,2,3],[4,5,6],[7,8,9]]
 *  is [[1,8/7,9/7],[0,1,2],[0,0,0]]). reduced → reduced row echelon form. */
export function echelon(m: Mat, reduced: boolean): Mat {
  const d = m.d.map(r => r.slice());
  const R = m.r, C = m.c;
  let r = 0;
  for (let c = 0; c < C && r < R; c++) {
    let p = r;
    for (let i = r + 1; i < R; i++) if (Math.abs(d[i][c]) > Math.abs(d[p][c])) p = i;
    if (Math.abs(d[p][c]) < 1e-12) { for (let i = r; i < R; i++) d[i][c] = 0; continue; }
    [d[p], d[r]] = [d[r], d[p]];
    const pv = d[r][c];
    d[r] = d[r].map(x => x / pv);
    d[r][c] = 1;
    for (let i = reduced ? 0 : r + 1; i < R; i++) {
      if (i === r) continue;
      const f = d[i][c];
      if (f === 0) continue;
      for (let j = 0; j < C; j++) d[i][j] -= f * d[r][j];
      d[i][c] = 0;
    }
    r++;
  }
  return mat(d.map(row => row.map(x => cleanNum(x))));
}
const cleanNum = (x: number) => {
  x = roundTiny(x);
  const rr = Math.round(x);
  return Math.abs(rr - x) < 1e-12 ? rr : x;
};

/** extFunc for the mode tokens */
export function mvFunc(ctx: EvalCtx) {
  return (f: string, a: Value[]): Value | undefined => {
    const one = () => { if (a.length !== 1) throw synErr(); return a[0]; };
    switch (f) {
      case T.abs: {
        const v = one();
        if (v.t === 'm') return mat(v.d.map(r => r.map(Math.abs)));
        if (v.t === 'v') return num(vNorm(v));
        return nAbs(v);
      }
      case T.ide: {
        const n = asReal(one());
        if (!Number.isInteger(n) || n < 1 || n > 4) throw argErr();
        return identity(n);
      }
      case T.ref: case T.rref: {
        const m = one();
        if (m.t !== 'm') throw dimErr();
        return echelon(m, f === T.rref);
      }
      case T.angle: {
        if (a.length !== 2) throw synErr();
        const [u, v] = a;
        if (u.t !== 'v' || v.t !== 'v' || u.d.length !== v.d.length) throw dimErr();
        const den = vNorm(u) * vNorm(v);
        if (!den) throw mathErr();
        const c = Math.max(-1, Math.min(1, u.d.reduce((s, x, i) => s + x * v.d[i], 0) / den));
        const rad = Math.acos(c);
        return num(cleanNum(ctx.angle === 'D' ? rad * 180 / Math.PI : ctx.angle === 'G' ? rad * 200 / Math.PI : rad));
      }
      case T.unitv: {
        const v = one();
        if (v.t !== 'v') throw dimErr();
        const l = vNorm(v);
        if (!l) throw mathErr();
        return vec(v.d.map(x => cleanNum(x / l)));
      }
    }
    return undefined;
  };
}

// ---------------------------------------------------------------------------
// Vector × vector = cross product (manual: "VctA × VctB (producto cruzado vectorial)").
// The shared vMul() rejects v×v with ERROR Dimensión, so when that happens in Vector mode the
// expression is re-evaluated with every multiplicative chain containing '×' pre-computed with
// cross-product semantics and replaced by a placeholder variable.
// ---------------------------------------------------------------------------
const PH = (i: number) => `mv:ph${i}`;
const phRegistered = new Set<number>();
function placeholder(i: number): Node {
  if (!phRegistered.has(i)) { registerToken(PH(i), 'var', '□'); phRegistered.add(i); }
  return tok(PH(i));
}
const BOUND = new Set(['integ', 'diff', 'sum', 'prod']);
const cls = (n: Node) => (n.t === 'tok' ? info(n.v).cls : 'tpl');
const isOpen = (n: Node) => n.t === 'tok' && (cls(n) === 'open' || cls(n) === 'func');
const isClose = (n: Node) => n.t === 'tok' && cls(n) === 'close';
const TERM_SEP = new Set(['+', '-', ',', ':', 'and', 'or', 'xor', 'xnor']);
const isTermSep = (n: Node) => n.t === 'tok' && (TERM_SEP.has(n.v) || cls(n) === 'rel');

function containsTimes(row: Row): boolean {
  return row.some(n => (n.t === 'tok' ? n.v === '×' : n.rows.some(containsTimes)));
}

export function crossRewrite(row: Row, ev: (r: Row) => Value, vals: Value[]): Row {
  const out: Row = [];
  let i = 0;
  while (i < row.length) {
    const n = row[i++];
    if (n.t === 'tpl') {
      out.push(BOUND.has(n.k) ? n : { ...n, rows: n.rows.map(r => crossRewrite(r, ev, vals)) });
      continue;
    }
    if (isOpen(n)) {
      const start = i;
      let depth = 0;
      while (i < row.length) {
        const m = row[i];
        if (isOpen(m)) depth++;
        else if (isClose(m)) { if (depth === 0) break; depth--; }
        i++;
      }
      out.push(n, ...crossRewrite(row.slice(start, i), ev, vals));
      if (i < row.length) out.push(row[i++]);
      continue;
    }
    out.push(n);
  }
  // split the (group-reduced) row into depth-0 terms and reduce each term's × chain
  const res: Row = [];
  let cur: Row = [];
  let depth = 0;
  const flush = () => { res.push(...reduceTerm(cur, ev, vals)); cur = []; };
  for (const n of out) {
    if (depth === 0 && (isTermSep(n) || isClose(n))) { flush(); res.push(n); continue; }
    if (isOpen(n)) depth++;
    else if (isClose(n)) depth--;
    cur.push(n);
  }
  flush();
  return res;
}

function reduceTerm(term: Row, ev: (r: Row) => Value, vals: Value[]): Row {
  const factors: Row[] = [[]];
  const ops: string[] = [];
  let depth = 0;
  for (const n of term) {
    if (depth === 0 && n.t === 'tok' && (n.v === '×' || n.v === '÷')) { ops.push(n.v); factors.push([]); continue; }
    if (isOpen(n)) depth++;
    else if (isClose(n)) depth--;
    factors[factors.length - 1].push(n);
  }
  if (!ops.includes('×')) return term;
  let acc = ev(factors[0]);
  for (let k = 0; k < ops.length; k++) {
    const b = ev(factors[k + 1]);
    if (ops[k] === '×') acc = acc.t === 'v' && b.t === 'v' ? cross(acc, b) : vMul(acc, b);
    else {
      if (b.t !== 'n') throw dimErr();
      const s = asReal(b);
      if (s === 0) throw mathErr();
      acc = vMul(acc, num(1 / s));
    }
  }
  vals.push(acc);
  return [placeholder(vals.length - 1)];
}

/** Evaluate an expression of the Matrix / Vector modes */
export function evalMV(row: Row, ctx: EvalCtx, kind: MVKind): Value {
  try {
    return evaluate(row, ctx);
  } catch (e) {
    if (kind !== 'vct' || !(e instanceof CalcError) || e.kind !== 'ERROR Dimensión' || !containsTimes(row)) throw e;
    const vals: Value[] = [];
    const c2: EvalCtx = {
      ...ctx,
      extVar: n => {
        const m = /^mv:ph(\d+)$/.exec(n);
        return m ? vals[+m[1]] : ctx.extVar?.(n);
      },
    };
    try {
      return evaluate(crossRewrite(row, r => evaluate(r, c2), vals), c2);
    } catch {
      throw e;
    }
  }
}

// ---------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------
const LETTERS = ['A', 'B', 'C', 'D'];
const DIGIT: Record<string, number> = { D0: 0, D1: 1, D2: 2, D3: 3, D4: 4, D5: 5, D6: 6, D7: 7, D8: 8, D9: 9 };
const prefix = (kind: MVKind) => (kind === 'mat' ? 'Mat' : 'Vct');
export const ansName = (kind: MVKind) => prefix(kind) + 'Ans';

function getMV(app: AppApi, name: string): Mat | Vec | null {
  try {
    const v = app.getVar(name);
    return v.t === 'n' ? null : v;
  } catch { return null; }
}
/** rows × cols of a matrix or vector (vectors are shown as a column) */
const dims = (v: Mat | Vec) => (v.t === 'm' ? { r: v.r, c: v.c } : { r: v.d.length, c: 1 });
const cellAt = (v: Mat | Vec, r: number, c: number) => (v.t === 'm' ? v.d[r][c] : v.d[r]);
function withCell(v: Mat | Vec, r: number, c: number, x: number): Mat | Vec {
  if (v.t === 'm') return mat(v.d.map((row, i) => row.map((y, j) => (i === r && j === c ? x : y))));
  return vec(v.d.map((y, i) => (i === r ? x : y)));
}
const cloneMV = (v: Mat | Vec): Mat | Vec => (v.t === 'm' ? mat(v.d.map(r => r.slice())) : vec(v.d.slice()));
const dimLabel = (v: Mat | Vec | null) => (!v ? '' : v.t === 'm' ? `${v.r}×${v.c}` : `${v.d.length}`);

/** Text of a matrix cell: the value is cut (not rounded) to 6 characters, like the LCD shows
 *  "1.1428" for 8/7. */
export function cellText(x: number, s: Settings, width = 6): string {
  const p = decParts(x, s.numFmt);
  let m = p.mant;
  const neg = m.startsWith('-');
  if (neg) m = m.slice(1);
  const e = p.exp === null || (p.exp === 0 && s.numFmt.k !== 'Sci') ? '' : 'E' + (p.exp < 0 ? '−' + -p.exp : p.exp);
  const room = Math.max(1, width - e.length - (neg ? 1 : 0));
  // integer part does not fit: switch to mantissa + exponent so the magnitude stays right
  if (!e && m.split('.')[0].length > room && p.exp === null) {
    const [mm, ee] = Math.abs(x).toExponential(9).split('e');
    const ex = 'E' + (+ee < 0 ? '−' + -ee : +ee);
    let mt = mm.replace(/\.?0+$/, '');
    const r2 = Math.max(1, width - ex.length - (neg ? 1 : 0));
    if (mt.length > r2) { mt = mt.slice(0, r2); if (mt.endsWith('.')) mt = mt.slice(0, -1); }
    return (neg ? '−' : '') + mt.replace('.', s.decimal) + ex;
  }
  if (m.length > room) {
    m = m.slice(0, room);
    if (m.endsWith('.')) m = m.slice(0, -1);
  }
  if (/^0\.?0*$/.test(m) && !e) return '0';
  return (neg ? '−' : '') + m.replace('.', s.decimal) + e;
}

/** visible matrix rows below the title line */
const VIS_ROWS = 3;

/** Grid (with brackets) of a matrix / vector with a highlighted cell. */
export function gridHtml(v: Mat | Vec, s: Settings, cur: { r: number; c: number } | null, top: number): string {
  const { r: R, c: C } = dims(v);
  const last = Math.min(R, top + VIS_ROWS);
  let rows = '';
  for (let r = top; r < last; r++) {
    let cells = '';
    for (let c = 0; c < C; c++) {
      const sel = cur && cur.r === r && cur.c === c ? ' sel' : '';
      cells += `<span class="mv-c${sel}" data-act="cell:${r}:${c}">${cellText(cellAt(v, r, c), s)}</span>`;
    }
    rows += `<div class="mv-r">${cells}</div>`;
  }
  const open = (top > 0 ? ' open-t' : '') + (last < R ? ' open-b' : '');
  return `<div class="mv-m${open}" style="--cols:${C}"><span class="mv-br l"></span>${rows}<span class="mv-br r"></span></div>`;
}

// ---------------------------------------------------------------------------
// Numbered menu whose items can sit two per line (like the OPTN menu of these modes)
// ---------------------------------------------------------------------------
export interface KItem { n: number; label: string; value?: string; act: () => void }

export class KMenu implements Screen {
  page = 0;
  sel = 0;
  constructor(
    private app: AppApi,
    public pages: KItem[][][],
    private o: { title?: string; close?: () => void; onBack?: () => void } = {},
  ) {}
  items(page = this.page) { return this.pages[page].flat(); }
  close() { if (this.o.close) this.o.close(); else this.app.pop(); }
  choose(it: KItem | undefined) {
    if (!it) return;
    this.close();
    it.act();
  }
  onKey(p: Press) {
    const k = p.key;
    if (k === 'AC' || (k === 'OPTN' && !p.shift && !p.alpha)) { this.close(); return; }
    if (p.shift || p.alpha) return;
    const n = this.pages.length;
    if (k === 'UP' || k === 'DOWN') { this.page = (this.page + (k === 'UP' ? -1 : 1) + n) % n; this.sel = 0; return; }
    const its = this.items();
    if (k === 'LEFT') { if (this.sel > 0) this.sel--; else if (this.o.onBack) { this.close(); this.o.onBack(); } return; }
    if (k === 'RIGHT') { if (this.sel < its.length - 1) this.sel++; return; }
    if (k === 'EQ') { this.choose(its[this.sel]); return; }
    const d = DIGIT[k];
    if (d !== undefined) this.choose(its.find(it => it.n === d));
  }
  onTap(act: string) {
    if (act.startsWith('mi:')) this.choose(this.items().find(it => it.n === +act.slice(3)));
    else if (act === 'up') this.onKey({ key: 'UP', shift: false, alpha: false });
    else if (act === 'down') this.onKey({ key: 'DOWN', shift: false, alpha: false });
  }
  render(): View {
    const selIt = this.items()[this.sel];
    let h = this.o.title ? `<div class="mtitle">${this.o.title}</div>` : '';
    h += '<div class="mlist mv-menu">' + this.pages[this.page].map(line =>
      `<div class="mv-line">${line.map(it =>
        `<div class="mi${it === selIt ? ' sel' : ''}" data-act="mi:${it.n}"><span class="mn">${it.n}</span>:<span class="ml">${it.label}</span>${it.value ? `<span class="mv">${it.value}</span>` : ''}</div>`).join('')}</div>`).join('') + '</div>';
    const np = this.pages.length;
    if (np > 1) h += `<div class="scrollbar"><div class="thumb" style="top:${(this.page / np) * 100}%;height:${100 / np}%"></div></div>`;
    return { html: h, cls: 'menu', ind: { up: np > 1, down: np > 1 } };
  }
}

// ---------------------------------------------------------------------------
// Calculation screen
// ---------------------------------------------------------------------------
export class MatVecMode extends CalcMode {
  /** the "Definir matriz" list shown when the mode is entered (lives inside the base screen) */
  overlay: Screen | null;

  constructor(app: AppApi, public kind: MVKind) {
    super(app, 'calc');
    this.overlay = this.varList('define', () => { this.overlay = null; });
  }

  get P() { return prefix(this.kind); }
  ctx(extra: Partial<EvalCtx> = {}): EvalCtx {
    const c = super.ctx(extra);
    const own = mvFunc(c);
    const ext = extra.extFunc;
    c.extFunc = (f, a) => own(f, a) ?? ext?.(f, a);
    return c;
  }

  onKey(p: Press) {
    if (this.overlay) { this.overlay.onKey(p); return; }
    const k = p.key, plain = !p.shift && !p.alpha;
    if (this.app.sto) { super.onKey(p); return; }
    if (plain && k === 'OPTN') { this.openOptn(); return; }
    // Abs is a function with parenthesis in these modes ("Abs(VctC)")
    if (p.shift && k === 'LP') { this.insert(T.abs); return; }
    // CALC / SOLVE are not available in Matrix / Vector modes
    if (!p.alpha && k === 'CALC') return;
    super.onKey(p);
  }
  onTap(act: string) { this.overlay?.onTap?.(act); }
  render(): View {
    if (this.overlay) return this.overlay.render();
    return super.render();
  }

  // ---------- evaluation ----------
  runStmt(decimal: boolean) {
    const st = this.stmts[this.stmtIdx];
    let value: Value;
    try {
      if (!st.length || st.some(n => n.t === 'tok' && n.v === '=')) throw synErr();
      value = evalMV(st, this.ctx(), this.kind);
    } catch (e) { this.handleErr(e); return; }
    this.res = { value };
    this.phase = 'result';
    this.engOff = null; this.showFact = false; this.mixed = null; this.showDms = false;
    const s = this.app.settings;
    this.exact = !decimal && (s.io === 'MM' || s.io === 'LL');
    if (this.stmtIdx === 0) {
      this.history.unshift({ row: clone(this.row), res: this.res });
      if (this.history.length > 30) this.history.pop();
    }
    this.histPos = 0;
    if (value.t === 'n') { this.app.setAns(value); return; }
    const name = value.t === 'm' ? 'MatAns' : 'VctAns';
    this.app.setVar(name, value);
    this.app.push(new AnsScreen(this.app, this, name));
  }

  store(name: string) {
    // only scalars can go to the variables A..F, M, x, y
    try {
      const v = this.phase === 'edit' && !this.ed.isEmpty() ? evalMV(this.ed.root, this.ctx(), this.kind) : this.res?.value ?? this.app.ans;
      if (v.t !== 'n') { this.app.error('ERROR Sintaxis', () => {}, () => this.clearAll()); return; }
    } catch (e) { this.handleErr(e); return; }
    super.store(name);
  }

  resultHtml(): string {
    const v = this.res?.value;
    if (v && v.t !== 'n') return v.t === 'm' ? 'MatAns' : 'VctAns';
    return super.resultHtml();
  }

  // ---------- menus ----------
  /** list of MatA..MatD (VctA..VctD) for "Definir" / "Editar" */
  varList(what: 'define' | 'edit', close?: () => void): KMenu {
    const app = this.app, P = this.P;
    const title = (what === 'define' ? 'Definir ' : 'Editar ') + (this.kind === 'mat' ? 'matriz' : 'vector');
    const items = LETTERS.map((L, i): KItem[] => [{
      n: i + 1, label: P + L, value: dimLabel(getMV(app, P + L)),
      act: () => (what === 'edit' && getMV(app, P + L) ? this.openEditor(P + L) : this.defineDims(P + L)),
    }]);
    return new KMenu(app, [items], { title, close });
  }

  /** dimension dialogs, then the editor with a zero matrix / vector */
  defineDims(name: string) {
    const app = this.app;
    const done = (v: Mat | Vec) => { app.setVar(name, v); this.openEditor(name); };
    if (this.kind === 'vct') {
      app.push(new KMenu(app, [[[2, 3].map(n => ({ n, label: `${n} dimensiones`, act: () => done(vec(Array(n).fill(0))) }))]], { title: `${name}: Dimensión` }));
      return;
    }
    const opts = (unit: [string, string], act: (n: number) => void): KItem[][][] =>
      [[[1, 2], [3, 4]].map(line => line.map(n => ({ n, label: `${n} ${n === 1 ? unit[0] : unit[1]}`, act: () => act(n) })))];
    app.push(new KMenu(app, opts(['fila', 'filas'], r => {
      app.push(new KMenu(app, opts(['columna', 'columnas'], c => {
        done(mat(Array.from({ length: r }, () => Array(c).fill(0))));
      }), { title: `${name}: Columnas` }));
    }), { title: `${name}: Filas` }));
  }

  openEditor(name: string) { this.app.push(new CellEditor(this.app, this, name)); }

  openOptn() {
    const app = this.app, P = this.P;
    const ins = (v: string) => () => this.insert(v);
    const it = (n: number, label: string, act: () => void): KItem => ({ n, label, act });
    const hyp = () => app.push(new MenuScreen(app, [
      { label: 'senh', action: ins('sinh(') }, { label: 'cosh', action: ins('cosh(') }, { label: 'tanh', action: ins('tanh(') },
      { label: 'senh⁻¹', action: ins('asinh(') }, { label: 'cosh⁻¹', action: ins('acosh(') }, { label: 'tanh⁻¹', action: ins('atanh(') },
    ], { cols: 2, perPage: 6 }));
    const ang = () => app.push(new MenuScreen(app, [
      { label: '°', action: ins('°') }, { label: 'ʳ', action: ins('ʳ') }, { label: 'ᵍ', action: ins('ᵍ') },
    ], { title: 'Unidad angular' }));
    const noun = this.kind === 'mat' ? 'matriz' : 'vector';
    const page1: KItem[][] = [
      [it(1, `Definir ${noun}`, () => app.push(this.varList('define')))],
      [it(2, `Editar ${noun}`, () => app.push(this.varList('edit')))],
      [it(3, P + 'A', ins(P + 'A')), it(4, P + 'B', ins(P + 'B'))],
      [it(5, P + 'C', ins(P + 'C')), it(6, P + 'D', ins(P + 'D'))],
    ];
    const pages: KItem[][][] = this.kind === 'mat'
      ? [page1,
        [[it(1, 'MatAns', ins('MatAns'))], [it(2, 'Determinante', ins('det('))], [it(3, 'Transpuesta', ins('Trn('))], [it(4, 'Identidad', ins(T.ide))]],
        [[it(1, 'Form escalonada', ins(T.ref))], [it(2, 'F esc reducida', ins(T.rref))], [it(3, 'F. Hiperbólicas', hyp)], [it(4, 'Unidad angular', ang)]]]
      : [page1,
        [[it(1, 'VctAns', ins('VctAns'))], [it(2, 'Prod escalar', ins('•'))], [it(3, 'Ángulo', ins(T.angle))], [it(4, 'Vector unitario', ins(T.unitv))]],
        [[it(1, 'F. Hiperbólicas', hyp)], [it(2, 'Unidad angular', ang)]]];
    app.push(new KMenu(app, pages));
  }
}

// ---------------------------------------------------------------------------
// Element editor (MatA= / VctA=)
// ---------------------------------------------------------------------------
export class CellEditor implements Screen {
  r = 0;
  c = 0;
  top = 0;
  input: Editor | null = null;
  constructor(private app: AppApi, private mode: MatVecMode, public name: string) {}

  get value(): Mat | Vec | null { return getMV(this.app, this.name); }

  onKey(p: Press) {
    const app = this.app, k = p.key, plain = !p.shift && !p.alpha;
    const v = this.value;
    if (!v) { app.pop(); return; }
    if (app.sto) {
      app.sto = false;
      const L = plain ? VAR_KEYS[k] : undefined;
      if (L && LETTERS.includes(L)) copyTo(app, this.mode, v, this.mode.P + L);
      return;
    }
    if (k === 'AC') { if (this.input) this.input = null; else app.pop(); return; }
    if (plain && k === 'OPTN') { app.pop(); this.mode.openOptn(); return; }
    if (plain && k === 'STO' && !this.input) { app.sto = true; return; }
    if (plain && k === 'EQ') { if (this.input) this.commit(v); return; }
    if (!this.input && plain && ['UP', 'DOWN', 'LEFT', 'RIGHT'].includes(k)) { this.move(k, v); return; }
    if (!this.input && plain && k === 'DEL') return;
    if (!p.alpha && k === 'CALC') return;
    const ed = this.input ?? new Editor();
    if (p.shift && k === 'LP') { ed.insertTok(T.abs); this.input = ed; return; }
    if (exprKey(ed, p, {}) && !ed.isEmpty()) this.input = ed;
  }

  move(k: string, v: Mat | Vec) {
    const { r: R, c: C } = dims(v);
    if (k === 'UP' && this.r > 0) this.r--;
    if (k === 'DOWN' && this.r < R - 1) this.r++;
    if (k === 'LEFT' && this.c > 0) this.c--;
    if (k === 'RIGHT' && this.c < C - 1) this.c++;
    this.scroll(R);
  }
  scroll(R: number) {
    if (this.r < this.top) this.top = this.r;
    if (this.r >= this.top + VIS_ROWS) this.top = this.r - VIS_ROWS + 1;
    this.top = Math.max(0, Math.min(this.top, Math.max(0, R - VIS_ROWS)));
  }

  commit(v: Mat | Vec) {
    const ed = this.input!;
    if (ed.isEmpty()) { this.input = null; return; }
    let x: number;
    try {
      x = asReal(evalMV(ed.root, this.mode.ctx(), this.mode.kind));
    } catch (e) {
      const kind = e instanceof CalcError ? e.kind : 'ERROR Sintaxis';
      this.app.error(kind, () => {}, () => { this.input = null; });
      return;
    }
    this.app.setVar(this.name, withCell(v, this.r, this.c, x));
    this.input = null;
    // advance to the next element (row by row), staying on the last one
    const { r: R, c: C } = dims(v);
    if (this.c < C - 1) this.c++;
    else if (this.r < R - 1) { this.r++; this.c = 0; }
    this.scroll(R);
  }

  onTap(act: string) {
    const m = /^cell:(\d+):(\d+)$/.exec(act);
    if (m && !this.input) { this.r = +m[1]; this.c = +m[2]; this.scroll(dims(this.value!).r); }
  }

  render(): View {
    const v = this.value;
    if (!v) return { html: '', cls: 'mv' };
    const s = this.app.settings;
    let h = `<div class="mv-title">${this.name}=</div>` + gridHtml(v, s, { r: this.r, c: this.c }, this.top);
    if (this.input) h += `<div class="mv-in">${renderRow(this.input.root, { linear: !mathInput(s), cursor: this.input.cursorRef() })}</div>`;
    const R = dims(v).r;
    return { html: h, cls: 'mv', ind: { up: this.top > 0, down: this.top + VIS_ROWS < R } };
  }
}

/** STO → A/B/C/D in the editor or on the Ans screen: copy and show the destination's editor */
function copyTo(app: AppApi, mode: MatVecMode, v: Mat | Vec, target: string) {
  app.setVar(target, cloneMV(v));
  app.pop();
  mode.openEditor(target);
}

// ---------------------------------------------------------------------------
// MatAns / VctAns screen
// ---------------------------------------------------------------------------
export class AnsScreen implements Screen {
  r = 0;
  c = 0;
  top = 0;
  constructor(private app: AppApi, private mode: MatVecMode, public name: string) {}

  get value(): Mat | Vec | null { return getMV(this.app, this.name); }

  onKey(p: Press) {
    const app = this.app, k = p.key, plain = !p.shift && !p.alpha;
    const v = this.value;
    if (!v) { app.pop(); return; }
    if (app.sto) {
      app.sto = false;
      const L = plain ? VAR_KEYS[k] : undefined;
      if (L && LETTERS.includes(L)) copyTo(app, this.mode, v, this.mode.P + L);
      return;
    }
    if (k === 'AC') { app.pop(); this.mode.clearAll(); return; }
    if (plain && k === 'STO') { app.sto = true; return; }
    if (plain && ['UP', 'DOWN', 'LEFT', 'RIGHT'].includes(k)) {
      const { r: R, c: C } = dims(v);
      if (k === 'UP' && this.r > 0) this.r--;
      if (k === 'DOWN' && this.r < R - 1) this.r++;
      if (k === 'LEFT' && this.c > 0) this.c--;
      if (k === 'RIGHT' && this.c < C - 1) this.c++;
      if (this.r < this.top) this.top = this.r;
      if (this.r >= this.top + VIS_ROWS) this.top = this.r - VIS_ROWS + 1;
      return;
    }
    // keys that continue the calculation with MatAns / VctAns
    const cont = plain
      ? ['ADD', 'SUB', 'MUL', 'DIV', ...(this.mode.kind === 'mat' ? ['INV', 'SQ'] : [])].includes(k)
      : p.shift && k === 'SQ' && this.mode.kind === 'mat';
    if (cont) {
      app.pop();
      const m = this.mode;
      m.ed.clear();
      m.phase = 'edit';
      m.res = null;
      m.ed.insertTok(this.name);
      exprKey(m.ed, p, {});
    }
  }
  onTap(act: string) {
    const m = /^cell:(\d+):(\d+)$/.exec(act);
    if (m) { this.r = +m[1]; this.c = +m[2]; }
  }
  render(): View {
    const v = this.value;
    if (!v) return { html: '', cls: 'mv' };
    const R = dims(v).r;
    return {
      html: `<div class="mv-title">${this.name}=</div>` + gridHtml(v, this.app.settings, { r: this.r, c: this.c }, this.top),
      cls: 'mv',
      ind: { up: this.top > 0, down: this.top + VIS_ROWS < R },
    };
  }
}

export const matrixMode = (app: AppApi): Screen => new MatVecMode(app, 'mat');
export const vectorMode = (app: AppApi): Screen => new MatVecMode(app, 'vct');
