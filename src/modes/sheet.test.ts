import { SheetModel, textRow, shiftRow, parseRange, cellText, numRow, key } from './sheet';
import { EvalCtx } from '../math/evaluator';
import { CalcError, Num, num } from '../math/value';
import { renderRow } from '../editor/render';

const vars: Record<string, Num> = {};
const mk = (auto = true) => {
  const flag = { auto };
  const m = new SheetModel(extra => ({ angle: 'D', complex: false, getVar: v => vars[v] ?? num(0), rnd: x => x, ...extra } as EvalCtx), () => flag.auto);
  return { m, flag };
};
const T = textRow;
const val = (m: SheetModel, name: string) => {
  const c = 'ABCDE'.indexOf(name[0]), r = parseInt(name.slice(1), 10) - 1;
  const v = m.value(r, c);
  return v instanceof CalcError ? v.kind : v?.re;
};
const put = (m: SheetModel, name: string, s: string) => m.input(parseInt(name.slice(1), 10) - 1, 'ABCDE'.indexOf(name[0]), T(s));
const errKind = (f: () => void) => { try { f(); } catch (e) { return (e as CalcError).kind; } return 'none'; };
const txt = (r: ReturnType<typeof T>) => renderRow(r, { linear: true }).replace(/<[^>]+>/g, '');

