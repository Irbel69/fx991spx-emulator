// Hoja de cálculo (spreadsheet) mode: 5 columns (A–E) × 45 rows.
import { AppApi, Screen, View, Press, VAR_KEYS } from '../core';
import { Editor, Row, tok, tpl, clone, size } from '../editor/model';
import { renderRow } from '../editor/render';
import { registerToken } from '../editor/tokens';
import { evaluate, EvalCtx } from '../math/evaluator';
import { Value, Num, CalcError, num, asNum, synErr, mathErr, vec } from '../math/value';
import { decHtml } from '../math/format';
import { mathInput } from '../settings';
import { exprKey } from '../ui/exprinput';
import { MenuScreen } from '../ui/menu';
import { RecallScreen } from './calc';

export const NROWS = 45;
export const NCOLS = 5;
const LETTERS = 'ABCDE';
/** total input capacity in bytes */
export const CAPACITY = 1700;
/** maximum bytes of a formula */
const FORMULA_MAX = 49;

export const SHEET_FUNCS = ['Min(', 'Max(', 'Mean(', 'Sum('];
for (const f of SHEET_FUNCS) registerToken(f, 'func', f);
registerToken('$', 'prefixop', '$');
registerToken('?', 'var', '?');

export type Cell = { k: 'const'; v: Num } | { k: 'formula'; row: Row };
type Res = Num | CalcError;

const memErr = () => new CalcError('ERROR Memoria');
const rangeErr = () => new CalcError('ERROR Rango');
const redErr = () => new CalcError('ERROR Redundante');

export const key = (r: number, c: number) => r * NCOLS + c;
const rc = (k: number) => ({ r: Math.floor(k / NCOLS), c: k % NCOLS });
export const cellName = (r: number, c: number) => LETTERS[c] + (r + 1);

// ---------------- cell references in raw (editor) rows ----------------
const tv = (row: Row, i: number): string | undefined => { const n = row[i]; return n && n.t === 'tok' ? n.v : undefined; };

interface RawRef { c: number; r: number; absC: boolean; absR: boolean; end: number }

/** Lexical cell reference at row[i]: [$]letter[$]digits (letter / digits may be '?').
 *  r / c are 0-based, NaN for '?'. Row numbers out of range are returned as they are. */
function readRef(row: Row, i: number): RawRef | null {
  let j = i, absC = false, absR = false;
  if (tv(row, j) === '$') { absC = true; j++; }
  const L = tv(row, j);
  if (L === undefined || (L !== '?' && (L.length !== 1 || !LETTERS.includes(L)))) return null;
  j++;
  if (tv(row, j) === '$') { absR = true; j++; }
  let digits = '';
  if (tv(row, j) === '?') { digits = '?'; j++; }
  else while (/^[0-9]$/.test(tv(row, j) ?? '')) digits += tv(row, j++);
  if (!digits) return null;
  return { c: L === '?' ? NaN : LETTERS.indexOf(L), r: digits === '?' ? NaN : parseInt(digits, 10) - 1, absC, absR, end: j };
}
const validRef = (f: RawRef) => !isNaN(f.r) && !isNaN(f.c) && f.r >= 0 && f.r < NROWS;

/** Shift the relative references of a row (copy & paste / fill). Out of range parts become '?'. */
export function shiftRow(row: Row, dr: number, dc: number): Row {
  const out: Row = [];
  let i = 0;
  while (i < row.length) {
    const n = row[i];
    if (n.t === 'tpl') { out.push({ t: 'tpl', k: n.k, rows: n.rows.map(r => shiftRow(r, dr, dc)) }); i++; continue; }
    const f = readRef(row, i);
    if (!f) { out.push({ ...n }); i++; continue; }
    const c = f.absC ? f.c : f.c + dc;
    const r = f.absR ? f.r : f.r + dr;
    if (f.absC) out.push(tok('$'));
    out.push(tok(isNaN(c) || c < 0 || c >= NCOLS ? '?' : LETTERS[c]));
    if (f.absR) out.push(tok('$'));
    if (isNaN(r) || r < 0 || r >= NROWS) out.push(tok('?'));
    else for (const d of String(r + 1)) out.push(tok(d));
    i = f.end;
  }
  return out;
}

