export type IO = 'MM' | 'MD' | 'LL' | 'LD';
export type NumFmt = { k: 'Norm'; n: 1 | 2 } | { k: 'Fix'; n: number } | { k: 'Sci'; n: number };

export interface Settings {
  io: IO;
  angle: 'D' | 'R' | 'G';
  numFmt: NumFmt;
  engSym: boolean;
  fracRes: 'ab/c' | 'd/c';
  complexFmt: 'a+bi' | 'r∠θ';
  statFreq: boolean;
  sheetAuto: boolean;
  sheetShow: 'formula' | 'value';
  eqComplex: boolean;
  table: 'f' | 'fg';
  recurring: boolean;
  simplify: 'auto' | 'manual';
  decimal: '.' | ',';
  digitSep: boolean;
  multiFont: 'normal' | 'small';
  contrast: number;
}

export function defaultSettings(): Settings {
  return {
    io: 'MM', angle: 'D', numFmt: { k: 'Norm', n: 2 }, engSym: false, fracRes: 'd/c',
    complexFmt: 'a+bi', statFreq: false, sheetAuto: true, sheetShow: 'formula', eqComplex: true,
    table: 'fg', recurring: true, simplify: 'auto', decimal: '.', digitSep: false, multiFont: 'normal',
    contrast: 5,
  };
}

export const mathInput = (s: Settings) => s.io === 'MM' || s.io === 'MD';
export const exactOutput = (s: Settings) => s.io === 'MM' || s.io === 'LL';
