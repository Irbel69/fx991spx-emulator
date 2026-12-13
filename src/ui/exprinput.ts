import { Editor, TplKind } from '../editor/model';
import { Press } from '../keys';

export interface ExprOpts {
  complex?: boolean;
  /** Base-N radix: A–F keys type hex digits, scientific functions disabled */
  base?: number;
  /** accept the ':' separator */
  multi?: boolean;
  /** allow relational '=' (CALC / SOLVE / Verificar) */
  rel?: boolean;
}

type Ins = string | { tpl: TplKind } | null;

const PLAIN: Record<string, Ins> = {
  FRAC: { tpl: 'frac' }, SQRT: { tpl: 'sqrt' }, SQ: '²', POW: { tpl: 'pow' }, LOGAB: { tpl: 'logab' }, LN: 'ln(',
  NEG: 'neg', DMS: 'dms', INV: '⁻¹', SIN: 'sin(', COS: 'cos(', TAN: 'tan(',
  LP: '(', RP: ')', ADD: '+', SUB: '-', MUL: '×', DIV: '÷',
  D0: '0', D1: '1', D2: '2', D3: '3', D4: '4', D5: '5', D6: '6', D7: '7', D8: '8', D9: '9', DOT: '.',
  EXP: { tpl: 'sci' }, ANS: 'Ans', INT: { tpl: 'integ' }, X: 'x',
};
const SHIFTED: Record<string, Ins> = {
  FRAC: { tpl: 'mixed' }, SQRT: { tpl: 'cbrt' }, SQ: '³', POW: { tpl: 'root' }, LOGAB: { tpl: 'pow10' }, LN: { tpl: 'exp' },
  NEG: 'log(', INV: '!', SIN: 'asin(', COS: 'acos(', TAN: 'atan(',
  LP: { tpl: 'abs' }, RP: ',', MUL: 'nPr', DIV: 'nCr', ADD: 'Pol(', SUB: 'Rec(',
  D0: 'Rnd(', DOT: 'Ran#', EXP: 'π', ANS: '%', INT: { tpl: 'diff' }, X: { tpl: 'sum' },
};
const ALPHAED: Record<string, Ins> = {
  FRAC: '÷R', SQRT: { tpl: 'rec' }, NEG: 'A', DMS: 'B', INV: 'C', SIN: 'D', COS: 'E', TAN: 'F',
  LP: 'Simp(', RP: 'x', SD: 'y', MPLUS: 'M', MUL: 'GCD(', DIV: 'LCM(', ADD: 'Int(', SUB: 'Intg(',
  DOT: 'RanInt#(', EXP: 'e', ANS: 'PreAns', CALC: '=', INT: ':', X: { tpl: 'prod' },
};

/** Keys that, pressed right after a result, continue the calculation with Ans */
export const CONTINUE_KEYS = new Set(['ADD', 'SUB', 'MUL', 'DIV', 'SQ', 'POW', 'INV', 'FRAC']);
export function continuesWithAns(p: Press): boolean {
  if (p.alpha) return p.key === 'FRAC';
  if (p.shift) return ['SQ', 'INV', 'MUL', 'DIV', 'ANS'].includes(p.key);
  return CONTINUE_KEYS.has(p.key) || p.key === 'DMS';
}

/** Insert / edit for a key press. Returns true if the key was consumed. */
export function exprKey(ed: Editor, p: Press, o: ExprOpts = {}): boolean {
  const k = p.key;
  if (!p.shift && !p.alpha) {
    if (k === 'LEFT') { ed.left(); return true; }
    if (k === 'RIGHT') { ed.right(); return true; }
    if (k === 'UP') return ed.vertical(-1);
    if (k === 'DOWN') return ed.vertical(1);
    if (k === 'DEL') { ed.del(); return true; }
  }
  if (p.shift && k === 'DEL') {
    // INS: in Math input wrap next; in linear toggle overwrite
    ed.wrapNext = !ed.wrapNext;
    return true;
  }
  let ins: Ins | undefined;
  if (o.base) {
    // Base-N: A-F letters are digits without ALPHA
    const hex: Record<string, string> = { NEG: 'A', DMS: 'B', INV: 'C', SIN: 'D', COS: 'E', TAN: 'F' };
    if (!p.shift && hex[k]) ins = hex[k];
    else if (p.shift || p.alpha) ins = p.alpha ? (['NEG', 'DMS', 'INV', 'SIN', 'COS', 'TAN', 'ANS', 'MPLUS', 'RP', 'SD', 'INT'].includes(k) ? ALPHAED[k] : undefined) : (['RP', 'ANS'].includes(k) ? SHIFTED[k] : undefined);
    else if (['FRAC', 'SQRT', 'SQ', 'POW', 'LOGAB', 'LN', 'DOT', 'EXP', 'INT', 'X', 'DMS'].includes(k)) ins = undefined;
    else ins = PLAIN[k];
    if (k === 'ANS' && p.shift) ins = undefined;
  } else if (p.alpha) ins = ALPHAED[k];
  else if (p.shift) ins = SHIFTED[k];
  else {
    ins = PLAIN[k];
    if (k === 'ENG' && o.complex) ins = 'i';
  }
  if (p.shift && k === 'ENG' && o.complex) ins = '∠';
  if (ins === '=' && !o.rel) return false;
  if (ins === ':' && !o.multi) return false;
  if (ins === undefined || ins === null) return false;
  if (typeof ins === 'string') {
    if (ed.wrapNext) ed.wrapNext = false;
    ed.insertTok(ins);
  } else ed.insertTpl(ins.tpl);
  return true;
}
