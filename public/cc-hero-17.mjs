import { makeScene, LOOP } from './cc-scene-17.mjs?v=5';

// The animated layout mounts one canvas. Only static layouts and unavailable
// renderers need the still exported from this scene's first frame.
const motion = matchMedia('(prefers-reduced-motion: no-preference)');
const visibleHero = matchMedia('(min-width: 601px)');
const wideAR = matchMedia('(min-width: 621px)');
const wideEN = matchMedia('(min-width: 861px)');
// Tall screens put the words above the family instead of beside them.
const tall = matchMedia('(orientation: portrait)');
const target = '.cc-home .cc-hero-media[data-cc-scene]';
const shade = [
  'rgba(24,23,21,.72) 0%', 'rgba(24,23,21,.69) 24%', 'rgba(24,23,21,.62) 34%',
  'rgba(24,23,21,.53) 40%', 'rgba(24,23,21,.36) 46%', 'rgba(24,23,21,.13) 52%',
  'rgba(24,23,21,0) 58%'
].join(',');
let current = null;
let pausedAt = null;

async function loadImage(src) {
  const image = new Image();
  image.decoding = 'async';
  image.fetchPriority = 'high';
  image.src = src;
  await image.decode();
  return image;
}

let photos = null;
function loadPhotos() {
  photos ??= Promise.all([
    loadImage('/cc-family-17.webp'), loadImage('/cc-shopA-17.webp'),
    loadImage('/cc-shopB-17.webp'), loadImage('/cc-floor-17.webp')
  ]).catch(error => { photos = null; throw error; });
  return photos;
}

function canPlay(lang) {
  return motion.matches && !navigator.connection?.saveData && (lang === 'ar' ? wideAR : wideEN).matches;
}

function stillFrame(media) {
  const image = new Image();
  image.alt = '';
  image.src = media.dataset.ccScene;
  media.append(image);
  return image;
}

function attach(media, mode) {
  const hero = media.closest('.cc-hero');
  const previousShade = hero.style.getPropertyValue('--cc-hero-shade');
  const ar = mode === 'ar';
  const canvas = document.createElement('canvas');
  // Only the fallback image uses object-fit and the English mirror.
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = 'position:absolute;inset:0;display:block;width:100%;height:100%;pointer-events:none';
  const button = document.createElement('button');
  button.type = 'button';
  button.style.cssText = 'position:absolute;bottom:13px;' + (ar ? 'left' : 'right') +
    ':14px;display:grid;place-items:center;width:34px;height:34px;z-index:3;cursor:pointer;background:rgba(37,36,34,.64);color:#fffcf2;border:1px solid rgba(255,252,242,.52);border-radius:50%;padding:0';

  let scene, fallback, request = 0, last = null, elapsed = pausedAt ?? 0;
  let visible = false, loading = false, closed = false;

  function describe() {
    const paused = pausedAt !== null;
    button.setAttribute('aria-label', paused
      ? (ar ? 'تشغيل الحركة' : 'Play animation')
      : (ar ? 'إيقاف الحركة مؤقتًا' : 'Pause animation'));
    button.innerHTML = '<svg aria-hidden="true" width="15" height="15" viewBox="0 0 16 16" fill="currentColor"><path d="' +
      (paused ? 'M4 2L14 8L4 14Z' : 'M3 2h3.5v12H3zM9.5 2H13v12H9.5z') + '"/></svg>';
  }

  function draw() {
    scene.draw(elapsed / 1000, mode, tall.matches);
  }

  function tick(now) {
    if (closed || !visible || pausedAt !== null || document.hidden) return;
    if (last !== null) elapsed = (elapsed + now - last) % (LOOP * 1000);
    last = now;
    try { draw(); } catch { fail(); return; }
    request = requestAnimationFrame(tick);
  }

  function sync() {
    cancelAnimationFrame(request);
    last = null;
    if (!closed && scene && visible && pausedAt === null && !document.hidden) {
      request = requestAnimationFrame(tick);
    }
  }

  function resize() {
    const { width, height } = hero.getBoundingClientRect();
    if (!width || !height) return;
    // Cap GPU work without changing the ratio, including on tall screens.
    const scale = Math.min(devicePixelRatio, 1.5, 2172 / width, Math.sqrt(2e6 / (width * height)));
    const w = Math.max(1, Math.round(width * scale)), h = Math.max(1, Math.round(height * scale));
    if (canvas.width === w && canvas.height === h) return;
    canvas.width = w;
    canvas.height = h;
    if (scene) try { draw(); } catch { fail(); }
  }

  const sizing = new ResizeObserver(resize);
  const visibility = new IntersectionObserver(entries => {
    visible = entries[entries.length - 1].isIntersecting;
    if (visible && !loading && !scene && !closed) void init();
    sync();
  });

  function close() {
    fallback?.remove();
    if (closed) return;
    closed = true;
    cancelAnimationFrame(request);
    sizing.disconnect();
    visibility.disconnect();
    document.removeEventListener('visibilitychange', sync);
    canvas.remove();
    button.remove();
    if (previousShade) hero.style.setProperty('--cc-hero-shade', previousShade);
    else hero.style.removeProperty('--cc-hero-shade');
    scene?.dispose?.();
    scene = null;
  }

  function fail() {
    if (closed) return;
    close();
    if (media.isConnected) fallback = stillFrame(media);
  }

  async function init() {
    loading = true;
    try {
      const [family, street, shops, floor] = await loadPhotos();
      if (closed || !media.isConnected || !visible) return;
      resize();
      scene = makeScene(canvas, family, street, shops, floor);
      photos = null; // The graphics card has its own copies now.
      canvas.addEventListener('webglcontextlost', fail, { once: true });
      canvas.addEventListener('contextlost', fail, { once: true });
      // Fade in over the plain background only, never over the still photo.
      draw();
      describe();
      media.append(canvas);
      canvas.animate?.({ opacity: [0, 1] }, { duration: 450, easing: 'ease-out' });
      hero.style.setProperty('--cc-hero-shade', shade);
      hero.append(button);
      button.onclick = event => {
        event.preventDefault();
        event.stopPropagation();
        pausedAt = pausedAt === null ? elapsed : null;
        describe();
        sync();
      };
      sizing.observe(hero);
      document.addEventListener('visibilitychange', sync);
      sync();
    } catch { fail(); }
    finally { loading = false; }
  }
  visibility.observe(hero);
  return { media, mode, close };
}

function connect() {
  // Wait for the toolbar's post-hydration signal before touching the DOM.
  const ready = document.documentElement.style.getPropertyValue('--mobile-toolbar-height');
  const media = ready && visibleHero.matches && document.querySelector(target);
  const lang = media && media.closest('.cc-home').lang === 'ar' ? 'ar' : 'en';
  const play = canPlay(lang);
  const mode = play ? lang : 'still';
  if (current && (current.media !== media || current.mode !== mode)) {
    current.close();
    current = null;
  }
  if (!media || current) return;
  if (play) current = attach(media, mode);
  else {
    const image = stillFrame(media);
    current = { media, mode, close: () => image.remove() };
  }
}
for (const query of [motion, visibleHero, wideAR, wideEN]) query.addEventListener('change', connect);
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
// Fetch the photos while the page is still starting, so the scene is not late.
if (canPlay(document.documentElement.lang === 'ar' ? 'ar' : 'en')) loadPhotos().catch(() => {});
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
else start();
