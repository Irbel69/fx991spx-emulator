import { ModeInfo, AppApi, Screen, View, Press } from '../core';
import { CalcMode } from './calc';
import { matrixMode, vectorMode } from './matrix';
import { tableMode } from './table';
import { equationMode } from './equation';
import { inequalityMode } from './inequality';
import { sheetMode } from './sheet';
import { verifyMode } from './verify';
import { statMode } from './stat';
import { distMode } from './dist';

/** Placeholder for modes that are not implemented yet */
class TodoMode implements Screen {
  constructor(private name: string) {}
  onKey(_p: Press) {}
  render(): View { return { html: `<div class="msg">${this.name}<br><span class="small">en construcción</span></div>`, cls: 'menu' }; }
}
const todo = (name: string) => (_app: AppApi) => new TodoMode(name);

const I = {
  calc: '<span class="ic-calc">÷×<br>+−</span>',
  cmplx: '<span class="ic-big"><i>i</i></span>',
  basen: '<span class="ic-sm">01<br>10</span>',
  mat: '<span class="ic-mat">[▦]</span>',
  vct: '<span class="ic-big">→</span>',
  stat: '<span class="ic-stat"><b style="height:40%"></b><b style="height:80%"></b><b style="height:60%"></b><b style="height:30%"></b></span>',
  dist: '<span class="ic-big">⌒</span>',
  sheet: '<span class="ic-sheet">▦</span>',
  table: '<span class="ic-sm">x|y<br>─┼─</span>',
  eqn: '<span class="ic-sm">x=<br>?</span>',
  ineq: '<span class="ic-big">&gt;</span>',
  verif: '<span class="ic-big">✓</span>',
};

export const MODES: ModeInfo[] = [
  { id: 'calc', name: 'Calcular', hot: '1', icon: I.calc, create: app => new CalcMode(app, 'calc') },
  { id: 'cmplx', name: 'Complejos', hot: '2', icon: I.cmplx, create: app => new CalcMode(app, 'cmplx') },
  { id: 'basen', name: 'Base-N', hot: '3', icon: I.basen, create: app => new CalcMode(app, 'basen') },
  { id: 'mat', name: 'Matriz', hot: '4', icon: I.mat, create: matrixMode },
  { id: 'vct', name: 'Vector', hot: '5', icon: I.vct, create: vectorMode },
  { id: 'stat', name: 'Estadística', hot: '6', icon: I.stat, create: statMode },
  { id: 'dist', name: 'Distribución', hot: '7', icon: I.dist, create: distMode },
  { id: 'sheet', name: 'Hoja de cálculo', hot: '8', icon: I.sheet, create: sheetMode },
  { id: 'table', name: 'Tabla', hot: '9', icon: I.table, create: tableMode },
  { id: 'eqn', name: 'Ecuación/Func', hot: 'A', icon: I.eqn, create: equationMode },
  { id: 'ineq', name: 'Inecuación', hot: 'B', icon: I.ineq, create: inequalityMode },
  { id: 'verif', name: 'Verificar', hot: 'C', icon: I.verif, create: verifyMode },
];
