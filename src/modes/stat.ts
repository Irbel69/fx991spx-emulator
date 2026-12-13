// Estadística (STAT) mode: type selection, statistics editor, statistic
// calculation screen with statistic variables, result lists.
import { AppApi, Screen, View, Press } from '../core';
import { Row, tok, Node } from '../editor/model';
import { registerToken, info } from '../editor/tokens';
import { EvalCtx } from '../math/evaluator';
import { Value, CalcError, num, asReal, synErr } from '../math/value';
import { MenuScreen, MenuItem } from '../ui/menu';
import { CalcMode } from './calc';
import { TableEditor, TableHost, GridMenu, GridItem, ResultList, ListLine } from './statui';
import {
  StatType, RegType, StatData, sums, mean, popVar, sampVar, minMax, quartiles, regression, RegResult,
  estX, estY, distP, distQ, distR, cleanStat,
} from '../math/stats';

// ---------------------------------------------------------------------------
// tokens
// ---------------------------------------------------------------------------

/** statistic variables: token code → display */
export const STAT_VARS: Record<string, string> = {
  'st:Σx': 'Σx', 'st:Σx²': 'Σx²', 'st:Σy': 'Σy', 'st:Σy²': 'Σy²', 'st:Σxy': 'Σxy', 'st:Σx³': 'Σx³', 'st:Σx²y': 'Σx²y', 'st:Σx⁴': 'Σx⁴',
  'st:n': 'n', 'st:x̄': 'x̄', 'st:σ²x': 'σ²x', 'st:σx': 'σx', 'st:s²x': 's²x', 'st:sx': 'sx',
  'st:ȳ': 'ȳ', 'st:σ²y': 'σ²y', 'st:σy': 'σy', 'st:s²y': 's²y', 'st:sy': 'sy',
  'st:minX': 'min(x)', 'st:maxX': 'max(x)', 'st:minY': 'min(y)', 'st:maxY': 'max(y)',
  'st:Q1': 'Q₁', 'st:Med': 'Med', 'st:Q3': 'Q₃',
  'st:a': 'a', 'st:b': 'b', 'st:c': 'c', 'st:r': 'r',
};
/** postfix commands (take the argument immediately before them) → internal function */
export const STAT_POSTFIX: Record<string, string> = {
  'st:x̂': 'x̂', 'st:x̂1': 'x̂₁', 'st:x̂2': 'x̂₂', 'st:ŷ': 'ŷ', 'st:▶t': '▶t',
};
export const STAT_FUNCS: Record<string, string> = { 'st:P(': 'P(', 'st:Q(': 'Q(', 'st:R(': 'R(' };

for (const [k, d] of Object.entries(STAT_VARS)) registerToken(k, 'var', d);
for (const [k, d] of Object.entries(STAT_POSTFIX)) { registerToken(k, 'postfix', d); registerToken(k + '(', 'func', d + '('); }
for (const [k, d] of Object.entries(STAT_FUNCS)) registerToken(k, 'func', d);

// ---------------------------------------------------------------------------
// postfix rewriting:  <operand> x̂   →   st:x̂( <operand> )
// (the shared evaluator only calls extFunc for prefix functions)
// ---------------------------------------------------------------------------

function cls(n: Node): string {
  if (n.t === 'tpl') return n.k === 'pow' || n.k === 'sci' || n.k === 'rec' ? 'postfix' : 'tpl';
  try { return info(n.v).cls; } catch { return '?'; }
}

/** start index of the operand that ends right before `end` (or -1) */
function operandStart(row: Row, end: number): number {
  let k = end - 1;
  // trailing postfix operators belong to the operand (5²x̂, 2×10³ŷ)
  while (k >= 0 && cls(row[k]) === 'postfix' && !(row[k].t === 'tok' && (row[k] as any).v in STAT_POSTFIX)) k--;
  if (k < 0) return -1;
  const n = row[k];
  const c = cls(n);
  if (n.t === 'tpl') return k;
  if (c === 'close') {
    let depth = 0;
    for (let j = k; j >= 0; j--) {
      const cj = cls(row[j]);
      if (cj === 'close') depth++;
      else if (cj === 'open' || cj === 'func') { depth--; if (depth === 0) return j; }
    }
    return 0; // unmatched: whole start (calculator closes parentheses implicitly)
  }
  if (c === 'digit' || (n.v === 'dms')) {
    let j = k;
    while (j > 0) {
      const p = row[j - 1];
      if (p.t === 'tok' && (cls(p) === 'digit' || p.v === 'dms')) j--;
      else break;
    }
    return j;
  }
  if (c === 'var') return k;
  return -1;
}

