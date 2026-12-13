// Distribución mode: DP/DA Normal, Normal Inversa, DP/DA Binomial, DP/DA Poisson.
import { AppApi, Screen, View, Press, VAR_KEYS } from '../core';
import { Editor } from '../editor/model';
import { renderRow } from '../editor/render';
import { evaluate } from '../math/evaluator';
import { CalcError, asReal, num } from '../math/value';
import { decHtml } from '../math/format';
import { mathInput } from '../settings';
import { exprKey } from '../ui/exprinput';
import { MenuScreen, MenuItem } from '../ui/menu';
import { TableEditor, TableHost } from './statui';
import { normPD, normCD, invNorm, binomPD, binomCD, poissonPD, poissonCD } from '../math/stats';

export type DistKind = 'npd' | 'ncd' | 'inv' | 'bpd' | 'bcd' | 'ppd' | 'pcd';

export const DIST_LABELS: [DistKind, string][] = [
  ['npd', 'DP Normal'], ['ncd', 'DA Normal'], ['inv', 'Normal Inversa'], ['bpd', 'DP Binomial'],
  ['bcd', 'DA Binomial'], ['ppd', 'DP Poisson'], ['pcd', 'DA Poisson'],
];
const label = (k: DistKind) => DIST_LABELS.find(d => d[0] === k)![1];

/** input variables of each type: [key, display] */
const VARS: Record<DistKind, [string, string][]> = {
  npd: [['x', '<i>x</i>'], ['σ', '<i>σ</i>'], ['μ', '<i>μ</i>']],
  ncd: [['Inf', 'Inf'], ['Sup', 'Sup'], ['σ', '<i>σ</i>'], ['μ', '<i>μ</i>']],
  inv: [['Área', 'Área'], ['σ', '<i>σ</i>'], ['μ', '<i>μ</i>']],
  bpd: [['x', '<i>x</i>'], ['N', 'N'], ['p', '<i>p</i>']],
  bcd: [['x', '<i>x</i>'], ['N', 'N'], ['p', '<i>p</i>']],
  ppd: [['x', '<i>x</i>'], ['λ', '<i>λ</i>']],
  pcd: [['x', '<i>x</i>'], ['λ', '<i>λ</i>']],
};
const DEFAULTS: Record<string, number> = { x: 0, σ: 1, μ: 0, Inf: 0, Sup: 0, Área: 0, N: 0, p: 0, λ: 0 };

/** compute a distribution value from named parameters */
export function distCalc(kind: DistKind, v: Record<string, number>): number {
  switch (kind) {
    case 'npd': return normPD(v.x, v['σ'], v['μ']);
    case 'ncd': return normCD(v.Inf, v.Sup, v['σ'], v['μ']);
    case 'inv': return invNorm(v['Área'], v['σ'], v['μ']);
    case 'bpd': return binomPD(v.x, v.N, v.p);
    case 'bcd': return binomCD(v.x, v.N, v.p);
    case 'ppd': return poissonPD(v.x, v['λ']);
    case 'pcd': return poissonCD(v.x, v['λ']);
  }
}
const hasList = (k: DistKind) => k === 'bpd' || k === 'bcd' || k === 'ppd' || k === 'pcd';

/** validate the parameters only (list mode): throws when N, p, λ are out of range */
function checkParams(kind: DistKind, v: Record<string, number>) {
  if (kind === 'bpd' || kind === 'bcd') binomPD(0, v.N, v.p);
  else poissonPD(0, v['λ']);
}

interface ListRow { x: number; p?: number | 'ERROR' }

const MAX_LIST = 45;

export class DistMode implements Screen {
  kind: DistKind | null = null;
  list = false;
  sub: 'type' | 'method' | 'list' | 'vars' | 'result' = 'type';
  vals: Record<string, number> = { ...DEFAULTS };
  rows: ListRow[] = [];
  results = false;
  typeMenu: MenuScreen;
  methodMenu: MenuScreen;
  table: TableEditor;
  // variable input screen
  vi = 0;
  vtop = 0;
  ventry: Editor | null = null;
  // result
  value = 0;

  constructor(public app: AppApi) {
    this.typeMenu = this.makeTypeMenu(false);
    this.methodMenu = new MenuScreen(app, [
      { label: 'Lista', action: () => { this.list = true; this.sub = 'list'; this.table.reset(); } },
      { label: 'Variable', action: () => { this.list = false; this.openVars(); } },
    ], { autoClose: false });
    this.table = new TableEditor(app, this.host(), 4, 6);
  }

