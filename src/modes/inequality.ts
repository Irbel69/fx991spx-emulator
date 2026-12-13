// Inecuación mode: polynomial inequalities of degree 2–4.
import { AppApi, Screen, View, Press } from '../core';
import { Num, CalcError } from '../math/value';
import { decHtml } from '../math/format';
import { solveIneq, IneqOp, IneqResult } from '../math/poly';
import { mathInput } from '../settings';
import { MenuScreen } from '../ui/menu';
import { CoefScreen, RangePrompt, rootHtml } from './eqcommon';
import { polyLines, polyTemplate } from './equation';

const OPS: IneqOp[] = ['>', '<', '≧', '≦'];

export class InequalityMode extends CoefScreen {
  n = 0;
  op: IneqOp = '>';
  prompt: RangePrompt;

  constructor(app: AppApi) {
    super(app);
    this.prompt = new RangePrompt(app, 'Polinomio', 'Grado?', 2, 4, n => this.askOp(n), true);
  }

  askOp(n: number) {
    const app = this.app;
    app.push(new MenuScreen(app, OPS.map(op => ({
      label: polyTemplate(n, op + '0').replace(/x/g, '<i>x</i>'),
      action: () => { this.n = n; this.op = op; this.reset(); },
    }))));
  }

  count() { return this.n + 1; }
  layout() {
    return { lines: polyLines(this.n, this.op + '0'), header: polyTemplate(this.n, this.op + '0'), size: this.n === 4 ? '3.9cqw' : '4.3cqw' };
  }
  optn() {
    const app = this.app;
    app.push(new MenuScreen(app, [{
      label: 'Polinomio',
      action: () => app.push(new RangePrompt(app, 'Polinomio', 'Grado?', 2, 4, n => this.askOp(n))),
    }]));
  }

  onKey(p: Press) {
    if (!this.n) { this.prompt.onKey(p); return; }
    super.onKey(p);
  }
  onTap(act: string) {
    if (!this.n) { this.prompt.onTap(act); return; }
    super.onTap(act);
  }
  render(): View {
    if (!this.n) return this.prompt.render();
    return super.render();
  }

  solve() {
    try {
      const r = solveIneq(this.vals, this.op);
      this.app.push(new IneqResultScreen(this.app, r));
    } catch (e) {
      if (e instanceof CalcError) this.app.error(e.kind, () => {}, () => {});
      else throw e;
    }
  }
}

/** Textual form of a solution set, e.g. ["x<−1", "2<x"]; vals: bound values in order */
export function ineqText(r: IneqResult, fmt: (n: Num) => string): string[] {
  if (r.kind === 'all') return ['Todos los reales'];
  if (r.kind === 'none') return ['Sin solución'];
  const x = '<i>x</i>';
  return r.parts.map(p => {
    if (p.lo && p.hi && p.loIncl && p.hiIncl && p.lo.re === p.hi.re) return `${x}=${fmt(p.lo)}`;
    let t = '';
    if (p.lo) t += fmt(p.lo) + (p.loIncl ? '≦' : '&lt;');
    t += x;
    if (p.hi) t += (p.hiIncl ? '≦' : '&lt;') + fmt(p.hi);
    return t;
  });
}

export class IneqResultScreen implements Screen {
  scroll = 0;
  constructor(private app: AppApi, private r: IneqResult) {}
  onKey(p: Press) {
    const k = p.key;
    if (k === 'AC' || (k === 'EQ' && !p.shift)) { this.app.pop(); return; }
    if (k === 'RIGHT' || k === 'DOWN') this.scroll = Math.min(this.scroll + 1, 8);
    if (k === 'LEFT' || k === 'UP') this.scroll = Math.max(0, this.scroll - 1);
  }
  render(): View {
    const s = this.app.settings;
    const r = this.r;
    if (r.kind !== 'parts') return { html: `<div class="ineq-msg">${ineqText(r, () => '')[0]}</div>`, cls: 'calc' };
    if (!mathInput(s) || s.io === 'MD') {
      // linear form: "a<x<b, c<x" followed by the values of the letters
      const names: string[] = [];
      const vals: Num[] = [];
      const fmt = (n: Num) => { const l = 'abcdefgh'[vals.length]; names.push(l); vals.push(n); return `<i>${l}</i>`; };
      const head = ineqText(r, fmt).join(',');
      const rows = vals.map((v, i) => `<div class="ineq-row"><span><i>${names[i]}</i>=</span><span>${decHtml(v.re, s)}</span></div>`);
      const all = [`<div class="ineq-head">${head}</div>`, ...rows];
      const first = Math.min(this.scroll, Math.max(0, all.length - 4));
      return { html: `<div class="ineq-lin">${all.slice(first, first + 4).join('')}</div>`, cls: 'calc', ind: { down: first + 4 < all.length, up: first > 0 } };
    }
    const txt = ineqText(r, n => rootHtml(n, s, true)).join(', ');
    return {
      html: `<div class="ineq-sol"><div class="ineq-scroll" style="margin-left:${-Math.min(this.scroll, 2 * r.parts.length) * 20}cqw">${txt}</div></div>`,
      cls: 'calc',
    };
  }
}

export const inequalityMode = (app: AppApi): Screen => new InequalityMode(app);