export function rewritePostfix(row: Row): Row {
  const out: Row = [];
  for (const n of row) {
    if (n.t === 'tpl') { out.push({ t: 'tpl', k: n.k, rows: n.rows.map(rewritePostfix) }); continue; }
    if (n.v in STAT_POSTFIX) {
      const s = operandStart(out, out.length);
      if (s < 0) { out.push(n); continue; } // left as is → syntax error
      const operand = out.splice(s);
      out.push(tok(n.v + '('), ...operand, tok(')'));
      continue;
    }
    out.push(n);
  }
  return out;
}
function hasPostfix(row: Row): boolean {
  return row.some(n => (n.t === 'tok' ? n.v in STAT_POSTFIX : n.rows.some(hasPostfix)));
}

// ---------------------------------------------------------------------------
// statistic computations on the editor data
// ---------------------------------------------------------------------------

export interface StatRow { x: number; y: number; f: number }

export const TYPE_LABELS: [StatType, string][] = [
  ['1var', '1-Variable'], ['lin', 'y=a+bx'], ['quad', 'y=a+bx+cx²'], ['log', 'y=a+b·ln(x)'],
  ['exp', 'y=a·e^(bx)'], ['abx', 'y=a·b^x'], ['pow', 'y=a·x^b'], ['inv', 'y=a+b/x'],
];
const TYPE_HEAD: Record<StatType, string> = {
  '1var': '', lin: 'y=a+b<i>x</i>', quad: 'y=a+b<i>x</i>+c<i>x</i>²', log: 'y=a+b·ln(<i>x</i>)',
  exp: 'y=a·<i>e</i>^(b<i>x</i>)', abx: 'y=a·b^<i>x</i>', pow: 'y=a·<i>x</i>^b', inv: 'y=a+b/<i>x</i>',
};

