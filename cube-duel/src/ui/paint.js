// paint.js — the paint-mode net: tap stickers to copy a real cube, then validate.
import { STICKER_HEX } from '../render/cubies.js';
import { COLOUR_NAME } from '../validate.js';

// Net layout (row, col) of each face's top-left sticker in a 12x9 grid:   U
//                                                                       L F R B
//                                                                          D
const ORIGIN = { U: [0, 3], L: [3, 0], F: [3, 3], R: [3, 6], B: [3, 9], D: [6, 3] };
const FACE_ORDER = 'URFDLB';
const hex = (f) => '#' + STICKER_HEX[f].toString(16).padStart(6, '0');

export class PaintNet {
  constructor(netEl, paletteEl) {
    this.net = netEl;
    this.palette = paletteEl;
    this.cells = new Array(54);
    this.brush = 'U';
    this.values = new Array(54).fill('.');
    for (let i = 0; i < 6; i++) this.values[9 * i + 4] = FACE_ORDER[i];
    for (let fi = 0; fi < 6; fi++) {
      const f = FACE_ORDER[fi], [r0, c0] = ORIGIN[f];
      for (let k = 0; k < 9; k++) {
        const idx = 9 * fi + k;
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'st' + (k === 4 ? ' ctr' : '');
        b.style.gridRow = `${r0 + Math.floor(k / 3) + 1}`;
        b.style.gridColumn = `${c0 + (k % 3) + 1}`;
        b.setAttribute('aria-label', `${f}${k + 1}`);
        b.addEventListener('click', () => { if (k !== 4) { this.values[idx] = this.brush; this.paint(idx); } });
        netEl.appendChild(b);
        this.cells[idx] = b;
      }
    }
    for (const f of FACE_ORDER) {
      const b = document.createElement('button');
      b.type = 'button';
      b.style.background = hex(f);
      b.title = COLOUR_NAME[f];
      b.setAttribute('aria-label', COLOUR_NAME[f]);
      b.addEventListener('click', () => { this.brush = f; this.refreshPalette(); });
      paletteEl.appendChild(b);
    }
    this.refreshPalette();
    this.refresh();
  }
  refreshPalette() {
    [...this.palette.children].forEach((b, i) => b.classList.toggle('sel', FACE_ORDER[i] === this.brush));
  }
  paint(i) {
    const v = this.values[i];
    this.cells[i].classList.toggle('blank', v === '.');
    this.cells[i].style.background = v === '.' ? '' : hex(v);
  }
  refresh() { for (let i = 0; i < 54; i++) this.paint(i); }
  set(str) { this.values = str.split(''); this.refresh(); }
  clear() { for (let i = 0; i < 54; i++) if (i % 9 !== 4) this.values[i] = '.'; this.refresh(); }
  get() { return this.values.join(''); }
}
