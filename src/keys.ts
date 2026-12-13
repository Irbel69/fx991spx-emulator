// Physical key layout of the fx-991SP X II (Iberia), row by row, with the
// legends printed above each key: shift (yellow), alpha (magenta),
// cplx (violet: Complejos mode), base (blue: Base-N mode).

export interface KeyDef {
  id: string;
  main: string;
  shift?: string;
  alpha?: string;
  cplx?: string;
  base?: string;
  kind?: 'func' | 'num' | 'op' | 'top' | 'red' | 'round';
  /** extra class for key shape (corner keys) */
  shape?: string;
  /** PC keyboard shortcuts */
  pc?: string[];
}

const B = '<b class="blk"></b>';          // filled box ■
const O = '<b class="box"></b>';          // empty box □
const X = '<i class="vx">x</i>';
const hex = (l: string) => `<span class="hex">${l}</span>`;
const fracIcon = (a: string, b: string) => `<span class="ifrac"><span>${a}</span><span>${b}</span></span>`;

export const ROUND_KEYS: KeyDef[] = [
  { id: 'SHIFT', main: '', shift: 'SHIFT', kind: 'round', pc: ['Shift'] },
  { id: 'ALPHA', main: '', alpha: 'ALPHA', kind: 'round', pc: ['Alt', 'Tab'] },
  { id: 'MENU', main: '', shift: '<span class="w">MENU</span> CONFIG', kind: 'round', pc: ['Home'] },
  { id: 'ON', main: '', shift: '<span class="w">ON</span>', kind: 'round' },
];

export const TOP_KEYS: KeyDef[] = [
  { id: 'OPTN', main: 'OPTN', shift: 'QR', kind: 'top', pc: ['o'] },
  { id: 'CALC', main: 'CALC', shift: 'SOLVE', alpha: '=', kind: 'top' },
  { id: 'INT', main: `<span class="iint">∫<span class="lims">${O}${O}</span></span>${B}`, shift: `<span class="ddx">${fracIcon('d', 'dx')}</span>${B}`, alpha: ':', kind: 'top' },
  { id: 'X', main: X, shift: `<span class="sig">Σ</span>${B}`, alpha: `<span class="sig">Π</span>${B}`, kind: 'top', pc: ['x'] },
];

export const ROWS: KeyDef[][] = [
  [
    { id: 'FRAC', main: fracIcon(B, O), shift: `${B}${fracIcon(O, O)}`, alpha: '<span class="rem">⌙</span>', kind: 'func' },
    { id: 'SQRT', main: `√${B}`, shift: `<sup>3</sup>√${B}`, alpha: `<span class="ovl">${B}</span>`, kind: 'func', pc: ['r'] },
    { id: 'SQ', main: `${X}<sup>2</sup>`, shift: `<i class="vx">x</i><sup>3</sup>`, base: 'DEC', kind: 'func', pc: ['q'] },
    { id: 'POW', main: `${X}<sup>${B}</sup>`, shift: `<sup>${B}</sup>√${O}`, base: 'HEX', kind: 'func', pc: ['^'] },
    { id: 'LOGAB', main: `log<sub>${B}</sub>${O}`, shift: `10<sup>${B}</sup>`, base: 'BIN', kind: 'func', pc: ['l'] },
    { id: 'LN', main: 'ln', shift: `<i class="vx">e</i><sup>${B}</sup>`, base: 'OCT', kind: 'func', pc: ['n'] },
  ],
  [
    { id: 'NEG', main: '(−)', shift: 'log', alpha: hex('A'), kind: 'func', pc: ['_'] },
    { id: 'DMS', main: '<span class="dmsk">°,,,</span>', shift: 'FACT', alpha: hex('B'), kind: 'func' },
    { id: 'INV', main: `${X}<sup>−1</sup>`, shift: '<i class="vx">x</i>!', alpha: hex('C'), kind: 'func', pc: ['!'] },
    { id: 'SIN', main: 'sen', shift: 'Arcsen', alpha: hex('D'), kind: 'func', pc: ['s'] },
    { id: 'COS', main: 'cos', shift: 'Arccos', alpha: hex('E'), kind: 'func', pc: ['c'] },
    { id: 'TAN', main: 'tan', shift: 'Arctan', alpha: hex('F'), kind: 'func', pc: ['t'] },
  ],
  [
    { id: 'STO', main: 'STO', shift: 'RECALL', kind: 'func', shape: 'bl' },
    { id: 'ENG', main: 'ENG', shift: '<span class="cplxb">∠</span> ←', cplx: '<i>i</i>', kind: 'func', pc: ['i'] },
    { id: 'LP', main: '(', shift: 'Abs', alpha: 'Simp', kind: 'func', pc: ['('] },
    { id: 'RP', main: ')', shift: ',', alpha: '<i class="vx">x</i>', kind: 'func', pc: [')', ','] },
    { id: 'SD', main: 'S⇔D', shift: `a${fracIcon('b', 'c')}⇔${fracIcon('d', 'c')}`, alpha: '<i class="vx">y</i>', kind: 'func', pc: ['d'] },
    { id: 'MPLUS', main: 'M+', shift: 'M−', alpha: 'M', kind: 'func', pc: ['m'], shape: 'br' },
  ],
];

