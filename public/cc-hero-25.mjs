// The family walk: a silent looping film laid over its own first frame, which the
// page already shows. Reduced motion, data saving and failures keep that picture.
const motion = matchMedia('(prefers-reduced-motion: no-preference)');
const phone = matchMedia('(max-width: 600px)');
const wideAR = matchMedia('(min-width: 621px)');
const wideEN = matchMedia('(min-width: 861px)');
const type = 'video/webm; codecs="vp9"';
const seconds = 1388 / 60;
const playable = document.createElement('video').canPlayType(type) !== '';
let current = null;

// The whole film is fetched first, so it never stalls.
let film = null;
function loadFilm() {
  film ??= fetch('/cc-walk-25.webm').then(response => {
    if (!response.ok) throw new Error('Film unavailable');
    return response.arrayBuffer();
  }).catch(error => { film = null; throw error; });
  return film;
}

// Starting a file again freezes the walk for a moment. Here the film is added after
// itself before each end, so it only ever plays forward. Older browsers loop the file.
function endless(video, film) {
  if (!window.MediaSource?.isTypeSupported(type)) return URL.createObjectURL(new Blob([film], { type }));
  const source = new MediaSource();
  const url = URL.createObjectURL(source);
  source.addEventListener('sourceopen', () => {
    URL.revokeObjectURL(url);
    const track = source.addSourceBuffer(type);
    let added = 0, dropped = 0;
    function extend() {
      if (track.updating || added * seconds - video.currentTime > seconds / 2) return;
      // Forget the rounds already shown, so memory stays small.
      if (dropped < added - 1) return track.remove(0, (dropped = added - 1) * seconds);
      track.timestampOffset = added++ * seconds;
      track.appendBuffer(film);
    }
    track.addEventListener('updateend', extend);
    video.addEventListener('timeupdate', extend);
    extend();
  }, { once: true });
  return url;
}

function canPlay(lang) {
  return playable && motion.matches && !navigator.connection?.saveData &&
    (phone.matches || (lang === 'ar' ? wideAR : wideEN).matches);
}

function attach(media, lang) {
  const still = media.querySelector('img');
  const video = document.createElement('video');
  video.muted = video.loop = video.playsInline = video.disablePictureInPicture = true;
  video.setAttribute('aria-hidden', 'true');
  let visible = false, loading = false, closed = false;

  function sync() {
    if (closed || !video.isConnected) return;
    if (!visible || document.hidden) video.pause();
    // Low-power modes refuse to start a film: keep the picture instead.
    else video.play().catch(error => { if (error.name === 'NotAllowedError') close(); });
  }

  function close() {
    if (closed) return;
    closed = true;
    visibility.disconnect();
    document.removeEventListener('visibilitychange', sync);
    video.pause();
    video.remove();
    still.style.opacity = '';
  }

  async function init() {
    loading = true;
    try {
      const film = await loadFilm();
      if (closed || !media.isConnected) return;
      video.addEventListener('error', close, { once: true });
      video.src = endless(video, film);
      // The picture shows through until the film paints. The film fades out at its top,
      // so the picture then leaves, or its shops would stand still behind the moving ones.
      const uncover = () => { if (!closed) still.style.opacity = '0'; };
      if (video.requestVideoFrameCallback) video.requestVideoFrameCallback(uncover);
      else video.addEventListener('loadeddata', uncover, { once: true });
      media.append(video);
      document.addEventListener('visibilitychange', sync);
      sync();
    } catch { close(); }
  }

  const visibility = new IntersectionObserver(entries => {
    visible = entries[entries.length - 1].isIntersecting;
    if (visible && !loading) void init();
    sync();
  });
  visibility.observe(media);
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
for (const query of [motion, phone, wideAR, wideEN]) query.addEventListener('change', connect);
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
// On phones, wait for visibility before spending data on the film.
if (!phone.matches && canPlay(document.documentElement.lang.startsWith('ar') ? 'ar' : 'en')) loadFilm().catch(() => {});
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
else start();
