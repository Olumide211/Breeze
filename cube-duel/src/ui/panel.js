// panel.js — one solver's overlay: label, live ticker (current move highlighted), move counter,
// timer, stage caption with a 7-segment stage bar (human) or phase caption (machine), and the
// verification badges. Everything shown is fed from real solver / logic state by main.js.

export function formatTime(sec) {
  const m = Math.floor(sec / 60), s = sec - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, '0')}`;
}

export class PanelUI {
  constructor(root) {
    this.root = root;
    this.k = {};
    for (const el of root.querySelectorAll('[data-k]')) this.k[el.dataset.k] = el;
    this._tickerKey = '';
    if (this.k.segbar) {
      this.k.segbar.innerHTML = Array.from({ length: 7 }, () => '<div class="seg"><i></i></div>').join('');
      this.segs = [...this.k.segbar.querySelectorAll('.seg i')];
    }
  }

  setCount(n, total) {
    if (this._count !== n) { this.k.count.textContent = n; this._count = n; }
    if (this._total !== total) { this.k.total.textContent = total; this._total = total; }
  }

  setTimer(sec) {
    const t = formatTime(sec);
    if (t !== this._timer) { this.k.timer.textContent = t; this._timer = t; }
  }

  /**
   * moves: [{move, alg?}], active: index being animated (or -1), done: number completed.
   * Renders a window of tokens around the current move; separators mark algorithm boundaries.
   */
  setTicker(moves, active, done, windowBefore = 5, windowSize = 34) {
    const cur = active >= 0 ? active : done;
    const start = Math.max(0, cur - windowBefore);
    const key = `${moves.length}|${start}|${active}|${done}`;
    if (key === this._tickerKey) return;
    this._tickerKey = key;
    let html = '';
    for (let i = start; i < Math.min(moves.length, start + windowSize); i++) {
      if (i > start && moves[i].group !== undefined && moves[i].group !== moves[i - 1].group) html += '<span class="tk sep">·</span>';
      const cls = i === active ? 'tk cur' : i < done ? 'tk done' : 'tk';
      html += `<span class="${cls}">${moves[i].move}</span>`;
    }
    if (!moves.length) html = '<span class="tk">—</span>';
    this.k.ticker.innerHTML = html;
  }

  setCaption(num, name, algHtml) {
    if (this._cap === num + name + algHtml) return;
    this._cap = num + name + algHtml;
    this.k.stageNum.textContent = num;
    this.k.stageName.textContent = name;
    this.k.alg.innerHTML = algHtml || '&nbsp;';
  }

  /** fracs: 7 numbers in [0, 1] */
  setSegments(fracs) {
    if (!this.segs) return;
    fracs.forEach((f, i) => { const w = `${Math.round(f * 100)}%`; if (this.segs[i].style.width !== w) this.segs[i].style.width = w; });
  }

  setBuild(pct) {
    const bar = this.k.buildbar;
    if (!bar) return;
    bar.classList.toggle('hidden', pct === null);
    if (pct !== null) bar.firstElementChild.style.width = `${pct}%`;
  }

  clearVerify() { this.k.verify.innerHTML = ''; this.k.verify.classList.remove('punch'); }

  /** result: { wrong, renderOk, renderDetail } */
  showVerify(result, punch = true) {
    const ok = result.wrong === 0;
    const main = ok ? '<div class="vbadge">VERIFIED SOLVED ✓</div>'
      : `<div class="vbadge bad">FAILED: ${result.wrong} sticker${result.wrong === 1 ? '' : 's'} wrong</div>`;
    const tag = result.renderOk ? '<div class="rtag" title="Sticker normals and colours read back from the 3D scene match the logic state">render ✓</div>'
      : `<div class="rtag bad">render ✗ ${result.renderDetail || ''}</div>`;
    this.k.verify.innerHTML = main + tag;
    this.k.verify.classList.toggle('punch', punch);
  }
}

export function escapeHtml(s) {
  return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}
