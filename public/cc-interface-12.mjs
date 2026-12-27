// Progressive controls use the existing forms and routing. Each optional module
// loads only for the surface where it can be used.
const phone = matchMedia('(max-width: 600px)');
let nav, auth, price;
const loadNav = () => {
  if (phone.matches && !nav) {
    nav = import('/cc-nav-12.mjs').then(module => module.initNav())
      .catch(() => {nav = null});
  }
};
function hydrateTools() {
  if (!auth && document.querySelector('.account-portal-card, input[autocomplete="one-time-code"]')) {
    auth = import('/cc-auth-12.mjs').then(module => module.initAuth())
      .catch(() => {auth = null});
  }
  if (!price && document.querySelector('.merchant-products-page')) {
    price = import('/cc-price-12.mjs').then(module => module.initPrice())
      .catch(() => {price = null});
  }
}
function start() {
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