export const NUM_ROWS: KeyDef[][] = [
  [
    { id: 'D7', main: '7', shift: 'CONST', kind: 'num', pc: ['7'], shape: 'tl' },
    { id: 'D8', main: '8', shift: 'CONV', kind: 'num', pc: ['8'] },
    { id: 'D9', main: '9', shift: 'RESET', kind: 'num', pc: ['9'] },
    { id: 'DEL', main: 'DEL', shift: 'INS', alpha: 'UNDO', kind: 'red', pc: ['Backspace', 'Delete'] },
    { id: 'AC', main: 'AC', shift: 'OFF', kind: 'red', pc: ['Escape'], shape: 'tr' },
  ],
  [
    { id: 'D4', main: '4', kind: 'num', pc: ['4'] },
    { id: 'D5', main: '5', kind: 'num', pc: ['5'] },
    { id: 'D6', main: '6', kind: 'num', pc: ['6'] },
    { id: 'MUL', main: '×', shift: 'nPr', alpha: 'MCD', kind: 'op', pc: ['*'] },
    { id: 'DIV', main: '÷', shift: 'nCr', alpha: 'MCM', kind: 'op', pc: ['/'] },
  ],
  [
    { id: 'D1', main: '1', kind: 'num', pc: ['1'] },
    { id: 'D2', main: '2', kind: 'num', pc: ['2'] },
    { id: 'D3', main: '3', kind: 'num', pc: ['3'] },
    { id: 'ADD', main: '+', shift: 'Pol', alpha: 'Int', kind: 'op', pc: ['+'] },
    { id: 'SUB', main: '−', shift: 'Rec', alpha: 'Intg', kind: 'op', pc: ['-'] },
  ],
  [
    { id: 'D0', main: '0', shift: 'Rnd', kind: 'num', pc: ['0'], shape: 'bl' },
    { id: 'DOT', main: '•', shift: 'Ran#', alpha: 'RanInt', kind: 'num', pc: ['.'] },
    { id: 'EXP', main: '×10<sup><i class="vx">x</i></sup>', shift: '<i class="vx">π</i>', alpha: '<i class="vx">e</i>', kind: 'num', pc: ['E', 'p'] },
    { id: 'ANS', main: 'Ans', shift: '%', alpha: 'PreAns', kind: 'num', pc: ['a', '%'] },
    { id: 'EQ', main: '=', shift: '≈', kind: 'num', pc: ['Enter', '='], shape: 'br' },
  ],
];

export const PAD = { UP: ['ArrowUp'], DOWN: ['ArrowDown'], LEFT: ['ArrowLeft'], RIGHT: ['ArrowRight'] };

/** A resolved key press after SHIFT / ALPHA are applied */
export type Press = { key: string; shift: boolean; alpha: boolean };

export const ALL_KEYS = [...ROUND_KEYS, ...TOP_KEYS, ...ROWS.flat(), ...NUM_ROWS.flat()];
