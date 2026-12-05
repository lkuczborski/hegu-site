// The numeric viewport technique comes from DuoWide by @hyungchulc.
// https://github.com/hyungchulc/duowide
// Copyright (c) 2026 hyungchulc. MIT license included in assets/DuoWide-MIT.txt.
// On the closed Duo, Safari can paint a numeric layout viewport beneath its
// glass bars. The visual viewport still describes the area safe for controls.
(() => {
  const view = window.visualViewport;
  if (!view || !matchMedia('(pointer: coarse)').matches) return;

  const meta = document.querySelector('meta[name="viewport"]');
  const normal = meta.content;
  const root = document.documentElement;
  let display;
  let refreshTimer;
  let refreshPending = false;

  function refreshCover() {
    if (!refreshPending || !root.classList.contains('duo-cover')) return;
    const dialog = document.querySelector('dialog[open]');
    if (dialog) {
      // Let an active overview finish before recreating Safari's viewport.
      dialog.addEventListener('close', refreshCover, { once: true });
      return;
    }
    refreshPending = false;
    const saved = { scrollTop: document.body.scrollTop };
    window.dispatchEvent(new CustomEvent('hegucoverrefresh', { detail: saved }));
    history.replaceState({ ...history.state, heguCover: saved }, '');
    location.reload();
  }

  function fit() {
    // At pinch zoom the visual viewport shrinks in CSS pixels. Measure the
    // unzoomed opening so a pinch never triggers a change of layout mode.
    const width = Math.round(view.width * view.scale);
    const height = Math.round(view.height * view.scale);
    const closed = Math.min(outerWidth, outerHeight) === 466 &&
      Math.max(outerWidth, outerHeight) === 678 && Math.abs(outerWidth - width - 84) < 2;
    if (closed) {
      root.style.setProperty('--reading-width', width + 'px');
      root.style.setProperty('--reading-height', height + 'px');
    } else if (root.classList.contains('duo-cover')) {
      root.style.removeProperty('--reading-width');
      root.style.removeProperty('--reading-height');
    }
    const changed = root.classList.contains('duo-cover') !== closed;
    root.classList.toggle('duo-cover', closed);
    const content = closed
      ? 'width=' + outerWidth + ', height=' + outerHeight + ', initial-scale=1, viewport-fit=cover'
      : normal;
    if (meta.content !== content) meta.content = content;
    if (changed) window.dispatchEvent(new Event('heguviewportchange'));

    // Safari can keep the inner display's paint clip after a fold, even
    // when the DOM already reports the correct cover dimensions. Recreate
    // the viewport once per settled display change, never on a normal load.
    const inner = Math.min(outerWidth, outerHeight) === 669 && Math.max(outerWidth, outerHeight) === 951;
    if (!closed && !inner) return;
    const nextDisplay = closed ? outerWidth : 'inner';
    if (nextDisplay === display) return;
    clearTimeout(refreshTimer);
    refreshPending = closed && display !== undefined;
    display = nextDisplay;
    if (refreshPending) refreshTimer = setTimeout(refreshCover, 300);
  }
  fit();
  document.addEventListener('DOMContentLoaded', () => {
    if (!history.state?.heguCover) return;
    const { heguCover, ...rest } = history.state;
    history.replaceState(rest, '');
    document.body.scrollTop = heguCover.scrollTop;
    window.dispatchEvent(new CustomEvent('hegucoverrestore', { detail: heguCover }));
  }, { once: true });
  window.addEventListener('pageshow', fit);
  window.addEventListener('resize', fit);
  view.addEventListener('resize', fit);
})();