/** Statistics engine over editor rows (also used by tests) */
export class StatCalc {
  private cache = new Map<string, number>();
  private reg: RegResult | null = null;
  constructor(public type: StatType, public rows: StatRow[], public freq: boolean) {}
  get two() { return this.type !== '1var'; }
  data(): StatData {
    return {
      x: this.rows.map(r => r.x),
      y: this.two ? this.rows.map(r => r.y) : undefined,
      f: this.freq ? this.rows.map(r => r.f) : undefined,
    };
  }
  private memo(k: string, fn: () => number) {
    let v = this.cache.get(k);
    if (v === undefined) { v = fn(); this.cache.set(k, v); }
    return v;
  }
  /** available statistic variable? */
  allowed(code: string): boolean {
    const one = ['st:Σx', 'st:Σx²', 'st:n', 'st:x̄', 'st:σ²x', 'st:σx', 'st:s²x', 'st:sx', 'st:minX', 'st:maxX', 'st:Q1', 'st:Med', 'st:Q3', 'st:▶t', 'st:P(', 'st:Q(', 'st:R('];
    if (!this.two) return one.includes(code);
    if (['st:Q1', 'st:Med', 'st:Q3', 'st:▶t', 'st:P(', 'st:Q(', 'st:R('].includes(code)) return false;
    if (code === 'st:c' || code === 'st:x̂1' || code === 'st:x̂2') return this.type === 'quad';
    if (code === 'st:r' || code === 'st:x̂') return this.type !== 'quad';
    return true;
  }
  regr(): RegResult {
    if (!this.reg) this.reg = regression(this.type as RegType, this.data());
    return this.reg;
  }
  get(code: string): number {
    if (!this.allowed(code)) throw synErr();
    return this.memo(code, () => this.compute(code));
  }
  private compute(code: string): number {
    const d = this.data();
    const nonEmpty = () => { if (!this.rows.length) throw new CalcError('ERROR Cálculo'); };
    const S = () => sums(d);
    const ys = d.y ?? [];
    switch (code) {
      case 'st:Σx': return cleanStat(S().sx);
      case 'st:Σx²': return cleanStat(S().sx2);
      case 'st:Σy': return cleanStat(S().sy);
      case 'st:Σy²': return cleanStat(S().sy2);
      case 'st:Σxy': return cleanStat(S().sxy);
      case 'st:Σx³': return cleanStat(S().sx3);
      case 'st:Σx²y': return cleanStat(S().sx2y);
      case 'st:Σx⁴': return cleanStat(S().sx4);
      case 'st:n': return cleanStat(S().n);
      case 'st:x̄': return mean(d.x, d);
      case 'st:σ²x': return popVar(d.x, d);
      case 'st:σx': return cleanStat(Math.sqrt(popVar(d.x, d)));
      case 'st:s²x': return sampVar(d.x, d);
      case 'st:sx': return cleanStat(Math.sqrt(sampVar(d.x, d)));
      case 'st:ȳ': return mean(ys, d);
      case 'st:σ²y': return popVar(ys, d);
      case 'st:σy': return cleanStat(Math.sqrt(popVar(ys, d)));
      case 'st:s²y': return sampVar(ys, d);
      case 'st:sy': return cleanStat(Math.sqrt(sampVar(ys, d)));
      case 'st:minX': nonEmpty(); return minMax(d.x, d)[0];
      case 'st:maxX': nonEmpty(); return minMax(d.x, d)[1];
      case 'st:minY': nonEmpty(); return minMax(ys, d)[0];
      case 'st:maxY': nonEmpty(); return minMax(ys, d)[1];
      case 'st:Q1': return quartiles(d).q1;
      case 'st:Med': return quartiles(d).med;
      case 'st:Q3': return quartiles(d).q3;
      case 'st:a': return this.regr().a;
      case 'st:b': return this.regr().b;
      case 'st:c': return this.regr().c!;
      case 'st:r': { const r = this.regr().r; if (r === undefined) throw synErr(); return r; }
    }
    throw synErr();
  }
  /** functions: estimators (rewritten postfix), P( Q( R( and ▶t */
  func(code: string, arg: number): number {
    const base = code.endsWith('(') && code.slice(0, -1) in STAT_POSTFIX ? code.slice(0, -1) : code;
    if (!this.allowed(base)) throw synErr();
    switch (base) {
      case 'st:ŷ': return estY(this.type as RegType, this.regr(), arg);
      case 'st:x̂': return estX(this.type as RegType, this.regr(), arg, 1);
      case 'st:x̂1': return estX(this.type as RegType, this.regr(), arg, 1);
      case 'st:x̂2': return estX(this.type as RegType, this.regr(), arg, 2);
      case 'st:▶t': {
        const sd = this.get('st:σx');
        if (sd === 0) throw new CalcError('ERROR Cálculo');
        return cleanStat((arg - this.get('st:x̄')) / sd);
      }
      case 'st:P(': return distP(arg);
      case 'st:Q(': return distQ(arg);
      case 'st:R(': return distR(arg);
    }
    throw synErr();
  }
  /** Cálc 1-variable / Cál 2-variables list */
  varList(): ListLine[] {
    const L = (label: string, code: string): ListLine => {
      try { return { label, value: this.get(code) }; } catch { return { label, err: true }; }
    };
    const x = '<i>x</i>', y = '<i>y</i>';
    const lx = [
      L(`<i>x̄</i>`, 'st:x̄'), L(`Σ${x}`, 'st:Σx'), L(`Σ${x}²`, 'st:Σx²'),
      L(`σ²<sub>${x}</sub>`, 'st:σ²x'), L(`σ<sub>${x}</sub>`, 'st:σx'), L(`s²<sub>${x}</sub>`, 'st:s²x'), L(`s<sub>${x}</sub>`, 'st:sx'),
      L('n', 'st:n'),
    ];
    if (!this.two) return [...lx, L(`min(${x})`, 'st:minX'), L('Q₁', 'st:Q1'), L('Med', 'st:Med'), L('Q₃', 'st:Q3'), L(`max(${x})`, 'st:maxX')];
    return [
      ...lx,
      L(`<i>ȳ</i>`, 'st:ȳ'), L(`Σ${y}`, 'st:Σy'), L(`Σ${y}²`, 'st:Σy²'),
      L(`σ²<sub>${y}</sub>`, 'st:σ²y'), L(`σ<sub>${y}</sub>`, 'st:σy'), L(`s²<sub>${y}</sub>`, 'st:s²y'), L(`s<sub>${y}</sub>`, 'st:sy'),
      L(`Σ${x}${y}`, 'st:Σxy'), L(`Σ${x}³`, 'st:Σx³'), L(`Σ${x}²${y}`, 'st:Σx²y'), L(`Σ${x}⁴`, 'st:Σx⁴'),
      L(`min(${x})`, 'st:minX'), L(`max(${x})`, 'st:maxX'), L(`min(${y})`, 'st:minY'), L(`max(${y})`, 'st:maxY'),
    ];
  }
  regList(): ListLine[] {
    const k = this.regr();
    const out: ListLine[] = [{ label: TYPE_HEAD[this.type], head: true }, { label: 'a', value: k.a }, { label: 'b', value: k.b }];
    if (this.type === 'quad') out.push({ label: 'c', value: k.c! });
    else out.push({ label: 'r', value: k.r! });
    return out;
  }
}

