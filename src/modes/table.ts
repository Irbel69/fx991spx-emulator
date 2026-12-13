// Tabla mode: numeric table of f(x) (and g(x)).
import { AppApi, Screen, View, Press } from '../core';
import { Editor, Row, clone } from '../editor/model';
import { renderRow } from '../editor/render';
import { evaluate } from '../math/evaluator';
import { CalcError, asReal, num } from '../math/value';
import { decHtml } from '../math/format';
import { mathInput } from '../settings';
import { exprKey } from '../ui/exprinput';
import { cellNum } from './eqcommon';

type Phase = 'f' | 'g' | 'range' | 'table';
const VISIBLE = 4;
const RANGE_LABELS = ['Inic.', 'Final', 'Paso '];

let memo: { f: Row; g: Row; range: number[]; io: string } | null = null;

/** x values of a table range; null when the number of rows is not allowed */
export function tableXs(start: number, end: number, step: number, max: number): number[] | null {
  if (!isFinite(start) || !isFinite(end) || !isFinite(step) || step === 0) return null;
  const q = (end - start) / step;
  if (q < -1e-9) return null;
  const n = Math.floor(q + 1e-9) + 1;
  if (n > max) return null;
  return Array.from({ length: n }, (_, i) => tidy(start + i * step));
}
const tidy = (x: number) => (x === 0 ? 0 : Number(x.toPrecision(12)));

export class TableMode implements Screen {
  phase: Phase = 'f';
  f: Row = [];
  g: Row = [];
  ed = new Editor();
  range = [1, 5, 1];
  rsel = 0;
  red: Editor | null = null;
  xs: number[] = [];
  fv: (number | null)[] = [];
  gv: (number | null)[] = [];
  row = 0;
  col = 0;
  top = 0;
  ced: Editor | null = null;

  constructor(public app: AppApi) {
    if (memo && memo.io === app.settings.io) { this.f = clone(memo.f); this.g = clone(memo.g); this.range = memo.range.slice(); }
    this.ed.load(this.f);
  }

  get two() { return this.app.settings.table === 'fg'; }
  get maxRows() { return this.two ? 30 : 45; }
  get showG() { return this.two && this.g.length > 0; }
  save() { memo = { f: clone(this.f), g: clone(this.g), range: this.range.slice(), io: this.app.settings.io }; }

  onResume() {
    // the Entrada/Salida setting clears the functions
    if (memo && memo.io !== this.app.settings.io) {
      this.f = []; this.g = []; this.ed.clear(); this.phase = 'f'; this.save();
    }
    if (!this.two && this.phase === 'g') { this.phase = 'f'; this.ed.load(this.f); }
  }

  onKey(p: Press) {
    if (this.app.sto) { this.app.sto = false; return; }
    switch (this.phase) {
      case 'f': case 'g': return this.funcKey(p);
      case 'range': return this.rangeKey(p);
      case 'table': return this.tableKey(p);
    }
  }

  // ---------- f(x) / g(x) input ----------
  storeFunc() {
    if (this.phase === 'f') this.f = clone(this.ed.root);
    else if (this.phase === 'g') this.g = clone(this.ed.root);
    this.save();
  }
  funcKey(p: Press) {
    const k = p.key, plain = !p.shift && !p.alpha;
    if (k === 'AC') { this.ed.clear(); this.storeFunc(); return; }
    if (plain && k === 'EQ') {
      this.storeFunc();
      if (this.phase === 'f' && this.f.length === 0) return;
      if (this.phase === 'f' && this.two) { this.phase = 'g'; this.ed.load(this.g); return; }
      this.phase = 'range'; this.rsel = 0; this.red = null;
      return;
    }
    if (plain && (k === 'UP' || k === 'DOWN')) {
      if (this.ed.vertical(k === 'UP' ? -1 : 1)) return;
      if (!this.two) return;
      this.storeFunc();
      if (k === 'DOWN' && this.phase === 'f') { this.phase = 'g'; this.ed.load(this.g); }
      else if (k === 'UP' && this.phase === 'g') { this.phase = 'f'; this.ed.load(this.f); }
      return;
    }
    exprKey(this.ed, p, {});
    this.storeFunc();
  }

