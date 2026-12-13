// Natural-display expression tree with cursor.
import { info, hasTok } from './tokens';
export type TplKind =
  | 'frac' | 'mixed' | 'sqrt' | 'cbrt' | 'root' | 'pow' | 'pow10' | 'exp' | 'logab'
  | 'abs' | 'integ' | 'diff' | 'sum' | 'prod' | 'sci' | 'rec';

export interface Tok { t: 'tok'; v: string }
export interface Tpl { t: 'tpl'; k: TplKind; rows: Row[] }
export type Node = Tok | Tpl;
export type Row = Node[];

export const SLOTS: Record<TplKind, number> = {
  frac: 2, mixed: 3, sqrt: 1, cbrt: 1, root: 2, pow: 1, pow10: 1, exp: 1, logab: 2,
  abs: 1, integ: 3, diff: 2, sum: 3, prod: 3, sci: 1, rec: 1,
};

export const tok = (v: string): Tok => ({ t: 'tok', v });
export const tpl = (k: TplKind, rows?: Row[]): Tpl => ({
  t: 'tpl', k, rows: rows ?? Array.from({ length: SLOTS[k] }, () => []),
});

/** A step into a template: node index in the parent row and slot index. */
interface Step { node: number; slot: number }

export class Editor {
  root: Row = [];
  path: Step[] = [];
  idx = 0;
  insertMode = true;
  /** set by SHIFT INS: next function wraps the node after cursor */
  wrapNext = false;

  clear() { this.root = []; this.path = []; this.idx = 0; this.wrapNext = false; }
  isEmpty() { return this.root.length === 0; }

  load(row: Row, cursorAtEnd = true) {
    this.root = clone(row);
    this.path = [];
    this.idx = cursorAtEnd ? this.root.length : 0;
  }

  /** current row */
  row(): Row { return this.rowAt(this.path); }
  private rowAt(path: Step[]): Row {
    let r = this.root;
    for (const s of path) r = (r[s.node] as Tpl).rows[s.slot];
    return r;
  }
  parentTpl(): Tpl | null {
    if (!this.path.length) return null;
    const p = this.path[this.path.length - 1];
    return this.rowAt(this.path.slice(0, -1))[p.node] as Tpl;
  }

  insertTok(v: string) {
    const r = this.row();
    if (!this.insertMode && this.idx < r.length) r.splice(this.idx, 1, tok(v));
    else r.splice(this.idx, 0, tok(v));
    this.idx++;
  }
  insertToks(vs: string[]) { for (const v of vs) this.insertTok(v); }

  /** Insert template. `capture` = take preceding operand into first slot (x^□ etc. don't; used for none currently) */
  insertTpl(k: TplKind, prefill?: Row[]) {
    const t = tpl(k, prefill);
    const r = this.row();
    if (this.wrapNext && this.idx < r.length) {
      // SHIFT INS: the next node becomes the argument
      const [n] = r.splice(this.idx, 1);
      const slot = k === 'root' || k === 'logab' ? 1 : 0;
      t.rows[slot] = [n];
      this.wrapNext = false;
      r.splice(this.idx, 0, t);
      this.idx++;
      return;
    }
    this.wrapNext = false;
    if (k === 'frac') {
      // like the real unit: the term just typed becomes the numerator
      const start = termStart(r, this.idx);
      if (start < this.idx) {
        t.rows[0] = r.splice(start, this.idx - start);
        this.idx = start;
      }
    }
    r.splice(this.idx, 0, t);
    // move cursor into first empty slot
    const firstEmpty = t.rows.findIndex(rr => rr.length === 0);
    const slot = firstEmpty < 0 ? 0 : firstEmpty;
    this.path.push({ node: this.idx, slot });
    this.idx = 0;
  }

