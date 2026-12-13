import { Press } from './keys';
import { Settings } from './settings';
import { Value, ErrKind, Num } from './math/value';
import { EvalCtx } from './math/evaluator';

export interface Indicators {
  S: boolean; A: boolean; M: boolean; STO: boolean; RCL: boolean;
  /** mode specific text, e.g. 'CMPLX', 'STAT', 'MAT', 'VCT', 'Base' */
  mode: string;
  /** complex format indicator: 'i' | '∠' | '' */
  cplx: string;
  angle: 'D' | 'R' | 'G' | '';
  fmt: '' | 'FIX' | 'SCI';
  math: boolean;
  up: boolean; down: boolean;
  disp: boolean;
  eng: boolean;
  simp: boolean;
}

export interface View {
  html: string;
  ind?: Partial<Indicators>;
  /** extra class names for LCD body, e.g. 'menu', 'grid' */
  cls?: string;
}

export interface Screen {
  onKey(p: Press): void;
  render(): View;
  /** called when screen becomes top again */
  onResume?(): void;
  /** click on an element with data-act inside the LCD */
  onTap?(act: string): void;
}

export interface ModeInfo {
  id: string;
  /** short label shown in the home menu */
  name: string;
  /** key that selects it directly in the home menu */
  hot: string;
  icon: string;
  create(app: AppApi): Screen;
}

export interface AppApi {
  settings: Settings;
  /** variable storage (A-F, M, x, y, MatA.., VctA..) */
  getVar(name: string): Value;
  setVar(name: string, v: Value): void;
  ans: Value;
  preAns: Value;
  setAns(v: Value): void;
  push(s: Screen): void;
  pop(): void;
  /** replace the whole stack with a new mode */
  setMode(id: string): void;
  modeId: string;
  /** show error screen; back() is called on ◀/▶, cancel() on AC */
  error(kind: ErrKind | string, back?: () => void, cancel?: () => void): void;
  /** transient message screen (any key returns) */
  message(html: string, after?: () => void): void;
  evalCtx(extra?: Partial<EvalCtx>): EvalCtx;
  refresh(): void;
  save(): void;
  /** temporary indicator flags for STO / RCL waiting */
  sto: boolean;
  /** Has the independent memory a non-zero value */
  mNonZero(): boolean;
}

/** The variables that the variable keys map to (STO/RECALL with plain key) */
export const VAR_KEYS: Record<string, string> = {
  NEG: 'A', DMS: 'B', INV: 'C', SIN: 'D', COS: 'E', TAN: 'F', MPLUS: 'M', RP: 'x', SD: 'y',
};

export type { Press, Num };
