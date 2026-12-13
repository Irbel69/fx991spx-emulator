import { describe, it, expect } from 'vitest';
import { tok, Row } from '../editor/model';
import { evaluate, EvalCtx } from '../math/evaluator';
import { num, asReal, Value } from '../math/value';
import { StatCalc, StatRow, rewritePostfix, STAT_VARS, STAT_POSTFIX, STAT_FUNCS } from './stat';
import { quartiles, regression, estX, estY, distP, distQ, distR, phi } from '../math/stats';
import { fitNum } from './statui';

const rows = (xs: number[], ys?: number[], fs?: number[]): StatRow[] =>
  xs.map((x, i) => ({ x, y: ys ? ys[i] : 0, f: fs ? fs[i] : 1 }));
const close = (a: number, b: number, digits = 9) => expect(Math.abs(a - b)).toBeLessThan(0.5 * 10 ** -digits * Math.max(1, Math.abs(b)));

/** evaluate a row of tokens in the STAT calculation context */
function statEval(calc: StatCalc, codes: string[]): number {
  const row: Row = rewritePostfix(codes.map(c => tok(c)));
  const ctx: EvalCtx = {
    angle: 'D', complex: false, getVar: () => num(0), rnd: x => x,
    extVar: n => (n in STAT_VARS ? num(calc.get(n)) : undefined),
    extFunc: (n: string, a: Value[]) => (n in STAT_FUNCS || (n.endsWith('(') && n.slice(0, -1) in STAT_POSTFIX) ? num(calc.func(n, asReal(a[0]))) : undefined),
  };
  return asReal(evaluate(row, ctx));
}

describe('one-variable statistics', () => {
  it('manual screenshot: 170,173,179', () => {
    const c = new StatCalc('1var', rows([170, 173, 179]), false);
    expect(c.get('st:x̄')).toBe(174);
    expect(c.get('st:Σx')).toBe(522);
    expect(c.get('st:Σx²')).toBe(90870);
    expect(c.get('st:σ²x')).toBe(14);
    close(c.get('st:σx'), 3.741657387);
    expect(c.get('st:s²x')).toBe(21);
    expect(c.get('st:n')).toBe(3);
  });
  it('Ej. 2: frequencies, mean = 3, quartiles', () => {
    const c = new StatCalc('1var', rows([1, 2, 3, 4, 5], undefined, [1, 2, 3, 2, 1]), true);
    expect(c.get('st:x̄')).toBe(3);
    expect(c.get('st:n')).toBe(9);
    expect(c.get('st:Med')).toBe(3);
    expect(c.get('st:Q1')).toBe(2);
    expect(c.get('st:Q3')).toBe(4);
    expect(c.get('st:minX')).toBe(1);
    expect(c.get('st:maxX')).toBe(5);
  });
  it('Ej. 5: 2▶t and P(Ans)', () => {
    const c = new StatCalc('1var', rows([1, 2, 3, 4, 5], undefined, [1, 2, 3, 2, 1]), true);
    const t = statEval(c, ['2', 'st:▶t']);
    close(t, -0.8660254038);
    expect(c.func('st:P(', t)).toBe(0.19324);
  });
  it('quartiles of even-sized data', () => {
    expect(quartiles({ x: [1, 2, 3, 4, 5, 6, 7, 8] })).toEqual({ q1: 2.5, med: 4.5, q3: 6.5 });
    expect(quartiles({ x: [7] })).toEqual({ q1: 7, med: 7, q3: 7 });
  });
  it('stat variables usable in expressions (x̄+1)', () => {
    const c = new StatCalc('1var', rows([170, 173, 179]), false);
    expect(statEval(c, ['st:x̄', '+', '1'])).toBe(175);
    expect(statEval(c, ['2', 'st:n'])).toBe(6);
  });
  it('y variables are not available in 1-variable', () => {
    const c = new StatCalc('1var', rows([1, 2]), false);
    expect(() => c.get('st:Σy')).toThrow();
  });
  it('no data → error', () => {
    const c = new StatCalc('1var', [], false);
    expect(() => c.get('st:x̄')).toThrow();
  });
});

