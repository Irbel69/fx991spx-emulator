import { AppApi, Screen, Press } from '../core';
import { defaultSettings } from '../settings';
import { Value, Num, Mat, Vec, ZERO, dimErr, mat, vec } from '../math/value';
import { EvalCtx } from '../math/evaluator';
import { matrixMode, vectorMode, MatVecMode, CellEditor, AnsScreen, KMenu, cellText, echelon } from './matrix';

/** Minimal AppApi double that keeps a screen stack, like App */
function fakeApp() {
  const vars = new Map<string, Value>();
  const errors: string[] = [];
  const stack: Screen[] = [];
  const app: AppApi & { stack: Screen[]; errors: string[]; vars: Map<string, Value> } = {
    settings: defaultSettings(),
    stack, errors, vars,
    getVar(name: string): Value {
      if (name === 'Ans') return app.ans;
      const v = vars.get(name);
      if (v) return v;
      if (name.startsWith('Mat') || name.startsWith('Vct')) throw dimErr();
      return ZERO();
    },
    setVar(name: string, v: Value) { vars.set(name, v); },
    ans: ZERO(), preAns: ZERO(),
    setAns(v: Value) { app.preAns = app.ans; app.ans = v; },
    push(s: Screen) { stack.push(s); },
    pop() { if (stack.length > 1) stack.pop(); stack[stack.length - 1].onResume?.(); },
    setMode() {}, modeId: 'mat',
    error(kind: string) { errors.push(kind); },
    message() {},
    evalCtx(extra: Partial<EvalCtx> = {}): EvalCtx {
      return { angle: app.settings.angle, complex: false, getVar: n => app.getVar(n), rnd: x => x, ...extra };
    },
    refresh() {}, save() {},
    sto: false,
    mNonZero: () => false,
  };
  return app;
}
type FakeApp = ReturnType<typeof fakeApp>;

const top = (app: FakeApp) => app.stack[app.stack.length - 1];
function press(app: FakeApp, ...keys: string[]) {
  for (const k of keys) {
    const p: Press = k.startsWith('S+') ? { key: k.slice(2), shift: true, alpha: false } : { key: k, shift: false, alpha: false };
    top(app).onKey(p);
  }
}
/** type a number with the keypad: "-1.5" → NEG D1 DOT D5 */
const digits = (s: string) => [...s].map(ch => (ch === '-' ? 'NEG' : ch === '.' ? 'DOT' : 'D' + ch));
function enter(app: FakeApp, ...nums: number[]) {
  for (const n of nums) press(app, ...digits(String(n)), 'EQ');
}
const md = (v: Value) => (v as Mat).d.map(r => r.map(x => +x.toPrecision(10)));
const vd = (v: Value) => (v as Vec).d.map(x => +x.toPrecision(10));

function start(kind: 'mat' | 'vct') {
  const app = fakeApp();
  const mode = (kind === 'mat' ? matrixMode : vectorMode)(app) as MatVecMode;
  app.stack.push(mode);
  return { app, mode };
}

/** OPTN 1 (Definir) <n> (variable) then the dimension keys and the elements */
function defineMat(app: FakeApp, letter: number, rows: number, cols: number, els: number[]) {
  press(app, 'OPTN', 'D1', 'D' + letter, 'D' + rows, 'D' + cols);
  enter(app, ...els);
}

