// Ecuación/Func mode: simultaneous linear equations (2–4 unknowns) and
// polynomial equations (degree 2–4).
import { AppApi, Screen, View, Press } from '../core';
import { Num, CalcError } from '../math/value';
import { solveLinear, polyRoots, quadExtremum } from '../math/poly';
import { MenuScreen } from '../ui/menu';
import { CoefScreen, RangePrompt, SolutionScreen, SolItem, Term, vx } from './eqcommon';

export type EqKind = 'simul' | 'poly';
const VARS = ['x', 'y', 'z', 't'];
const POW = ['', '<i>x</i>', '<i>x</i>²', '<i>x</i>³', '<i>x</i>⁴'];
const LETTERS = 'abcdefghijklmnopqrstu';

/** remembered between visits of the mode (like the calculator's memory) */
let memo: { kind: EqKind; n: number; vals: Num[] } | null = null;

/** Template of a polynomial, e.g. "ax²+bx+c=0" */
export function polyTemplate(n: number, rel = '=0'): string {
  const parts: string[] = [];
  for (let i = 0; i <= n; i++) {
    const p = n - i;
    parts.push(LETTERS[i] + (p === 0 ? '' : p === 1 ? 'x' : 'x' + '¹²³⁴'[p - 1]));
  }
  return parts.join('+') + rel;
}

/** term layout of a polynomial coefficient editor: three terms per line */
export function polyLines(n: number, rel: string): Term[][] {
  const terms: Term[] = [];
  for (let i = 0; i <= n; i++) terms.push({ i, after: POW[n - i] + (i === n ? rel : ''), signed: i > 0 });
  const lines: Term[][] = [];
  for (let i = 0; i < terms.length; i += 3) lines.push(terms.slice(i, i + 3));
  return lines;
}

export class EquationMode extends CoefScreen {
  kind: EqKind | null = null;
  n = 2;
  menu: MenuScreen;

  constructor(app: AppApi) {
    super(app);
    this.menu = new MenuScreen(app, this.typeItems(), { autoClose: false });
    if (memo) { this.kind = memo.kind; this.n = memo.n; this.vals = memo.vals; }
  }

  typeItems() {
    return [
      { label: 'Sist ec lineal', action: () => this.askN('simul') },
      { label: 'Polinómica', action: () => this.askN('poly') },
    ];
  }
  askN(kind: EqKind) {
    const title = kind === 'simul' ? 'Sist ec lineal' : 'Polinómica';
    const q = kind === 'simul' ? 'Número de incógnitas?' : 'Grado?';
    this.app.push(new RangePrompt(this.app, title, q, 2, 4, n => this.setType(kind, n)));
  }
  setType(kind: EqKind, n: number) {
    this.kind = kind;
    this.n = n;
    this.reset();
    this.save();
  }
  save() { if (this.kind) memo = { kind: this.kind, n: this.n, vals: this.vals }; }

  count() { return this.kind === 'simul' ? this.n * (this.n + 1) : this.n + 1; }

  layout() {
    const n = this.n;
    if (this.kind === 'simul') {
      const lines: Term[][] = [];
      for (let r = 0; r < n; r++) {
        const ln: Term[] = [];
        for (let j = 0; j < n; j++) ln.push({ i: r * (n + 1) + j, after: `<i>${VARS[j]}</i>${j === n - 1 ? '=' : ''}`, signed: j > 0 });
        ln.push({ i: r * (n + 1) + n });
        lines.push(ln);
      }
      return { lines, brace: true, size: n === 2 ? '3.8cqw' : n === 3 ? '3.4cqw' : '2.9cqw' };
    }
    return { lines: polyLines(n, '=0'), header: polyTemplate(n), size: '3.6cqw' };
  }

  optn() {
    this.app.push(new MenuScreen(this.app, this.typeItems()));
  }

  onKey(p: Press) {
    if (!this.kind) { this.menu.onKey(p); return; }
    super.onKey(p);
    this.save();
  }
  onTap(act: string) {
    if (!this.kind) { this.menu.onTap(act); return; }
    super.onTap(act);
  }
  render(): View {
    if (!this.kind) return this.menu.render();
    return super.render();
  }

  solve() {
    const app = this.app;
    try {
      const items = this.kind === 'simul' ? this.solveSimul() : this.solvePoly();
      if (items) app.push(new SolutionScreen(app, items));
    } catch (e) {
      if (e instanceof CalcError) app.error(e.kind, () => {}, () => {});
      else throw e;
    }
  }

  solveSimul(): SolItem[] | null {
    const n = this.n;
    const A: Num[][] = [], b: Num[] = [];
    for (let r = 0; r < n; r++) {
      A.push(this.vals.slice(r * (n + 1), r * (n + 1) + n));
      b.push(this.vals[r * (n + 1) + n]);
    }
    const res = solveLinear(A, b);
    if (res.kind === 'none') { this.app.message('Sin solución'); return null; }
    if (res.kind === 'inf') { this.app.message('Infinitas soluciones'); return null; }
    return res.x.map((v, i) => ({ label: `<i>${VARS[i]}</i>=`, value: v, allowSurd: false }));
  }

  solvePoly(): SolItem[] | null {
    const s = this.app.settings;
    const roots = polyRoots(this.vals, { complex: s.eqComplex });
    const items: SolItem[] = roots.map((v, i) => ({ label: vx(roots.length > 1 ? i + 1 : undefined), value: v }));
    if (!items.length && this.n !== 2) { this.app.message('Sin solución real'); return null; }
    if (this.n === 2) {
      const [a, b, c] = this.vals;
      const [x, y] = quadExtremum(a, b, c);
      const cap = a.re > 0 ? 'Mínimo' : 'Máximo';
      items.push({ label: '<i>x</i>=', value: x, caption: cap }, { label: '<i>y</i>=', value: y, caption: cap });
    }
    return items;
  }
}

export const equationMode = (app: AppApi): Screen => new EquationMode(app);
