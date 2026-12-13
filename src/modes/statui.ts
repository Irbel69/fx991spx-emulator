// Shared UI pieces for the Estadística and Distribución modes:
// a spreadsheet-like table editor, a 2-column variable menu and a scrolling result list.
import { AppApi, Screen, View, Press } from '../core';
import { Editor } from '../editor/model';
import { renderRow } from '../editor/render';
import { evaluate } from '../math/evaluator';
import { CalcError, asReal } from '../math/value';
import { decHtml } from '../math/format';
import { mathInput } from '../settings';
import { exprKey } from '../ui/exprinput';

const DIGIT: Record<string, number> = { D1: 1, D2: 2, D3: 3, D4: 4, D5: 5, D6: 6, D7: 7, D8: 8, D9: 9 };
const MINUS = '−';

/** Compact cell text (at most `w` characters), truncating like the LCD cells do. */
export function fitNum(x: number, w = 6, dec = '.'): string {
  if (!isFinite(x)) return 'ERROR';
  if (x === 0) return '0';
  const neg = x < 0, ax = Math.abs(x);
  const room = w - (neg ? 1 : 0);
  const out = (s: string) => (neg ? MINUS : '') + s.replace('.', dec);
  // plain decimal
  if (ax < 10 ** room && ax >= 1e-3) {
    const intLen = Math.max(1, Math.floor(Math.log10(ax)) + 1);
    for (let d = Math.max(0, room - intLen - 1); d >= 0; d--) {
      const f = 10 ** d;
      let t = Math.trunc(Number((ax * f).toPrecision(15))) / f;
      if (t === 0) continue;
      let s = t.toFixed(d);
      if (s.includes('.')) s = s.replace(/0+$/, '').replace(/\.$/, '');
      if (s.length <= room) return out(s);
    }
  }
  // exponential: m.mmE±ee
  const e = Math.floor(Math.log10(ax));
  const es = 'ᴇ' + (e < 0 ? MINUS : '') + Math.abs(e);
  const mRoom = room - es.length;
  const m = ax / 10 ** e;
  let ms = String(Math.trunc(m));
  if (mRoom >= 3) {
    const d = mRoom - 2;
    ms = (Math.trunc(Number((m * 10 ** d).toPrecision(15))) / 10 ** d).toFixed(d).replace(/0+$/, '').replace(/\.$/, '');
  }
  return out(ms + es);
}

export interface TableHost {
  /** header labels (HTML) */
  cols(): string[];
  rowCount(): number;
  maxRows(): number;
  /** cell content; undefined = blank */
  cell(r: number, c: number): number | string | undefined;
  editable(c: number): boolean;
  /** store a value; r may equal rowCount() (new row) */
  set(r: number, c: number, v: number): void;
  del(r: number): void;
  insert(r: number): void;
}

/** Cursor / entry logic for list-like editors (stat editor, distribution list). */
export class TableEditor {
  r = 0;
  c = 0;
  top = 0;
  entry: Editor | null = null;
  constructor(private app: AppApi, private host: TableHost, public visible = 4, public cellW = 6) {}

  reset() { this.r = 0; this.c = 0; this.top = 0; this.entry = null; }
  clamp() {
    const nc = this.host.cols().length;
    this.c = Math.max(0, Math.min(this.c, nc - 1));
    const maxR = Math.min(this.host.rowCount(), this.host.maxRows() - 1);
    this.r = Math.max(0, Math.min(this.r, maxR));
    if (this.r < this.top) this.top = this.r;
    if (this.r >= this.top + this.visible) this.top = this.r - this.visible + 1;
    this.top = Math.max(0, this.top);
  }
  move(dr: number, dc: number) { this.r += dr; this.c += dc; this.clamp(); }

  /** value under the cursor, if numeric */
  current(): number | undefined {
    const v = this.host.cell(this.r, this.c);
    return typeof v === 'number' ? v : undefined;
  }

