import { tok, tpl, Row } from '../editor/model';
import { evaluate, EvalCtx } from './evaluator';
import { realHtml, decHtml, recognize } from './format';
import { defaultSettings } from '../settings';
import { Num, num } from './value';

const R = (...xs: (string | ReturnType<typeof tpl>)[]): Row => xs.flatMap((x): Row => (typeof x === 'string' ? splitTok(x) : [x]));
function splitTok(s: string) {
  // multi-char tokens are given in brackets: "[sin(]30)"
  const out = [] as ReturnType<typeof tok>[];
  const re = /\[([^\]]+)\]|(.)/g;
  let m;
  while ((m = re.exec(s))) out.push(tok(m[1] ?? m[2]));
  return out;
}
const vars: Record<string, Num> = {};
const ctx = (): EvalCtx => ({ angle: 'D', complex: false, getVar: v => vars[v] ?? num(0), rnd: x => x });
const S = defaultSettings();
const show = (row: Row, exact = true) => realHtml(evaluate(row, ctx()) as Num, S, exact).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

test('basic precedence', () => {
  expect(show(R('2+3×4'))).toBe('14');
  expect(show(R('[neg]2²'))).toBe('−4');
  expect(show(R('(1+1)', tpl('pow', [R('2+2')])))).toBe('16');
  expect(show(R('4×[sin(]30)×(30+10×3)'))).toBe('120');
});
test('fractions exact', () => {
  expect(show(R(tpl('frac', [R('2'), R('3')]), '+', tpl('frac', [R('1'), R('2')])))).toBe('7 6');
  expect(show(R('1÷3'))).toBe('1 3');
  expect(show(R('1÷3'), false)).toBe('0.3333333333');
  expect(show(R('0.1+0.2'))).toBe('3 10');
});
test('surds', () => {
  expect(show(R(tpl('sqrt', [R('2')]), '×3'))).toBe('3 √ 2');
  expect(show(R('2+', tpl('sqrt', [R('2')]), '×3'))).toBe('2+3 √ 2');
  expect(show(R('[sin(]45)'))).toBe('√ 2 2');
  expect(show(R('[π]÷6'))).toBe('π 6');
});
test('functions', () => {
  expect(show(R('[log(]1000)'))).toBe('3');
  expect(show(R('[log(]2,16)'))).toBe('4');
  expect(show(R('(5+3)!'))).toBe('40320');
  expect(show(R('10[nPr]4'))).toBe('5040');
  expect(show(R('10[nCr]4'))).toBe('210');
  expect(show(R('[GCD(]28,35)'))).toBe('7');
  expect(show(R('[LCM(]9,15)'))).toBe('45');
  expect(show(R('[Intg(][neg]3.5)'))).toBe('−4');
  expect(show(R('[Int(][neg]3.5)'))).toBe('−3');
  expect(show(R('150×20%'))).toBe('30');
  expect(show(R(tpl('root', [R('5'), R('32')])))).toBe('2');
});
test('calculus', () => {
  expect(show(R(tpl('integ', [R('[ln(][x])'), R('1'), R('[e]')])))).toBe('1');
  expect(show(R(tpl('sum', [R('[x]+1'), R('1'), R('5')])))).toBe('20');
  expect(show(R(tpl('prod', [R('[x]+1'), R('1'), R('5')])))).toBe('720');
});
test('decimal format', () => {
  expect(decHtml(1 / 7, S)).toBe('0.1428571429');
  expect(decHtml(123456789012, S).replace(/<[^>]+>/g, '')).toBe('1.23456789×1011');
  expect(decHtml(0.005, S)).toBe('0.005');
  expect(recognize(Math.sin(1))).toBeNull();
});
test('recurring', () => {
  expect(show(R('1.', tpl('rec', [R('021')]), '+2.', tpl('rec', [R('312')])))).toBe('10 3');
});

import { Editor } from '../editor/model';
test('fraction key takes the preceding term as numerator', () => {
  const e = new Editor();
  e.insertToks(['1', '+', '2', '3']);
  e.insertTpl('frac');
  expect(e.root.length).toBe(3);
  const f = e.root[2] as any;
  expect(f.rows[0].map((n: any) => n.v).join('')).toBe('23');
  expect(e.cursorRef().row).toBe(f.rows[1]);
  const g = new Editor();
  g.insertToks(['(', '1', '+', '2', ')']);
  g.insertTpl('frac');
  expect((g.root[0] as any).rows[0].length).toBe(5);
  const h = new Editor();
  h.insertToks(['2', '+']);
  h.insertTpl('frac');
  expect((h.root[2] as any).rows[0].length).toBe(0);
});