  right(): boolean {
    const r = this.row();
    if (this.idx < r.length) {
      const n = r[this.idx];
      if (n.t === 'tpl') { this.path.push({ node: this.idx, slot: 0 }); this.idx = 0; }
      else this.idx++;
      return true;
    }
    if (!this.path.length) return false;
    const step = this.path[this.path.length - 1];
    const t = this.parentTpl()!;
    if (step.slot + 1 < t.rows.length) { step.slot++; this.idx = 0; return true; }
    this.path.pop();
    this.idx = step.node + 1;
    return true;
  }
  left(): boolean {
    if (this.idx > 0) {
      const r = this.row();
      const n = r[this.idx - 1];
      if (n.t === 'tpl') {
        const slot = n.rows.length - 1;
        this.path.push({ node: this.idx - 1, slot });
        this.idx = n.rows[slot].length;
      } else this.idx--;
      return true;
    }
    if (!this.path.length) return false;
    const step = this.path[this.path.length - 1];
    if (step.slot > 0) { step.slot--; this.idx = this.row().length; return true; }
    this.path.pop();
    this.idx = step.node;
    return true;
  }
  /** up/down inside fractions; returns false if not handled */
  vertical(dir: -1 | 1): boolean {
    for (let i = this.path.length - 1; i >= 0; i--) {
      const step = this.path[i];
      const t = this.rowAt(this.path.slice(0, i))[step.node] as Tpl;
      if (t.k === 'frac' || t.k === 'mixed') {
        const numSlot = t.k === 'frac' ? 0 : 1;
        const denSlot = numSlot + 1;
        if (dir === 1 && step.slot === numSlot) { this.path = this.path.slice(0, i + 1); step.slot = denSlot; this.idx = Math.min(this.idx, t.rows[denSlot].length); return true; }
        if (dir === -1 && step.slot === denSlot) { this.path = this.path.slice(0, i + 1); step.slot = numSlot; this.idx = Math.min(this.idx, t.rows[numSlot].length); return true; }
      }
    }
    return false;
  }
  home() { this.path = []; this.idx = 0; }
  end() { this.path = []; this.idx = this.root.length; }

  del() {
    const r = this.row();
    if (!this.insertMode && this.idx < r.length) { r.splice(this.idx, 1); return; }
    if (this.idx > 0) {
      const n = r[this.idx - 1];
      if (n.t === 'tpl') {
        // delete template, keep its contents (unwrap)
        const contents = n.rows.flat();
        r.splice(this.idx - 1, 1, ...contents);
        this.idx = this.idx - 1 + contents.length;
      } else { r.splice(this.idx - 1, 1); this.idx--; }
      return;
    }
    if (!this.path.length) return;
    // at start of a slot: unwrap the template
    const step = this.path.pop()!;
    const pr = this.row();
    const t = pr[step.node] as Tpl;
    let offset = 0;
    for (let s = 0; s < step.slot; s++) offset += t.rows[s].length;
    const contents = t.rows.flat();
    pr.splice(step.node, 1, ...contents);
    this.idx = step.node + offset;
  }

  /** Expression contains a token */
  contains(pred: (v: string) => boolean, row: Row = this.root): boolean {
    return row.some(n => (n.t === 'tok' ? pred(n.v) : n.rows.some(r => this.contains(pred, r))));
  }
  /** Is cursor at a position where the cursor is inside slot of kind k */
  inside(k: TplKind) {
    let r = this.root;
    for (const s of this.path) { const t = r[s.node] as Tpl; if (t.k === k) return true; r = t.rows[s.slot]; }
    return false;
  }
  /** Marker used by the renderer: identifies current row object and cursor index */
  cursorRef() { return { row: this.row(), idx: this.idx }; }
  /** Depth (nesting) to limit */
  depth() { return this.path.length; }
}

/** Index where the operand ending at `end` starts (end itself if there is none). */
export function termStart(r: Row, end: number): number {
  let i = end;
  while (i > 0) {
    const n = r[i - 1];
    if (n.t === 'tpl') { i--; continue; }
    const v = n.v;
    if (v === ')') {
      // jump to the matching opening paren / function
      let depth = 0, j = i - 1;
      for (; j >= 0; j--) {
        const m = r[j];
        if (m.t !== 'tok') continue;
        if (m.v === ')') depth++;
        else if (m.v.endsWith('(')) { depth--; if (depth === 0) break; }
      }
      if (j < 0) return i; // unbalanced
      i = j;
      continue;
    }
    if (!hasTok(v)) return i;
    const c = info(v).cls;
    if (c === 'digit' || c === 'var' || c === 'postfix') { i--; continue; }
    return i;
  }
  return i;
}

export function clone(r: Row): Row {
  return r.map(n => (n.t === 'tok' ? { ...n } : { t: 'tpl', k: n.k, rows: n.rows.map(clone) }));
}

/** Count tokens (approximate byte usage) */
export function size(r: Row): number {
  return r.reduce((s, n) => s + (n.t === 'tok' ? 1 : 1 + n.rows.reduce((a, rr) => a + size(rr), 0)), 0);
}
