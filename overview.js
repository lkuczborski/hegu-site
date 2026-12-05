const overviewLink = document.querySelector('.overview-link');
const overviewDialog = document.querySelector('#overview');

if (typeof overviewDialog.showModal === 'function') {
  const player = overviewDialog.querySelector('.video-player');
  const desk = document.querySelector('.desk-view');
  const closeButton = overviewDialog.querySelector('button');
  let youtube;
  let apiScript;
  overviewLink.setAttribute('aria-haspopup', 'dialog');

  // The iframe works before the optional API loads. On a Duo refresh the
  // API also lets the reopened player pick up at the previous playhead.
  function connectPlayer() {
    const frame = player.querySelector('iframe');
    if (frame && window.YT?.Player) youtube = new YT.Player(frame);
  }

  function openOverview(resume) {
    if (overviewDialog.open) return;
    if (document.documentElement.classList.contains('duo-cover')) {
      // Safari clips its native top layer at the cover bars. The fixed dialog
      // paints to the edges while its controls stay inside the reading area.
      overviewDialog.show();
      desk.inert = true;
    } else {
      overviewDialog.showModal();
    }

    const frame = document.createElement('iframe');
    const videoId = new URL(overviewLink.href).searchParams.get('v');
    const url = new URL('https://www.youtube-nocookie.com/embed/' + videoId);
    url.searchParams.set('playsinline', '1');
    url.searchParams.set('autoplay', resume && !resume.playing ? '0' : '1');
    if (resume?.time > 0) url.searchParams.set('start', Math.floor(resume.time));
    const trackPlayback = matchMedia('(pointer: coarse)').matches && location.origin !== 'null';
    if (trackPlayback) {
      url.searchParams.set('enablejsapi', '1');
      url.searchParams.set('origin', location.origin);
    }
    frame.src = url.href;
    frame.title = 'Hegu Overview | Sticky Notes for Mac';
    frame.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
    frame.allowFullscreen = true;
    frame.referrerPolicy = 'strict-origin-when-cross-origin';
    player.replaceChildren(frame);

    if (trackPlayback && window.YT?.Player) connectPlayer();
    else if (trackPlayback && !apiScript) {
      window.onYouTubeIframeAPIReady = connectPlayer;
      apiScript = document.createElement('script');
      apiScript.src = 'https://www.youtube.com/iframe_api';
      document.head.append(apiScript);
    }
  }

  overviewLink.addEventListener('click', event => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    openOverview();
    if (event.detail === 0) closeButton.focus({ preventScroll: true });
  });
  overviewDialog.addEventListener('click', event => {
    if (event.target === overviewDialog) overviewDialog.close();
  });
  overviewDialog.addEventListener('close', () => {
    desk.inert = false;
    youtube?.destroy();
    youtube = null;
    player.replaceChildren();
    overviewLink.classList.add('returned-focus');
    overviewLink.focus({ preventScroll: true });
  });
  overviewLink.addEventListener('blur', () => overviewLink.classList.remove('returned-focus'));
  window.addEventListener('hegucoverrefresh', ({ detail }) => {
    if (!overviewDialog.open) return;
    const state = youtube?.getPlayerState?.();
    detail.overview = { time: youtube?.getCurrentTime?.() || 0, playing: state === 1 || state === 3 };
  });
  window.addEventListener('hegucoverrestore', ({ detail }) => {
    if (detail.overview) openOverview(detail.overview);
  });
}
