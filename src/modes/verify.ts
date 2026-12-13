// Verificar mode: true/false judgement of (chained) equalities and inequalities.
import { AppApi, Screen, View, Press } from '../core';
import { Editor, Row, clone, tok } from '../editor/model';
import { renderRow } from '../editor/render';
import { evaluate, EvalCtx } from '../math/evaluator';
import { CalcError, synErr, asReal, num } from '../math/value';
import { mathInput } from '../settings';
import { exprKey, continuesWithAns } from '../ui/exprinput';
import { MenuScreen } from '../ui/menu';
import { RecallScreen } from './calc';

export const REL_OPS = ['=', '≠', '>', '<', '≥', '≤'];

/** Judge a row with one or more relational operators.
 *  Returns the truth value and the right-most side (used for continued judgements). */
export function verifyRow(row: Row, ctx: EvalCtx): { result: boolean; rhs: Row } {
  const parts: Row[] = [[]];
  const ops: string[] = [];
  for (const n of row) {
    if (n.t === 'tok' && REL_OPS.includes(n.v)) { ops.push(n.v); parts.push([]); }
    else parts[parts.length - 1].push(n);
  }
  if (!ops.length || parts.some(p => !p.length)) throw synErr();
  const lt = ops.some(o => o === '<' || o === '≤');
  const gt = ops.some(o => o === '>' || o === '≥');
  // relations must point the same way; ≠ cannot be combined with <, >, ≤, ≥
  if (lt && gt) throw synErr();
  if (ops.includes('≠') && (lt || gt)) throw synErr();
  const vals = parts.map(p => asReal(evaluate(p, ctx)));
  let result = true;
  for (let i = 0; i < ops.length; i++) {
    const a = vals[i], b = vals[i + 1];
    const eq = Math.abs(a - b) <= 1e-12 * Math.max(1, Math.abs(a), Math.abs(b));
    const o = ops[i];
    const ok = o === '=' ? eq : o === '≠' ? !eq : o === '<' ? a < b && !eq : o === '>' ? a > b && !eq : o === '≤' ? a < b || eq : a > b || eq;
    if (!ok) result = false;
  }
  return { result, rhs: clone(parts[parts.length - 1]) };
}

export class VerifyMode implements Screen {
  ed = new Editor();
  phase: 'edit' | 'result' = 'edit';
  row: Row = [];
  result = false;
  rhs: Row = [];

  constructor(public app: AppApi) {}

  onKey(p: Press) {
    const app = this.app, k = p.key, plain = !p.shift && !p.alpha;
    if (k === 'AC') { this.ed.clear(); this.phase = 'edit'; return; }
    if (plain && k === 'OPTN') { this.relMenu(); return; }
    if (p.shift && k === 'STO') { app.push(new RecallScreen(app, n => { this.ensureEdit(); this.ed.insertTok(n); })); return; }
    if (this.phase === 'result') {
      if (k === 'EQ' && !p.alpha) {
        if (this.result) {
          // continued judgement: right side of the judged expression followed by '='
          this.ed.load([...clone(this.rhs), tok('=')]);
          this.phase = 'edit';
        }
        return;
      }
      if (plain && (k === 'LEFT' || k === 'RIGHT' || k === 'DEL')) {
        this.ed.load(this.row, k !== 'LEFT');
        this.phase = 'edit';
        return;
      }
      if (continuesWithAns(p) && !(plain && k === 'DMS')) {
        this.ed.clear(); this.ed.insertTok('Ans'); this.phase = 'edit';
        exprKey(this.ed, p, { rel: true });
        return;
      }
      const ed = new Editor();
      if (exprKey(ed, p, { rel: true })) { this.ed = ed; this.phase = 'edit'; }
      return;
    }
    if (k === 'EQ' && !p.alpha) { this.execute(); return; }
    exprKey(this.ed, p, { rel: true });
  }

  ensureEdit() { if (this.phase === 'result') { this.ed.clear(); this.phase = 'edit'; } }

  execute() {
    if (this.ed.isEmpty()) return;
    const row = clone(this.ed.root);
    try {
      const r = verifyRow(row, this.app.evalCtx());
      this.row = row;
      this.result = r.result;
      this.rhs = r.rhs;
      this.app.setAns(num(r.result ? 1 : 0));
      this.phase = 'result';
    } catch (e) {
      if (!(e instanceof CalcError)) console.error(e);
      this.app.error(e instanceof CalcError ? e.kind : 'ERROR Sintaxis',
        () => { this.ed.load(row); this.phase = 'edit'; },
        () => { this.ed.clear(); this.phase = 'edit'; });
    }
  }

  relMenu() {
    const app = this.app;
    app.push(new MenuScreen(app, REL_OPS.map(o => ({ label: o, action: () => { this.ensureEdit(); this.ed.insertTok(o); } })), { cols: 2, perPage: 6 }));
  }

  render(): View {
    const linear = !mathInput(this.app.settings);
    const top = this.phase === 'edit'
      ? renderRow(this.ed.root, { linear, cursor: this.ed.cursorRef() })
      : renderRow(this.row, { linear });
    const bottom = this.phase === 'result' ? `<span class="vf-res">${this.result ? 'Verdadero' : 'Falso'}</span>` : '';
    return { html: `<div class="line in">${top}</div><div class="line out">${bottom}</div>`, cls: 'calc verify' + (linear ? ' linear' : '') };
  }
}

export const verifyMode = (app: AppApi): Screen => new VerifyMode(app);
