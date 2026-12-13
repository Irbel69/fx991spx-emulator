import { AppApi, Screen, View, Press } from '../core';

export interface MenuItem {
  label: string;
  /** value shown right-aligned (current setting) */
  value?: string;
  action: () => void;
  /** marks current choice with ◆ */
  checked?: boolean;
}

export interface MenuOpts {
  title?: string;
  /** items per page (default 4, or 3 with a title) */
  perPage?: number;
  /** grid columns (for symbol menus) */
  cols?: number;
  /** close menu automatically after an action (default true) */
  autoClose?: boolean;
  /** key-ids that act on the menu instead of closing it, e.g. AC */
  onCancel?: () => void;
  /** use letters A,B,C for items 10.. (grid menus) */
  hotkeys?: string[];
  /** called on ◀ (submenu back) */
  onBack?: () => void;
  /** explicit page sizes (e.g. [4,2,2]) */
  pageSizes?: number[];
}

const DIGIT: Record<string, number> = { D1: 1, D2: 2, D3: 3, D4: 4, D5: 5, D6: 6, D7: 7, D8: 8, D9: 9, D0: 0 };
const LETTER_KEYS: Record<string, string> = { NEG: 'A', DMS: 'B', INV: 'C', SIN: 'D', COS: 'E', TAN: 'F' };

/** Numbered list menu with pages, as on the calculator. */
export class MenuScreen implements Screen {
  page = 0;
  sel = 0;
  constructor(private app: AppApi, public items: MenuItem[], private o: MenuOpts = {}) {}
  get per() { return this.o.perPage ?? (this.o.cols ? 12 : this.o.title ? 3 : 4); }
  get pages() { return this.o.pageSizes ? this.o.pageSizes.length : Math.max(1, Math.ceil(this.items.length / this.per)); }
  start(page: number) {
    if (!this.o.pageSizes) return page * this.per;
    return this.o.pageSizes.slice(0, page).reduce((a, b) => a + b, 0);
  }
  size(page: number) { return this.o.pageSizes ? this.o.pageSizes[page] : this.per; }

  choose(i: number) {
    const it = this.items[i];
    if (!it) return;
    if (this.o.autoClose !== false) this.app.pop();
    it.action();
    this.app.refresh();
  }
  onTap(act: string) {
    if (act.startsWith('mi:')) this.choose(parseInt(act.slice(3), 10));
    else if (act === 'up') this.move(-1);
    else if (act === 'down') this.move(1);
  }
  move(d: number) {
    if (this.o.cols) {
      // grid: move selection
      this.sel = (this.sel + d * this.o.cols + this.items.length) % this.items.length;
      this.page = Math.floor(this.sel / this.per);
      return;
    }
    this.page = (this.page + d + this.pages) % this.pages;
    this.sel = this.start(this.page);
  }
  onKey(p: Press) {
    const k = p.key;
    if (k === 'AC') { this.app.pop(); this.o.onCancel?.(); return; }
    if (k === 'UP') return this.move(-1);
    if (k === 'DOWN') return this.move(1);
    if (k === 'LEFT') {
      if (this.o.cols) { this.sel = (this.sel - 1 + this.items.length) % this.items.length; this.page = Math.floor(this.sel / this.per); return; }
      if (this.o.onBack) { this.app.pop(); this.o.onBack(); }
      return;
    }
    if (k === 'RIGHT' && this.o.cols) { this.sel = (this.sel + 1) % this.items.length; this.page = Math.floor(this.sel / this.per); return; }
    if (k === 'EQ' && this.o.cols) return this.choose(this.sel);
    if (k === 'EQ') return this.choose(this.sel);
    if (k === 'OPTN' && !p.shift) { this.app.pop(); return; }
    let n: number | undefined = DIGIT[k];
    if (n === undefined && this.o.hotkeys) {
      const L = LETTER_KEYS[k];
      if (L) n = this.o.hotkeys.indexOf(L) + 1 || undefined;
    }
    if (n === undefined || n === 0) return;
    if (this.o.cols) {
      const i = this.page * this.per + n - 1;
      if (i < this.items.length) this.choose(i);
      return;
    }
    const i = this.start(this.page) + n - 1;
    if (n <= this.size(this.page) && i < this.items.length) this.choose(i);
  }
  render(): View {
    const start = this.start(this.page);
    const its = this.items.slice(start, start + this.size(this.page));
    let h = '';
    if (this.o.title) h += `<div class="mtitle">${this.o.title}</div>`;
    const label = (i: number) => (this.o.hotkeys && i >= 9 ? this.o.hotkeys[i] : String(i + 1));
    if (this.o.cols) {
      h += `<div class="mgrid" style="--cols:${this.o.cols}">` + its.map((it, j) =>
        `<span class="mi${start + j === this.sel ? ' sel' : ''}" data-act="mi:${start + j}"><b>${label(j)}</b>:${it.label}</span>`).join('') + '</div>';
    } else {
      h += '<div class="mlist">' + its.map((it, j) =>
        `<div class="mi${start + j === this.sel ? ' sel' : ''}" data-act="mi:${start + j}"><span class="mn">${j + 1}</span>:<span class="ml">${it.label}</span>${it.checked ? '<span class="mv">◆</span>' : ''}${it.value !== undefined ? `<span class="mv">${it.value}</span>` : ''}</div>`).join('') + '</div>';
    }
    const scroll = this.pages > 1
      ? `<div class="scrollbar"><div class="thumb" style="top:${(this.page / this.pages) * 100}%;height:${100 / this.pages}%"></div></div>` : '';
    return { html: h + scroll, cls: 'menu', ind: { up: this.pages > 1, down: this.pages > 1 } };
  }
}

/** Simple choice submenu helper: options with ◆ on the current one */
export function choiceMenu<T>(app: AppApi, title: string, opts: [string, T][], cur: T, set: (v: T) => void, back?: () => void) {
  app.push(new MenuScreen(app, opts.map(([label, v]) => ({ label, checked: v === cur, action: () => { set(v); app.save(); } })), { title, onBack: back }));
}

/** Screen that asks for a number 0-9 (Fix / Sci digits) */
export class DigitPrompt implements Screen {
  constructor(private app: AppApi, private title: string, private sub: string, private done: (n: number) => void, private allowZero = true) {}
  onKey(p: Press) {
    if (p.key === 'AC') { this.app.pop(); return; }
    const n = DIGIT[p.key];
    if (n === undefined || (!this.allowZero && n === 0)) return;
    this.app.pop();
    this.done(n);
    this.app.save();
  }
  render(): View { return { html: `<div class="mtitle">${this.title}</div><div class="prompt">${this.sub}</div>`, cls: 'menu' }; }
}
