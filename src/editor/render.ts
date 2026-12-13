import { Row, Tpl, Node } from './model';
import { tokDisp } from './tokens';

export interface CursorRef { row: Row; idx: number }
const CUR = '<span class="cur"></span>';
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Display text of token, with variable styling */
function tokHtml(v: string, hexDigits: boolean): string {
  if (v === 'x' || v === 'y' || v === 'X' || v === 'Y') return `<i>${v.toLowerCase()}</i>`;
  if (v === 'e') return '<i>e</i>';
  if (v === 'i') return '<i class="ii">i</i>';
  if (v.startsWith('c:')) return `<span class="const">${esc(tokDisp(v))}</span>`;
  if (v === 'dms') return '°';
  if (hexDigits && /^[A-F]$/.test(v)) return v;
  return esc(tokDisp(v));
}

export interface RenderOpts { linear?: boolean; cursor?: CursorRef | null; hex?: boolean }

export function renderRow(row: Row, o: RenderOpts = {}): string {
  let h = '';
  const cur = o.cursor;
  const here = cur && cur.row === row;
  if (row.length === 0) {
    if (o.linear) return here ? CUR : '';
    return `<span class="slot">${here ? CUR : ''}</span>`;
  }
  row.forEach((n, i) => {
    if (here && cur!.idx === i) h += CUR;
    h += renderNode(n, o, row, i);
  });
  if (here && cur!.idx === row.length) h += CUR;
  return h;
}

/** fix DMS token display: d°m'''s" pattern by position */
function dmsMark(row: Row, i: number): string {
  // count consecutive dms marks in this numeric group
  let count = 0;
  for (let j = i; j >= 0; j--) {
    const n = row[j];
    if (n.t !== 'tok') break;
    if (n.v === 'dms') count++;
    else if (!/^[0-9.]$/.test(n.v)) break;
  }
  return count === 1 ? '°' : count === 2 ? '′' : '″';
}

function renderNode(n: Node, o: RenderOpts, row: Row, i: number): string {
  if (n.t === 'tok') {
    if (n.v === 'dms') return dmsMark(row, i);
    return tokHtml(n.v, !!o.hex);
  }
  return renderTpl(n, o);
}

function renderTpl(t: Tpl, o: RenderOpts): string {
  const r = (k: number) => renderRow(t.rows[k], o);
  if (o.linear) return linearTpl(t, r);
  switch (t.k) {
    case 'frac': return `<span class="frac"><span class="num">${r(0)}</span><span class="den">${r(1)}</span></span>`;
    case 'mixed': return `<span class="mixed">${r(0)}<span class="frac"><span class="num">${r(1)}</span><span class="den">${r(2)}</span></span></span>`;
    case 'sqrt': return `<span class="sqrt"><span class="rad">√</span><span class="body">${r(0)}</span></span>`;
    case 'cbrt': return `<span class="root"><span class="idx">3</span><span class="sqrt"><span class="rad">√</span><span class="body">${r(0)}</span></span></span>`;
    case 'root': return `<span class="root"><span class="idx">${r(0)}</span><span class="sqrt"><span class="rad">√</span><span class="body">${r(1)}</span></span></span>`;
    case 'pow': return `<sup class="pow">${r(0)}</sup>`;
    case 'pow10': return `10<sup class="pow">${r(0)}</sup>`;
    case 'exp': return `<i>e</i><sup class="pow">${r(0)}</sup>`;
    case 'sci': return `<span class="x10">×10</span><sup class="pow">${r(0)}</sup>`;
    case 'logab': return `log<sub class="base">${r(0)}</sub><span class="arg">(${r(1)})</span>`;
    case 'abs': return `<span class="abs">|${r(0)}|</span>`;
    case 'rec': return `<span class="rec">${r(0)}</span>`;
    case 'integ': return `<span class="bigop"><span class="lim up">${r(2)}</span><span class="sym int">∫</span><span class="lim lo">${r(1)}</span></span>${r(0)}<i class="dx">dx</i>`;
    case 'diff': return `<span class="frac small"><span class="num"><i>d</i></span><span class="den"><i>dx</i></span></span>(${r(0)})<span class="at"><span class="bar"></span><span class="lo"><i>x</i>=${r(1)}</span></span>`;
    case 'sum': case 'prod': return `<span class="bigop"><span class="lim up">${r(2)}</span><span class="sym">${t.k === 'sum' ? 'Σ' : 'Π'}</span><span class="lim lo"><i>x</i>=${r(1)}</span></span>(${r(0)})`;
  }
}

function linearTpl(t: Tpl, r: (k: number) => string): string {
  switch (t.k) {
    case 'frac': return `${r(0)}⌟${r(1)}`;
    case 'mixed': return `${r(0)}⌟${r(1)}⌟${r(2)}`;
    case 'sqrt': return `√(${r(0)})`;
    case 'cbrt': return `∛(${r(0)})`;
    case 'root': return `(${r(0)})x√(${r(1)})`;
    case 'pow': return `^(${r(0)})`;
    case 'pow10': return `10^(${r(0)})`;
    case 'exp': return `<i>e</i>^(${r(0)})`;
    case 'sci': return `ᴇ${r(0)}`;
    case 'logab': return `log(${r(0)},${r(1)})`;
    case 'abs': return `Abs(${r(0)})`;
    case 'rec': return `<span class="rec">${r(0)}</span>`;
    case 'integ': return `∫(${r(0)},${r(1)},${r(2)})`;
    case 'diff': return `d/dx(${r(0)},${r(1)})`;
    case 'sum': return `Σ(${r(0)},${r(1)},${r(2)})`;
    case 'prod': return `Π(${r(0)},${r(1)},${r(2)})`;
  }
}
