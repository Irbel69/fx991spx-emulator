import { AppApi, Screen, View, Indicators, ModeInfo, Press } from './core';
import { Settings, defaultSettings, mathInput } from './settings';
import { Value, num, ZERO, Num, dimErr } from './math/value';
import { EvalCtx } from './math/evaluator';
import { openConfig, openReset, ResetKind } from './ui/config';
import { MODES } from './modes';
import { HomeMenu } from './ui/home';

const STORE = 'fx991spx-state-v1';

export class App implements AppApi {
  settings: Settings = defaultSettings();
  vars = new Map<string, Value>();
  ans: Value = ZERO();
  preAns: Value = ZERO();
  stack: Screen[] = [];
  modeId = 'calc';
  shift = false;
  alpha = false;
  sto = false;
  on = true;

  constructor(private lcdBody: HTMLElement, private lcdInd: HTMLElement, private lcdRoot: HTMLElement) {
    this.load();
    this.setMode(this.modeId);
  }

  // ---------- state persistence ----------
  save() {
    try {
      const vars: Record<string, Value> = {};
      this.vars.forEach((v, k) => (vars[k] = stripEx(v)));
      localStorage.setItem(STORE, JSON.stringify({ settings: this.settings, vars, ans: stripEx(this.ans), mode: this.modeId }));
    } catch { /* ignore */ }
  }
  load() {
    try {
      const raw = localStorage.getItem(STORE);
      if (!raw) return;
      const st = JSON.parse(raw);
      this.settings = { ...defaultSettings(), ...st.settings };
      for (const [k, v] of Object.entries(st.vars ?? {})) this.vars.set(k, v as Value);
      if (st.ans) this.ans = st.ans;
      if (st.mode && MODES.some(m => m.id === st.mode)) this.modeId = st.mode;
    } catch { /* ignore */ }
  }

  // ---------- AppApi ----------
  getVar(name: string): Value {
    if (name === 'Ans') return this.ans;
    if (name === 'PreAns') return this.preAns;
    const v = this.vars.get(name);
    if (v) return v;
    if (name.startsWith('Mat') || name.startsWith('Vct')) throw dimErr();
    return ZERO();
  }
  setVar(name: string, v: Value) { this.vars.set(name, v); this.save(); }
  setAns(v: Value) { this.preAns = this.ans; this.ans = v; this.save(); }
  mNonZero() { const m = this.vars.get('M'); return !!m && m.t === 'n' && (m.re !== 0 || m.im !== 0); }

  push(s: Screen) { this.stack.push(s); this.refresh(); }
  pop() {
    if (this.stack.length > 1) this.stack.pop();
    this.stack[this.stack.length - 1].onResume?.();
    this.refresh();
  }
  setMode(id: string) {
    const m = MODES.find(m => m.id === id) ?? MODES[0];
    this.modeId = m.id;
    this.shift = this.alpha = this.sto = false;
    this.stack = [m.create(this)];
    this.save();
    this.refresh();
  }
  error(kind: string, back?: () => void, cancel?: () => void) {
    this.push(new ErrorScreen(this, kind, back, cancel));
  }
  message(html: string, after?: () => void) { this.push(new MessageScreen(this, html, after)); }
  evalCtx(extra: Partial<EvalCtx> = {}): EvalCtx {
    const s = this.settings;
    return {
      angle: s.angle,
      complex: this.modeId === 'cmplx',
      getVar: n => this.getVar(n),
      rnd: x => rndDisplay(x, s),
      ...extra,
    };
  }

  // ---------- key handling ----------
  key(id: string) {
    if (!this.on) {
      if (id === 'ON') { this.on = true; this.lcdRoot.classList.remove('off'); this.refresh(); }
      return;
    }
    if (id === 'SHIFT') { this.shift = !this.shift; this.alpha = false; this.refresh(); return; }
    if (id === 'ALPHA') { this.alpha = !this.alpha; this.shift = false; this.refresh(); return; }
    const p: Press = { key: id, shift: this.shift, alpha: this.alpha };
    this.shift = false; this.alpha = false;

    if (id === 'ON') {
      // ON while running: back to the mode's initial screen
      this.stack = this.stack.slice(0, 1);
      this.sto = false;
      this.stack[0].onKey({ key: 'AC', shift: false, alpha: false });
      this.refresh();
      return;
    }
    if (p.shift && id === 'AC') { this.off(); return; }
    if (!p.shift && !p.alpha && id === 'MENU') {
      // MENU toggles the home screen
      if (this.top() instanceof HomeMenu) this.pop();
      else this.push(new HomeMenu(this));
      return;
    }
    if (p.shift && id === 'MENU') { openConfig(this); return; }
    if (p.shift && id === 'D9') { openReset(this, k => this.reset(k)); return; }
    if (p.shift && id === 'OPTN') { this.message('QR Code<br><span class="small">No disponible en el emulador</span>'); return; }
    try {
      this.top().onKey(p);
    } catch (e) {
      console.error(e);
      this.error('ERROR Sintaxis');
    }
    this.refresh();
  }
  tap(act: string) {
    this.top().onTap?.(act);
    this.refresh();
  }
  top() { return this.stack[this.stack.length - 1]; }