  makeTypeMenu(pushed: boolean): MenuScreen {
    const items: MenuItem[] = DIST_LABELS.map(([k, l]) => ({ label: l, action: () => this.setKind(k) }));
    return new MenuScreen(this.app, items, { pageSizes: [4, 3], autoClose: pushed });
  }
  setKind(k: DistKind) {
    this.kind = k;
    this.results = false;
    this.rows.forEach(r => (r.p = undefined));
    if (hasList(k)) { this.methodMenu.page = 0; this.methodMenu.sel = 0; this.sub = 'method'; }
    else { this.list = false; this.openVars(); }
  }
  openVars() { this.sub = 'vars'; this.vi = 0; this.vtop = 0; this.ventry = null; }

  private host(): TableHost {
    const self = this;
    return {
      cols: () => ['<i>x</i>', 'P'],
      rowCount: () => self.rows.length,
      maxRows: () => MAX_LIST,
      cell: (r, c) => {
        const row = self.rows[r];
        if (!row) return undefined;
        return c === 0 ? row.x : row.p;
      },
      editable: c => c === 0,
      set: (r, _c, v) => {
        if (r >= self.rows.length) self.rows.push({ x: v });
        else self.rows[r].x = v;
        self.clearResults();
      },
      del: r => { self.rows.splice(r, 1); self.clearResults(); },
      insert: r => { self.rows.splice(r, 0, { x: 0 }); self.clearResults(); },
    };
  }
  clearResults() { this.results = false; this.rows.forEach(r => (r.p = undefined)); }

  varList(): [string, string][] {
    const v = VARS[this.kind!];
    return this.list ? v.filter(([k]) => k !== 'x') : v;
  }

  // ---------- compute ----------
  execute() {
    const kind = this.kind!;
    if (this.list) {
      try { checkParams(kind, this.vals); } catch (e) { this.err(e); return; }
      for (const r of this.rows) {
        try { r.p = distCalc(kind, { ...this.vals, x: r.x }); } catch { r.p = 'ERROR'; }
      }
      this.results = true;
      this.sub = 'list';
      this.table.r = 0; this.table.c = 0; this.table.top = 0;
      return;
    }
    try { this.value = distCalc(kind, this.vals); } catch (e) { this.err(e); return; }
    this.app.setAns(num(this.value));
    this.sub = 'result';
  }
  err(e: unknown) {
    const kind = e instanceof CalcError ? e.kind : 'ERROR Cálculo';
    this.app.error(kind, () => {}, () => {});
  }

  // ---------- keys ----------
  onKey(p: Press) {
    const app = this.app, k = p.key, plain = !p.shift && !p.alpha;
    if (this.sub === 'type') { if (k !== 'AC' && k !== 'OPTN') this.typeMenu.onKey(p); return; }
    if (this.sub === 'method') { if (k !== 'AC' && k !== 'OPTN') this.methodMenu.onKey(p); return; }
    if (app.sto) {
      app.sto = false;
      const name = !p.shift ? VAR_KEYS[k] : undefined;
      if (!name) return;
      const v = this.sub === 'result' ? this.value : this.sub === 'list' ? this.table.current() : undefined;
      if (v !== undefined) app.setVar(name, num(v));
      return;
    }
    if (plain && k === 'OPTN' && !(this.sub === 'vars' && this.ventry) && !(this.sub === 'list' && this.table.entry)) { this.optn(); return; }
    if (this.sub === 'result') {
      if (plain && (k === 'EQ' || k === 'AC')) { this.openVars(); return; }
      if (plain && k === 'STO') { app.sto = true; }
      return;
    }
    if (this.sub === 'list') {
      if (this.table.key(p)) { return; }
      if (plain && k === 'EQ') { this.openVars(); return; }
      if (plain && k === 'STO') { if (this.table.current() !== undefined) app.sto = true; return; }
      return;
    }
    // variable input
    this.varsKey(p);
  }