describe('regression', () => {
  it('manual screenshot: y=a+b·ln(x) of (170,66),(173,68),(179,75)', () => {
    const c = new StatCalc('log', rows([170, 173, 179], [66, 68, 75]), false);
    close(c.get('st:a'), -852.1627746, 7);
    close(c.get('st:b'), 178.6897969, 7);
    close(c.get('st:r'), 0.9919863213);
  });
  it('Ej. 3 / Ej. 4: log regression and ŷ(160)', () => {
    const c = new StatCalc('log', rows([20, 110, 200, 290], [3150, 7310, 8800, 9310]), false);
    expect(c.get('st:r').toFixed(3)).toBe('0.998');
    expect(c.get('st:a').toFixed(3)).toBe('-3857.984');
    expect(c.get('st:b').toFixed(3)).toBe('2357.532');
    expect(statEval(c, ['1', '6', '0', 'st:ŷ']).toFixed(3)).toBe('8106.898');
  });
  it('linear regression and estimators', () => {
    const c = new StatCalc('lin', rows([1, 2, 3, 4], [3, 5, 7, 9]), false);
    expect(c.get('st:a')).toBe(1);
    expect(c.get('st:b')).toBe(2);
    expect(c.get('st:r')).toBe(1);
    expect(statEval(c, ['5', 'st:ŷ'])).toBe(11);
    expect(statEval(c, ['1', '1', 'st:x̂'])).toBe(5);
    // postfix binds tighter than ×: 2×5ŷ = 22
    expect(statEval(c, ['2', '×', '5', 'st:ŷ'])).toBe(22);
    expect(statEval(c, ['(', '2', '+', '3', ')', 'st:ŷ'])).toBe(11);
  });
  it('quadratic regression', () => {
    // y = 1 + 2x + 3x²
    const xs = [-2, -1, 0, 1, 2, 3];
    const c = new StatCalc('quad', rows(xs, xs.map(x => 1 + 2 * x + 3 * x * x)), false);
    close(c.get('st:a'), 1); close(c.get('st:b'), 2); close(c.get('st:c'), 3);
    close(statEval(c, ['1', '7', 'st:x̂1']), 2);
    close(statEval(c, ['1', '7', 'st:x̂2']), -8 / 3);
    expect(() => c.get('st:r')).toThrow();
  });
  it('exponential, power, inverse, ab^x fits recover parameters', () => {
    const xs = [1, 2, 3, 4, 5];
    const e = regression('exp', { x: xs, y: xs.map(x => 2 * Math.exp(0.5 * x)) });
    close(e.a, 2); close(e.b, 0.5); close(e.r!, 1);
    const ab = regression('abx', { x: xs, y: xs.map(x => 3 * 1.5 ** x) });
    close(ab.a, 3); close(ab.b, 1.5);
    const pw = regression('pow', { x: xs, y: xs.map(x => 4 * x ** 1.7) });
    close(pw.a, 4); close(pw.b, 1.7);
    const iv = regression('inv', { x: xs, y: xs.map(x => 2 + 6 / x) });
    close(iv.a, 2); close(iv.b, 6);
    close(estY('pow', pw, 2), 4 * 2 ** 1.7);
    close(estX('abx', ab, 3 * 1.5 ** 2.5), 2.5);
  });
  it('frequencies weight the regression', () => {
    const a = new StatCalc('lin', rows([1, 2, 2, 3], [2, 3, 3, 5]), false);
    const b = new StatCalc('lin', rows([1, 2, 3], [2, 3, 5], [1, 2, 1]), true);
    close(a.get('st:a'), b.get('st:a')); close(a.get('st:b'), b.get('st:b')); close(a.get('st:r'), b.get('st:r'));
  });
});

describe('normal distribution functions P Q R', () => {
  it('values', () => {
    expect(distP(0)).toBe(0.5);
    expect(distQ(1)).toBe(0.34134);
    expect(distQ(-1)).toBe(0.34134);
    expect(distR(1.96)).toBe(0.025);
    close(phi(1.96), 0.9750021048517795, 12);
  });
});

describe('cell formatting', () => {
  it('truncates to the cell width', () => {
    expect(fitNum(170)).toBe('170');
    expect(fitNum(0.126776)).toBe('0.1267');
    expect(fitNum(3.741657387)).toBe('3.7416');
    expect(fitNum(-3857.984)).toBe('−3857');
    expect(fitNum(1234567)).toBe('1.23ᴇ6');
    expect(fitNum(-0.000012345)).toBe('−1ᴇ−5');
  });
});