function refTok(f: RawRef): string {
  if (!validRef(f)) return 'ref:?';
  const code = `ref:${f.r}:${f.c}`;
  registerToken(code, 'var', cellName(f.r, f.c));
  return code;
}

/** Translate a raw row into an evaluable row (cell refs → single tokens). Collects dependencies. */
export function compileRow(row: Row, deps: number[] = []): Row {
  const out: Row = [];
  let i = 0;
  while (i < row.length) {
    const n = row[i];
    if (n.t === 'tpl') { out.push({ t: 'tpl', k: n.k, rows: n.rows.map(r => compileRow(r, deps)) }); i++; continue; }
    const f = readRef(row, i);
    if (f) {
      if (!isNaN(f.r) && (f.r < 0 || f.r >= NROWS)) throw synErr();
      if (tv(row, f.end) === ':') {
        const g = readRef(row, f.end + 1);
        if (!g) throw synErr();
        if (!isNaN(g.r) && (g.r < 0 || g.r >= NROWS)) throw synErr();
        const prev = out[out.length - 1];
        const after = tv(row, g.end);
        if (!prev || prev.t !== 'tok' || !SHEET_FUNCS.includes(prev.v) || (g.end < row.length && after !== ')')) throw synErr();
        if (validRef(f) && validRef(g)) {
          const r1 = Math.min(f.r, g.r), r2 = Math.max(f.r, g.r), c1 = Math.min(f.c, g.c), c2 = Math.max(f.c, g.c);
          const code = `rng:${r1}:${c1}:${r2}:${c2}`;
          registerToken(code, 'var', `${cellName(r1, c1)}:${cellName(r2, c2)}`);
          out.push(tok(code));
          for (let r = r1; r <= r2; r++) for (let c = c1; c <= c2; c++) deps.push(key(r, c));
        } else out.push(tok('ref:?'));
        i = g.end;
        continue;
      }
      const code = refTok(f);
      if (code !== 'ref:?') deps.push(key(f.r, f.c));
      out.push(tok(code));
      i = f.end;
      continue;
    }
    if (n.v === '$' || n.v === ':' || n.v === '?' || n.v === '=') throw synErr();
    out.push(n);
    i++;
  }
  return out;
}
registerToken('ref:?', 'var', '?');

/** Parse a range "A1:B3" typed in the fill dialog */
export function parseRange(row: Row): { r1: number; c1: number; r2: number; c2: number } {
  const f = readRef(row, 0);
  if (!f || f.absC || f.absR || tv(row, f.end) !== ':') throw rangeErr();
  const g = readRef(row, f.end + 1);
  if (!g || g.absC || g.absR || g.end !== row.length || !validRef(f) || !validRef(g)) throw rangeErr();
  return { r1: Math.min(f.r, g.r), c1: Math.min(f.c, g.c), r2: Math.max(f.r, g.r), c2: Math.max(f.c, g.c) };
}

/** Text → editor row ('A1:B2', '=2A1-3', '[Sum(]A1:A3)'); multi-char tokens in brackets */
export function textRow(s: string): Row {
  const out: Row = [];
  const re = /\[([^\]]+)\]|(.)/g;
  let m;
  while ((m = re.exec(s))) out.push(tok(m[1] ?? m[2]));
  return out;
}

/** Number → editor row (for editing a constant) */
export function numRow(x: number): Row {
  const s = String(Number(x.toPrecision(10)));
  const [m, e] = s.split('e');
  const toks = (t: string): Row => [...t].filter(ch => ch !== '+').map(ch => tok(ch === '-' ? 'neg' : ch));
  const row = toks(m);
  if (e !== undefined) row.push(tpl('sci', [toks(e)]));
  return row;
}

const hasTok = (row: Row, v: string): boolean => row.some(n => (n.t === 'tok' ? n.v === v : n.rows.some(r => hasTok(r, v))));

