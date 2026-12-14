/* 0ms pre-paint theme, handedness & popup boot (MV3 CSP safe — external script, zero inline eval) */
(function () {
  try {
    var root = document.documentElement;
    var savedTheme = localStorage.getItem('am_bridge_theme');
    var theme =
      savedTheme === 'dark' || savedTheme === 'light'
        ? savedTheme
        : window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches
          ? 'dark'
          : 'light';
    var hand = localStorage.getItem('am_bridge_hand') === 'left' ? 'left' : 'right';
    root.setAttribute('data-theme', theme);
    root.setAttribute('data-hand', hand);
    if (location.protocol === 'chrome-extension:' && location.search.indexOf('full=1') === -1 && location.search.indexOf('sidepanel=1') === -1) {
      root.setAttribute('data-popup', '1');
    }
  } catch (e) {}
})();
