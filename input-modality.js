// Suppress sticky hover and focus styles after touch or pen input.
document.addEventListener('pointerdown', event => {
  document.documentElement.classList.toggle('tap-input', event.pointerType === 'touch' || event.pointerType === 'pen');
}, { capture: true, passive: true });

document.addEventListener('keydown', () => {
  document.documentElement.classList.remove('tap-input');
}, true);