  // ---------- Rango tabla ----------
  commitRange(): boolean {
    if (!this.red) return true;
    if (this.red.isEmpty()) { this.red = null; return true; }
    try {
      this.range[this.rsel] = asReal(evaluate(this.red.root, this.app.evalCtx({ complex: false })));
      this.red = null;
      this.save();
      return true;
    } catch (e) {
      this.app.error(e instanceof CalcError ? e.kind : 'ERROR Sintaxis', () => {}, () => { this.red = null; });
      return false;
    }
  }
  rangeKey(p: Press) {
    const k = p.key, plain = !p.shift && !p.alpha;
    if (k === 'AC') {
      if (this.red) { this.red = null; return; }
      this.phase = 'f'; this.ed.load(this.f);
      return;
    }
    if (plain && k === 'EQ') {
      if (this.red) { if (this.commitRange() && this.rsel < 2) this.rsel++; return; }
      if (this.rsel < 2) { this.rsel++; return; }
      this.generate();
      return;
    }
    if (plain && (k === 'UP' || k === 'DOWN')) {
      if (!this.commitRange()) return;
      this.rsel = Math.max(0, Math.min(2, this.rsel + (k === 'UP' ? -1 : 1)));
      return;
    }
    if (!this.red) {
      if (plain && (k === 'LEFT' || k === 'RIGHT' || k === 'DEL')) return;
      const ed = new Editor();
      if (exprKey(ed, p, {}) && !ed.isEmpty()) this.red = ed;
      return;
    }
    exprKey(this.red, p, {});
  }

  generate() {
    const [start, end, step] = this.range;
    const xs = tableXs(start, end, step, this.maxRows);
    if (!xs) { this.app.error('ERROR Rango', () => {}, () => {}); return; }
    this.xs = xs;
    this.fv = []; this.gv = [];
    xs.forEach((_, i) => this.calcRow(i));
    this.phase = 'table';
    this.row = 0; this.col = 0; this.top = 0; this.ced = null;
  }

  evalAt(fn: Row, x: number): number | null {
    try {
      return asReal(evaluate(fn, this.app.evalCtx({ complex: false, locals: { x: num(x) } })));
    } catch {
      return null;
    }
  }
  calcRow(i: number) {
    const x = this.xs[i];
    this.fv[i] = this.evalAt(this.f, x);
    this.gv[i] = this.showG ? this.evalAt(this.g, x) : null;
    this.app.setVar('x', num(x));
  }

  // ---------- table ----------
  get cols() { return this.showG ? 3 : 2; }
  setX(i: number, x: number) {
    if (i === this.xs.length) this.xs.push(x);
    else this.xs[i] = x;
    this.calcRow(i);
  }
  down() {
    const lim = Math.min(this.xs.length, this.maxRows - 1);
    if (this.row < lim) this.row++;
  }
  tableKey(p: Press) {
    const k = p.key, plain = !p.shift && !p.alpha;
    if (k === 'AC') {
      if (this.ced) { this.ced = null; return; }
      this.phase = 'f'; this.ed.load(this.f);
      return;
    }
    if (this.ced) {
      if (plain && k === 'EQ') {
        try {
          const v = asReal(evaluate(this.ced.root, this.app.evalCtx({ complex: false })));
          this.setX(this.row, tidy(v));
          this.ced = null;
          this.down();
        } catch (e) {
          this.app.error(e instanceof CalcError ? e.kind : 'ERROR Sintaxis', () => {}, () => { this.ced = null; });
        }
        this.scrollFix();
        return;
      }
      if (plain && (k === 'UP' || k === 'DOWN')) {
        if (this.ced.vertical(k === 'UP' ? -1 : 1)) return;
        this.ced = null;
      } else { exprKey(this.ced, p, {}); return; }
    }
    if (plain && k === 'UP') { if (this.row > 0) this.row--; this.scrollFix(); return; }
    if (plain && k === 'DOWN') { this.down(); this.scrollFix(); return; }
    if (plain && k === 'LEFT') { if (this.col > 0) this.col--; return; }
    if (plain && k === 'RIGHT') { if (this.col < this.cols - 1) this.col++; return; }
    if (this.col !== 0) return;
    // x column: + / = fill with the value above plus the step, − with minus
    if (plain && (k === 'ADD' || k === 'EQ' || k === 'SUB')) {
      if (this.row > 0) {
        const step = this.range[2];
        this.setX(this.row, tidy(this.xs[this.row - 1] + (k === 'SUB' ? -step : step)));
        this.down();
        this.scrollFix();
      }
      return;
    }
    if (plain && (k === 'DEL' || k === 'OPTN')) return;
    const ed = new Editor();
    if (exprKey(ed, p, {}) && !ed.isEmpty()) this.ced = ed;
  }
  scrollFix() {
    if (this.row < this.top) this.top = this.row;
    if (this.row > this.top + VISIBLE - 1) this.top = this.row - VISIBLE + 1;
  }