  /** returns true when the key was consumed */
  key(p: Press): boolean {
    const k = p.key, plain = !p.shift && !p.alpha;
    if (this.entry) {
      if (plain && k === 'EQ') { this.commit(1); return true; }
      if (plain && k === 'AC') { this.entry = null; return true; }
      if (plain && (k === 'UP' || k === 'DOWN')) {
        if (this.entry.vertical(k === 'UP' ? -1 : 1)) return true;
        this.commit(k === 'UP' ? -1 : 1);
        return true;
      }
      exprKey(this.entry, p, {});
      return true;
    }
    if (plain) {
      if (k === 'UP') { this.move(-1, 0); return true; }
      if (k === 'DOWN') { this.move(1, 0); return true; }
      if (k === 'LEFT') { this.move(0, -1); return true; }
      if (k === 'RIGHT') { this.move(0, 1); return true; }
      if (k === 'DEL') {
        if (this.r < this.host.rowCount()) { this.host.del(this.r); this.clamp(); }
        return true;
      }
      if (['EQ', 'AC', 'OPTN', 'STO', 'CALC', 'MPLUS'].includes(k)) return false;
    }
    if (p.shift && ['STO', 'DEL', 'MPLUS', 'CALC', 'EQ'].includes(k)) return false;
    if (!this.host.editable(this.c)) return false;
    const e = new Editor();
    if (exprKey(e, p, {})) { this.entry = e; return true; }
    return false;
  }

  commit(dir: 1 | -1) {
    const e = this.entry!;
    let v: number;
    try {
      if (e.isEmpty()) throw new CalcError('ERROR Sintaxis');
      v = asReal(evaluate(e.root, this.app.evalCtx({ complex: false })));
      if (!isFinite(v)) throw new CalcError('ERROR Cálculo');
    } catch (err) {
      const kind = err instanceof CalcError ? err.kind : 'ERROR Sintaxis';
      this.app.error(kind, () => {}, () => { this.entry = null; });
      return;
    }
    if (this.r >= this.host.rowCount() && this.host.rowCount() >= this.host.maxRows()) { this.entry = null; return; }
    this.host.set(this.r, this.c, v);
    this.entry = null;
    if (dir > 0) { if (this.r + 1 < this.host.maxRows()) this.r++; }
    else this.r--;
    this.clamp();
  }

  insertRow() {
    if (this.r < this.host.rowCount() && this.host.rowCount() < this.host.maxRows()) this.host.insert(this.r);
  }

  gridHtml(): string {
    this.clamp();
    const cols = this.host.cols();
    const s = this.app.settings;
    let h = `<div class="sd-grid" style="--ncol:${cols.length}"><span class="sd-rn"></span>`;
    h += cols.map(c => `<span class="sd-hd">${c}</span>`).join('');
    for (let i = this.top; i < this.top + this.visible; i++) {
      h += `<span class="sd-rn">${i + 1}</span>`;
      for (let c = 0; c < cols.length; c++) {
        const v = this.host.cell(i, c);
        const sel = i === this.r && c === this.c;
        const txt = v === undefined ? '' : typeof v === 'number' ? fitNum(v, this.cellW, s.decimal) : v;
        h += `<span class="sd-c${sel ? ' sel' : ''}" data-act="cell:${i}:${c}">${txt}</span>`;
      }
    }
    return h + '</div>';
  }

  /** the entry being typed, or the full value of the current cell */
  valueHtml(): string {
    const s = this.app.settings;
    if (this.entry) return renderRow(this.entry.root, { linear: !mathInput(s), cursor: this.entry.cursorRef() });
    const v = this.host.cell(this.r, this.c);
    if (v === undefined) return '';
    return typeof v === 'number' ? decHtml(v, s) : v;
  }

  tap(act: string): boolean {
    if (!act.startsWith('cell:')) return false;
    const [, r, c] = act.split(':');
    if (this.entry) return true;
    this.r = parseInt(r, 10); this.c = parseInt(c, 10);
    this.clamp();
    return true;
  }

  scrollInd() {
    return { up: this.top > 0, down: this.top + this.visible <= this.host.rowCount() };
  }
}