  varsKey(p: Press) {
    const k = p.key, plain = !p.shift && !p.alpha;
    const vars = this.varList();
    if (this.ventry) {
      if (plain && k === 'EQ') { this.commitVar(1); return; }
      if (plain && k === 'AC') { this.ventry = null; return; }
      if (plain && (k === 'UP' || k === 'DOWN')) {
        if (this.ventry.vertical(k === 'UP' ? -1 : 1)) return;
        this.commitVar(k === 'UP' ? -1 : 1);
        return;
      }
      exprKey(this.ventry, p, {});
      return;
    }
    if (plain && k === 'EQ') { this.execute(); return; }
    if (plain && k === 'UP') { this.vi = (this.vi - 1 + vars.length) % vars.length; this.scrollVars(); return; }
    if (plain && k === 'DOWN') { this.vi = (this.vi + 1) % vars.length; this.scrollVars(); return; }
    if (plain && k === 'AC') { if (this.list) { this.sub = 'list'; } return; }
    if (plain && ['LEFT', 'RIGHT', 'DEL', 'STO', 'CALC', 'MPLUS'].includes(k)) return;
    const e = new Editor();
    if (exprKey(e, p, {})) this.ventry = e;
  }
  scrollVars() {
    if (this.vi < this.vtop) this.vtop = this.vi;
    if (this.vi >= this.vtop + 3) this.vtop = this.vi - 2;
  }
  commitVar(dir: 1 | -1) {
    const e = this.ventry!;
    const vars = this.varList();
    let v: number;
    try {
      if (e.isEmpty()) throw new CalcError('ERROR Sintaxis');
      v = asReal(evaluate(e.root, this.app.evalCtx({ complex: false })));
    } catch (err) {
      const kind = err instanceof CalcError ? err.kind : 'ERROR Sintaxis';
      this.app.error(kind, () => {}, () => { this.ventry = null; });
      return;
    }
    this.vals[vars[this.vi][0]] = v;
    this.ventry = null;
    if (dir > 0) { if (this.vi < vars.length - 1) this.vi++; }
    else this.vi = (this.vi - 1 + vars.length) % vars.length;
    this.scrollVars();
  }

  optn() {
    const app = this.app;
    const items: MenuItem[] = [{ label: 'Seleccion tipo', action: () => app.push(this.makeTypeMenu(true)) }];
    if (this.sub === 'list') {
      items.push({
        label: 'Editor', action: () => app.push(new MenuScreen(app, [
          { label: 'Insertar fila', action: () => this.table.insertRow() },
          { label: 'Borrar todo', action: () => { this.rows = []; this.clearResults(); this.table.reset(); } },
        ])),
      });
    }
    app.push(new MenuScreen(app, items));
  }

  onTap(act: string) {
    if (this.sub === 'type') this.typeMenu.onTap(act);
    else if (this.sub === 'method') this.methodMenu.onTap(act);
    else if (this.sub === 'list') this.table.tap(act);
    else if (this.sub === 'vars' && act.startsWith('dv:') && !this.ventry) this.vi = parseInt(act.slice(3), 10);
  }

  // ---------- render ----------
  render(): View {
    const s = this.app.settings;
    if (this.sub === 'type') return this.typeMenu.render();
    if (this.sub === 'method') return this.methodMenu.render();
    const name = label(this.kind!);
    if (this.sub === 'result') {
      const lab = this.kind === 'inv' ? '<i>x</i>=' : '<i>p</i>=';
      return { html: `<div class="line in">${lab}</div><div class="line out">${decHtml(this.value, s)}</div>`, cls: 'calc' };
    }
    if (this.sub === 'list') {
      const sc = this.table.scrollInd();
      const [a, ...b] = name.split(' ');
      return {
        html: `<div class="sd-ed sd-dist">${this.table.gridHtml()}<div class="sd-side"><div class="sd-name">${a}<br>${b.join(' ')}</div><div class="sd-val">${this.table.valueHtml()}</div></div></div>`,
        cls: 'sd-body',
        ind: { up: sc.up, down: sc.down },
      };
    }
    // variable input
    const vars = this.varList();
    const vis = vars.slice(this.vtop, this.vtop + 3);
    const linear = !mathInput(s);
    const rows = vis.map(([key, disp], j) => {
      const i = this.vtop + j;
      const sel = i === this.vi;
      let val: string;
      if (sel && this.ventry) val = renderRow(this.ventry.root, { linear, cursor: this.ventry.cursorRef() });
      else val = decHtml(this.vals[key], s);
      return `<div class="sd-vr${sel && !this.ventry ? ' sel' : ''}" data-act="dv:${i}"><span class="sd-vn">${disp}</span><span class="sd-vv">:${val}</span></div>`;
    }).join('');
    const more = vars.length > 3;
    const scroll = more ? `<div class="scrollbar"><div class="thumb" style="top:${(this.vtop / vars.length) * 100}%;height:${(3 / vars.length) * 100}%"></div></div>` : '';
    return {
      html: `<div class="mtitle sd-vt">${name}</div><div class="sd-vars">${rows}</div>${scroll}`,
      cls: 'menu sd-varbody',
      ind: { up: more && this.vtop > 0, down: more && this.vtop + 3 < vars.length },
    };
  }
}

export const distMode = (app: AppApi): Screen => new DistMode(app);
