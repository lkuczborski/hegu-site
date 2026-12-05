const overviewLink = document.querySelector('.overview-link');
const overviewDialog = document.querySelector('#overview');

if (typeof overviewDialog.showModal === 'function') {
  const player = overviewDialog.querySelector('.video-player');
  overviewLink.setAttribute('aria-haspopup', 'dialog');
  overviewLink.addEventListener('click', event => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    overviewDialog.showModal();
    const frame = document.createElement('iframe');
    const videoId = new URL(overviewLink.href).searchParams.get('v');
    frame.src = 'https://www.youtube-nocookie.com/embed/' + videoId + '?autoplay=1&playsinline=1';
    frame.title = 'Hegu Overview | Sticky Notes for Mac';
    frame.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
    frame.allowFullscreen = true;
    frame.referrerPolicy = 'strict-origin-when-cross-origin';
    player.replaceChildren(frame);
  });
  overviewDialog.addEventListener('click', event => {
    if (event.target !== overviewDialog) return;
    const bounds = overviewDialog.getBoundingClientRect();
    if (event.clientX < bounds.left || event.clientX > bounds.right ||
        event.clientY < bounds.top || event.clientY > bounds.bottom) overviewDialog.close();
  });
  overviewDialog.addEventListener('close', () => player.replaceChildren());
}