describe('Matriz mode (manual p. 30-31)', () => {
  it('starts with the define list, dims dialogs and editor; computes MatA×MatB', () => {
    const { app, mode } = start('mat');
    expect(mode.render().html).toContain('Definir matriz');
    expect(mode.render().html).toContain('MatA');
    press(app, 'D1', 'D2', 'D2');
    expect(top(app)).toBeInstanceOf(CellEditor);
    expect(top(app).render().html).toContain('MatA=');
    enter(app, 2, 1, 1, 1);
    expect(md(app.getVar('MatA'))).toEqual([[2, 1], [1, 1]]);
    // OPTN 1 (Definir matriz) 2 (MatB) 2 2 — straight from the editor
    defineMat(app, 2, 2, 2, [2, -1, -1, 2]);
    expect(md(app.getVar('MatB'))).toEqual([[2, -1], [-1, 2]]);
    press(app, 'AC');
    expect(top(app)).toBe(mode);
    press(app, 'OPTN', 'D3', 'MUL', 'OPTN', 'D4', 'EQ');
    expect(top(app)).toBeInstanceOf(AnsScreen);
    expect(md(app.getVar('MatAns'))).toEqual([[3, 0], [1, 1]]);
    expect(top(app).render().html).toContain('MatAns=');
  });

  describe('examples', () => {
    let app: FakeApp, mode: MatVecMode;
    beforeEach(() => {
      ({ app, mode } = start('mat'));
      press(app, 'AC'); // leave the initial define list
      app.setVar('MatA', mat([[2, 1], [1, 1]]));
      app.setVar('MatB', mat([[1, 0, -1], [0, -1, 1]]));
      app.setVar('MatC', mat([[1, 2, 3], [4, 5, 6], [7, 8, 9]]));
    });
    const calc = (...keys: string[]) => { press(app, 'AC', ...keys, 'EQ'); return top(app); };

    it('Det(MatA) = 1', () => {
      calc('OPTN', 'DOWN', 'D2', 'OPTN', 'D3', 'RP');
      expect(top(app)).toBe(mode);
      expect((app.ans as Num).re).toBe(1);
      expect(mode.render().html).toContain('Det(MatA)');
    });
    it('Identity(2)+MatA', () => {
      calc('OPTN', 'DOWN', 'D4', 'D2', 'RP', 'ADD', 'OPTN', 'D3');
      expect(mode.render().html).toContain('Identity(');
      expect(md(app.getVar('MatAns'))).toEqual([[3, 1], [1, 2]]);
    });
    it('Trn(MatB)', () => {
      calc('OPTN', 'DOWN', 'D3', 'OPTN', 'D4', 'RP');
      expect(md(app.getVar('MatAns'))).toEqual([[1, 0], [0, -1], [-1, 1]]);
    });
    it('MatA⁻¹, MatA², MatA³', () => {
      calc('OPTN', 'D3', 'INV');
      expect(md(app.getVar('MatAns'))).toEqual([[1, -1], [-1, 2]]);
      press(app, 'AC');
      calc('OPTN', 'D3', 'SQ');
      expect(md(app.getVar('MatAns'))).toEqual([[5, 3], [3, 2]]);
      press(app, 'AC');
      calc('OPTN', 'D3', 'S+SQ');
      expect(md(app.getVar('MatAns'))).toEqual([[13, 8], [8, 5]]);
    });
    it('Abs(MatB) element-wise', () => {
      calc('S+LP', 'OPTN', 'D4', 'RP');
      expect(mode.render().html).toContain('Abs(MatB)');
      expect(md(app.getVar('MatAns'))).toEqual([[1, 0, 1], [0, 1, 1]]);
    });
    it('Ref(MatC) uses partial pivoting like the calculator; Rref(MatC)', () => {
      calc('OPTN', 'DOWN', 'DOWN', 'D1', 'OPTN', 'D5', 'RP');
      const r = app.getVar('MatAns') as Mat;
      expect(md(r)).toEqual([[1, +(8 / 7).toPrecision(10), +(9 / 7).toPrecision(10)], [0, 1, 2], [0, 0, 0]]);
      // the cells are cut to 6 characters: 1.1428 1.2857
      const html = top(app).render().html;
      expect(html).toContain('>1.1428<');
      expect(html).toContain('>1.2857<');
      press(app, 'AC');
      calc('OPTN', 'DOWN', 'DOWN', 'D2', 'OPTN', 'D5', 'RP');
      expect(md(app.getVar('MatAns'))).toEqual([[1, 0, -1], [0, 1, 2], [0, 0, 0]]);
    });
    it('ERROR Dimensión on mismatched or undefined matrices', () => {
      calc('OPTN', 'D3', 'ADD', 'OPTN', 'D4');
      expect(app.errors).toEqual(['ERROR Dimensión']);
      calc('OPTN', 'D6');
      expect(app.errors).toEqual(['ERROR Dimensión', 'ERROR Dimensión']);
    });
    it('MatAns screen: operator keys continue with MatAns', () => {
      calc('OPTN', 'D3');
      expect(top(app)).toBeInstanceOf(AnsScreen);
      press(app, 'ADD');
      expect(top(app)).toBe(mode);
      expect(mode.phase).toBe('edit');
      expect(mode.render().html).toContain('MatAns+');
      press(app, 'OPTN', 'D3', 'EQ');
      expect(md(app.getVar('MatAns'))).toEqual([[4, 2], [2, 2]]);
    });
    it('STO copies MatAns into MatD and opens its editor', () => {
      calc('OPTN', 'D3', 'SQ');
      press(app, 'STO');
      expect(app.sto).toBe(true);
      press(app, 'SIN'); // (MatD)
      expect(app.sto).toBe(false);
      expect(md(app.getVar('MatD'))).toEqual([[5, 3], [3, 2]]);
      expect(top(app)).toBeInstanceOf(CellEditor);
      expect((top(app) as CellEditor).name).toBe('MatD');
    });
    it('editor: arrows, expression input, AC cancels input then leaves', () => {
      press(app, 'OPTN', 'D2', 'D3'); // Editar matriz → MatC
      const ed = top(app) as CellEditor;
      expect(ed.name).toBe('MatC');
      press(app, 'DOWN', 'RIGHT');
      expect([ed.r, ed.c]).toEqual([1, 1]);
      press(app, 'D1', 'DIV', 'D4', 'EQ'); // 1÷4
      expect((app.getVar('MatC') as Mat).d[1][1]).toBe(0.25);
      expect([ed.r, ed.c]).toEqual([1, 2]);
      press(app, 'D7');
      expect(ed.input).not.toBeNull();
      press(app, 'AC');
      expect(ed.input).toBeNull();
      expect(top(app)).toBe(ed);
      press(app, 'AC');
      expect(top(app)).toBe(mode);
    });
    it('OPTN menu layout', () => {
      press(app, 'OPTN');
      const m = top(app) as KMenu;
      expect(m.items().map(i => i.label)).toEqual(['Definir matriz', 'Editar matriz', 'MatA', 'MatB', 'MatC', 'MatD']);
      expect(m.items(1).map(i => i.label)).toEqual(['MatAns', 'Determinante', 'Transpuesta', 'Identidad']);
      expect(m.items(2).slice(0, 2).map(i => i.label)).toEqual(['Form escalonada', 'F esc reducida']);
    });
  });
});

