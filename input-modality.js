// Safari can keep :focus-visible when a pointer dismisses a dialog and
// focus returns to its opener. Touch and pen also need sticky hover suppressed.
document.addEventListener('pointerdown', event => {
  document.documentElement.classList.add('pointer-input');
  document.documentElement.classList.toggle('tap-input', event.pointerType === 'touch' || event.pointerType === 'pen');
}, { capture: true, passive: true });

document.addEventListener('keydown', () => {
  document.documentElement.classList.remove('tap-input', 'pointer-input');
}, true);
