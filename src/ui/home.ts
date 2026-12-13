import { AppApi, Screen, View, Press } from '../core';
import { MODES } from '../modes';

const HOT: Record<string, string> = {
  D1: '1', D2: '2', D3: '3', D4: '4', D5: '5', D6: '6', D7: '7', D8: '8', D9: '9', NEG: 'A', DMS: 'B', INV: 'C',
};

/** MENU: home screen with mode icons (4 × 3 grid) */
export class HomeMenu implements Screen {
  sel: number;
  constructor(private app: AppApi) {
    this.sel = Math.max(0, MODES.findIndex(m => m.id === app.modeId));
  }
  onKey(p: Press) {
    const n = MODES.length, cols = 4;
    switch (p.key) {
      case 'LEFT': this.sel = (this.sel - 1 + n) % n; return;
      case 'RIGHT': this.sel = (this.sel + 1) % n; return;
      case 'UP': this.sel = (this.sel - cols + n) % n; return;
      case 'DOWN': this.sel = (this.sel + cols) % n; return;
      case 'EQ': this.app.setMode(MODES[this.sel].id); return;
      case 'AC': case 'MENU': this.app.pop(); return;
    }
    const h = HOT[p.key];
    if (h) {
      const i = MODES.findIndex(m => m.hot === h);
      if (i >= 0) this.app.setMode(MODES[i].id);
    }
  }
  onTap(act: string) {
    if (act.startsWith('mode:')) {
      const i = parseInt(act.slice(5), 10);
      if (this.sel === i) this.app.setMode(MODES[i].id);
      else this.sel = i;
    }
  }
  render(): View {
    const html = '<div class="home">' + MODES.map((m, i) =>
      `<div class="hicon${i === this.sel ? ' sel' : ''}" data-act="mode:${i}"><span class="hk">${m.hot}</span><span class="hg">${m.icon}</span><span class="hn">${m.name}</span></div>`,
    ).join('') + '</div>';
    return { html, cls: 'homebody', ind: { math: false } };
  }
}