// ---------------- the spreadsheet model ----------------
export class SheetModel {
  cells = new Map<number, Cell>();
  vals = new Map<number, Res>();
  constructor(public mkCtx: (extra: Partial<EvalCtx>) => EvalCtx, public auto: () => boolean = () => true) {}

  get(r: number, c: number) { return this.cells.get(key(r, c)); }

  /** bytes used by the cells */
  used(cells = this.cells): number {
    let n = 0;
    cells.forEach(cl => (n += cl.k === 'const' ? 10 : 11 + size(cl.row)));
    return n;
  }
  free() { return CAPACITY - this.used(); }

  /** current value of a cell (undefined if empty) */
  value(r: number, c: number): Res | undefined {
    const k = key(r, c);
    const cl = this.cells.get(k);
    if (!cl) return undefined;
    if (cl.k === 'const') return cl.v;
    const v = this.vals.get(k);
    if (v) return v;
    return this.compute(k, new Set());
  }

  private ctx(stack: Set<number>): EvalCtx {
    return this.mkCtx({
      extVar: (name: string): Value | undefined => {
        if (name === 'ref:?') throw mathErr();
        if (name.startsWith('ref:')) {
          const [, r, c] = name.split(':').map(Number);
          return this.refValue(key(r, c), stack) ?? num(0);
        }
        if (name.startsWith('rng:')) {
          const [, r1, c1, r2, c2] = name.split(':').map(Number);
          const d: number[] = [];
          for (let c = c1; c <= c2; c++) for (let r = r1; r <= r2; r++) {
            const v = this.refValue(key(r, c), stack);
            if (v) d.push(v.re);
          }
          return vec(d);
        }
        return undefined;
      },
      extFunc: (name: string, args: Value[]): Value | undefined => {
        if (!SHEET_FUNCS.includes(name)) return undefined;
        if (args.length !== 1 || args[0].t !== 'v') throw synErr();
        const d = args[0].d;
        if (name === 'Sum(') return num(d.reduce((a, b) => a + b, 0));
        if (!d.length) throw mathErr();
        if (name === 'Min(') return num(Math.min(...d));
        if (name === 'Max(') return num(Math.max(...d));
        return num(d.reduce((a, b) => a + b, 0) / d.length);
      },
    });
  }

  /** value of a referenced cell; undefined when empty; errors of the cell propagate */
  private refValue(k: number, stack: Set<number>): Num | undefined {
    const cl = this.cells.get(k);
    if (!cl) return undefined;
    if (cl.k === 'const') return cl.v;
    if (stack.has(k)) throw redErr();
    let v = this.vals.get(k);
    if (!v) v = this.compute(k, stack);
    if (v instanceof CalcError) throw v.kind === 'ERROR Redundante' ? v : mathErr();
    return v;
  }

  private compute(k: number, stack: Set<number>): Res {
    const cl = this.cells.get(k);
    if (!cl || cl.k === 'const') return cl ? cl.v : num(0);
    if (stack.has(k)) throw redErr();
    stack.add(k);
    let res: Res;
    try {
      const v = asNum(evaluate(compileRow(cl.row), this.ctx(stack)));
      if (v.im !== 0) throw mathErr();
      res = v;
    } catch (e) {
      if (e instanceof CalcError && e.kind === 'ERROR Redundante') { stack.delete(k); throw e; }
      res = e instanceof CalcError ? e : mathErr();
    }
    stack.delete(k);
    this.vals.set(k, res);
    return res;
  }

  /** evaluate a constant expression (refs to the current cell values) */
  evalConst(row: Row): Num {
    const v = asNum(evaluate(compileRow(row), this.ctx(new Set())));
    if (v.im !== 0) throw mathErr();
    return v.ex ? v : num(v.re);
  }

  /** full recalculation */
  recalc() {
    this.vals.clear();
    this.cells.forEach((cl, k) => {
      if (cl.k !== 'formula' || this.vals.has(k)) return;
      try { this.compute(k, new Set()); } catch (e) { this.vals.set(k, e instanceof CalcError ? e : mathErr()); }
    });
  }

