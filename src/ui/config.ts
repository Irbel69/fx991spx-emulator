import { AppApi } from '../core';
import { MenuScreen, choiceMenu, DigitPrompt } from './menu';
import { Settings } from '../settings';
import { Screen, View, Press } from '../core';

/** SHIFT MENU (CONFIG) */
export function openConfig(app: AppApi) {
  const s = app.settings;
  const reopen = () => openConfig(app);
  const io: [string, Settings['io']][] = [['E Mat/S Mat', 'MM'], ['E Mat/S Decimal', 'MD'], ['E Línea/S Línea', 'LL'], ['E Línea/S Decim', 'LD']];
  const items = [
    { label: 'Entrada/Salida', action: () => choiceMenu(app, 'Entrada/Salida', io, s.io, v => { s.io = v; app.setMode(app.modeId); }, reopen) },
    { label: 'Unidad angular', action: () => choiceMenu(app, 'Unidad angular', [['Grado sexag (D)', 'D'], ['Radián', 'R'], ['Grado cent (G)', 'G']], s.angle, v => (s.angle = v as Settings['angle']), reopen) },
    { label: 'Formato número', action: () => numFmt(app, reopen) },
    { label: 'Símb ingeniería', action: () => choiceMenu(app, 'Símb ingeniería', [['On', true], ['Off', false]], s.engSym, v => (s.engSym = v), reopen) },
    { label: 'Result fracción', action: () => choiceMenu(app, 'Result fracción', [['<i>a</i><sup>b</sup>/<sub>c</sub>', 'ab/c'], ['<sup>d</sup>/<sub>c</sub>', 'd/c']], s.fracRes, v => (s.fracRes = v as Settings['fracRes']), reopen) },
    { label: 'Complejos', action: () => choiceMenu(app, 'Complejos', [['<i>a</i>+<i>b</i><i>i</i>', 'a+bi'], ['<i>r</i>∠<i>θ</i>', 'r∠θ']], s.complexFmt, v => (s.complexFmt = v as Settings['complexFmt']), reopen) },
    { label: 'Estadística', action: () => choiceMenu(app, 'Frecuencia', [['On', true], ['Off', false]], s.statFreq, v => (s.statFreq = v), reopen) },
    { label: 'Hoja de cálculo', action: () => app.push(new MenuScreen(app, [
      { label: 'Auto cálculo', action: () => choiceMenu(app, 'Auto cálculo', [['On', true], ['Off', false]], s.sheetAuto, v => (s.sheetAuto = v)) },
      { label: 'Mostrar celda', action: () => choiceMenu(app, 'Mostrar celda', [['Fórmula', 'formula'], ['Valor', 'value']], s.sheetShow, v => (s.sheetShow = v as Settings['sheetShow'])) },
    ], { title: 'Hoja de cálculo', onBack: reopen })) },
    { label: 'Ecuación/Func', action: () => choiceMenu(app, 'Raíz compleja', [['On', true], ['Off', false]], s.eqComplex, v => (s.eqComplex = v), reopen) },
    { label: 'Tabla', action: () => choiceMenu(app, 'Tabla', [['<i>f</i>(<i>x</i>)', 'f'], ['<i>f</i>(<i>x</i>),<i>g</i>(<i>x</i>)', 'fg']], s.table, v => (s.table = v as Settings['table']), reopen) },
    { label: 'Dec periódico', action: () => choiceMenu(app, 'Dec periódico', [['On', true], ['Off', false]], s.recurring, v => (s.recurring = v), reopen) },
    { label: 'Simplificar', action: () => choiceMenu(app, 'Simplificar', [['Automático', 'auto'], ['Manual', 'manual']], s.simplify, v => (s.simplify = v as Settings['simplify']), reopen) },
    { label: 'Símbolo decimal', action: () => choiceMenu(app, 'Símbolo decimal', [['Punto', '.'], ['Coma', ',']], s.decimal, v => (s.decimal = v as Settings['decimal']), reopen) },
    { label: 'Separar dígitos', action: () => choiceMenu(app, 'Separar dígitos', [['On', true], ['Off', false]], s.digitSep, v => (s.digitSep = v), reopen) },
    { label: 'Fuente multilín', action: () => choiceMenu(app, 'Fuente multilín', [['Fuente normal', 'normal'], ['Fuente pequeña', 'small']], s.multiFont, v => (s.multiFont = v as Settings['multiFont']), reopen) },
    { label: 'QR Code', action: () => choiceMenu(app, 'QR Code', [['Versión 3', 3], ['Versión 11', 11]], 11, () => {}, reopen) },
    { label: 'Idioma', action: () => choiceMenu(app, 'Idioma', [['Castellano', 'es'], ['Català', 'ca'], ['Português', 'pt']], 'es', () => {}, reopen) },
    { label: 'Contraste', action: () => app.push(new ContrastScreen(app)) },
  ];
  app.push(new MenuScreen(app, items, { perPage: 4 }));
}