describe('Vector mode (manual p. 33-34)', () => {
  it('VctA + VctB through the define flow', () => {
    const { app, mode } = start('vct');
    expect(mode.render().html).toContain('Definir vector');
    press(app, 'D1', 'D2');
    expect(top(app).render().html).toContain('VctA=');
    enter(app, 1, 2);
    press(app, 'OPTN', 'D1', 'D2', 'D2');
    enter(app, 3, 4);
    press(app, 'AC', 'OPTN', 'D3', 'ADD', 'OPTN', 'D4', 'EQ');
    expect(top(app)).toBeInstanceOf(AnsScreen);
    expect(vd(app.getVar('VctAns'))).toEqual([4, 6]);
    expect(top(app).render().html).toContain('VctAns=');
  });

  describe('examples', () => {
    let app: FakeApp, mode: MatVecMode;
    beforeEach(() => {
      ({ app, mode } = start('vct'));
      press(app, 'AC');
      app.setVar('VctA', vec([1, 2]));
      app.setVar('VctB', vec([3, 4]));
      app.setVar('VctC', vec([2, -1, 2]));
    });
    const calc = (...keys: string[]) => { press(app, 'AC', ...keys, 'EQ'); return top(app); };

    it('dot product VctA•VctB = 11', () => {
      calc('OPTN', 'D3', 'OPTN', 'DOWN', 'D2', 'OPTN', 'D4');
      expect((app.ans as Num).re).toBe(11);
    });
    it('VctA × VctB is the cross product', () => {
      calc('OPTN', 'D3', 'MUL', 'OPTN', 'D4');
      expect(app.errors).toEqual([]);
      expect(vd(app.getVar('VctAns'))).toEqual([0, 0, -2]);
    });
    it('cross product inside an expression: 2(VctC×VctC)+VctC', () => {
      calc('D2', 'LP', 'OPTN', 'D5', 'MUL', 'OPTN', 'D5', 'RP', 'ADD', 'OPTN', 'D5');
      expect(vd(app.getVar('VctAns'))).toEqual([2, -1, 2]);
    });
    it('scalar × vector still works', () => {
      calc('D2', 'MUL', 'OPTN', 'D3');
      expect(vd(app.getVar('VctAns'))).toEqual([2, 4]);
    });
    it('Abs(VctC) = 3', () => {
      calc('S+LP', 'OPTN', 'D5', 'RP');
      expect((app.ans as Num).re).toBe(3);
    });
    it('Angle(VctA,VctB) = 10.305 (deg)', () => {
      calc('OPTN', 'DOWN', 'D3', 'OPTN', 'D3', 'S+RP', 'OPTN', 'D4', 'RP');
      expect(mode.render().html).toContain('Angle(VctA,VctB)');
      expect((app.ans as Num).re).toBeCloseTo(10.30484647, 7);
    });
    it('UnitV(VctB) = (0.6, 0.8)', () => {
      calc('OPTN', 'DOWN', 'D4', 'OPTN', 'D4', 'RP');
      expect(vd(app.getVar('VctAns'))).toEqual([0.6, 0.8]);
    });
    it('VctA + VctC → ERROR Dimensión', () => {
      calc('OPTN', 'D3', 'ADD', 'OPTN', 'D5');
      expect(app.errors).toEqual(['ERROR Dimensión']);
    });
    it('vector define dialog accepts 2 or 3', () => {
      press(app, 'OPTN', 'D1', 'D4', 'D3');
      expect(vd(app.getVar('VctD'))).toEqual([0, 0, 0]);
    });
  });
});

describe('helpers', () => {
  const S = defaultSettings();
  it('cellText cuts to 6 characters', () => {
    expect(cellText(8 / 7, S)).toBe('1.1428');
    expect(cellText(-1, S)).toBe('−1');
    expect(cellText(0, S)).toBe('0');
    expect(cellText(123456, S)).toBe('123456');
    expect(cellText(123456789, S)).toBe('1.23E8');
    expect(cellText(-123456789, S)).toBe('−1.2E8');
    expect(cellText(-2 / 3, S)).toBe('−0.666');
    expect(cellText(1.5e20, S)).toBe('1.5E20');
  });
  it('echelon handles zero columns', () => {
    expect(md(echelon(mat([[0, 1], [0, 2]]), true))).toEqual([[0, 1], [0, 0]]);
  });
});