  /** static dependency check for circular references */
  hasCycle(): boolean {
    const deps = new Map<number, number[]>();
    this.cells.forEach((cl, k) => {
      if (cl.k !== 'formula') return;
      const d: number[] = [];
      try { compileRow(cl.row, d); } catch { /* syntax errors: no deps */ }
      deps.set(k, d);
    });
    const state = new Map<number, 1 | 2>();
    const visit = (k: number): boolean => {
      const s = state.get(k);
      if (s === 1) return true;
      if (s === 2) return false;
      state.set(k, 1);
      for (const d of deps.get(k) ?? []) if (deps.has(d) && visit(d)) return true;
      state.set(k, 2);
      return false;
    };
    for (const k of deps.keys()) if (visit(k)) return true;
    return false;
  }

  /** apply a modification atomically: reverts and throws on memory / circular errors */
  private mutate(changed: number[], fn: () => void) {
    const snap = new Map(this.cells);
    try {
      fn();
      if (this.used() > CAPACITY) throw memErr();
      if (this.hasCycle()) throw redErr();
    } catch (e) {
      this.cells = snap;
      throw e;
    }
    this.update(changed);
  }
  /** recalculate after a change: everything with Auto cálculo, otherwise only the changed cells */
  update(changed: number[]) {
    if (this.auto()) { this.recalc(); return; }
    for (const k of changed) this.vals.delete(k);
    for (const k of changed) {
      const cl = this.cells.get(k);
      if (cl && cl.k === 'formula') try { this.compute(k, new Set()); } catch (e) { this.vals.set(k, e instanceof CalcError ? e : mathErr()); }
    }
  }

  /** Commit the content typed into a cell: "=…" is a formula, anything else a constant */
  input(r: number, c: number, row: Row) {
    const k = key(r, c);
    if (!row.length) return;
    const first = row[0];
    if (first.t === 'tok' && first.v === '=') {
      const f = clone(row.slice(1));
      if (!f.length || hasTok(f, '=')) throw synErr();
      if (size(f) > FORMULA_MAX) throw memErr();
      compileRow(f);
      this.mutate([k], () => this.cells.set(k, { k: 'formula', row: f }));
      const v = this.vals.get(k) ?? this.value(r, c);
      if (v instanceof CalcError && v.kind === 'ERROR Sintaxis') {
        this.cells.delete(k);
        this.update([k]);
        throw v;
      }
      return;
    }
    if (hasTok(row, '=')) throw synErr();
    const v = this.evalConst(row);
    this.mutate([k], () => this.cells.set(k, { k: 'const', v }));
  }

  clear(r: number, c: number) {
    const k = key(r, c);
    if (!this.cells.has(k)) return;
    this.cells.delete(k);
    this.vals.delete(k);
    this.update([k]);
  }
  clearAll() { this.cells.clear(); this.vals.clear(); }

  /** Rellen fórmula: relative refs are taken relative to the top-left cell of the range */
  fillFormula(base: Row, rg: { r1: number; c1: number; r2: number; c2: number }) {
    const f = stripEq(base);
    if (!f.length || hasTok(f, '=')) throw synErr();
    compileRow(f);
    if (size(f) > FORMULA_MAX) throw memErr();
    const changed: number[] = [];
    this.mutate(changed, () => {
      for (let r = rg.r1; r <= rg.r2; r++) for (let c = rg.c1; c <= rg.c2; c++) {
        const k = key(r, c);
        changed.push(k);
        this.cells.set(k, { k: 'formula', row: shiftRow(f, r - rg.r1, c - rg.c1) });
      }
    });
  }

  /** Rellenar valor: each cell receives the value of the (shifted) constant expression */
  fillValue(base: Row, rg: { r1: number; c1: number; r2: number; c2: number }) {
    const f = stripEq(base);
    if (!f.length || hasTok(f, '=')) throw synErr();
    const vals: [number, Num][] = [];
    for (let r = rg.r1; r <= rg.r2; r++) for (let c = rg.c1; c <= rg.c2; c++)
      vals.push([key(r, c), this.evalConst(shiftRow(f, r - rg.r1, c - rg.c1))]);
    this.mutate(vals.map(v => v[0]), () => { for (const [k, v] of vals) this.cells.set(k, { k: 'const', v }); });
  }

