// The dashboard keeps details behind a click (<details>). A UI test that is about what is inside, not about opening it, opens every one as it
// appears, on every page load of this page or browser context. test/repair-loop.mjs checks the closed-by-default behaviour itself.
export const openDetails = (target) => target.addInitScript(() => {
  const open = () => document.querySelectorAll('details:not([open])').forEach((d) => { if (!d.dataset.opened) { d.dataset.opened = '1'; d.open = true; } });
  new MutationObserver(open).observe(document, { subtree: true, childList: true });
  addEventListener('load', () => { open(); setTimeout(open, 800); });
});
