import './style.css';
import { App } from './app';
import { TOP_ROWS, ROWS, NUM_ROWS, KeyDef, PAD } from './keys';

const root = document.getElementById('root')!;

function keyCell(k: KeyDef): string {
  const labels = `<div class="lbl">
    <span class="l-shift">${k.shift ?? ''}</span>
    <span class="l-alpha">${k.alpha ?? ''}</span>
    ${k.cplx ? `<span class="l-cplx">${k.cplx}</span>` : ''}
    ${k.base ? `<span class="l-base">${k.base}</span>` : ''}
  </div>`;
  return `<div class="cell k-${k.kind ?? 'func'}">${labels}<button class="key" data-key="${k.id}" aria-label="${k.id}"><span>${k.main}</span></button></div>`;
}

root.innerHTML = `
<div class="device">
  <div class="head">
    <div class="brand"><span class="model">fx-991SP X II</span><span class="sub">ClassWiz · emulador</span></div>
    <div class="solar"><i></i><i></i><i></i><i></i></div>
  </div>
  <div class="lcd-frame">
    <div class="lcd" id="lcd">
      <div class="lcd-ind" id="lcd-ind"></div>
      <div class="lcd-body" id="lcd-body"></div>
    </div>
  </div>
  <div class="tagline"><span>NATURAL-V.P.A.M.</span><span class="iberia">IBERIA</span></div>
  <div class="keys">
    <div class="toprows">
      ${keyCell(TOP_ROWS[0][0])}${keyCell(TOP_ROWS[0][1])}
      <div class="pad-wrap">
        <div class="pad">
          <button class="pad-b up" data-key="UP" aria-label="arriba"></button>
          <button class="pad-b down" data-key="DOWN" aria-label="abajo"></button>
          <button class="pad-b left" data-key="LEFT" aria-label="izquierda"></button>
          <button class="pad-b right" data-key="RIGHT" aria-label="derecha"></button>
          <div class="pad-c"></div>
        </div>
      </div>
      ${keyCell(TOP_ROWS[0][2])}${keyCell(TOP_ROWS[0][3])}
      ${TOP_ROWS[1].slice(0, 2).map(keyCell).join('')}
      ${TOP_ROWS[1].slice(2).map(keyCell).join('')}
    </div>
    <div class="funcrows">${ROWS.flat().map(keyCell).join('')}</div>
    <div class="numrows">${NUM_ROWS.flat().map(keyCell).join('')}</div>
  </div>
  <div class="foot">Emulador no oficial · ${''}teclado: números, + − * /, ( ), Enter, Retroceso, Esc, flechas, Mayús = SHIFT, Tab = ALPHA</div>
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
for (const k of [...TOP_ROWS.flat(), ...ROWS.flat(), ...NUM_ROWS.flat()]) for (const c of k.pc ?? []) map.set(c, k.id);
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
  // offline support is optional; ignore failures
}