// ---------------------------------------------------------------------------
// screens
// ---------------------------------------------------------------------------

const MAX_ROWS: Record<number, number> = { 1: 160, 2: 80, 3: 53 };

/** Statistic calculation screen: the normal calculation screen with statistic variables */
class StatCalcScreen extends CalcMode {
  constructor(app: AppApi, private st: StatMode) { super(app, 'calc'); }
  ctx(extra: Partial<EvalCtx> = {}): EvalCtx {
    const calc = this.st.calc();
    return super.ctx({
      extVar: (name: string): Value | undefined => (name in STAT_VARS ? num(calc.get(name)) : undefined),
      extFunc: (name: string, args: Value[]): Value | undefined => {
        if (!(name in STAT_FUNCS) && !(name.endsWith('(') && name.slice(0, -1) in STAT_POSTFIX)) return undefined;
        if (args.length !== 1) throw synErr();
        return num(calc.func(name, asReal(args[0])));
      },
      ...extra,
    });
  }
  runStmt(decimal: boolean) {
    const orig = this.stmts;
    this.stmts = orig.map(rewritePostfix);
    try { super.runStmt(decimal); } finally { this.stmts = orig; }
  }
  private preEval(): boolean {
    if (this.phase === 'edit' && !this.ed.isEmpty() && hasPostfix(this.ed.root)) {
      this.execute(false);
      return (this.phase as string) === 'result';
    }
    return true;
  }
  store(name: string) { if (this.preEval()) super.store(name); }
  mPlus(sign: 1 | -1) { if (this.preEval()) super.mPlus(sign); }
  openOptn() { this.st.calcMenu(); }
}

export class StatMode implements Screen {
  type: StatType | null = null;
  rows: StatRow[] = [];
  freqOn: boolean;
  sub: 'type' | 'editor' | 'calc' = 'type';
  typeMenu: MenuScreen;
  table: TableEditor;
  calcScreen: StatCalcScreen;
  private engine: StatCalc | null = null;

  constructor(public app: AppApi) {
    this.freqOn = app.settings.statFreq;
    this.typeMenu = this.makeTypeMenu(false);
    this.table = new TableEditor(app, this.host(), 4, 6);
    this.calcScreen = new StatCalcScreen(app, this);
  }

  get two() { return this.type !== null && this.type !== '1var'; }

  /** statistics engine for the current data (cached until data change) */
  calc(): StatCalc {
    if (!this.engine) this.engine = new StatCalc(this.type ?? '1var', this.rows.map(r => ({ ...r })), this.freqOn);
    return this.engine;
  }
  dirty() { this.engine = null; }

  private host(): TableHost {
    const self = this;
    const names = () => ['x', ...(self.two ? ['y'] : []), ...(self.freqOn ? ['Frec'] : [])];
    const field = (c: number): keyof StatRow => ({ x: 'x', y: 'y', Frec: 'f' } as const)[names()[c] as 'x' | 'y' | 'Frec'];
    return {
      cols: () => names().map(n => (n === 'Frec' ? 'Frec' : `<i>${n}</i>`)),
      rowCount: () => self.rows.length,
      maxRows: () => MAX_ROWS[names().length],
      cell: (r, c) => (r < self.rows.length ? self.rows[r][field(c)] : undefined),
      editable: () => true,
      set: (r, c, v) => {
        if (r >= self.rows.length) self.rows.push({ x: 0, y: 0, f: 1 });
        self.rows[r][field(c)] = v;
        self.dirty();
      },
      del: r => { self.rows.splice(r, 1); self.dirty(); },
      insert: r => { self.rows.splice(r, 0, { x: 0, y: 0, f: 1 }); self.dirty(); },
    };
  }

