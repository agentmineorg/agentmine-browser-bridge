/* 0ms pre-paint @agentmine/ui-shell boot (am_ui cookie + ?ui= + agentmine_ui_prefs_v1, MV3 CSP safe) */
(function () {
  try {
    var validT = ['dark', 'light'];
    var validS = ['x', 'tiktok', 'google', 'reddit', 'facebook', 'microsoft'];
    var validH = ['right', 'left'];
    var prefs = null;

    var sp = new URLSearchParams(location.search);
    var q = sp.get('ui');
    if (q) {
      var qp = q.split(',');
      prefs = {
        theme: validT.indexOf(qp[0]) !== -1 ? qp[0] : 'dark',
        skin: validS.indexOf(qp[1]) !== -1 ? qp[1] : 'x',
        hand: validH.indexOf(qp[2]) !== -1 ? qp[2] : 'right',
      };
      localStorage.setItem('agentmine_ui_prefs_v1', JSON.stringify(prefs));
    }

    if (!prefs) {
      var m = /(?:^|;\s*)am_ui=([^;]+)/.exec(document.cookie || '');
      if (m) {
        var cp = decodeURIComponent(m[1]).split('|');
        prefs = {
          theme: validT.indexOf(cp[0]) !== -1 ? cp[0] : 'dark',
          skin: validS.indexOf(cp[1]) !== -1 ? cp[1] : 'x',
          hand: validH.indexOf(cp[2]) !== -1 ? cp[2] : 'right',
        };
      }
    }

    if (!prefs) {
      var raw = localStorage.getItem('agentmine_ui_prefs_v1');
      if (raw) {
        var parsed = JSON.parse(raw);
        prefs = {
          theme: validT.indexOf(parsed.theme) !== -1 ? parsed.theme : 'dark',
          skin: validS.indexOf(parsed.skin) !== -1 ? parsed.skin : 'x',
          hand: validH.indexOf(parsed.hand) !== -1 ? parsed.hand : 'right',
        };
      }
    }

    if (!prefs) {
      var prefersLight = window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches;
      prefs = { theme: prefersLight ? 'light' : 'dark', skin: 'x', hand: 'right' };
    }

    var root = document.documentElement;
    root.setAttribute('data-theme', prefs.theme);
    root.setAttribute('data-skin', prefs.skin);
    root.setAttribute('data-hand', prefs.hand);
    if (location.protocol === 'chrome-extension:' && location.search.indexOf('full=1') === -1 && location.search.indexOf('sidepanel=1') === -1) {
      root.setAttribute('data-popup', '1');
    }
  } catch (e) {}
})();
