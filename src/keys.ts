// Physical key layout of the fx-991SP X II (Iberia), row by row.
// Labels: main (on key), shift (yellow, above-left), alpha (red, above-right),
// cplx (violet: Complejos mode), base (blue: Base-N mode).

export interface KeyDef {
  id: string;
  main: string;
  shift?: string;
  alpha?: string;
  cplx?: string;
  base?: string;
  kind?: 'func' | 'num' | 'op' | 'top' | 'red' | 'shift' | 'alpha';
  /** PC keyboard shortcuts */
  pc?: string[];
}

const sq = '<span class="ph">▢</span>';
const sm = '<span class="ph s">▫</span>';

export const TOP_ROWS: KeyDef[][] = [
  [
    { id: 'SHIFT', main: 'SHIFT', kind: 'shift', pc: ['Shift'] },
    { id: 'ALPHA', main: 'ALPHA', kind: 'alpha', pc: ['Alt', 'Tab'] },
    // pad sits in the middle
    { id: 'MENU', main: 'MENU', shift: 'CONFIG', kind: 'top', pc: ['Home'] },
    { id: 'ON', main: 'ON', kind: 'top' },
  ],
  [
    { id: 'OPTN', main: 'OPTN', shift: 'QR', kind: 'top', pc: ['o'] },
    { id: 'CALC', main: 'CALC', shift: 'SOLVE', alpha: '=', kind: 'top' },
    { id: 'INT', main: `∫${sm}<sub>${sm}</sub>`, shift: `<i>d</i>/<i>dx</i>${sm}`, alpha: ':', kind: 'top' },
    { id: 'X', main: '<i>x</i>', shift: `Σ${sm}`, alpha: `Π${sm}`, kind: 'top', pc: ['x'] },
  ],
];

export const ROWS: KeyDef[][] = [
  [
    { id: 'FRAC', main: `<span class="kfrac">${sq}<hr>${sq}</span>`, shift: `${sm}<span class="kfrac s">${sm}<hr>${sm}</span>`, alpha: '⌙', kind: 'func' },
    { id: 'SQRT', main: `√${sq}`, shift: `∛${sm}`, alpha: '<span class="ovl">▬</span>', kind: 'func', pc: ['r'] },
    { id: 'SQ', main: `<i>x</i>²`, shift: `<i>x</i>³`, base: 'DEC', kind: 'func', pc: ['q'] },
    { id: 'POW', main: `<i>x</i><sup>${sm}</sup>`, shift: `<sup>${sm}</sup>√${sm}`, base: 'HEX', kind: 'func', pc: ['^'] },
    { id: 'LOGAB', main: `log<sub>${sm}</sub>${sm}`, shift: `10<sup>${sm}</sup>`, base: 'BIN', kind: 'func', pc: ['l'] },
    { id: 'LN', main: 'ln', shift: `<i>e</i><sup>${sm}</sup>`, base: 'OCT', kind: 'func', pc: ['n'] },
  ],
  [
    { id: 'NEG', main: '(−)', shift: 'log', alpha: 'A', kind: 'func', pc: ['_'] },
    { id: 'DMS', main: `°′″`, shift: 'FACT', alpha: 'B', kind: 'func' },
    { id: 'INV', main: `<i>x</i><sup>−1</sup>`, shift: '<i>x</i>!', alpha: 'C', kind: 'func', pc: ['!'] },
    { id: 'SIN', main: 'sen', shift: 'Arcsen', alpha: 'D', kind: 'func', pc: ['s'] },
    { id: 'COS', main: 'cos', shift: 'Arccos', alpha: 'E', kind: 'func', pc: ['c'] },
    { id: 'TAN', main: 'tan', shift: 'Arctan', alpha: 'F', kind: 'func', pc: ['t'] },
  ],
  [
    { id: 'STO', main: 'STO', shift: 'RECALL', kind: 'func' },
    { id: 'ENG', main: 'ENG', shift: '←', cplx: '<i>i</i>', kind: 'func', pc: ['i'] },
    { id: 'LP', main: '(', shift: 'Abs', alpha: 'Simp', kind: 'func', pc: ['('] },
    { id: 'RP', main: ')', shift: ',', alpha: '<i>x</i>', kind: 'func', pc: [')', ','] },
    { id: 'SD', main: 'S⇔D', shift: `<span class="small">a<sup>b</sup>/<sub>c</sub>⇔<sup>d</sup>/<sub>c</sub></span>`, alpha: '<i>y</i>', kind: 'func', pc: ['d'] },
    { id: 'MPLUS', main: 'M+', shift: 'M−', alpha: 'M', kind: 'func', pc: ['m'] },
  ],
];

export const NUM_ROWS: KeyDef[][] = [
  [
    { id: 'D7', main: '7', shift: 'CONST', kind: 'num', pc: ['7'] },
    { id: 'D8', main: '8', shift: 'CONV', kind: 'num', pc: ['8'] },
    { id: 'D9', main: '9', shift: 'RESET', kind: 'num', pc: ['9'] },
    { id: 'DEL', main: 'DEL', shift: 'INS', alpha: 'UNDO', kind: 'red', pc: ['Backspace', 'Delete'] },
    { id: 'AC', main: 'AC', shift: 'OFF', kind: 'red', pc: ['Escape'] },
  ],
  [
    { id: 'D4', main: '4', kind: 'num', pc: ['4'] },
    { id: 'D5', main: '5', kind: 'num', pc: ['5'] },
    { id: 'D6', main: '6', kind: 'num', pc: ['6'] },
    { id: 'MUL', main: '×', shift: '<i>n</i>P<i>r</i>', alpha: 'MCD', kind: 'op', pc: ['*'] },
    { id: 'DIV', main: '÷', shift: '<i>n</i>C<i>r</i>', alpha: 'MCM', kind: 'op', pc: ['/'] },
  ],
  [
    { id: 'D1', main: '1', kind: 'num', pc: ['1'] },
    { id: 'D2', main: '2', kind: 'num', pc: ['2'] },
    { id: 'D3', main: '3', kind: 'num', pc: ['3'] },
    { id: 'ADD', main: '+', shift: 'Pol', alpha: 'Int', kind: 'op', pc: ['+'] },
    { id: 'SUB', main: '−', shift: 'Rec', alpha: 'Intg', kind: 'op', pc: ['-'] },
  ],
  [
    { id: 'D0', main: '0', shift: 'Rnd', kind: 'num', pc: ['0'] },
    { id: 'DOT', main: '.', shift: 'Ran#', alpha: 'RanInt', kind: 'num', pc: ['.'] },
    { id: 'EXP', main: '×10<sup><i>x</i></sup>', shift: 'π', alpha: '<i>e</i>', kind: 'num', pc: ['E', 'p'] },
    { id: 'ANS', main: 'Ans', shift: '%', alpha: 'PreAns', kind: 'num', pc: ['a', '%'] },
    { id: 'EQ', main: '=', shift: '≈', kind: 'num', pc: ['Enter', '='] },
  ],
];

export const PAD = { UP: ['ArrowUp'], DOWN: ['ArrowDown'], LEFT: ['ArrowLeft'], RIGHT: ['ArrowRight'] };

/** A resolved key press after SHIFT / ALPHA are applied */
export type Press = { key: string; shift: boolean; alpha: boolean };
