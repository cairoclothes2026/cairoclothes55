// The archived release imported a prebuilt index.js. Let Vinext supply the
// application at build time so the same guarded entry works on a clean checkout.
export { default } from 'vinext/server/fetch-handler';
