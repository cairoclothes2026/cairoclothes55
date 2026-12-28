// The family walk: a silent looping film laid over its own first frame, which the
// page already shows. Phones, reduced motion, data saving and failures keep that picture.
const motion = matchMedia('(prefers-reduced-motion: no-preference)');
const wideAR = matchMedia('(min-width: 621px)');
const wideEN = matchMedia('(min-width: 861px)');
const playable = document.createElement('video').canPlayType('video/webm; codecs="vp9"') !== '';
let current = null;
let pausedAt = null;

// Our worker answers without byte ranges, which Safari needs to stream a film.
let film = null;
function loadFilm() {
  film ??= fetch('/cc-walk-21.webm').then(response => {
    if (!response.ok) throw new Error('Film unavailable');
    return response.blob();
  }).then(blob => URL.createObjectURL(blob)).catch(error => { film = null; throw error; });
  return film;
}

function canPlay(lang) {
  return playable && motion.matches && !navigator.connection?.saveData && (lang === 'ar' ? wideAR : wideEN).matches;
}

function attach(media, lang) {
  const hero = media.closest('.cc-hero');
  const ar = lang === 'ar';
  const video = document.createElement('video');
  video.muted = video.loop = video.playsInline = video.disablePictureInPicture = true;
  video.setAttribute('aria-hidden', 'true');
  const button = document.createElement('button');
  button.type = 'button';
  button.style.cssText = 'position:absolute;bottom:13px;' + (ar ? 'left' : 'right') +
    ':14px;display:grid;place-items:center;width:34px;height:34px;z-index:3;cursor:pointer;background:rgba(37,36,34,.64);color:#fffcf2;border:1px solid rgba(255,252,242,.52);border-radius:50%;padding:0';
  let visible = false, loading = false, closed = false;

  function describe() {
    const paused = pausedAt !== null;
    button.setAttribute('aria-label', paused
      ? (ar ? 'تشغيل الحركة' : 'Play animation')
      : (ar ? 'إيقاف الحركة مؤقتًا' : 'Pause animation'));
    button.innerHTML = '<svg aria-hidden="true" width="15" height="15" viewBox="0 0 16 16" fill="currentColor"><path d="' +
      (paused ? 'M4 2L14 8L4 14Z' : 'M3 2h3.5v12H3zM9.5 2H13v12H9.5z') + '"/></svg>';
  }

  function pause() {
    pausedAt = video.currentTime;
    describe();
    sync();
  }

  function sync() {
    if (closed || !video.isConnected) return;
    if (!visible || pausedAt !== null || document.hidden) video.pause();
    // Low-power modes refuse to start a film: offer the play button instead.
    else video.play().catch(error => { if (error.name === 'NotAllowedError' && !closed) pause(); });
  }

  function close() {
    if (closed) return;
    closed = true;
    visibility.disconnect();
    document.removeEventListener('visibilitychange', sync);
    video.pause();
    video.remove();
    button.remove();
  }

  async function init() {
    loading = true;
    try {
      const source = await loadFilm();
      if (closed || !media.isConnected) return;
      video.addEventListener('error', close, { once: true });
      video.src = source;
      video.currentTime = pausedAt ?? 0;
      // The picture shows through until the film paints the same first frame.
      media.append(video);
      describe();
      hero.append(button);
      button.onclick = event => {
        event.preventDefault();
        event.stopPropagation();
        if (pausedAt === null) return pause();
        pausedAt = null;
        describe();
        sync();
      };
      document.addEventListener('visibilitychange', sync);
      sync();
    } catch { close(); }
  }

  const visibility = new IntersectionObserver(entries => {
    visible = entries[entries.length - 1].isIntersecting;
    if (visible && !loading) void init();
    sync();
  });
  visibility.observe(hero);
  return { media, lang, close };
}

function connect() {
  // Wait for the toolbar's post-hydration signal before touching the DOM.
  const ready = document.documentElement.style.getPropertyValue('--mobile-toolbar-height');
  const media = ready ? document.querySelector('.cc-home .cc-hero-media') : null;
  const lang = media?.closest('.cc-home').lang === 'ar' ? 'ar' : 'en';
  const play = media && canPlay(lang);
  if (current && !(play && current.media === media && current.lang === lang)) {
    current.close();
    current = null;
  }
  if (play) current ??= attach(media, lang);
}
for (const query of [motion, wideAR, wideEN]) query.addEventListener('change', connect);
navigator.connection?.addEventListener?.('change', connect);
const watcher = new MutationObserver(records => {
  if (current?.media.isConnected && records.every(record => record.type === 'childList')) return;
  connect();
});
function start() {
  watcher.observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['lang'] });
  watcher.observe(document.documentElement, { attributes: true, attributeFilter: ['style'] });
  connect();
}
// Fetch the film while the page is still starting, so the walk is not late.
if (canPlay(document.documentElement.lang.startsWith('ar') ? 'ar' : 'en')) loadFilm().catch(() => {});
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
else start();
