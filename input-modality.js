// Safari can keep :focus-visible when a tap closes a dialog and focus returns
// to its opener. Keep that focus for navigation and style it for keyboard use.
document.addEventListener('pointerdown', event => {
  document.documentElement.classList.toggle('tap-input', event.pointerType === 'touch' || event.pointerType === 'pen');
}, { capture: true, passive: true });

document.addEventListener('keydown', () => {
  document.documentElement.classList.remove('tap-input');
}, true);
