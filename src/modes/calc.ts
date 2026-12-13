import { AppApi, Screen, View, Press, VAR_KEYS } from '../core';
import { Editor, Row, clone, tok } from '../editor/model';
import { renderRow } from '../editor/render';
import { evaluate, splitColon, EvalCtx } from '../math/evaluator';
import { Value, Num, CalcError, num, nAdd, nSub, asNum, asReal } from '../math/value';
import { valueHtml, decHtml, dmsHtml, hasExactForm, realHtml, complexHtml } from '../math/format';
import { exactOutput, mathInput } from '../settings';
import { exprKey, continuesWithAns } from '../ui/exprinput';
import { MenuScreen } from '../ui/menu';
import { CONSTANTS, CONVERSIONS } from '../editor/tokens';

export type Variant = 'calc' | 'cmplx' | 'basen';
type Base = 2 | 8 | 10 | 16;

interface Result {
  value: Value;
  pairs?: [string, Num][];
  dms?: boolean;
  command?: string;
  /** label shown before result, e.g. "3+5→A" handled in expr */
}

const VARS_ORDER = ['A', 'B', 'C', 'D', 'E', 'F', 'M', 'x', 'y'];
const isVar = (v: string) => VARS_ORDER.includes(v);

/** The expression-calculator screens: Calcular, Complejos, Base-N */
export class CalcMode implements Screen {
  ed = new Editor();
  phase: 'edit' | 'result' = 'edit';
  row: Row = [];
  /** statements of a multi-statement expression and the index being shown */
  stmts: Row[] = [];
  stmtIdx = 0;
  res: Result | null = null;
  exact = true;
  engOff: number | null = null;
  showDms = false;
  showFact = false;
  mixed: boolean | null = null;
  history: { row: Row; res: Result }[] = [];
  histPos = -1;
  base: Base = 10;
  /** text before result (e.g. "→A") */
  storedTo = '';

  constructor(public app: AppApi, public variant: Variant = 'calc') {}

  get complex() { return this.variant === 'cmplx'; }
  ctx(extra: Partial<EvalCtx> = {}): EvalCtx {
    return this.app.evalCtx({ complex: this.complex, base: this.variant === 'basen' ? this.base : undefined, ...extra });
  }

  // ---------------- keys ----------------
  onKey(p: Press) {
    const app = this.app, k = p.key;
    // STO waiting for a variable
    if (app.sto) {
      app.sto = false;
      const name = !p.shift ? VAR_KEYS[k] : undefined;
      if (name && !(this.variant === 'basen' && false)) this.store(name);
      return;
    }
    if (k === 'AC') { this.clearAll(); return; }
    if (!p.shift && !p.alpha && k === 'STO') { app.sto = true; return; }
    if (p.shift && k === 'STO') { this.app.push(new RecallScreen(app, name => { this.ensureEdit(); this.ed.insertTok(name); })); return; }
    if (!p.shift && !p.alpha && k === 'OPTN') { this.openOptn(); return; }
    if (p.shift && k === 'D7' && this.variant !== 'basen') { this.openConst(); return; }
    if (p.shift && k === 'D8' && this.variant !== 'basen') { this.openConv(); return; }
    if (!p.alpha && k === 'CALC') { if (p.shift) this.solve(); else this.calcCmd(); return; }
    if (!p.alpha && k === 'MPLUS') { this.mPlus(p.shift ? -1 : 1); return; }
    if (this.variant === 'basen' && !p.shift && !p.alpha && ['SQ', 'POW', 'LOGAB', 'LN'].includes(k)) {
      this.base = ({ SQ: 10, POW: 16, LOGAB: 2, LN: 8 } as Record<string, Base>)[k];
      return;
    }

    if (this.phase === 'result') {
      if (this.resultKey(p)) return;
    }
    if (k === 'EQ') { this.execute(p.shift); return; }
    if (!p.shift && !p.alpha && (k === 'UP' || k === 'DOWN') && this.ed.isEmpty()) { this.histNav(k === 'UP' ? 1 : -1); return; }
    exprKey(this.ed, p, { complex: this.complex, base: this.variant === 'basen' ? this.base : undefined, multi: true, rel: true });
  }

