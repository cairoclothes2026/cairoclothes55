// Progressive controls use the existing forms and routing. Each optional module
// loads only for the surface where it can be used.
const phone = matchMedia('(max-width: 600px)');
let nav, auth, price;
const loadNav = () => {
  if (phone.matches && !nav) {
    nav = import('/cc-nav-17.mjs?v=2').then(module => module.initNav())
      .catch(() => {nav = null});
  }
};
function hydrateTools() {
  if (!auth && document.querySelector('.account-portal-card, input[autocomplete="one-time-code"]')) {
    auth = import('/cc-auth-12.mjs').then(module => module.initAuth())
      .catch(() => {auth = null});
  }
  if (!price && document.querySelector('.merchant-products-page')) {
    price = import('/cc-price-13.mjs').then(module => module.initPrice())
      .catch(() => {price = null});
  }
}
// The home menu unmounts immediately, unlike the native popover on other pages.
// Animate an inert copy only for the exit, never postpone link navigation or focus.
function trackMore() {
  const nav = document.querySelector('.cc-home .cc-site-navigation');
  if (!nav || !nav.querySelector('button[aria-controls="cc-mobile-more"]')) return;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const panel = '.cc-mobile-more:not([data-cc-exit])';
  let exit = null;
  const clear = () => { exit?.remove(); exit = null };
  new MutationObserver(changes => {
    if (phone.matches || reduce.matches || nav.querySelector(panel)) { clear(); return }
    for (const change of changes) {
      for (const node of change.removedNodes) {
        if (node.nodeType !== 1 || !node.matches(panel) || !nav.isConnected) continue;
        clear();
        exit = node.cloneNode(true);
        exit.removeAttribute('id');
        exit.inert = true;
        exit.setAttribute('aria-hidden','true');
        exit.setAttribute('data-cc-exit','');
        nav.append(exit);
        const copy = exit;
        const animation = copy.getAnimations?.().find(a => a.animationName === 'cc15-rise');
        if (!animation) clear();
        else animation.finished.catch(() => {}).then(() => { if (exit === copy) clear() });
      }
    }
  }).observe(nav,{childList:true});
}
function start() {
  trackMore();
  loadNav();
  phone.addEventListener('change',loadNav);
  hydrateTools();
  const surfaces = '.account-portal-card, input[autocomplete="one-time-code"], .merchant-products-page';
  // Some routes mount only after session restoration. Do not scan on text edits.
  new MutationObserver(batch => {
    if (auth && price) return;
    for (const change of batch) {
      for (const node of change.addedNodes) {
        if (node.nodeType === 1 && (node.matches(surfaces) || node.querySelector(surfaces))) {
          hydrateTools();
          return;
        }
      }
    }
  }).observe(document.body, {childList:true,subtree:true});
}
if (document.readyState==='loading') document.addEventListener('DOMContentLoaded',start,{once:true});
else start();