  makeTypeMenu(pushed: boolean): MenuScreen {
    const items: MenuItem[] = TYPE_LABELS.map(([t, label]) => ({ label, action: () => this.setType(t) }));
    return new MenuScreen(this.app, items, { pageSizes: [4, 4], autoClose: pushed });
  }

  setType(t: StatType) {
    const wasOne = this.type === '1var';
    if (this.type === null || wasOne !== (t === '1var')) { this.rows = []; }
    this.type = t;
    this.dirty();
    this.table.reset();
    this.sub = 'editor';
  }

  onResume() {
    if (this.app.settings.statFreq !== this.freqOn) {
      // changing the Estadística setting clears the editor
      this.freqOn = this.app.settings.statFreq;
      this.rows = [];
      this.dirty();
      this.table.reset();
      if (this.type) this.sub = 'editor';
    }
  }

  // ---------- keys ----------
  onKey(p: Press) {
    if (this.sub === 'type') {
      if (p.key === 'AC' || p.key === 'OPTN') return;
      this.typeMenu.onKey(p);
      return;
    }
    if (this.sub === 'calc') { this.calcScreen.onKey(p); return; }
    // editor
    const app = this.app;
    if (app.sto) { app.sto = false; return; }
    if (this.table.key(p)) return;
    const k = p.key, plain = !p.shift && !p.alpha;
    if (plain && k === 'AC') { this.sub = 'calc'; return; }
    if (plain && k === 'OPTN') { this.editorMenu(); return; }
  }
  onTap(act: string) {
    if (this.sub === 'type') this.typeMenu.onTap(act);
    else if (this.sub === 'editor') this.table.tap(act);
    else (this.calcScreen as Screen).onTap?.(act);
  }

  // ---------- menus ----------
  private openType() { this.app.push(this.makeTypeMenu(true)); }

  private calcListItem(): MenuItem {
    return { label: this.two ? 'Cál 2-variables' : 'Cálc 1-variable', action: () => this.showVarList() };
  }
  private regItem(): MenuItem { return { label: 'Cálc regresión', action: () => this.showRegList() }; }

  editorMenu() {
    const app = this.app;
    const items: MenuItem[] = [
      { label: 'Seleccion tipo', action: () => this.openType() },
      {
        label: 'Editor', action: () => app.push(new MenuScreen(app, [
          { label: 'Insertar fila', action: () => { this.table.insertRow(); } },
          { label: 'Borrar todo', action: () => { this.rows = []; this.dirty(); this.table.reset(); } },
        ])),
      },
      this.calcListItem(),
    ];
    if (this.two) items.push(this.regItem());
    app.push(new MenuScreen(app, items));
  }

