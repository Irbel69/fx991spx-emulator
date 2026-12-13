import './style.css';
import './device.css';
import { App } from './app';
import { ROUND_KEYS, TOP_KEYS, ROWS, NUM_ROWS, KeyDef, PAD, ALL_KEYS } from './keys';

const root = document.getElementById('root')!;

function lbl(k: KeyDef): string {
  const right = [k.alpha && `<span class="l-alpha">${k.alpha}</span>`, k.cplx && `<span class="l-cplx">${k.cplx}</span>`, k.base && `<span class="l-base">${k.base}</span>`].filter(Boolean).join('');
  return `<div class="lbl">${k.shift ? `<span class="l-shift">${k.shift}</span>` : ''}${right}</div>`;
}
function keyCell(k: KeyDef): string {
  return `<div class="cell k-${k.kind ?? 'func'}">${lbl(k)}<button class="key ${k.shape ? 'c-' + k.shape : ''}" data-key="${k.id}" aria-label="${k.id}"><span>${k.main}</span></button></div>`;
}
function roundKey(k: KeyDef, pos: string): string {
  return `<div class="rk ${pos}">${lbl(k)}<button class="key round" data-key="${k.id}" aria-label="${k.id}"></button></div>`;
}

root.innerHTML = `
<div class="device">
  <div class="face">
    <div class="head">
      <div class="solar"></div>
      <div class="model">fx-991SPX<span>II</span><br><em>Iberia</em></div>
    </div>
    <div class="cw">CLASSWIZ</div>
    <div class="bezel">
      <div class="lcd" id="lcd">
        <div class="lcd-ind" id="lcd-ind"></div>
        <div class="lcd-body" id="lcd-body"></div>
      </div>
    </div>
    <div class="top">
      ${roundKey(ROUND_KEYS[0], 'p1')}${roundKey(ROUND_KEYS[1], 'p2')}${roundKey(ROUND_KEYS[2], 'p3')}${roundKey(ROUND_KEYS[3], 'p4')}
      <div class="pad">
        <button class="pb up" data-key="UP" aria-label="arriba"></button>
        <button class="pb left" data-key="LEFT" aria-label="izquierda"></button>
        <button class="pb right" data-key="RIGHT" aria-label="derecha"></button>
        <button class="pb down" data-key="DOWN" aria-label="abajo"></button>
      </div>
      <div class="tk t1">${keyCell(TOP_KEYS[0])}</div><div class="tk t2">${keyCell(TOP_KEYS[1])}</div>
      <div class="tk t3">${keyCell(TOP_KEYS[2])}</div><div class="tk t4">${keyCell(TOP_KEYS[3])}</div>
    </div>
    <div class="funcrows">${ROWS.flat().map(keyCell).join('')}</div>
    <div class="numrows">${NUM_ROWS.flat().map(keyCell).join('')}</div>
  </div>
  <div class="foot">Emulador no oficial · teclado del PC: números, + − * /, ( ), Enter, Retroceso, Esc, flechas, Mayús = SHIFT, Tab = ALPHA</div>
</div>`;

const app = new App(document.getElementById('lcd-body')!, document.getElementById('lcd-ind')!, document.getElementById('lcd')!);
(window as any).calc = app;

// ---- pointer input (mouse + touch) ----
const press = (id: string, el?: Element | null) => {
  if (navigator.vibrate) try { navigator.vibrate(8); } catch { /* */ }
  el?.classList.add('pressed');
  setTimeout(() => el?.classList.remove('pressed'), 110);
  app.key(id);
};
root.addEventListener('pointerdown', e => {
  const t = (e.target as HTMLElement).closest('[data-key]') as HTMLElement | null;
  if (t) { e.preventDefault(); press(t.dataset.key!, t); return; }
  const a = (e.target as HTMLElement).closest('[data-act]') as HTMLElement | null;
  if (a) { e.preventDefault(); app.tap(a.dataset.act!); }
});
root.addEventListener('contextmenu', e => e.preventDefault());

// ---- PC keyboard ----
const map = new Map<string, string>();
for (const k of ALL_KEYS) for (const c of k.pc ?? []) map.set(c, k.id);
for (const [id, cs] of Object.entries(PAD)) for (const c of cs) map.set(c, id);
window.addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey) return;
  let id = map.get(e.key);
  if (e.key === 'Shift') id = 'SHIFT';
  if (!id) return;
  e.preventDefault();
  const el = document.querySelector(`[data-key="${id}"]`);
  press(id, el);
});

// keep the cursor visible in long expressions
new MutationObserver(() => {
  const cur = document.querySelector('#lcd-body .cur') as HTMLElement | null;
  const line = cur?.closest('.line') as HTMLElement | null;
  if (cur && line) {
    const lr = line.getBoundingClientRect(), cr = cur.getBoundingClientRect();
    if (cr.right > lr.right - 4) line.scrollLeft += cr.right - lr.right + 12;
    if (cr.left < lr.left + 2) line.scrollLeft -= lr.left - cr.left + 12;
  }
}).observe(document.getElementById('lcd-body')!, { childList: true, subtree: true });

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('./sw.js').catch(() => { /* offline support is optional */ });
}
