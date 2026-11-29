// Optional auto-remember script. Chrome runs it only on the store sites the user allowed with the switch in the
// popup (Amazon, Walmart, Target, Best Buy, Steam store). It reads the product page with rdcCollect() from
// collect.js (loaded just before this file) a few seconds after the page or the address changes, and hands the
// short result to the extension's own service worker, which stores the price on this computer. Nothing is sent
// anywhere else and nothing on the page is changed.
(() => {
  if (globalThis.__rdcAutoOn) return;
  globalThis.__rdcAutoOn = true;
  let last = '';
  let timer = 0;
  const send = () => {
    try {
      const raw = rdcCollect(); // eslint-disable-line no-undef
      chrome.runtime.sendMessage({ type: 'auto', raw }).catch(() => {});
    } catch { /* the page changed under us; try again on the next address change */ }
  };
  const check = () => {
    if (location.href === last) return;
    last = location.href;
    clearTimeout(timer);
    timer = setTimeout(send, 2500); // shop pages fill in prices after load
  };
  check();
  setInterval(check, 3000); // single-page shops change the address without reloading
})();