export interface GridItem { label: string; action: () => void }

/** Two-column variable menu (8 items per page, ▲▼ change page) as in the STAT submenus. */
export class GridMenu implements Screen {
  page = 0;
  sel = 0;
  per = 8;
  constructor(private app: AppApi, private items: GridItem[], private title?: string) {}
  get pages() { return Math.max(1, Math.ceil(this.items.length / this.per)); }
  choose(i: number) {
    const it = this.items[i];
    if (!it) return;
    this.app.pop();
    it.action();
  }
  onKey(p: Press) {
    const k = p.key;
    if (k === 'AC' || (k === 'OPTN' && !p.shift)) { this.app.pop(); return; }
    if (k === 'UP' || k === 'DOWN') {
      if (this.pages > 1) { this.page = (this.page + (k === 'UP' ? -1 : 1) + this.pages) % this.pages; this.sel = this.page * this.per; }
      return;
    }
    if (k === 'LEFT' || k === 'RIGHT') {
      const lo = this.page * this.per, hi = Math.min(this.items.length, lo + this.per) - 1;
      this.sel = Math.max(lo, Math.min(hi, this.sel + (k === 'LEFT' ? -1 : 1)));
      return;
    }
    if (k === 'EQ') { this.choose(this.sel); return; }
    const n = DIGIT[k];
    if (n !== undefined && n <= this.per) {
      const i = this.page * this.per + n - 1;
      if (i < this.items.length) this.choose(i);
    }
  }
  onTap(act: string) { if (act.startsWith('gi:')) this.choose(parseInt(act.slice(3), 10)); }
  render(): View {
    const start = this.page * this.per;
    const its = this.items.slice(start, start + this.per);
    let h = this.title ? `<div class="mtitle">${this.title}</div>` : '';
    h += `<div class="mgrid sd-mgrid" style="--cols:2">` + its.map((it, j) =>
      `<span class="mi${start + j === this.sel ? ' sel' : ''}" data-act="gi:${start + j}"><b>${j + 1}</b>:${it.label}</span>`).join('') + '</div>';
    if (this.pages > 1) h += `<div class="scrollbar"><div class="thumb" style="top:${(this.page / this.pages) * 100}%;height:${100 / this.pages}%"></div></div>`;
    return { html: h, cls: 'menu', ind: { up: this.pages > 1, down: this.pages > 1 } };
  }
}

export type ListLine = { label: string; value?: number; err?: boolean; head?: boolean };

/** Scrollable list of results (Cálc 1-variable, Cálc regresión...) */
export class ResultList implements Screen {
  top = 0;
  rows = 6;
  constructor(private app: AppApi, private lines: ListLine[], private onClose?: () => void) {}
  onKey(p: Press) {
    const k = p.key;
    const max = Math.max(0, this.lines.length - this.rows);
    if (k === 'UP') { this.top = Math.max(0, this.top - 1); return; }
    if (k === 'DOWN') { this.top = Math.min(max, this.top + 1); return; }
    if (k === 'AC' || k === 'EQ' || (k === 'OPTN' && !p.shift)) { this.app.pop(); this.onClose?.(); }
  }
  render(): View {
    const s = this.app.settings;
    const vis = this.lines.slice(this.top, this.top + this.rows);
    const h = vis.map(l => {
      if (l.head) return `<div class="sd-lh">${l.label}</div>`;
      const v = l.err ? 'ERROR' : decHtml(l.value!, s);
      return `<div class="sd-li"><span class="sd-ll">${l.label}</span><span class="sd-lv">=${v}</span></div>`;
    }).join('');
    const n = this.lines.length;
    const scroll = n > this.rows
      ? `<div class="scrollbar"><div class="thumb" style="top:${(this.top / n) * 100}%;height:${(this.rows / n) * 100}%"></div></div>` : '';
    return { html: `<div class="sd-list">${h}</div>${scroll}`, cls: 'sd-listbody', ind: { up: this.top > 0, down: this.top + this.rows < n } };
  }
}