  onTap(act: string) {
    if (this.phase === 'table' && act.startsWith('tc:')) {
      const [r, c] = act.slice(3).split(',').map(Number);
      if (this.ced) return;
      this.row = r; this.col = c;
    } else if (this.phase === 'range' && act.startsWith('rg:')) {
      if (!this.commitRange()) return;
      this.rsel = +act.slice(3);
    }
  }

  // ---------- render ----------
  render(): View {
    const s = this.app.settings;
    const linear = !mathInput(s);
    if (this.phase === 'f' || this.phase === 'g') {
      const name = this.phase === 'f' ? 'f' : 'g';
      return {
        html: `<div class="line in tfun"><b class="tfn">${name}(<i>x</i>)=</b>${renderRow(this.ed.root, { linear, cursor: this.ed.cursorRef() })}</div>`,
        cls: 'calc' + (linear ? ' linear' : ''),
        ind: { up: this.phase === 'g', down: this.phase === 'f' && this.two },
      };
    }
    if (this.phase === 'range') {
      const rows = RANGE_LABELS.map((l, i) => {
        const sel = i === this.rsel;
        const val = sel && this.red ? renderRow(this.red.root, { linear: true, cursor: this.red.cursorRef() }) : decHtml(this.range[i], s);
        return `<div class="trg${sel ? ' sel' : ''}" data-act="rg:${i}">${l}:${val}</div>`;
      }).join('');
      return { html: `<div class="mtitle tr-title">Rango tabla</div>${rows}`, cls: 'menu trange' };
    }
    // table
    const cols = this.cols;
    const head = `<span class="tn"></span><span class="th"><i>x</i></span><span class="th"><i>f</i>(<i>x</i>)</span>` + (cols === 3 ? `<span class="th"><i>g</i>(<i>x</i>)</span>` : '');
    let body = '';
    const nrows = Math.min(this.xs.length + 1, this.maxRows);
    for (let r = this.top; r < Math.min(this.top + VISIBLE, nrows); r++) {
      const has = r < this.xs.length;
      const cell = (c: number, v: number | null | undefined) => {
        const sel = r === this.row && c === this.col;
        let txt = '';
        if (sel && c === 0 && this.ced) txt = renderRow(this.ced.root, { linear: true, cursor: this.ced.cursorRef() });
        else if (has) txt = v === null || v === undefined ? 'ERROR' : cellNum(v, s, 7);
        return `<span class="tc${sel ? ' sel' : ''}" data-act="tc:${r},${c}">${txt}</span>`;
      };
      body += `<span class="tn">${r + 1}</span>` + cell(0, this.xs[r]) + cell(1, this.fv[r]) + (cols === 3 ? cell(2, this.gv[r]) : '');
    }
    return {
      html: `<div class="tbl c${cols}">${head}${body}</div>`,
      cls: 'tablebody',
      ind: { up: this.top > 0, down: this.top + VISIBLE < nrows },
    };
  }
}

export const tableMode = (app: AppApi): Screen => new TableMode(app);