  calcMenu() {
    const app = this.app, cs = this.calcScreen;
    const ins = (code: string) => () => cs.insert(code);
    const grid = (items: [string, string][]) => () => app.push(new GridMenu(app, items.map(([label, code]): GridItem => ({ label, action: ins(code) }))));
    const x = '<i>x</i>', y = '<i>y</i>';
    const sumItems: [string, string][] = [[`Σ${x}`, 'st:Σx'], [`Σ${x}²`, 'st:Σx²']];
    if (this.two) sumItems.push([`Σ${y}`, 'st:Σy'], [`Σ${y}²`, 'st:Σy²'], [`Σ${x}${y}`, 'st:Σxy'], [`Σ${x}³`, 'st:Σx³'], [`Σ${x}²${y}`, 'st:Σx²y'], [`Σ${x}⁴`, 'st:Σx⁴']);
    const parItems: [string, string][] = [['n', 'st:n'], [`<i>x̄</i>`, 'st:x̄'], [`σ²<sub>${x}</sub>`, 'st:σ²x'], [`σ<sub>${x}</sub>`, 'st:σx'], [`s²<sub>${x}</sub>`, 'st:s²x'], [`s<sub>${x}</sub>`, 'st:sx']];
    if (this.two) parItems.push([`<i>ȳ</i>`, 'st:ȳ'], [`σ²<sub>${y}</sub>`, 'st:σ²y'], [`σ<sub>${y}</sub>`, 'st:σy'], [`s²<sub>${y}</sub>`, 'st:s²y'], [`s<sub>${y}</sub>`, 'st:sy']);
    const mmItems: [string, string][] = this.two
      ? [[`min(${x})`, 'st:minX'], [`max(${x})`, 'st:maxX'], [`min(${y})`, 'st:minY'], [`max(${y})`, 'st:maxY']]
      : [[`min(${x})`, 'st:minX'], ['Q₁', 'st:Q1'], ['Med', 'st:Med'], ['Q₃', 'st:Q3'], [`max(${x})`, 'st:maxX']];
    const regItems: [string, string][] = this.type === 'quad'
      ? [['a', 'st:a'], ['b', 'st:b'], ['c', 'st:c'], [`<i class="hat">${x}</i>₁`, 'st:x̂1'], [`<i class="hat">${x}</i>₂`, 'st:x̂2'], [`<i class="hat">${y}</i>`, 'st:ŷ']]
      : [['a', 'st:a'], ['b', 'st:b'], ['r', 'st:r'], [`<i class="hat">${x}</i>`, 'st:x̂'], [`<i class="hat">${y}</i>`, 'st:ŷ']];

    const p1: MenuItem[] = [{ label: 'Seleccion tipo', action: () => this.openType() }, this.calcListItem()];
    if (this.two) p1.push(this.regItem());
    p1.push({ label: 'Datos', action: () => { this.sub = 'editor'; } });
    const p2: MenuItem[] = [
      { label: 'Sumatorios', action: grid(sumItems) },
      { label: 'Parámetros', action: grid(parItems) },
      { label: 'Mínimo/Máximo', action: grid(mmItems) },
      this.two
        ? { label: 'Regresión', action: grid(regItems) }
        : {
          label: 'Distrib Normal', action: () => app.push(new MenuScreen(app, [
            { label: 'P(', action: ins('st:P(') }, { label: 'Q(', action: ins('st:Q(') },
            { label: 'R(', action: ins('st:R(') }, { label: '▶<i>t</i>', action: ins('st:▶t') },
          ])),
        },
    ];
    const p3: MenuItem[] = [
      { label: 'F. Hiperbólicas', action: () => app.push(new MenuScreen(app, [
        { label: 'senh', action: ins('sinh(') }, { label: 'cosh', action: ins('cosh(') }, { label: 'tanh', action: ins('tanh(') },
        { label: 'senh⁻¹', action: ins('asinh(') }, { label: 'cosh⁻¹', action: ins('acosh(') }, { label: 'tanh⁻¹', action: ins('atanh(') },
      ], { cols: 2, perPage: 6 })) },
      { label: 'Unidad angular', action: () => app.push(new MenuScreen(app, [
        { label: '°', action: ins('°') }, { label: 'ʳ', action: ins('ʳ') }, { label: 'ᵍ', action: ins('ᵍ') },
      ], { title: 'Unidad angular' })) },
      { label: 'Símb ingeniería', action: () => app.push(new MenuScreen(app, ['m', 'μ', 'n', 'p', 'f', 'k', 'M', 'G', 'T', 'P', 'E'].map(s => ({ label: s, action: ins('eng:' + s) })), { cols: 3, perPage: 11, hotkeys: ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'A', 'B'] })) },
    ];
    app.push(new MenuScreen(app, [...p1, ...p2, ...p3], { pageSizes: [p1.length, p2.length, p3.length] }));
  }

  private showVarList() {
    const c = this.calc();
    if (!this.rows.length || c.data().f?.every(f => f === 0)) { this.app.error('ERROR Cálculo', () => {}, () => {}); return; }
    let lines: ListLine[];
    try { lines = c.varList(); } catch (e) { this.app.error(e instanceof CalcError ? e.kind : 'ERROR Cálculo', () => {}, () => {}); return; }
    this.app.push(new ResultList(this.app, lines));
  }
  private showRegList() {
    let lines: ListLine[];
    try { lines = this.calc().regList(); } catch (e) { this.app.error(e instanceof CalcError ? e.kind : 'ERROR Cálculo', () => {}, () => {}); return; }
    this.app.push(new ResultList(this.app, lines));
  }

  // ---------- render ----------
  render(): View {
    if (this.sub === 'type') return this.typeMenu.render();
    if (this.sub === 'calc') return this.calcScreen.render();
    const sc = this.table.scrollInd();
    return {
      html: `<div class="sd-ed">${this.table.gridHtml()}<div class="sd-side"><div class="sd-val">${this.table.valueHtml()}</div></div></div>`,
      cls: 'sd-body',
      ind: { up: sc.up, down: sc.down },
    };
  }
}

export const statMode = (app: AppApi): Screen => new StatMode(app);