  /** key handling while a result is displayed; returns true when consumed */
  resultKey(p: Press): boolean {
    const k = p.key, plain = !p.shift && !p.alpha;
    const v = this.res?.value;
    if (plain && k === 'EQ') {
      if (this.stmtIdx + 1 < this.stmts.length) { this.stmtIdx++; this.runStmt(false); }
      else this.execute(false);
      return true;
    }
    if (p.shift && k === 'EQ') { this.exact = false; return true; }
    if (plain && k === 'SD') {
      if (v && v.t === 'n' && (hasExactForm(v, this.app.settings) || this.complex)) this.exact = !this.exact;
      this.engOff = null; this.showDms = false; this.showFact = false;
      return true;
    }
    if (p.shift && k === 'SD') { this.mixed = !(this.mixed ?? this.app.settings.fracRes === 'ab/c'); this.exact = true; return true; }
    if (k === 'ENG' && v && v.t === 'n' && !this.complex && this.variant !== 'basen') {
      if (plain) this.engOff = this.engOff === null ? 0 : this.engOff - 1;
      else if (p.shift) this.engOff = this.engOff === null ? 1 : this.engOff + 1;
      else return false;
      this.exact = false;
      return true;
    }
    if (plain && k === 'DMS' && v && v.t === 'n' && v.im === 0 && this.variant !== 'basen') {
      this.showDms = !this.showDms; this.exact = false; return true;
    }
    if (p.shift && k === 'DMS' && v && v.t === 'n' && this.variant === 'calc') {
      const x = v.re;
      if (!Number.isInteger(x) || x <= 0 || x >= 1e10) { this.app.error('ERROR Cálculo', () => {}, () => {}); return true; }
      this.showFact = !this.showFact;
      return true;
    }
    if (plain && (k === 'LEFT' || k === 'RIGHT')) {
      this.ed.load(this.row, k === 'LEFT');
      this.phase = 'edit';
      return true;
    }
    if (plain && (k === 'UP' || k === 'DOWN')) { this.histNav(k === 'UP' ? 1 : -1); return true; }
    if (plain && k === 'DEL') { this.ed.load(this.row, true); this.phase = 'edit'; return true; }
    if (p.shift && k === 'DEL') { this.ed.load(this.row, true); this.phase = 'edit'; return true; }
    // continue with Ans
    if (continuesWithAns(p) && !(plain && k === 'DMS')) {
      this.ed.clear();
      this.ed.insertTok('Ans');
      this.phase = 'edit';
      exprKey(this.ed, p, { complex: this.complex, base: this.variant === 'basen' ? this.base : undefined, multi: true, rel: true });
      return true;
    }
    // any other entry key starts a new expression
    const before = new Editor();
    if (exprKey(before, p, { complex: this.complex, base: this.variant === 'basen' ? this.base : undefined, multi: true, rel: true })) {
      this.ed = before;
      this.phase = 'edit';
      return true;
    }
    return false;
  }

  ensureEdit() {
    if (this.phase === 'result') { this.ed.clear(); this.phase = 'edit'; }
  }
  clearAll() {
    this.ed.clear();
    this.phase = 'edit';
    this.res = null;
    this.histPos = -1;
    this.storedTo = '';
  }

  // ---------------- evaluation ----------------
  execute(decimal: boolean) {
    if (this.phase === 'edit') {
      if (this.ed.isEmpty()) return;
      this.row = clone(this.ed.root);
    }
    this.stmts = splitColon(this.row);
    this.stmtIdx = 0;
    this.storedTo = '';
    this.runStmt(decimal);
  }

  runStmt(decimal: boolean) {
    const st = this.stmts[this.stmtIdx];
    const ctx = this.ctx();
    try {
      if (!st.length) throw new CalcError('ERROR Sintaxis');
      // assignment form "expr = var" is not used here; '=' in plain calc is a syntax error
      if (st.some(n => n.t === 'tok' && n.v === '=')) throw new CalcError('ERROR Sintaxis');
      const value = evaluate(st, ctx);
      this.res = { value, pairs: ctx.pairs, dms: ctx.dms, command: (ctx as any).command };
      if (ctx.pairs) {
        // Pol / Rec store results in x and y
        if (ctx.pairs[0][0] !== 'C') { this.app.setVar('x', ctx.pairs[0][1]); this.app.setVar('y', ctx.pairs[1][1]); }
      }
      this.app.setAns(value);
      this.phase = 'result';
      this.engOff = null; this.showFact = false; this.mixed = null;
      this.showDms = !!ctx.dms && value.t === 'n' && this.variant === 'calc' && !st.some(n => n.t === 'tpl' || (n.t === 'tok' && /^(sin|cos|tan|log|ln)/.test(n.v)));
      this.showDms = !!ctx.dms;
      const s = this.app.settings;
      this.exact = !decimal && (s.io === 'MM' || s.io === 'LL');
      if (this.res.command === '▶r∠θ' || this.res.command === '▶a+bi') this.exact = this.exact;
      if (this.stmtIdx === this.stmts.length - 1 || true) {
        if (this.stmtIdx === 0) { this.history.unshift({ row: clone(this.row), res: this.res }); if (this.history.length > 30) this.history.pop(); }
      }
      this.histPos = 0;
    } catch (e) {
      this.handleErr(e);
    }
  }