  off() {
    this.on = false;
    this.save();
    this.lcdRoot.classList.add('off');
    this.lcdBody.innerHTML = '';
    this.lcdInd.innerHTML = '';
  }
  reset(k: ResetKind) {
    if (k === 'setup' || k === 'all') { const c = this.settings.contrast; this.settings = defaultSettings(); this.settings.contrast = c; }
    if (k === 'memory' || k === 'all') { this.vars.clear(); this.ans = ZERO(); this.preAns = ZERO(); }
    const mode = k === 'all' ? 'calc' : this.modeId;
    this.setMode(mode);
    this.save();
  }

  // ---------- rendering ----------
  refresh() {
    if (!this.on) return;
    const v: View = this.top().render();
    this.lcdBody.className = 'lcd-body ' + (v.cls ?? '') + (this.settings.multiFont === 'small' ? ' smallfont' : '');
    this.lcdBody.innerHTML = v.html;
    this.lcdRoot.style.setProperty('--contrast', String(this.settings.contrast));
    this.renderInd(v.ind ?? {});
  }
  renderInd(over: Partial<Indicators>) {
    const s = this.settings;
    const mode = MODES.find(m => m.id === this.modeId)!;
    const ind: Indicators = {
      S: this.shift, A: this.alpha, M: this.mNonZero(), STO: this.sto, RCL: false,
      mode: modeInd(mode), cplx: this.modeId === 'cmplx' || this.modeId === 'eqn' ? (s.complexFmt === 'a+bi' ? '<i>i</i>' : '∠') : '',
      angle: s.angle, fmt: s.numFmt.k === 'Fix' ? 'FIX' : s.numFmt.k === 'Sci' ? 'SCI' : '',
      math: mathInput(s), up: false, down: false, disp: false, eng: s.engSym, simp: s.simplify === 'manual',
      ...over,
    };
    const sp = (on: boolean | string, txt: string, cls = '') => `<span class="ind ${cls} ${on ? 'on' : ''}">${txt}</span>`;
    this.lcdInd.innerHTML =
      sp(ind.S, 'S', 'sh') + sp(ind.A, 'A', 'al') + sp(ind.M, 'M') + sp(ind.STO, 'STO') + sp(ind.RCL, 'RCL') +
      sp(!!ind.mode, ind.mode || 'STAT') + sp(!!ind.cplx, ind.cplx || 'i') + sp(ind.eng, 'E') + sp(ind.simp, 'Simp') +
      sp(true, ind.angle === 'D' ? 'D' : ind.angle === 'R' ? 'R' : ind.angle === 'G' ? 'G' : '', 'ang') +
      sp(!!ind.fmt, ind.fmt || 'FIX') + sp(ind.math, '<span class="mathind">√<span>▫</span>/</span>') + sp(ind.disp, 'Disp') +
      sp(ind.up, '▲') + sp(ind.down, '▼') + '<span class="batt"></span>';
  }
}

function modeInd(m: ModeInfo): string {
  return ({ cmplx: '', basen: '', mat: '', vct: '', stat: 'STAT', dist: '', sheet: '', table: '', eqn: '', ineq: '', verif: '' } as Record<string, string>)[m.id] ?? '';
}

function stripEx(v: Value): Value {
  if (v.t !== 'n') return v;
  return { t: 'n', re: v.re, im: v.im };
}

/** Rnd(): round to the displayed digits */
export function rndDisplay(x: number, s: Settings): number {
  const f = s.numFmt;
  if (f.k === 'Fix') return Number(x.toFixed(f.n));
  if (f.k === 'Sci') return Number(x.toPrecision(f.n || 10));
  return Number(x.toPrecision(10));
}

// ---------- utility screens ----------
class ErrorScreen implements Screen {
  constructor(private app: App, private kind: string, private back?: () => void, private cancel?: () => void) {}
  onKey(p: Press) {
    if (p.key === 'AC') { this.app.pop(); this.cancel?.(); return; }
    if (p.key === 'LEFT' || p.key === 'RIGHT') { this.app.pop(); (this.back ?? this.cancel)?.(); }
  }
  render(): View {
    return {
      html: `<div class="err"><div class="err-t">${this.kind}</div><div class="err-h">[AC] :Cancelar<br>[◀][▶]:Ir</div></div>`,
      cls: 'menu',
    };
  }
}
class MessageScreen implements Screen {
  constructor(private app: App, private html: string, private after?: () => void) {}
  onKey(_p: Press) { this.app.pop(); this.after?.(); }
  onTap() { this.app.pop(); this.after?.(); }
  render(): View { return { html: `<div class="msg" data-act="x">${this.html}</div>`, cls: 'menu' }; }
}

export type { Num };
export { num };
