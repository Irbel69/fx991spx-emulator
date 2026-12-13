import { AppApi, Screen } from '../core';
import { defaultSettings } from '../settings';
import { Value, ZERO } from '../math/value';
import { equationMode } from './equation';
import { inequalityMode } from './inequality';
import { tableMode, tableXs } from './table';

function fakeApp(create: (a: AppApi) => Screen) {
  const vars = new Map<string, Value>();
  const msgs: string[] = [];
  const app: AppApi & { stack: Screen[]; msgs: string[]; top(): Screen; press(...k: string[]): void; text(): string } = {
    settings: defaultSettings(),
    getVar: n => vars.get(n) ?? ZERO(),
    setVar: (n, v) => { vars.set(n, v); },
    ans: ZERO(), preAns: ZERO(),
    setAns(v) { this.ans = v; },
    stack: [],
    msgs,
    push(s) { this.stack.push(s); },
    pop() { if (this.stack.length > 1) this.stack.pop(); this.top().onResume?.(); },
    setMode() {},
    modeId: 'x',
    error(kind) { msgs.push(String(kind)); this.stack.push({ onKey: () => this.pop(), render: () => ({ html: String(kind) }) }); },
    message(html) { msgs.push(html); this.stack.push({ onKey: () => this.pop(), render: () => ({ html }) }); },
    evalCtx(extra = {}) { return { angle: 'D', complex: false, getVar: (n: string) => app.getVar(n), rnd: (x: number) => x, ...extra }; },
    refresh() {}, save() {}, sto: false, mNonZero: () => false,
    top() { return this.stack[this.stack.length - 1]; },
    press(...keys: string[]) {
      for (const k of keys) {
        const shift = k.startsWith('S-'), alpha = k.startsWith('A-');
        this.top().onKey({ key: k.replace(/^[SA]-/, ''), shift, alpha });
      }
    },
    text() { return this.top().render().html.replace(/<[^>]+>/g, ' ').replace(/&lt;/g, '<').replace(/\s+/g, ' ').trim(); },
  };
  app.stack.push(create(app));
  return app;
}

test('Ecuación: x+2y=3, 2x+3y=4 (manual)', () => {
  const a = fakeApp(equationMode);
  expect(a.text()).toContain('Sist ec lineal');
  a.press('D1', 'D2');
  a.press('D1', 'EQ', 'D2', 'EQ', 'D3', 'EQ', 'D2', 'EQ', 'D3', 'EQ', 'D4', 'EQ');
  a.press('EQ');
  expect(a.text()).toBe('x = −1');
  a.press('DOWN');
  expect(a.text()).toBe('y = 2');
  a.press('EQ'); // back to editor
  expect(a.stack).toHaveLength(1);
});

test('Ecuación: x²+2x−2=0 (manual) gives −1±√3 and the minimum', () => {
  const a = fakeApp(equationMode);
  a.press('D2', 'D2');
  a.press('D1', 'EQ', 'D2', 'EQ', 'NEG', 'D2', 'EQ', 'EQ');
  expect(a.text()).toBe('x 1 = −1+ √ 3');
  a.press('DOWN');
  expect(a.text()).toBe('x 2 = −1− √ 3');
  a.press('DOWN');
  expect(a.text()).toBe('Mínimo x = −1');
  a.press('DOWN');
  expect(a.text()).toBe('Mínimo y = −3');
  a.press('SD');
  a.press('UP', 'UP', 'UP');
  a.press('SD');
  expect(a.text()).toBe('x 1 = 0.7320508076');
});

test('Ecuación: 2x²+x−3=0 and AC clears coefficients', () => {
  const a = fakeApp(equationMode);
  a.press('D2', 'D2', 'D2', 'EQ', 'D1', 'EQ', 'NEG', 'D3', 'EQ', 'EQ');
  expect(a.text()).toBe('x 1 = 1');
  a.press('DOWN');
  expect(a.text()).toBe('x 2 = − 3 2');
  a.press('AC', 'AC', 'EQ');
  expect(a.msgs).toContain('ERROR Cálculo');
});

