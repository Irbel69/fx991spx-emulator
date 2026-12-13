import { polyRoots, solveLinear, quadExtremum, solveIneq, IneqResult } from './poly';
import { Num, num, fromQ } from './value';
import { Q } from './rational';
import { exToNumber } from './exact';

const n = (v: number) => fromQ(Q.of(v));
const fr = (a: number, b: number) => fromQ(new Q(BigInt(a), BigInt(b)));
const ex = (x: Num) => {
  if (!x.ex) return null;
  const e = x.ex;
  return e.k === 's' ? `${e.a.n}/${e.a.d}+${e.b.n}/${e.b.d}r${e.r}` : 'pi';
};

test('simultaneous 2x2 (manual: x+2y=3, 2x+3y=4)', () => {
  const r = solveLinear([[n(1), n(2)], [n(2), n(3)]], [n(3), n(4)]);
  expect(r.kind).toBe('one');
  if (r.kind === 'one') { expect(r.x.map(v => v.re)).toEqual([-1, 2]); }
});
test('simultaneous exact fractions', () => {
  const r = solveLinear([[n(2), n(1)], [n(1), n(-1)]], [n(1), n(1)]);
  if (r.kind !== 'one') throw new Error();
  expect(ex(r.x[0])).toBe('2/3+0/1r1');
  expect(ex(r.x[1])).toBe('-1/3+0/1r1');
});
test('simultaneous none / infinite', () => {
  expect(solveLinear([[n(1), n(1)], [n(2), n(2)]], [n(1), n(3)]).kind).toBe('none');
  expect(solveLinear([[n(1), n(1)], [n(2), n(2)]], [n(1), n(2)]).kind).toBe('inf');
  expect(solveLinear([[num(Math.PI), n(1)], [num(2 * Math.PI), n(2)]], [n(1), n(2)]).kind).toBe('inf');
});
test('3 unknowns', () => {
  const r = solveLinear([[n(1), n(1), n(1)], [n(1), n(-1), n(1)], [n(2), n(1), n(-1)]], [n(6), n(2), n(1)]);
  if (r.kind !== 'one') throw new Error();
  expect(r.x.map(v => v.re)).toEqual([1, 2, 3]);
});