  /** paste from (sr,sc) to (dr,dc); cut moves the cell without changing references */
  paste(sr: number, sc: number, dr: number, dc: number, cut: boolean) {
    const sk = key(sr, sc), dk = key(dr, dc);
    if (sk === dk) return;
    const src = this.cells.get(sk);
    this.mutate([sk, dk], () => {
      if (!src) this.cells.delete(dk);
      else if (src.k === 'const') this.cells.set(dk, { k: 'const', v: src.v });
      else this.cells.set(dk, { k: 'formula', row: cut ? clone(src.row) : shiftRow(src.row, dr - sr, dc - sc) });
      if (cut) this.cells.delete(sk);
    });
    if (cut) this.vals.delete(sk);
  }
}

function stripEq(row: Row): Row {
  const f = clone(row);
  if (f.length && f[0].t === 'tok' && f[0].v === '=') f.shift();
  return f;
}

/** compact number for a grid cell (max ~6 characters) */
export function cellText(x: number): string {
  if (x === 0) return '0';
  const neg = x < 0, ax = Math.abs(x);
  const room = neg ? 5 : 6;
  const trim = (s: string) => (s.includes('.') ? s.replace(/0+$/, '').replace(/\.$/, '') : s);
  let s: string | null = null;
  if (ax >= 1e-3 && ax < 10 ** room) {
    const intDigits = Math.max(1, Math.floor(Math.log10(ax)) + 1);
    const dec = Math.max(0, room - intDigits - 1);
    s = trim(ax.toFixed(dec));
    if (s.length > room || Number(s) === 0) s = null;
  }
  if (s === null) {
    let e = Math.floor(Math.log10(ax));
    let m = ax / 10 ** e;
    if (Number(m.toFixed(6)) >= 10) { m /= 10; e++; }
    const tail = 'ᴇ' + (e < 0 ? '−' + -e : e);
    const md = Math.max(0, room - tail.length - 2);
    s = trim(m.toFixed(md)) + tail;
  }
  return (neg ? '−' : '') + s;
}

// ---------------- the screen ----------------
type Phase = 'cell' | 'input' | 'grab' | 'paste';
const VIS_ROWS = 4, VIS_COLS = 4;

export class SheetScreen implements Screen {
  model: SheetModel;
  r = 0; c = 0;
  top = 0; left = 0;
  phase: Phase = 'cell';
  ed = new Editor();
  /** grab cursor (Escoger celda) */
  g = { r: 0, c: 0 };
  clip: { r: number; c: number; cut: boolean } | null = null;

  constructor(public app: AppApi) {
    this.model = new SheetModel(extra => app.evalCtx(extra), () => app.settings.sheetAuto);
  }

  onResume() { if (this.app.settings.sheetAuto) this.model.recalc(); }

  // ---------- cursor ----------
  move(dr: number, dc: number) {
    const p = this.phase === 'grab' ? this.g : this;
    p.r = Math.max(0, Math.min(NROWS - 1, p.r + dr));
    p.c = Math.max(0, Math.min(NCOLS - 1, p.c + dc));
    this.scrollTo(p.r, p.c);
  }
  scrollTo(r: number, c: number) {
    if (r < this.top) this.top = r;
    if (r >= this.top + VIS_ROWS) this.top = r - VIS_ROWS + 1;
    if (c < this.left) this.left = c;
    if (c >= this.left + VIS_COLS) this.left = c - VIS_COLS + 1;
  }
  arrow(k: string): boolean {
    const d: Record<string, [number, number]> = { UP: [-1, 0], DOWN: [1, 0], LEFT: [0, -1], RIGHT: [0, 1] };
    if (!d[k]) return false;
    this.move(...d[k]);
    return true;
  }