  handleErr(e: unknown) {
    const kind = e instanceof CalcError ? e.kind : (e as any)?.kind ?? 'ERROR Sintaxis';
    if (!(e instanceof CalcError)) console.error(e);
    const row = this.row;
    this.app.error(kind, () => { this.ed.load(row, true); this.phase = 'edit'; }, () => { this.clearAll(); });
  }

  histNav(dir: 1 | -1) {
    if (!this.history.length) return;
    let pos = this.phase === 'result' ? this.histPos + dir : dir === 1 ? 0 : -1;
    if (pos < 0 || pos >= this.history.length) return;
    this.histPos = pos;
    const h = this.history[pos];
    this.row = clone(h.row);
    this.stmts = [this.row];
    this.stmtIdx = 0;
    this.res = h.res;
    this.phase = 'result';
    this.engOff = null; this.showDms = !!h.res.dms; this.showFact = false;
    this.exact = exactOutput(this.app.settings);
  }

  store(name: string) {
    let value: Value;
    try {
      if (this.phase === 'edit' && !this.ed.isEmpty()) {
        this.row = clone(this.ed.root);
        const ctx = this.ctx();
        value = evaluate(this.row, ctx);
        this.res = { value };
        this.app.setAns(value);
        this.history.unshift({ row: clone(this.row), res: this.res });
      } else {
        value = this.res?.value ?? this.app.ans;
        if (!this.res) { this.row = [tok('Ans')]; this.res = { value }; }
      }
      this.app.setVar(name, value);
      this.storedTo = name;
      this.phase = 'result';
      this.exact = exactOutput(this.app.settings);
    } catch (e) { this.handleErr(e); }
  }

  mPlus(sign: 1 | -1) {
    try {
      let value: Value;
      if (this.phase === 'edit' && !this.ed.isEmpty()) {
        this.row = clone(this.ed.root);
        value = evaluate(this.row, this.ctx());
      } else {
        value = this.res?.value ?? this.app.ans;
        if (!this.res) this.row = [tok('Ans')];
      }
      const m = asNum(this.app.getVar('M'));
      const v = asNum(value);
      this.app.setVar('M', sign > 0 ? nAdd(m, v) : nSub(m, v));
      this.app.setAns(value);
      this.res = { value };
      this.storedTo = sign > 0 ? 'M+' : 'M−';
      this.phase = 'result';
      this.exact = exactOutput(this.app.settings);
    } catch (e) { this.handleErr(e); }
  }

  // ---------------- CALC / SOLVE ----------------
  sourceRow(): Row | null {
    if (this.phase === 'edit') { if (this.ed.isEmpty()) return null; return clone(this.ed.root); }
    return clone(this.row);
  }
  calcCmd() {
    const row = this.sourceRow();
    if (!row) return;
    this.row = row;
    const vars = collectVars(row);
    // assignment form: "y = expr" → evaluate rhs and store into y
    const eqIdx = row.findIndex(n => n.t === 'tok' && n.v === '=');
    let target: string | null = null;
    let expr = row;
    if (eqIdx === 1 && row[0].t === 'tok' && isVar(row[0].v)) { target = row[0].v; expr = row.slice(2); }
    else if (eqIdx >= 0) { this.app.error('ERROR Sintaxis', () => { this.ed.load(row); this.phase = 'edit'; }, () => this.clearAll()); return; }
    const prompts = vars.filter(v => v !== target);
    this.ed.load(row, true);
    this.phase = 'edit';
    this.app.push(new VarPrompt(this.app, row, prompts, () => {
      try {
        const value = evaluate(expr, this.ctx());
        if (target) this.app.setVar(target, value);
        this.app.setAns(value);
        this.res = { value };
        this.phase = 'result';
        this.storedTo = '';
        this.exact = exactOutput(this.app.settings);
        this.stmts = [row]; this.stmtIdx = 0;
      } catch (e) { this.handleErr(e); }
    }, this.complex));
  }