test('quadratic manual: x²+2x−2=0 → −1±√3, extremum (−1,−3)', () => {
  const r = polyRoots([n(1), n(2), n(-2)]);
  expect(r).toHaveLength(2);
  expect(ex(r[0])).toBe('-1/1+1/1r3');
  expect(ex(r[1])).toBe('-1/1+-1/1r3');
  const [x, y] = quadExtremum(n(1), n(2), n(-2));
  expect([x.re, y.re]).toEqual([-1, -3]);
});
test('quadratic 2x²+x−3=0 → 1, −3/2', () => {
  const r = polyRoots([n(2), n(1), n(-3)]);
  expect(r.map(v => v.re)).toEqual([1, -1.5]);
  expect(ex(r[1])).toBe('-3/2+0/1r1');
});
test('quadratic double root and complex', () => {
  expect(polyRoots([n(1), n(-2), n(1)]).map(v => v.re)).toEqual([1]);
  const c = polyRoots([n(1), n(2), n(5)]);
  expect(c.map(v => [v.re, v.im])).toEqual([[-1, 2], [-1, -2]]);
  expect(polyRoots([n(1), n(2), n(5)], { complex: false })).toHaveLength(0);
});
test('quadratic with surd over denominator (x²−x−1 → (1±√5)/2)', () => {
  const r = polyRoots([n(1), n(-1), n(-1)]);
  expect(ex(r[0])).toBe('1/2+1/2r5');
});
test('leading zero is an error', () => {
  expect(() => polyRoots([n(0), n(1), n(1)])).toThrow();
});
test('cubic with rational roots', () => {
  const r = polyRoots([n(1), n(-6), n(11), n(-6)]);
  expect(r.map(v => v.re)).toEqual([3, 2, 1]);
  r.forEach(v => expect(v.ex).toBeTruthy());
});
test('cubic 3x³+3x²−x: roots 0 and (−3±√21)/6 exact', () => {
  const r = polyRoots([n(3), n(3), n(-1), n(0)]);
  expect(r).toHaveLength(3);
  expect(ex(r[0])).toBe('-1/2+1/6r21');
  expect(r[1].re).toBe(0);
  expect(ex(r[2])).toBe('-1/2+-1/6r21');
});
test('cubic with triple root and complex pair', () => {
  expect(polyRoots([n(1), n(-3), n(3), n(-1)]).map(v => v.re)).toEqual([1]);
  const r = polyRoots([n(1), n(0), n(0), n(-1)]); // x³ = 1
  expect(r[0].re).toBe(1);
  expect(r[1].re).toBeCloseTo(-0.5, 12);
  expect(r[1].im).toBeCloseTo(Math.sqrt(3) / 2, 12);
  expect(r[2].im).toBeCloseTo(-Math.sqrt(3) / 2, 12);
});
test('cubic irrational roots numeric', () => {
  const r = polyRoots([n(1), n(0), n(-2), n(-2)]);
  const real = r.filter(v => v.im === 0);
  expect(real).toHaveLength(1);
  expect(real[0].re ** 3 - 2 * real[0].re - 2).toBeCloseTo(0, 10);
});
test('quartic biquadratic exact (x⁴−5x²+6 → ±√3, ±√2)', () => {
  const r = polyRoots([n(1), n(0), n(-5), n(0), n(6)]);
  expect(r.map(v => v.re)).toEqual([Math.sqrt(3), Math.sqrt(2), -Math.sqrt(2), -Math.sqrt(3)].map(x => expect.closeTo(x, 12)) as any);
  r.forEach(v => expect(v.ex && exToNumber(v.ex)).toBeCloseTo(v.re, 12));
});
test('quartic with rational roots', () => {
  const r = polyRoots([n(1), n(-10), n(35), n(-50), n(24)]);
  expect(r.map(v => v.re)).toEqual([4, 3, 2, 1]);
});
test('quartic (x²+1)² complex double', () => {
  const r = polyRoots([n(1), n(0), n(2), n(0), n(1)]);
  expect(r.map(v => [v.re, v.im])).toEqual([[0, 1], [0, -1]]);
});
test('fraction coefficients', () => {
  const r = polyRoots([fr(1, 2), fr(-5, 6), fr(1, 3)]); // (x−1)(x−2/3)/2
  expect(r.map(v => ex(v))).toEqual(['1/1+0/1r1', '2/3+0/1r1']);
});

const desc = (r: IneqResult) => r.kind !== 'parts' ? r.kind : r.parts.map(p =>
  `${p.lo ? p.lo.re.toFixed(4) + (p.loIncl ? '≤' : '<') : ''}x${p.hi ? (p.hiIncl ? '≤' : '<') + p.hi.re.toFixed(4) : ''}`).join(', ');

test('inequality manual: x²+2x−3<0 → −3<x<1', () => {
  expect(desc(solveIneq([n(1), n(2), n(-3)], '<'))).toBe('-3.0000<x<1.0000');
});
test('inequality manual: 3x³+3x²−x>0', () => {
  const r = solveIneq([n(3), n(3), n(-1), n(0)], '>');
  expect(desc(r)).toBe('-1.2638<x<0.0000, 0.2638<x');
  if (r.kind === 'parts') expect(ex(r.parts[0].lo!)).toBe('-1/2+-1/6r21');
});
test('inequality special cases', () => {
  expect(desc(solveIneq([n(1), n(0), n(0)], '≧'))).toBe('all');
  expect(desc(solveIneq([n(1), n(0), n(0)], '<'))).toBe('none');
  expect(desc(solveIneq([n(1), n(0), n(0)], '≦'))).toBe('0.0000≤x≤0.0000');
  expect(desc(solveIneq([n(1), n(0), n(0)], '>'))).toBe('x<0.0000, 0.0000<x');
  expect(desc(solveIneq([n(1), n(0), n(1)], '>'))).toBe('all');
  expect(desc(solveIneq([n(-1), n(0), n(1)], '≧'))).toBe('-1.0000≤x≤1.0000');
  // (x−1)²(x−2) ≥ 0 → x = 1, 2 ≤ x
  expect(desc(solveIneq([n(1), n(-4), n(5), n(-2)], '≧'))).toBe('1.0000≤x≤1.0000, 2.0000≤x');
  expect(desc(solveIneq([n(1), n(0), n(-5), n(0), n(4)], '≦'))).toBe('-2.0000≤x≤-1.0000, 1.0000≤x≤2.0000');
});