  // ---------- keys ----------
  onKey(p: Press) {
    const app = this.app, k = p.key, plain = !p.shift && !p.alpha;
    if (app.sto) {
      app.sto = false;
      const name = !p.shift ? VAR_KEYS[k] : undefined;
      if (name && this.phase === 'cell') {
        const v = this.model.value(this.r, this.c);
        if (v instanceof CalcError) app.error(v.kind);
        else if (v) app.setVar(name, v);
      }
      return;
    }
    switch (this.phase) {
      case 'grab':
        if (k === 'AC') { this.phase = 'input'; this.scrollTo(this.r, this.c); return; }
        if (plain && this.arrow(k)) return;
        if (k === 'EQ' && !p.alpha) {
          this.ed.insertToks([LETTERS[this.g.c], ...String(this.g.r + 1)]);
          this.phase = 'input';
          this.scrollTo(this.r, this.c);
        }
        return;
      case 'paste':
        if (k === 'AC') { this.clip = null; this.phase = 'cell'; return; }
        if (plain && this.arrow(k)) return;
        if (k === 'EQ' && !p.alpha) {
          const cl = this.clip!;
          this.run(() => this.model.paste(cl.r, cl.c, this.r, this.c, cl.cut));
          if (cl.cut) { this.clip = null; this.phase = 'cell'; }
        }
        return;
      case 'input':
        if (k === 'AC') { this.ed.clear(); this.phase = 'cell'; return; }
        if (k === 'EQ' && !p.alpha) { this.commit(); return; }
        if (plain && k === 'OPTN') { this.inputMenu(); return; }
        if (p.shift && k === 'STO') { app.push(new RecallScreen(app, n => this.ed.insertTok(n))); return; }
        exprKey(this.ed, p, { multi: true, rel: true });
        return;
      case 'cell':
        if (plain && this.arrow(k)) return;
        if (k === 'AC') return;
        if (plain && k === 'DEL') { this.model.clear(this.r, this.c); return; }
        if (plain && k === 'OPTN') { this.cellMenu(); return; }
        if (plain && k === 'STO') { app.sto = true; return; }
        if (p.shift && k === 'STO') { app.push(new RecallScreen(app, n => { this.startInput(); this.ed.insertTok(n); })); return; }
        if (k === 'EQ') return;
        {
          const ed = new Editor();
          if (exprKey(ed, p, { multi: true, rel: true })) { this.ed = ed; this.phase = 'input'; }
        }
    }
  }
  onTap(act: string) {
    if (!act.startsWith('cell:') || (this.phase !== 'cell' && this.phase !== 'paste' && this.phase !== 'grab')) return;
    const [, r, c] = act.split(':').map(Number);
    const p = this.phase === 'grab' ? this.g : this;
    p.r = r; p.c = c;
  }

  startInput() { this.ed.clear(); this.phase = 'input'; }

  /** run a model operation, showing calculator errors */
  run(fn: () => void, back?: () => void, cancel?: () => void): boolean {
    try { fn(); return true; } catch (e) {
      if (!(e instanceof CalcError)) console.error(e);
      this.app.error(e instanceof CalcError ? e.kind : 'ERROR Sintaxis', back, cancel);
      return false;
    }
  }

  commit() {
    if (this.ed.isEmpty()) { this.phase = 'cell'; return; }
    const row = clone(this.ed.root);
    const ok = this.run(() => this.model.input(this.r, this.c, row),
      () => { this.ed.load(row); this.phase = 'input'; },
      () => { this.ed.clear(); this.phase = 'cell'; });
    if (!ok) return;
    this.ed.clear();
    this.phase = 'cell';
    if (this.r < NROWS - 1) this.move(1, 0);
  }

  editCell() {
    const cl = this.model.get(this.r, this.c);
    this.ed.clear();
    if (cl) this.ed.load(cl.k === 'formula' ? [tok('='), ...clone(cl.row)] : numRow(cl.v.re));
    this.phase = 'input';
  }