  solve() {
    if (this.variant !== 'calc') return;
    const row = this.sourceRow();
    if (!row) return;
    this.row = row;
    const vars = collectVars(row);
    if (!vars.length) { this.app.error('ERROR Variable', () => { this.ed.load(row); this.phase = 'edit'; }, () => this.clearAll()); return; }
    const solveVar = vars.includes('x') ? 'x' : vars[0];
    const eqIdx = row.findIndex(n => n.t === 'tok' && n.v === '=');
    const lhs = eqIdx >= 0 ? row.slice(0, eqIdx) : row;
    const rhs = eqIdx >= 0 ? row.slice(eqIdx + 1) : [tok('0')];
    const order = [...vars.filter(v => v !== solveVar), solveVar];
    // leaving SOLVE (AC, ◀, ▶) always goes back to editing the equation
    this.ed.load(row, true);
    this.phase = 'edit';
    this.app.push(new VarPrompt(this.app, row, order, () => {
      const ctx = this.ctx();
      const f = (t: number) => {
        const c = { ...ctx, locals: { [solveVar]: num(t) } };
        return asReal(evaluate(lhs, c)) - asReal(evaluate(rhs, c));
      };
      try {
        const x0 = asReal(this.app.getVar(solveVar));
        const r = newton(f, x0);
        if (r === null) { this.app.message('Impos resolver<br><br><span class="small">[AC] :Cancelar</span>'); return; }
        this.app.setVar(solveVar, num(r));
        this.app.setAns(num(r));
        const lr = f(r);
        this.app.push(new SolveResult(this.app, row, solveVar, r, lr, () => this.solve(), atEnd => { this.ed.load(row, atEnd); this.phase = 'edit'; }));
      } catch (e) {
        if (e instanceof CalcError) this.app.message('Impos resolver<br><br><span class="small">[AC] :Cancelar</span>');
        else this.handleErr(e);
      }
    }, false, true));
  }