test('Ecuación: complex roots and no solution messages', () => {
  const a = fakeApp(equationMode);
  a.press('D2', 'D2', 'D1', 'EQ', 'D2', 'EQ', 'D5', 'EQ', 'EQ');
  expect(a.text()).toBe('x 1 = −1+2 i');
  a.press('AC', 'OPTN', 'D1', 'D2');
  a.press('D1', 'EQ', 'D1', 'EQ', 'D1', 'EQ', 'D2', 'EQ', 'D2', 'EQ', 'D3', 'EQ', 'EQ');
  expect(a.msgs).toContain('Sin solución');
});

test('Inecuación: 3x³+3x²−x>0 (manual)', () => {
  const a = fakeApp(inequalityMode);
  a.press('D3', 'D1');
  expect(a.text()).toContain('ax³+bx²+cx+d>0');
  a.press('D3', 'EQ', 'D3', 'EQ', 'NEG', 'D1', 'EQ', 'EQ');
  expect(a.text()).toBe('−3− √ 21 6 < x <0, −3+ √ 21 6 < x');
});

test('Inecuación: x²+2x−3<0, x²≧0, x²<0', () => {
  const a = fakeApp(inequalityMode);
  a.press('D2', 'D2', 'D1', 'EQ', 'D2', 'EQ', 'NEG', 'D3', 'EQ', 'EQ');
  expect(a.text()).toBe('−3< x <1');
  a.press('AC', 'AC', 'OPTN', 'D1', 'D2', 'D3', 'D1', 'EQ', 'EQ');
  expect(a.text()).toBe('Todos los reales');
  a.press('AC', 'OPTN', 'D1', 'D2', 'D2', 'D1', 'EQ', 'EQ');
  expect(a.text()).toBe('Sin solución');
});

test('Inecuación linear output form', () => {
  const a = fakeApp(inequalityMode);
  a.settings.io = 'LL';
  a.press('D3', 'D1', 'D3', 'EQ', 'D3', 'EQ', 'NEG', 'D1', 'EQ', 'EQ');
  expect(a.text()).toBe('a < x < b , c < x a = −1.263762616 b = 0 c = 0.2637626158');
});

test('Tabla: manual example f=x²+1/2, g=x²−1/2, −1..1 step 0.5', () => {
  const a = fakeApp(tableMode);
  a.press('X', 'SQ', 'ADD', 'D1', 'FRAC', 'D2', 'EQ');
  a.press('X', 'SQ', 'SUB', 'D1', 'FRAC', 'D2', 'EQ');
  expect(a.text()).toContain('Rango tabla');
  a.press('NEG', 'D1', 'EQ', 'D1', 'EQ', 'D0', 'DOT', 'D5', 'EQ');
  expect(a.text()).toContain('Paso :0.5');
  a.press('EQ');
  expect(a.text()).toBe('x f ( x ) g ( x ) 1 −1 1.5 0.5 2 −0.5 0.75 −0.25 3 0 0.5 −0.5 4 0.5 0.75 −0.25');
  // edit x of the first row
  a.press('D3', 'EQ');
  expect(a.text()).toContain('1 3 9.5 8.5');
  // + fills value above plus step
  a.press('D9', 'EQ', 'ADD');
  expect(a.text()).toContain('2 9 81.5 80.5 3 9.5 90.75 89.75');
  a.press('AC');
  expect(a.text()).toContain('f( x )= x ²+ 1 2');
});

test('Tabla: ERROR Rango and row limits', () => {
  expect(tableXs(1, 45, 1, 45)).toHaveLength(45);
  expect(tableXs(1, 46, 1, 45)).toBeNull();
  expect(tableXs(1, 30, 1, 30)).toHaveLength(30);
  expect(tableXs(1, 31, 1, 30)).toBeNull();
  expect(tableXs(5, 1, 1, 30)).toBeNull();
  expect(tableXs(0, 1, 0.1, 30)).toEqual([0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1]);
  const a = fakeApp(tableMode);
  a.press('X', 'EQ', 'EQ', 'D1', 'EQ', 'D4', 'D0', 'EQ', 'EQ', 'EQ');
  expect(a.msgs).toContain('ERROR Rango');
});