  // ---------- menus ----------
  cellMenu() {
    const app = this.app;
    app.push(new MenuScreen(app, [
      { label: 'Rellen fórmula', action: () => app.push(new FillScreen(app, this, true)) },
      { label: 'Rellenar valor', action: () => app.push(new FillScreen(app, this, false)) },
      { label: 'Editar celda', action: () => this.editCell() },
      { label: 'Espacio libre', action: () => app.message(`Espacio libre:<br>${this.model.free()} bytes`) },
      { label: 'Cortar y pegar', action: () => { this.clip = { r: this.r, c: this.c, cut: true }; this.phase = 'paste'; } },
      { label: 'Copiar y pegar', action: () => { this.clip = { r: this.r, c: this.c, cut: false }; this.phase = 'paste'; } },
      { label: 'Borrar todo', action: () => app.push(new ConfirmScreen(app, '¿Borrar todo?', () => { this.model.clearAll(); this.r = this.c = this.top = this.left = 0; })) },
      { label: 'Recalcular', action: () => this.model.recalc() },
    ]));
  }
  inputMenu() {
    inputMenu(this.app, v => this.ed.insertTok(v), () => { this.g = { r: this.r, c: this.c }; this.phase = 'grab'; });
  }

  // ---------- render ----------
  render(): View {
    const s = this.app.settings;
    const linear = !mathInput(s);
    const cur = this.phase === 'grab' ? this.g : this;
    let h = '<div class="sh-grid"><span class="sh-h sh-corner"></span>';
    for (let c = this.left; c < this.left + VIS_COLS; c++) h += `<span class="sh-h">${LETTERS[c]}</span>`;
    for (let r = this.top; r < this.top + VIS_ROWS; r++) {
      h += `<span class="sh-rn${r === cur.r ? ' on' : ''}">${r + 1}</span>`;
      for (let c = this.left; c < this.left + VIS_COLS; c++) {
        const v = this.model.value(r, c);
        const t = v === undefined ? '' : v instanceof CalcError ? 'ERROR' : cellText(v.re);
        const on = r === cur.r && c === cur.c;
        const clip = this.phase === 'paste' && this.clip && this.clip.r === r && this.clip.c === c;
        h += `<span class="sh-c${on ? ' on' : ''}${clip ? ' clip' : ''}" data-act="cell:${r}:${c}">${t}</span>`;
      }
    }
    h += '</div>';
    let box = '';
    if (this.phase === 'input') {
      const long = !linear ? size(this.ed.root) > 14 : this.ed.root.length > 16;
      box = `<div class="sh-edit input${long ? ' long' : ''}">${renderRow(this.ed.root, { linear, cursor: this.ed.cursorRef() })}</div>`;
    } else if (this.phase === 'grab') {
      box = '<div class="sh-edit input">Escoger:[=]</div>';
    } else {
      const cl = this.model.get(this.r, this.c);
      if (cl) {
        let t: string;
        if (cl.k === 'formula' && s.sheetShow === 'formula') t = '=' + renderRow(cl.row, { linear });
        else {
          const v = this.model.value(this.r, this.c)!;
          t = v instanceof CalcError ? 'ERROR' : decHtml(v.re, s);
        }
        box = `<div class="sh-edit">${t}</div>`;
      }
    }
    return { html: h + box, cls: 'sheet' + (linear ? ' linear' : '') };
  }
}

/** OPTN menu while typing a formula / constant */
function inputMenu(app: AppApi, ins: (v: string) => void, grab?: () => void) {
  const i = (v: string) => () => ins(v);
  const hyp = () => app.push(new MenuScreen(app, [
    { label: 'senh', action: i('sinh(') }, { label: 'cosh', action: i('cosh(') }, { label: 'tanh', action: i('tanh(') },
    { label: 'senh⁻¹', action: i('asinh(') }, { label: 'cosh⁻¹', action: i('acosh(') }, { label: 'tanh⁻¹', action: i('atanh(') },
  ], { cols: 2, perPage: 6 }));
  const ang = () => app.push(new MenuScreen(app, [
    { label: '°', action: i('°') }, { label: 'ʳ', action: i('ʳ') }, { label: 'ᵍ', action: i('ᵍ') },
  ], { title: 'Unidad angular' }));
  const eng = () => app.push(new MenuScreen(app, ['m', 'μ', 'n', 'p', 'f', 'k', 'M', 'G', 'T', 'P', 'E'].map(s => ({ label: s, action: i('eng:' + s) })),
    { cols: 3, perPage: 11, hotkeys: ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'A', 'B'] }));
  app.push(new MenuScreen(app, [
    { label: '$', action: i('$') },
    { label: 'Escoger celda', action: () => grab?.() },
    { label: 'F. Hiperbólicas', action: hyp },
    { label: 'Unidad angular', action: ang },
    { label: 'Mínimo', action: i('Min(') },
    { label: 'Máximo', action: i('Max(') },
    { label: 'Media', action: i('Mean(') },
    { label: 'Suma', action: i('Sum(') },
    { label: 'Símb ingeniería', action: eng },
  ]));
}

