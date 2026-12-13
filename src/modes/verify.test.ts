import { verifyRow } from './verify';
import { EvalCtx } from '../math/evaluator';
import { CalcError, Num, num } from '../math/value';
import { tok, tpl, Row } from '../editor/model';

const vars: Record<string, Num> = { x: num(2) };
const ctx = (): EvalCtx => ({ angle: 'D', complex: false, getVar: v => vars[v] ?? num(0), rnd: x => x });
const T = (s: string): Row => {
  const out: Row = [];
  const re = /\[([^\]]+)\]|(.)/g;
  let m;
  while ((m = re.exec(s))) out.push(tok(m[1] ?? m[2]));
  return out;
};
const V = (r: Row) => verifyRow(r, ctx()).result;
const err = (r: Row) => { try { verifyRow(r, ctx()); } catch (e) { return (e as CalcError).kind; } return 'none'; };

describe('Verificar', () => {
  it('single relations', () => {
    expect(V([tok('4'), tok('='), tpl('sqrt', [T('16')])])).toBe(true);
    expect(V(T('4≠3'))).toBe(true);
    expect(V(T('[π]>3'))).toBe(true);
    expect(V(T('1+2≤5'))).toBe(true);
    expect(V(T('(3×6)<(2+6)×2'))).toBe(false);
    expect(V(T('0.1+0.2=0.3'))).toBe(true);
    expect(V(T('5≥6'))).toBe(false);
  });
  it('chained relations', () => {
    expect(V(T('1≤1<1+1'))).toBe(true);
    expect(V(T('3<[π]<4'))).toBe(true);
    expect(V(T('2²=2+2=4'))).toBe(true);
    expect(V(T('2+3=5≠2+5=8'))).toBe(false);
    expect(V(T('1<2<1'))).toBe(false);
  });
  it('identity with a variable and the right side for continued judgement', () => {
    const r = verifyRow(T('(x+1)(x+5)=x²+x+5x+5'), ctx());
    expect(r.result).toBe(true);
    expect(r.rhs.map(n => (n.t === 'tok' ? n.v : '')).join('')).toBe('x²+x+5x+5');
  });
  it('syntax errors', () => {
    expect(err(T('5≤6≥4'))).toBe('ERROR Sintaxis');
    expect(err(T('4<6≠8'))).toBe('ERROR Sintaxis');
    expect(err(T('1+2'))).toBe('ERROR Sintaxis');
    expect(err(T('=3'))).toBe('ERROR Sintaxis');
    expect(err(T('3='))).toBe('ERROR Sintaxis');
  });
});