function numFmt(app: AppApi, back: () => void) {
  const s = app.settings;
  app.push(new MenuScreen(app, [
    { label: 'Fijar decimales', checked: s.numFmt.k === 'Fix', action: () => app.push(new DigitPrompt(app, 'Fijar decimales', 'Fijar decimales<br>[0] – [9]?', n => (s.numFmt = { k: 'Fix', n }))) },
    { label: 'Not científica', checked: s.numFmt.k === 'Sci', action: () => app.push(new DigitPrompt(app, 'Not científica', 'Not científica<br>[0] – [9]?', n => (s.numFmt = { k: 'Sci', n }))) },
    { label: 'Normal', checked: s.numFmt.k === 'Norm', action: () => app.push(new MenuScreen(app, [
      { label: 'Normal 1', checked: s.numFmt.k === 'Norm' && s.numFmt.n === 1, action: () => { s.numFmt = { k: 'Norm', n: 1 }; app.save(); } },
      { label: 'Normal 2', checked: s.numFmt.k === 'Norm' && s.numFmt.n === 2, action: () => { s.numFmt = { k: 'Norm', n: 2 }; app.save(); } },
    ], { title: 'Normal' })) },
  ], { title: 'Formato número', onBack: back }));
}

class ContrastScreen implements Screen {
  constructor(private app: AppApi) {}
  onKey(p: Press) {
    const s = this.app.settings;
    if (p.key === 'LEFT') s.contrast = Math.max(0, s.contrast - 1);
    else if (p.key === 'RIGHT') s.contrast = Math.min(10, s.contrast + 1);
    else if (p.key === 'AC' || p.key === 'EQ') { this.app.pop(); this.app.save(); }
  }
  render(): View {
    const c = this.app.settings.contrast;
    return { html: `<div class="mtitle">Contraste</div><div class="contrast"><span>CLARO</span><span class="bar">${'▮'.repeat(c)}${'▯'.repeat(10 - c)}</span><span>OSCURO</span></div><div class="hint">[◀] [▶]  [AC]</div>`, cls: 'menu' };
  }
}

/** SHIFT 9 (RESET) */
export type ResetKind = 'setup' | 'memory' | 'all';
export function openReset(app: AppApi, doReset: (k: ResetKind) => void) {
  const confirm = (title: string, k: ResetKind) => app.push(new MenuScreen(app, [
    { label: 'Sí', action: () => { doReset(k); app.message(`${title}<br>completado<br><br>Pulse [AC]`); } },
    { label: 'No', action: () => {} },
  ], { title: `¿${title}?` }));
  app.push(new MenuScreen(app, [
    { label: 'Ajustar datos', action: () => confirm('Ajustar datos', 'setup') },
    { label: 'Memoria', action: () => confirm('Borrar memoria', 'memory') },
    { label: 'Iniciar todo', action: () => confirm('Iniciar todo', 'all') },
  ], { title: 'RESET' }));
}