describe('Hoja de cálculo', () => {
  it('constants and formulas (manual Ej. 1)', () => {
    const { m } = mk();
    put(m, 'A1', '7×5'); put(m, 'A2', '7×6'); put(m, 'A3', 'A2+7'); put(m, 'B1', '=A1+7');
    expect(val(m, 'A1')).toBe(35);
    expect(val(m, 'A3')).toBe(49);
    expect(val(m, 'B1')).toBe(42);
    expect(m.get(2, 0)!.k).toBe('const');
    // A3 is a constant: changing A2 does not change it, but formulas are recalculated
    put(m, 'A2', '1'); put(m, 'A1', '100');
    expect(val(m, 'A3')).toBe(49);
    expect(val(m, 'B1')).toBe(107);
  });

  it('Sum / Min / Max / Mean with ranges (Ej. 3)', () => {
    const { m } = mk();
    put(m, 'A1', '35'); put(m, 'A2', '42'); put(m, 'A3', '49');
    put(m, 'A4', '=[Sum(]A1:A3)');
    expect(val(m, 'A4')).toBe(126);
    put(m, 'B1', '=[Min(]A1:A3)'); put(m, 'B2', '=[Max(]A3:A1)'); put(m, 'B3', '=[Mean(]A1:A3)');
    expect([val(m, 'B1'), val(m, 'B2'), val(m, 'B3')]).toEqual([35, 49, 42]);
    // empty cells are ignored in ranges
    put(m, 'C1', '=[Mean(]A1:A10)');
    expect(val(m, 'C1')).toBe(63); // (35+42+49+126)/4
    // a range outside a function is a syntax error
    expect(errKind(() => put(m, 'C2', '=A1:A3'))).toBe('ERROR Sintaxis');
    expect(errKind(() => put(m, 'C2', '=[Sum(]A1)'))).toBe('ERROR Sintaxis');
    expect(m.get(1, 2)).toBeUndefined();
  });

  it('implicit multiplication, absolute refs and variables', () => {
    const { m } = mk();
    vars.A = num(10);
    put(m, 'A1', '4');
    put(m, 'B1', '=2A1-3');
    put(m, 'B2', '=$A$1+A');
    expect(val(m, 'B1')).toBe(5);
    expect(val(m, 'B2')).toBe(14);
    expect(errKind(() => put(m, 'B3', '=A1+$'))).toBe('ERROR Sintaxis');
    expect(errKind(() => put(m, 'B3', '=A1=2'))).toBe('ERROR Sintaxis');
  });

  it('empty referenced cells count as 0; errors propagate as ERROR', () => {
    const { m } = mk();
    put(m, 'A1', '=B1+1');
    expect(val(m, 'A1')).toBe(1);
    put(m, 'A2', '=1÷B1');
    expect(val(m, 'A2')).toBe('ERROR Cálculo');
    put(m, 'A3', '=A2+1');
    expect(typeof val(m, 'A3')).toBe('string');
    put(m, 'B1', '2');
    expect(val(m, 'A2')).toBe(0.5);
    expect(val(m, 'A3')).toBe(1.5);
  });

  it('circular references give ERROR Redundante and are rejected', () => {
    const { m } = mk();
    expect(errKind(() => put(m, 'A1', '=A1'))).toBe('ERROR Redundante');
    expect(m.get(0, 0)).toBeUndefined();
    put(m, 'A1', '=B1+1');
    put(m, 'B1', '=C1');
    expect(errKind(() => put(m, 'C1', '=A1×2'))).toBe('ERROR Redundante');
    expect(errKind(() => put(m, 'C1', '=[Sum(]A1:B1)'))).toBe('ERROR Redundante');
    put(m, 'C1', '5');
    expect(val(m, 'A1')).toBe(6);
  });

  it('manual recalculation when Auto cálculo is Off', () => {
    const { m, flag } = mk(false);
    put(m, 'A1', '1');
    put(m, 'B1', '=A1×10');
    expect(val(m, 'B1')).toBe(10);
    put(m, 'A1', '2');
    expect(val(m, 'B1')).toBe(10);
    m.recalc();
    expect(val(m, 'B1')).toBe(20);
    flag.auto = true;
    put(m, 'A1', '3');
    expect(val(m, 'B1')).toBe(30);
  });

  it('shifts relative references; out of range parts become ?', () => {
    expect(txt(shiftRow(T('A1+7'), 2, 1))).toBe('B3+7');
    expect(txt(shiftRow(T('$A1+A$1+$A$1'), 3, 2))).toBe('$A4+C$1+$A$1');
    expect(txt(shiftRow(T('A1'), -1, 0))).toBe('A?');
    expect(txt(shiftRow(T('E1'), 0, 1))).toBe('?1');
  });

  it('copy & paste and cut & paste', () => {
    const { m } = mk();
    put(m, 'A1', '1'); put(m, 'A2', '2'); put(m, 'B3', '5');
    put(m, 'B1', '=A1+7');
    m.paste(0, 1, 2, 2, false); // B1 → C3: =B3+7
    expect(txt((m.get(2, 2) as any).row)).toBe('B3+7');
    expect(val(m, 'C3')).toBe(12);
    m.paste(0, 1, 1, 3, true); // cut B1 → D2, refs unchanged
    expect(m.get(0, 1)).toBeUndefined();
    expect(txt((m.get(1, 3) as any).row)).toBe('A1+7');
    // copying so that a reference leaves the sheet shows ERROR
    m.paste(1, 3, 1, 4, false); // D2 (=A1+7) → E2: =B1+7
    m.paste(1, 3, 1, 0, false); // → A2: =?1+7
    expect(val(m, 'A2')).toBe('ERROR Cálculo');
  });

  it('Rellen fórmula / Rellenar valor (Ej. 4, Ej. 5)', () => {
    const { m } = mk();
    put(m, 'A1', '35'); put(m, 'A2', '42'); put(m, 'A3', '49');
    m.fillFormula(T('2A1-3'), parseRange(T('B1:B3')));
    expect([val(m, 'B1'), val(m, 'B2'), val(m, 'B3')]).toEqual([67, 81, 95]);
    expect(txt((m.get(2, 1) as any).row)).toBe('2A3−3');
    m.fillValue(T('B1×3'), parseRange(T('C1:C3')));
    expect([val(m, 'C1'), val(m, 'C2'), val(m, 'C3')]).toEqual([201, 243, 285]);
    expect(m.get(0, 2)!.k).toBe('const');
    expect(errKind(() => parseRange(T('B1:B46')))).toBe('ERROR Rango');
    expect(errKind(() => parseRange(T('F1:F3')))).toBe('ERROR Rango');
    expect(errKind(() => parseRange(T('B1')))).toBe('ERROR Rango');
    expect(errKind(() => m.fillFormula(T('A1'), parseRange(T('A1:A3'))))).toBe('ERROR Redundante');
    expect(val(m, 'A1')).toBe(35);
  });

  it('memory: capacity and free space', () => {
    const { m } = mk();
    expect(m.free()).toBe(1700);
    put(m, 'A1', '5');
    put(m, 'B1', '=A1+7');
    expect(m.free()).toBe(1700 - 10 - (11 + 4));
    m.clear(0, 0);
    expect(m.free()).toBe(1700 - 15);
    expect(errKind(() => put(m, 'C1', '=' + '1+'.repeat(25) + '1'))).toBe('ERROR Memoria');
    m.clearAll();
    expect(m.cells.size).toBe(0);
    expect(key(44, 4)).toBe(224);
  });

  it('formats grid values compactly', () => {
    expect(cellText(35)).toBe('35');
    expect(cellText(0.1859)).toBe('0.1859');
    expect(cellText(1 / 3)).toBe('0.3333');
    expect(cellText(-2.5)).toBe('−2.5');
    expect(cellText(123456)).toBe('123456');
    expect(cellText(1234567).length).toBeLessThanOrEqual(6);
    expect(cellText(1e-7)).toBe('1ᴇ−7');
    expect(txt(numRow(-2.5))).toBe('−2.5');
  });
});