  // ---------------- menus ----------------
  insert(v: string) { this.ensureEdit(); this.ed.insertTok(v); }
  openOptn() {
    const app = this.app;
    const ins = (v: string) => () => this.insert(v);
    const hyp = () => app.push(new MenuScreen(app, [
      { label: 'senh', action: ins('sinh(') }, { label: 'cosh', action: ins('cosh(') }, { label: 'tanh', action: ins('tanh(') },
      { label: 'senh⁻¹', action: ins('asinh(') }, { label: 'cosh⁻¹', action: ins('acosh(') }, { label: 'tanh⁻¹', action: ins('atanh(') },
    ], { cols: 2, perPage: 6 }));
    const ang = () => app.push(new MenuScreen(app, [
      { label: '°', action: ins('°') }, { label: 'ʳ', action: ins('ʳ') }, { label: 'ᵍ', action: ins('ᵍ') },
    ], { title: 'Unidad angular' }));
    const eng = () => app.push(new MenuScreen(app, ['m', 'μ', 'n', 'p', 'f', 'k', 'M', 'G', 'T', 'P', 'E'].map(s => ({ label: s, action: ins('eng:' + s) })), { cols: 3, perPage: 11, hotkeys: ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'A', 'B'] }));
    if (this.variant === 'calc') {
      app.push(new MenuScreen(app, [
        { label: 'F. Hiperbólicas', action: hyp },
        { label: 'Unidad angular', action: ang },
        { label: 'Símb ingeniería', action: eng },
      ]));
    } else if (this.variant === 'cmplx') {
      app.push(new MenuScreen(app, [
        { label: 'Argumento', action: ins('Arg(') }, { label: 'Conjugado', action: ins('Conjg(') },
        { label: 'Parte real', action: ins('ReP(') }, { label: 'Parte imaginaria', action: ins('ImP(') },
        { label: '▶<i>r</i>∠<i>θ</i>', action: ins('▶r∠θ') }, { label: '▶<i>a</i>+<i>b</i><i>i</i>', action: ins('▶a+bi') },
        { label: 'F. Hiperbólicas', action: hyp }, { label: 'Unidad angular', action: ang },
      ], { pageSizes: [4, 2, 2] }));
    } else {
      app.push(new MenuScreen(app, [
        { label: 'and', action: ins('and') }, { label: 'or', action: ins('or') },
        { label: 'xor', action: ins('xor') }, { label: 'xnor', action: ins('xnor') },
        { label: 'Not', action: ins('Not(') }, { label: 'Neg', action: ins('Neg(') },
        { label: 'Decimal (d)', action: ins('b:d') }, { label: 'Hexadecimal (h)', action: ins('b:h') },
        { label: 'Binario (b)', action: ins('b:b') }, { label: 'Octal (o)', action: ins('b:o') },
      ], { pageSizes: [4, 2, 4] }));
    }
  }
  openConst() {
    const app = this.app;
    const groups: [string, number[]][] = [
      ['Universal', [5, 8, 15, 27, 28, 29, 30, 31, 32, 33, 35]],
      ['Electromagnética', [6, 7, 11, 22, 33, 34]],
      ['Atómica y nuclear', [0, 1, 2, 3, 4, 9, 10, 11, 12, 13, 14, 15, 17, 18, 19, 20]],
      ['Fisicoquímica', [16, 21, 22, 23, 24, 25, 26, 37]],
      ['Valor adoptado', [34, 36, 37, 38, 39]],
    ];
    app.push(new MenuScreen(app, groups.map(([g, idx]) => ({
      label: g,
      action: () => app.push(new MenuScreen(app, idx.filter(i => CONSTANTS[i]).map(i => ({
        label: `${CONSTANTS[i].disp} <span class="small">${CONSTANTS[i].name}</span>`,
        action: () => this.insert(CONSTANTS[i].code),
      })), { title: g })),
    })), { title: 'Constante científica' }));
  }
  openConv() {
    const app = this.app;
    const groups = [...new Set(CONVERSIONS.map(c => c.group))];
    app.push(new MenuScreen(app, groups.map(g => ({
      label: g,
      action: () => app.push(new MenuScreen(app, CONVERSIONS.filter(c => c.group === g).map(c => ({
        label: c.disp, action: () => this.insert(c.code),
      })), { title: g })),
    })), { title: 'Conversión unidades' }));
  }

  // ---------------- render ----------------
  render(): View {
    const s = this.app.settings;
    const linear = !mathInput(s);
    const hex = this.variant === 'basen' && this.base === 16;
    let top: string;
    if (this.phase === 'edit') top = renderRow(this.ed.root, { linear, cursor: this.ed.cursorRef(), hex });
    else top = renderRow(this.row, { linear, hex }) || '';
    if (this.storedTo && this.phase === 'result') top += this.storedTo.startsWith('M') ? '' : `→${this.storedTo}`;
    let bottom = '';
    let ind: View['ind'] = {};
    if (this.phase === 'result' && this.res) {
      bottom = this.resultHtml();
      if (this.storedTo === 'M+' || this.storedTo === 'M−') top += ` <span class="mplus">${this.storedTo}</span>`;
      ind.disp = this.stmts.length > 1 && this.stmtIdx < this.stmts.length - 1;
      ind.up = this.histPos < this.history.length - 1;
      ind.down = this.histPos > 0;
    } else if (this.history.length && this.ed.isEmpty()) ind.up = true;
    if (this.variant === 'basen') {
      const name = { 10: 'Dec', 16: 'Hex', 2: 'Bin', 8: 'Oct' }[this.base];
      ind.math = false;
      return { html: `<div class="line in">${top}</div><div class="basename">${name}</div><div class="line out">${bottom}</div>`, cls: 'calc' + (linear ? ' linear' : ''), ind };
    }
    return { html: `<div class="line in">${top}</div><div class="line out">${bottom}</div>`, cls: 'calc' + (linear ? ' linear' : ''), ind };
  }

  resultHtml(): string {
    const s = { ...this.app.settings };
    if (this.mixed !== null) s.fracRes = this.mixed ? 'ab/c' : 'd/c';
    const r = this.res!;
    const v = r.value;
    const linear = !mathInput(s);
    if (this.variant === 'basen') return baseHtml(asReal(v), this.base);
    if (r.pairs) {
      return r.pairs.map(([n, x]) => `<i>${n}</i>=${realHtml(x, s, this.exact && !linear, linear)}`).join(linear ? '<br>' : ', ');
    }
    if (v.t !== 'n') return valueHtml(v, s, false);
    if (this.showFact) return factHtml(v.re);
    if (this.showDms) return dmsHtml(v.re, s);
    if (this.engOff !== null) return decHtml(v.re, s, this.engOff);
    if (this.complex) {
      const polar = r.command === '▶r∠θ' ? true : r.command === '▶a+bi' ? false : s.complexFmt === 'r∠θ';
      return complexHtml(v, s, this.exact && !(s.io === 'LL' && false), polar, s.angle);
    }
    if (s.io === 'LL') {
      // linear: fractions but not surds
      if (this.exact && v.ex && v.ex.k === 's' && v.ex.b.isZero()) return realHtml(v, s, true, true);
      if (this.exact && !v.ex) {
        const h = realHtml(v, s, true, true);
        if (!h.includes('√') && !h.includes('π')) return h;
      }
      return decHtml(v.re, s);
    }
    return realHtml(v, s, this.exact);
  }
}