/** Rellen fórmula / Rellenar valor dialog */
class FillScreen implements Screen {
  line = 0;
  f = new Editor();
  rg = new Editor();
  constructor(private app: AppApi, private sheet: SheetScreen, private formula: boolean) {
    const n = cellName(sheet.r, sheet.c);
    this.rg.load(textRow(`${n}:${n}`));
  }
  get ed() { return this.line === 0 ? this.f : this.rg; }
  onKey(p: Press) {
    const k = p.key, plain = !p.shift && !p.alpha;
    if (k === 'AC') { this.app.pop(); return; }
    if (plain && (k === 'UP' || k === 'DOWN')) {
      if (!this.ed.vertical(k === 'UP' ? -1 : 1)) this.line = k === 'UP' ? 0 : 1;
      return;
    }
    if (k === 'EQ' && !p.alpha) {
      if (this.line === 0) { this.line = 1; return; }
      this.apply();
      return;
    }
    if (plain && k === 'OPTN') {
      if (this.line === 0) inputMenu(this.app, v => this.f.insertTok(v));
      return;
    }
    if (p.shift && k === 'STO' && this.line === 0) { this.app.push(new RecallScreen(this.app, n => this.f.insertTok(n))); return; }
    exprKey(this.ed, p, { multi: true, rel: this.line === 0 });
  }
  apply() {
    const m = this.sheet.model;
    try {
      const rg = parseRange(this.rg.root);
      if (this.formula) m.fillFormula(this.f.root, rg);
      else m.fillValue(this.f.root, rg);
      this.app.pop();
      this.sheet.r = rg.r1; this.sheet.c = rg.c1;
      this.sheet.scrollTo(rg.r1, rg.c1);
    } catch (e) {
      if (!(e instanceof CalcError)) console.error(e);
      const kind = e instanceof CalcError ? e.kind : 'ERROR Sintaxis';
      this.app.error(kind, () => { this.line = kind === 'ERROR Rango' ? 1 : 0; }, () => this.app.pop());
    }
  }
  render(): View {
    const linear = !mathInput(this.app.settings);
    const ln = (i: number, label: string, ed: Editor, lin: boolean) =>
      `<div class="sh-fl${this.line === i ? ' sel' : ''}"><span class="lb">${label}</span>${renderRow(ed.root, { linear: lin, cursor: this.line === i ? ed.cursorRef() : null })}</div>`;
    return {
      html: `<div class="sh-fill"><div class="sh-fl">${this.formula ? 'Rellen fórmula' : 'Rellenar valor'}</div>` +
        ln(0, this.formula ? 'Fórmul=' : 'Valor :', this.f, linear) + ln(1, 'Rango :', this.rg, true) + '</div>',
      cls: 'sheet-fill',
    };
  }
}

/** [=]:Sí / [AC]:Cancelar confirmation */
class ConfirmScreen implements Screen {
  constructor(private app: AppApi, private q: string, private yes: () => void) {}
  onKey(p: Press) {
    if (p.key === 'AC') { this.app.pop(); return; }
    if (p.key === 'EQ') { this.app.pop(); this.yes(); }
  }
  render(): View {
    return { html: `<div class="msg">${this.q}<br><br><span class="small">[=] :Sí<br>[AC] :Cancelar</span></div>`, cls: 'menu' };
  }
}

export const sheetMode = (app: AppApi): Screen => new SheetScreen(app);