// ---------- helpers ----------
export function collectVars(row: Row, out: string[] = []): string[] {
  for (const n of row) {
    if (n.t === 'tok') { if (isVar(n.v) && !out.includes(n.v)) out.push(n.v); }
    else {
      // integration / sum variable x is bound
      const bound = ['integ', 'diff', 'sum', 'prod'].includes(n.k);
      const inner: string[] = [];
      n.rows.forEach((r, i) => collectVars(r, i === 0 && bound ? inner : out));
      for (const v of inner) if (v !== 'x' && !out.includes(v)) out.push(v);
    }
  }
  return out;
}

export function newton(f: (x: number) => number, x0: number): number | null {
  let x = x0;
  for (let i = 0; i < 200; i++) {
    let fx: number;
    try { fx = f(x); } catch { x += 0.5; continue; }
    if (!isFinite(fx)) return null;
    if (Math.abs(fx) < 1e-14) return clean(x);
    const h = Math.max(1e-7, Math.abs(x) * 1e-7);
    let d: number;
    try { d = (f(x + h) - f(x - h)) / (2 * h); } catch { return null; }
    if (!isFinite(d) || d === 0) { x += 1e-3 * (1 + Math.abs(x)); continue; }
    let step = fx / d;
    let nx = x - step;
    // damping
    let tries = 0;
    while (tries < 20) {
      let fn: number;
      try { fn = f(nx); } catch { fn = Infinity; }
      if (isFinite(fn) && Math.abs(fn) <= Math.abs(fx) * 1.0000001) break;
      step /= 2; nx = x - step; tries++;
    }
    if (Math.abs(nx - x) <= 1e-13 * Math.max(1, Math.abs(x))) { x = nx; const fv = f(x); return Math.abs(fv) < 1e-8 * Math.max(1, Math.abs(x)) ? clean(x) : null; }
    x = nx;
  }
  try { if (Math.abs(f(x)) < 1e-9) return clean(x); } catch { /* */ }
  return null;
}
const clean = (x: number) => { const r = Math.round(x); return Math.abs(r - x) < 1e-11 ? r : Number(x.toPrecision(15)); };

function factHtml(x: number): string {
  let n = x;
  const parts: string[] = [];
  for (let p = 2; p * p <= n && p < 1018081; p++) {
    let c = 0;
    while (n % p === 0) { n /= p; c++; }
    if (c) parts.push(c > 1 ? `${p}<sup>${c}</sup>` : `${p}`);
  }
  if (n > 1) parts.push(n >= 1018081 ? `(${n})` : `${n}`);
  return parts.join('×');
}

export function baseHtml(v: number, base: Base): string {
  if (base === 10) return String(v).replace('-', '−');
  const u = v < 0 ? v + 2 ** 32 : v;
  if (base === 16) return u.toString(16).toUpperCase().padStart(8, '0');
  if (base === 8) return u.toString(8).padStart(11, '0');
  const b = u.toString(2).padStart(32, '0');
  return `<span class="bin">${b.match(/.{8}/g)!.map((g, i) => `<span class="${i < 2 ? 'hi' : ''}">${g}</span>`).join('')}</span>`;
}

// ---------- sub screens ----------
/** RECALL: shows variable contents; a variable key inserts its name */
export class RecallScreen implements Screen {
  constructor(private app: AppApi, private pick: (name: string) => void) {}
  onKey(p: Press) {
    if (p.key === 'AC') { this.app.pop(); return; }
    const n = !p.shift ? VAR_KEYS[p.key] : undefined;
    if (n) { this.app.pop(); this.pick(n); }
  }
  onTap(act: string) { if (act.startsWith('v:')) { this.app.pop(); this.pick(act.slice(2)); } }
  render(): View {
    const s = { ...this.app.settings, numFmt: { k: 'Norm' as const, n: 1 as const } };
    const cell = (n: string) => {
      const v = this.app.getVar(n);
      const h = v.t === 'n' ? (v.im ? complexHtml(v, s, false, false, s.angle) : decHtml(v.re, s)) : '…';
      return `<span class="rc" data-act="v:${n}"><i>${n}</i>=${h}</span>`;
    };
    return { html: `<div class="recall">${['A', 'B', 'C', 'D', 'E', 'F', 'M', 'x', 'y'].map(cell).join('')}</div>`, cls: 'menu', ind: { RCL: true } };
  }
}

/** CALC / SOLVE prompts: asks a value for each variable */
export class VarPrompt implements Screen {
  i = 0;
  ed = new Editor();
  constructor(private app: AppApi, private row: Row, private vars: string[], private done: () => void, private complex = false, private solving = false) {
    this.loadCur();
  }
  loadCur() {
    this.ed.clear();
  }
  onKey(p: Press) {
    if (p.key === 'AC') { this.app.pop(); return; }
    if (!this.vars.length) { if (p.key === 'EQ' || p.key === 'CALC') { this.app.pop(); this.done(); } return; }
    if (p.key === 'EQ' && !p.shift) {
      const name = this.vars[this.i];
      if (!this.ed.isEmpty()) {
        try { this.app.setVar(name, evaluate(this.ed.root, this.app.evalCtx({ complex: this.complex }))); }
        catch (e) { this.app.error(e instanceof CalcError ? e.kind : 'ERROR Sintaxis'); return; }
      }
      this.i++;
      this.ed.clear();
      if (this.i >= this.vars.length) { this.app.pop(); this.done(); }
      return;
    }
    if (!p.shift && !p.alpha && (p.key === 'UP' || p.key === 'DOWN')) {
      this.i = (this.i + (p.key === 'DOWN' ? 1 : -1) + this.vars.length) % this.vars.length;
      this.ed.clear();
      return;
    }
    if (p.key === 'CALC' && !p.shift && !p.alpha) { this.app.pop(); this.done(); return; }
    exprKey(this.ed, p, { complex: this.complex });
  }
  render(): View {
    const s = this.app.settings;
    const linear = !mathInput(s);
    const name = this.vars[this.i] ?? '';
    const cur = name ? this.app.getVar(name) : null;
    const val = this.ed.isEmpty()
      ? `<span class="ghost">${cur && cur.t === 'n' ? (cur.im ? complexHtml(cur, s, false, false, s.angle) : decHtml(cur.re, s)) : '0'}</span><span class="cur"></span>`
      : renderRow(this.ed.root, { linear: true, cursor: this.ed.cursorRef() });
    const label = this.solving && this.i === this.vars.length - 1 ? `<i>${name}</i>` : `<i>${name}</i>`;
    return {
      html: `<div class="line in">${renderRow(this.row, { linear })}</div><div class="line prompt-line"><span class="sel">${label}=</span>${val}</div>`,
      cls: 'calc',
      ind: { up: this.vars.length > 1, down: this.vars.length > 1 },
    };
  }
}

class SolveResult implements Screen {
  constructor(private app: AppApi, private row: Row, private v: string, private x: number, private lr: number, private again: () => void, private back: (atEnd: boolean) => void) {}
  onKey(p: Press) {
    const plain = !p.shift && !p.alpha;
    if (p.key === 'AC' || (plain && (p.key === 'LEFT' || p.key === 'DEL'))) { this.app.pop(); this.back(true); return; }
    if (plain && p.key === 'RIGHT') { this.app.pop(); this.back(false); return; }
    if (p.key === 'EQ' || (p.shift && p.key === 'CALC')) { this.app.pop(); this.again(); }
  }
  render(): View {
    const s = this.app.settings;
    const linear = !mathInput(s);
    return {
      html: `<div class="line in">${renderRow(this.row, { linear })}</div><div class="solve"><div><i>${this.v}</i>=<span>${decHtml(this.x, s)}</span></div><div>L−R=<span>${decHtml(this.lr, s)}</span></div></div>`,
      cls: 'calc',
    };
  }
}
