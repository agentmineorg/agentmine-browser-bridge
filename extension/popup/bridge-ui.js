// ../agentmine-kit/packages/ui-shell/src/runtime.mjs
var VALID_SKINS = Object.freeze(["x", "tiktok", "google", "reddit", "facebook", "microsoft"]);
var VALID_THEMES = Object.freeze(["dark", "light"]);
var VALID_HANDS = Object.freeze(["right", "left"]);
var SKIN_META = Object.freeze([
  { id: "x", label: "X" },
  { id: "tiktok", label: "TikTok" },
  { id: "google", label: "Google" },
  { id: "reddit", label: "Reddit" },
  { id: "facebook", label: "Facebook" },
  { id: "microsoft", label: "Microsoft" }
]);
var DEFAULT_PREFS = Object.freeze({
  skin: "x",
  theme: "dark",
  hand: "right"
});
function normalizePrefs(input = {}) {
  return {
    skin: VALID_SKINS.includes(input.skin) ? input.skin : DEFAULT_PREFS.skin,
    theme: VALID_THEMES.includes(input.theme) ? input.theme : DEFAULT_PREFS.theme,
    hand: VALID_HANDS.includes(input.hand) ? input.hand : DEFAULT_PREFS.hand
  };
}
var UI_COOKIE_NAME = "am_ui";
function readCookieUiPrefs(doc = globalThis.document) {
  try {
    const raw = String(doc?.cookie || "");
    const m = /(?:^|;\s*)am_ui=([^;]+)/.exec(raw);
    if (!m) return null;
    const [theme, skin, hand] = decodeURIComponent(m[1]).split("|");
    if (!VALID_THEMES.includes(theme) && !VALID_SKINS.includes(skin)) return null;
    return normalizePrefs({ theme, skin, hand });
  } catch {
    return null;
  }
}
function writeCookieUiPrefs(clean, doc = globalThis.document, loc = globalThis.location) {
  try {
    if (!doc) return;
    const host = String(loc?.hostname || "").toLowerCase();
    const isAgentMine = host === "agentmine.org" || host.endsWith(".agentmine.org");
    const val = encodeURIComponent(`${clean.theme}|${clean.skin}|${clean.hand}`);
    const parts = [`${UI_COOKIE_NAME}=${val}`, "Path=/", "SameSite=Lax", "Max-Age=31536000"];
    if (isAgentMine) {
      parts.push("Domain=.agentmine.org");
      parts.push("Secure");
    }
    doc.cookie = parts.join("; ");
  } catch {
  }
}
function readQueryUiPrefs(loc = globalThis.location, hist = globalThis.history) {
  try {
    if (!loc?.search) return null;
    const params = new URLSearchParams(loc.search);
    const raw = params.get("ui");
    if (!raw) return null;
    const [theme, skin, hand] = raw.split(",");
    const parsed = normalizePrefs({ theme, skin, hand });
    params.delete("ui");
    const cleanSearch = params.toString();
    const cleanUrl = loc.pathname + (cleanSearch ? `?${cleanSearch}` : "") + (loc.hash || "");
    if (hist?.replaceState) hist.replaceState(null, "", cleanUrl);
    return parsed;
  } catch {
    return null;
  }
}
function buildUiQueryParam(prefs = null) {
  const p = prefs ? normalizePrefs(prefs) : loadUiPrefs();
  return `${p.theme},${p.skin},${p.hand}`;
}
function loadUiPrefs(storageKey = "agentmine_ui_prefs_v1", storage = globalThis.localStorage) {
  const fromQuery = readQueryUiPrefs();
  if (fromQuery) {
    saveUiPrefs(fromQuery, storageKey, storage);
    return fromQuery;
  }
  const fromCookie = readCookieUiPrefs();
  if (fromCookie) {
    try {
      storage?.setItem?.(storageKey, JSON.stringify(fromCookie));
    } catch {
    }
    return fromCookie;
  }
  const systemDefault = () => {
    const prefersLight = Boolean(globalThis.window?.matchMedia?.("(prefers-color-scheme: light)")?.matches);
    return { ...DEFAULT_PREFS, theme: prefersLight ? "light" : DEFAULT_PREFS.theme };
  };
  try {
    const raw = storage?.getItem?.(storageKey);
    if (!raw) return systemDefault();
    return normalizePrefs(JSON.parse(raw));
  } catch {
    return systemDefault();
  }
}
function saveUiPrefs(prefs, storageKey = "agentmine_ui_prefs_v1", storage = globalThis.localStorage) {
  const clean = normalizePrefs(prefs);
  try {
    storage?.setItem?.(storageKey, JSON.stringify(clean));
  } catch {
  }
  writeCookieUiPrefs(clean);
  return clean;
}
function applyUiPrefs(prefs, rootEl = globalThis.document?.documentElement) {
  const clean = normalizePrefs(prefs);
  if (rootEl?.setAttribute) {
    rootEl.setAttribute("data-skin", clean.skin);
    rootEl.setAttribute("data-theme", clean.theme);
    rootEl.setAttribute("data-hand", clean.hand);
  }
  return clean;
}
function evaluateHandSwipe(startX, startY, endX, endY, thresholdPx = 36) {
  const dx = endX - startX;
  const dy = endY - startY;
  if (Math.abs(dx) < thresholdPx) return null;
  if (Math.abs(dx) <= Math.abs(dy) * 1.4) return null;
  return dx > 0 ? "right" : "left";
}
function attachHandSwipeGesture(navEl, { onHandChange, thresholdPx = 36 } = {}) {
  if (!navEl?.addEventListener || typeof onHandChange !== "function") return () => {
  };
  let sx = 0;
  let sy = 0;
  let tracking = false;
  const onStart = (e) => {
    const t = e.touches?.[0] || e;
    if (typeof t?.clientX !== "number") return;
    sx = t.clientX;
    sy = t.clientY;
    tracking = true;
  };
  const onEnd = (e) => {
    if (!tracking) return;
    tracking = false;
    const t = e.changedTouches?.[0] || e;
    if (typeof t?.clientX !== "number") return;
    const nextHand = evaluateHandSwipe(sx, sy, t.clientX, t.clientY, thresholdPx);
    if (nextHand) onHandChange(nextHand);
  };
  navEl.addEventListener("touchstart", onStart, { passive: true });
  navEl.addEventListener("touchend", onEnd, { passive: true });
  return () => {
    navEl.removeEventListener("touchstart", onStart);
    navEl.removeEventListener("touchend", onEnd);
  };
}
function createScrollChromeController({
  downThreshold = 28,
  upThreshold = 16,
  pinTopPx = 48
} = {}) {
  let lastY = 0;
  let accDown = 0;
  let accUp = 0;
  let hidden = false;
  return {
    get hidden() {
      return hidden;
    },
    reset(y = 0) {
      lastY = Math.max(0, y);
      accDown = 0;
      accUp = 0;
      hidden = false;
      return hidden;
    },
    update(scrollY, { paused = false, atBottom = false } = {}) {
      const y = Math.max(0, Number(scrollY) || 0);
      const delta = y - lastY;
      lastY = y;
      if (paused || y <= pinTopPx || atBottom) {
        accDown = 0;
        accUp = 0;
        hidden = false;
        return hidden;
      }
      if (delta > 0) {
        accDown += delta;
        accUp = 0;
        if (accDown >= downThreshold) hidden = true;
      } else if (delta < 0) {
        accUp += -delta;
        accDown = 0;
        if (accUp >= upThreshold) hidden = false;
      }
      return hidden;
    }
  };
}
function attachScrollChrome({
  win = globalThis.window,
  doc = globalThis.document,
  isPaused = () => false,
  downThreshold = 28,
  upThreshold = 16,
  pinTopPx = 48
} = {}) {
  if (!win?.addEventListener || !doc?.body) return () => {
  };
  const ctrl = createScrollChromeController({ downThreshold, upThreshold, pinTopPx });
  let ticking = false;
  const topBar = doc.querySelector?.(".ui-top-bar");
  let appliedFixedTop = false;
  let topBarObserver = null;
  const syncTopBarHeight = () => {
    if (topBar && doc.documentElement?.style) {
      const h = Math.round(topBar.getBoundingClientRect?.().height || 0);
      if (h >= 28 && h <= 72) {
        doc.documentElement.style.setProperty("--ui-topbar-h", `${h}px`);
      }
    }
  };
  if (topBar && doc.documentElement?.style) {
    syncTopBarHeight();
    doc.body.classList.add("ui-fixed-topbar");
    appliedFixedTop = true;
    win.addEventListener("resize", syncTopBarHeight, { passive: true });
    if (typeof win.ResizeObserver === "function") {
      topBarObserver = new win.ResizeObserver(syncTopBarHeight);
      topBarObserver.observe(topBar);
    }
  }
  const syncBottomNavHeight = () => {
    const bNav = doc.querySelector?.(".ui-bottom-nav");
    if (bNav && doc.documentElement?.style) {
      const bh = Math.round(bNav.getBoundingClientRect?.().height || 0);
      if (bh >= 40 && bh <= 96) {
        doc.documentElement.style.setProperty("--ui-bottom-nav-h", `${bh}px`);
      }
    }
  };
  syncBottomNavHeight();
  win.addEventListener("resize", syncBottomNavHeight, { passive: true });
  const isInputFocused = () => {
    const tag = doc.activeElement?.tagName;
    return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
  };
  const apply = () => {
    ticking = false;
    const y = win.scrollY || doc.documentElement.scrollTop || 0;
    const maxScroll = Math.max(0, doc.documentElement.scrollHeight - win.innerHeight);
    const atBottom = maxScroll > 60 && y >= maxScroll - 24;
    const shouldHide = ctrl.update(y, { paused: isPaused() || isInputFocused(), atBottom });
    doc.body.classList.toggle("ui-chrome-hidden", shouldHide);
  };
  const onScroll = () => {
    if (!ticking) {
      ticking = true;
      (win.requestAnimationFrame || ((fn) => setTimeout(fn, 16)))(apply);
    }
  };
  win.addEventListener("scroll", onScroll, { passive: true });
  const reveal = () => {
    ctrl.reset(win.scrollY || doc.documentElement.scrollTop || 0);
    doc.body.classList.remove("ui-chrome-hidden");
  };
  const detach = () => {
    win.removeEventListener("scroll", onScroll);
    win.removeEventListener("resize", syncBottomNavHeight);
    win.removeEventListener("resize", syncTopBarHeight);
    topBarObserver?.disconnect?.();
    doc.body.classList.remove("ui-chrome-hidden");
    if (appliedFixedTop) doc.body.classList.remove("ui-fixed-topbar");
  };
  detach.reveal = reveal;
  return detach;
}
function wireUiShell({
  doc = globalThis.document,
  win = globalThis.window,
  storageKey = "agentmine_ui_prefs_v1",
  menuBtn = null,
  popover = null,
  bottomNav = null,
  toastEl = null,
  enableScrollChrome = true
} = {}) {
  if (!doc) return { destroy() {
  }, getPrefs: () => ({ ...DEFAULT_PREFS }) };
  let prefs = loadUiPrefs(storageKey, win?.localStorage);
  let toastTimer = null;
  const showToast = (msg) => {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.classList.add("show");
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove("show"), 1500);
  };
  const sync = (persist = true) => {
    prefs = applyUiPrefs(prefs, doc.documentElement);
    doc.querySelectorAll("[data-set-theme]").forEach((b) => b.classList.toggle("active", b.dataset.setTheme === prefs.theme));
    doc.querySelectorAll("[data-set-skin]").forEach((b) => b.classList.toggle("active", b.dataset.setSkin === prefs.skin));
    doc.querySelectorAll("[data-set-hand]").forEach((b) => b.classList.toggle("active", b.dataset.setHand === prefs.hand));
    if (persist) saveUiPrefs(prefs, storageKey, win?.localStorage);
  };
  sync(false);
  const onMenuClick = (e) => {
    e?.stopPropagation?.();
    if (!popover) return;
    const willOpen = popover.classList.contains("hidden");
    popover.classList.toggle("hidden", !willOpen);
    menuBtn?.setAttribute("aria-expanded", willOpen ? "true" : "false");
    if (willOpen) doc.body.classList.remove("ui-chrome-hidden");
  };
  const onDocClick = (e) => {
    if (popover && !popover.classList.contains("hidden") && !popover.contains(e.target) && e.target !== menuBtn && !menuBtn?.contains?.(e.target)) {
      popover.classList.add("hidden");
      menuBtn?.setAttribute("aria-expanded", "false");
    }
  };
  menuBtn?.addEventListener("click", onMenuClick);
  doc.addEventListener("click", onDocClick);
  doc.querySelectorAll("[data-set-theme]").forEach((b) => {
    b.addEventListener("click", () => {
      prefs.theme = b.dataset.setTheme;
      sync(true);
    });
  });
  doc.querySelectorAll("[data-set-skin]").forEach((b) => {
    b.addEventListener("click", () => {
      prefs.skin = b.dataset.setSkin;
      sync(true);
    });
  });
  doc.querySelectorAll("[data-set-hand]").forEach((b) => {
    b.addEventListener("click", () => {
      prefs.hand = b.dataset.setHand;
      sync(true);
      showToast(prefs.hand === "left" ? "Left-hand thumb arc" : "Right-hand thumb arc");
    });
  });
  const detachSwipe = attachHandSwipeGesture(bottomNav, {
    onHandChange: (nextHand) => {
      if (prefs.hand !== nextHand) {
        prefs.hand = nextHand;
        sync(true);
        showToast(nextHand === "left" ? "Left-hand thumb arc" : "Right-hand thumb arc");
      }
    }
  });
  const detachScroll = enableScrollChrome ? attachScrollChrome({
    win,
    doc,
    isPaused: () => Boolean(
      popover && !popover.classList.contains("hidden") || doc.querySelector?.('.modal-backdrop:not(.hidden), [role="dialog"]:not(.hidden)')
    )
  }) : () => {
  };
  let lastTapTab = null;
  let lastTapAt = 0;
  const onNavTabClick = (e) => {
    const tabBtn = e.target?.closest?.('[data-tab], .bottom-tab, .ui-subtab, button[role="tab"]');
    if (!tabBtn) return;
    if (!tabBtn.closest?.(".ui-bottom-nav, .ui-subtab-bar")) return;
    if (typeof detachScroll.reveal === "function") detachScroll.reveal();
    else doc.body.classList.remove("ui-chrome-hidden");
    const now = Date.now();
    const isAlreadyActive = tabBtn.classList.contains("active") || tabBtn.getAttribute("aria-selected") === "true";
    const isDoubleTap = lastTapTab === tabBtn && now - lastTapAt < 420;
    lastTapTab = tabBtn;
    lastTapAt = now;
    const y = win?.scrollY || doc.documentElement?.scrollTop || 0;
    if ((isAlreadyActive || isDoubleTap) && y > 24 && typeof win?.scrollTo === "function") {
      win.scrollTo({ top: 0, behavior: "smooth" });
    }
  };
  doc.addEventListener("click", onNavTabClick, true);
  return {
    getPrefs: () => ({ ...prefs }),
    setPrefs: (patch) => {
      prefs = normalizePrefs({ ...prefs, ...patch });
      sync(true);
    },
    revealChrome: () => {
      if (typeof detachScroll.reveal === "function") detachScroll.reveal();
      else doc.body.classList.remove("ui-chrome-hidden");
    },
    destroy() {
      menuBtn?.removeEventListener("click", onMenuClick);
      doc.removeEventListener("click", onDocClick);
      doc.removeEventListener("click", onNavTabClick, true);
      detachSwipe();
      detachScroll();
    }
  };
}

// shared/bridge-ui/app.mjs
var STORAGE_KEY = "abb_console_token_v1";
var SAVED_WS_KEY = "abb_saved_workspaces_v1";
var ALL_CAPS = [
  { id: "list_tabs", label: "List tabs" },
  { id: "read_snapshot", label: "Read ARIA / DOM" },
  { id: "analyze_nuance", label: "Read-only analysis" },
  { id: "scroll_nav", label: "Scroll / Wait" },
  { id: "fill_draft", label: "Fill forms & drafts" },
  { id: "act_click", label: "Safe clicks" },
  { id: "publish", label: "Publish (1-click)" },
  { id: "download", label: "Downloads" },
  { id: "request_human_step", label: "Human step (2FA)" },
  { id: "capture_secret", label: "Capture secret to Vault" }
];
var UNIFIED_ROLE_OPTIONS = [
  { value: "viewer", label: "Viewer (read-only)" },
  { value: "operator", label: "Operator (click & automate)" },
  { value: "admin", label: "Admin (full control)" },
  { value: "owner", label: "Owner (root control)" }
];
var $ = (id) => document.getElementById(id);
function esc(v) {
  return String(v ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}
function fmtLocalTime(iso) {
  if (!iso) return "\u2014";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso).slice(11, 19) || "\u2014";
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}
function fmtLocalDateTime(iso) {
  if (!iso) return "Never";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso).slice(0, 16).replace("T", " ");
  return d.toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}
function displayRole(role) {
  const r = String(role || "").toLowerCase();
  if (r === "analyst" || r === "viewer") return "viewer";
  if (r === "drafter" || r === "publisher" || r === "operator") return "operator";
  if (r === "admin") return "admin";
  if (r === "owner") return "owner";
  return r || "viewer";
}
function roleBadgeClass(role) {
  const r = displayRole(role);
  if (r === "owner") return "warn";
  if (r === "admin") return "ok";
  if (r === "operator") return "info";
  return "";
}
function roleRank(role) {
  const r = displayRole(role);
  if (r === "owner") return 0;
  if (r === "admin") return 1;
  if (r === "operator") return 2;
  return 3;
}
function parseTokenInfo(tok) {
  const raw = String(tok || "").trim();
  const m = /^abb_(usr|agt|ext)_(ws_[a-f0-9]+)_([a-f0-9]+)$/i.exec(raw);
  if (!m) return null;
  return { raw, kind: m[1].toLowerCase(), workspaceId: m[2] };
}
function csvEscape(v) {
  const s = v == null ? "" : String(v);
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
function downloadExport(filename, text, mime) {
  try {
    const blob = new Blob([text], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1e3);
  } catch {
  }
}
async function copyRaw(text) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.cssText = "position:fixed;left:-9999px;top:0;opacity:0;";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}
function initBridgeUi({ mode = "web", baseUrl = "" } = {}) {
  const isExt = mode === "extension";
  document.body.classList.add(isExt ? "mode-extension" : "mode-web");
  if (isExt && new URLSearchParams(window.location.search).get("tab") === "1") {
    document.body.classList.add("popout-mode", "tab-mode");
  }
  wireUiShell({
    menuBtn: $("ui-menu-btn"),
    popover: $("ui-menu-popover"),
    bottomNav: $("mobile-bottom-nav"),
    toastEl: $("ui-hand-toast"),
    enableScrollChrome: !isExt || document.body.classList.contains("tab-mode")
  });
  let sessionToken = "";
  let workspaceId = "";
  let accountUser = null;
  let accountSessionToken = "";
  let accountWorkspaces = [];
  const AUTH_ORIGIN = "https://auth.agentmine.org";
  const LAST_WS_KEY = "abb_last_ws_v1";
  let relayOrigin = baseUrl || (isExt ? "https://bridge.agentmine.org" : window.location.origin);
  let latestData = null;
  let extState = null;
  let currentTabInfo = null;
  const KNOWN_KEYS_STORAGE = "abb_known_keys_v1";
  const knownTokensById = /* @__PURE__ */ new Map();
  let editingState = { accessKey: null, browserId: null, workspaceId: null };
  function readPersistedKeys() {
    if (isExt) return [];
    try {
      const list = JSON.parse(localStorage.getItem(KNOWN_KEYS_STORAGE) || "[]");
      return Array.isArray(list) ? list : [];
    } catch {
      return [];
    }
  }
  function rememberKnownRawToken(id, rawToken) {
    if (!rawToken) return;
    if (id) knownTokensById.set(id, rawToken);
    if (!isExt) {
      const list = readPersistedKeys().filter((t) => t !== rawToken);
      list.unshift(rawToken);
      try {
        localStorage.setItem(KNOWN_KEYS_STORAGE, JSON.stringify(list.slice(0, 24)));
      } catch {
      }
    }
  }
  function tokenMatchesPrefix(raw, prefix) {
    if (!raw || !prefix) return false;
    const parts = String(prefix).split("\u2022\u2022\u2022\u2022");
    if (parts.length === 2) {
      return raw.startsWith(parts[0]) && raw.endsWith(parts[1]);
    }
    return raw.startsWith(String(prefix));
  }
  function resolveKnownRawToken(item, isSelf) {
    if (!item || item.revokedAt) return "";
    if (knownTokensById.has(item.id)) return knownTokensById.get(item.id) || "";
    if (isSelf && sessionToken) return sessionToken;
    const candidates = [
      sessionToken,
      extState?.cloudRelay?.ownerToken || "",
      extState?.cloudRelay?.defaultAgentToken || "",
      ...readPersistedKeys()
    ].filter(Boolean);
    for (const c of candidates) {
      if (tokenMatchesPrefix(c, item.tokenPrefix)) return c;
    }
    return "";
  }
  let currentPerms = { isAdmin: false, canPairBrowser: false };
  let bannerTimer = null;
  let auditDebounce = null;
  let activeTab = "sites";
  let lastSyncAt = 0;
  let lastAccountSyncAt = 0;
  let isSyncing = false;
  const tableStates = {
    workspaces: { search: "", role: "", sortBy: "workspaceName", sortDir: "asc", sortBy2: "", sortDir2: "asc", groupBy: "", page: 1, pageSize: 10, drawer: false, selected: /* @__PURE__ */ new Set(), confirmAct: null },
    access: { search: "", role: "", status: "", domain: "", sortBy: "", sortDir: "asc", sortBy2: "", sortDir2: "asc", groupBy: "", page: 1, pageSize: 10, drawer: false, selected: /* @__PURE__ */ new Set(), confirmAct: null },
    browsers: { search: "", status: "", sortBy: "", sortDir: "desc", sortBy2: "", sortDir2: "asc", groupBy: "", page: 1, pageSize: 10, drawer: false, selected: /* @__PURE__ */ new Set(), confirmAct: null },
    policies: { search: "", level: "", sortBy: "domain", sortDir: "asc", sortBy2: "", sortDir2: "asc", groupBy: "", page: 1, pageSize: 10, drawer: false, selected: /* @__PURE__ */ new Set(), confirmAct: null },
    audit: { search: "", status: "", role: "", domain: "", lastMinutes: "", sortBy: "ts", sortDir: "desc", page: 1, pageSize: 15, total: 0, events: [], drawer: false }
  };
  function sendBg(msg) {
    if (!isExt || !globalThis.chrome?.runtime?.sendMessage) return Promise.resolve({ ok: false });
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage(msg, (resp) => resolve(resp || { ok: false }));
      } catch {
        resolve({ ok: false });
      }
    });
  }
  function showBanner(type, text, autoHideMs = 0) {
    const el = $("status-banner");
    if (!el) return;
    el.className = "status-banner " + (type === "ok" ? "ok" : type === "warn" ? "warn" : "err");
    $("status-banner-text").textContent = text;
    el.classList.remove("hidden");
    if (bannerTimer) clearTimeout(bannerTimer);
    if (autoHideMs > 0) bannerTimer = setTimeout(() => el.classList.add("hidden"), autoHideMs);
  }
  function hideBanner() {
    $("status-banner")?.classList.add("hidden");
    if (bannerTimer) {
      clearTimeout(bannerTimer);
      bannerTimer = null;
    }
  }
  function setFormMsg(id, type, text) {
    const el = $(id);
    if (!el) return;
    if (!text) {
      el.textContent = "";
      el.className = "form-msg hidden";
      return;
    }
    el.textContent = text;
    el.className = "form-msg " + (type === "ok" ? "ok" : "err");
  }
  function setAdminStatus(text, isError = false) {
    const el = $("admin-status-msg");
    if (!el) return;
    if (!text) {
      el.textContent = "";
      el.className = "status-callout hidden";
      return;
    }
    el.textContent = text;
    el.className = "status-callout" + (isError ? " err" : "");
  }
  async function copyWithButtonFeedback(text, btn, defaultLabel) {
    const ok = await copyRaw(text);
    if (ok) {
      if (btn) {
        btn.textContent = "Copied";
        setTimeout(() => {
          btn.textContent = defaultLabel;
        }, 1600);
      }
      return true;
    }
    showBanner("warn", "Could not copy automatically; copy the value manually.", 4500);
    return false;
  }
  function getApiOrigin() {
    return (isExt ? relayOrigin : window.location.origin).replace(/\/$/, "");
  }
  async function api(path, opts = {}) {
    const headers = Object.assign({ "Content-Type": "application/json" }, opts.headers || {});
    const bearer = sessionToken || accountSessionToken;
    if (bearer) headers.Authorization = "Bearer " + bearer;
    const url = path.startsWith("http") ? path : getApiOrigin() + path;
    const res = await fetch(url, Object.assign({ credentials: "include" }, opts, { headers }));
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.ok === false) {
      const err = new Error(data.error || "HTTP " + res.status);
      err.status = res.status;
      err.code = data.code || "";
      throw err;
    }
    return data;
  }
  function readSavedWorkspaces() {
    const byId = /* @__PURE__ */ new Map();
    for (const w of accountWorkspaces || []) {
      if (!w?.workspaceId) continue;
      byId.set(w.workspaceId, {
        workspaceId: w.workspaceId,
        workspaceName: w.workspaceName || w.workspaceId,
        role: w.role || "owner",
        token: accountSessionToken || "",
        fromAccount: true,
        active: w.workspaceId === workspaceId
      });
    }
    if (isExt) {
      for (const w of extState?.savedWorkspaces || []) {
        if (!w?.workspaceId || byId.has(w.workspaceId)) continue;
        byId.set(w.workspaceId, {
          workspaceId: w.workspaceId,
          workspaceName: w.workspaceName || w.workspaceId,
          token: w.ownerToken || "",
          active: w.workspaceId === extState?.cloudRelay?.workspaceId
        });
      }
      return [...byId.values()];
    }
    try {
      const list = JSON.parse(localStorage.getItem(SAVED_WS_KEY) || "[]");
      if (Array.isArray(list)) {
        for (const w of list) {
          if (!w?.workspaceId || byId.has(w.workspaceId)) continue;
          byId.set(w.workspaceId, w);
        }
      }
    } catch {
    }
    return [...byId.values()];
  }
  function renderAccountUi() {
    const signedIn = Boolean(accountUser);
    $("pop-account-signedin")?.classList.toggle("hidden", !signedIn);
    $("pop-account-signedout")?.classList.toggle("hidden", signedIn);
    if (signedIn) {
      if ($("pop-account-name")) $("pop-account-name").textContent = accountUser.name || accountUser.email;
      if ($("pop-account-email")) $("pop-account-email").textContent = accountUser.email || "";
      if ($("account-signedin-name")) $("account-signedin-name").textContent = accountUser.name || accountUser.email;
      if ($("account-signedin-email")) $("account-signedin-email").textContent = accountUser.email || "";
    }
    $("account-signin-box")?.classList.toggle("hidden", signedIn);
    $("account-signedin-box")?.classList.toggle("hidden", !signedIn);
    if ($("auth-card-title-text")) {
      $("auth-card-title-text").textContent = signedIn ? "Workspaces" : "Sign In to Browser Bridge";
    }
    if ($("saved-ws-label")) {
      $("saved-ws-label").textContent = "Saved on This Browser";
    }
    if (signedIn) {
      renderWorkspacesTable();
    }
    $("advanced-auth-details")?.classList.toggle("hidden", signedIn);
    if ($("advanced-auth-summary")) {
      $("advanced-auth-summary").textContent = isExt ? "Advanced: Join Workspace or Local Mode" : "Advanced: Join Workspace";
    }
    $("local-only-row")?.classList.toggle("hidden", signedIn);
    if ($("login-form-title")) {
      $("login-form-title").textContent = "Join Workspace";
    }
    const isGuestWorkspace = !signedIn && Boolean(workspaceId);
    $("guest-workspace-banner")?.classList.toggle("hidden", !isGuestWorkspace);
    const guestRawKey = sessionToken || (isExt ? extState?.cloudRelay?.ownerToken || "" : "");
    $("guest-copy-key-btn")?.classList.toggle("hidden", !isGuestWorkspace || !guestRawKey);
    if (isExt) {
      const isLocal = !workspaceId && Boolean(extState?.localOnlyMode || extState?.nativeConnected);
      $("local-mode-banner")?.classList.toggle("hidden", !isLocal);
      const badge = $("local-mode-badge");
      if (badge) {
        badge.textContent = extState?.nativeConnected ? "Native Host Online" : "Offline \xB7 No Cloud";
        badge.className = extState?.nativeConnected ? "badge ok" : "badge";
      }
      if ($("local-mode-signin-btn")) {
        $("local-mode-signin-btn").classList.toggle("hidden", signedIn);
      }
      const modeBadge = $("pop-mode-badge");
      if (modeBadge) {
        modeBadge.textContent = isLocal ? "Local" : workspaceId ? "Cloud" : "Not Connected";
        modeBadge.className = isLocal ? "badge" : workspaceId ? "badge ok" : "badge";
      }
      document.querySelectorAll("[data-set-mode]").forEach((btn) => {
        const m = btn.dataset.setMode;
        btn.classList.toggle("active", m === "local" && isLocal || m === "cloud" && !isLocal && Boolean(workspaceId));
      });
    }
  }
  async function completeInlineAuthSession(data) {
    if (isExt) {
      const handoff = await sendBg({
        type: "abb_account_set_session",
        sessionToken: data.sessionToken,
        user: data.user || null,
        workspaces: Array.isArray(data.workspaces) ? data.workspaces : []
      });
      if (!handoff?.ok) throw new Error(handoff?.error || "Could not save session.");
      manualAddWsOpen = false;
      await reloadAll();
      showBanner("ok", "Signed in as " + (data.user?.name || data.user?.email || "AgentMine User") + ".", 3e3);
      return;
    }
    accountUser = data.user || null;
    accountWorkspaces = Array.isArray(data.workspaces) ? data.workspaces : [];
    if (sessionToken && sessionToken.startsWith("abb_usr_")) {
      try {
        const claimed = await api("/api/v1/me/claim-workspace", {
          method: "POST",
          body: JSON.stringify({ ownerToken: sessionToken })
        });
        if (claimed?.workspaceId) {
          workspaceId = claimed.workspaceId;
          try {
            localStorage.setItem(LAST_WS_KEY, workspaceId);
          } catch {
          }
          sessionToken = "";
          saveWebSession("");
          await fetchAccountMe();
        }
      } catch {
      }
    }
    if (!workspaceId && accountWorkspaces[0]?.workspaceId) {
      workspaceId = accountWorkspaces[0].workspaceId;
      try {
        localStorage.setItem(LAST_WS_KEY, workspaceId);
      } catch {
      }
    }
    renderAccountUi();
    if (workspaceId) {
      closeAddWorkspacePanel();
      await reloadAll();
      showBanner("ok", "Signed in as " + (accountUser?.name || accountUser?.email || "AgentMine User") + ".", 3e3);
    } else {
      openAddWorkspacePanel({ manual: false });
      showBanner("ok", "Signed in! Create your first Workspace below.", 3500);
    }
  }
  async function startAccountSignIn({ method = "google" } = {}) {
    const redirect = encodeURIComponent(getApiOrigin() + "/console");
    const uiParam = encodeURIComponent(buildUiQueryParam());
    if (isExt) {
      const btn = method === "passkey" ? $("account-passkey-btn") : $("account-signin-btn");
      if (btn) btn.disabled = true;
      try {
        const res = await fetch(AUTH_ORIGIN + "/api/v1/auth/extension-session", {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ label: "Browser Bridge Extension" })
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok && data?.ok && data?.sessionToken) {
          await completeInlineAuthSession(data);
          if (btn) btn.disabled = false;
          return;
        }
      } catch {
      }
      if (btn) btn.disabled = false;
      const target = method === "passkey" ? AUTH_ORIGIN + "/login?client=extension&auto=1&passkey=1&redirect=" + redirect + "&ui=" + uiParam : AUTH_ORIGIN + "/auth/google/start?client=extension&redirect=" + redirect + "&ui=" + uiParam;
      if (chrome.tabs?.create) chrome.tabs.create({ url: target });
      else window.open(target, "_blank", "noopener");
    } else {
      const target = method === "passkey" ? AUTH_ORIGIN + "/login?client=web&passkey=1&redirect=" + redirect + "&ui=" + uiParam : AUTH_ORIGIN + "/auth/google/start?client=web&redirect=" + redirect + "&ui=" + uiParam;
      window.location.href = target;
    }
  }
  async function fetchAccountMe() {
    try {
      const headers = {};
      if (accountSessionToken) headers.Authorization = "Bearer " + accountSessionToken;
      const res = await fetch(getApiOrigin() + "/api/v1/me", { credentials: "include", headers });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.authenticated && data?.user) {
        accountUser = data.user;
        accountWorkspaces = Array.isArray(data.workspaces) ? data.workspaces : [];
        return "ok";
      }
      if (res.ok && data?.authenticated === false) {
        accountUser = null;
        accountWorkspaces = [];
        return "unauthenticated";
      }
    } catch {
    }
    if (!isExt) {
      accountUser = null;
      accountWorkspaces = [];
    }
    return "error";
  }
  function rememberWorkspace(wsId, wsName, tok) {
    if (isExt || !wsId || !tok) return;
    const list = readSavedWorkspaces().filter((w) => w.workspaceId !== wsId);
    list.unshift({ workspaceId: wsId, workspaceName: wsName || wsId, token: tok, updatedAt: (/* @__PURE__ */ new Date()).toISOString() });
    try {
      localStorage.setItem(SAVED_WS_KEY, JSON.stringify(list.slice(0, 12)));
    } catch {
    }
    renderWorkspaceSwitcher();
  }
  function renderWorkspaceSwitcher() {
    const sel = $("ws-switcher");
    if (!sel) return;
    const saved = readSavedWorkspaces();
    const hasActive = isExt ? Boolean(extState?.cloudRelay?.workspaceId || workspaceId) : Boolean(workspaceId && (sessionToken || accountUser));
    if (!hasActive || saved.length === 0) {
      sel.classList.add("hidden");
      return;
    }
    sel.textContent = "";
    for (const w of saved) {
      const o = document.createElement("option");
      o.value = w.workspaceId;
      o.textContent = w.workspaceName + " (" + w.workspaceId.slice(0, 9) + "\u2026)";
      if (w.workspaceId === workspaceId || w.active) o.selected = true;
      sel.appendChild(o);
    }
    const addOpt = document.createElement("option");
    addOpt.value = "__add__";
    addOpt.textContent = "Manage Workspaces\u2026";
    sel.appendChild(addOpt);
    sel.classList.remove("hidden");
  }
  function renderWorkspacesTable(skipToolbar = false) {
    const tbody = $("workspaces-tbody");
    if (!tbody) return;
    const st = tableStates.workspaces;
    const allItems = readSavedWorkspaces().map((w) => ({
      workspaceId: w.workspaceId,
      workspaceName: w.workspaceName || w.workspaceId,
      role: displayRole(w.role || "owner"),
      fromAccount: Boolean(w.fromAccount),
      active: Boolean(workspaceId && w.workspaceId === workspaceId)
    }));
    if ($("workspaces-count")) $("workspaces-count").textContent = String(allItems.length);
    const q = st.search.trim().toLowerCase();
    let filtered = allItems.filter((w) => {
      if (st.role && w.role !== st.role) return false;
      if (q) {
        const corpus = (w.workspaceName + " " + w.workspaceId + " " + w.role).toLowerCase();
        for (const term of q.split(/\s+/).filter(Boolean)) if (!corpus.includes(term)) return false;
      }
      return true;
    });
    if (st.sortBy || st.sortBy2) {
      filtered = [...filtered].sort((a, b) => {
        const cmp = (key, dir) => {
          if (!key) return 0;
          const v = key === "role" ? roleRank(a.role) - roleRank(b.role) : String(a[key] || "").localeCompare(String(b[key] || ""));
          return dir === "desc" ? -v : v;
        };
        return cmp(st.sortBy, st.sortDir) || cmp(st.sortBy2, st.sortDir2);
      });
    }
    const validSel = new Set(filtered.map((w) => w.workspaceId));
    for (const id of [...st.selected]) if (!validSel.has(id)) st.selected.delete(id);
    if (!skipToolbar) {
      renderTableToolbar("workspaces-dg-controls", {
        state: st,
        placeholder: "Search workspaces by name, ID, role\u2026",
        pills: [
          { key: "role", value: "", label: "All" },
          { key: "role", value: "owner", label: "Owner" },
          { key: "role", value: "admin", label: "Admin" },
          { key: "role", value: "operator", label: "Operator" },
          { key: "role", value: "viewer", label: "Viewer" }
        ],
        sortOptions: [
          { value: "workspaceName", label: "Name (A\u2013Z)" },
          { value: "role", label: "Role" }
        ],
        groupOptions: [{ value: "", label: "No grouping" }, { value: "role", label: "Role" }],
        onUpdate: (src) => renderWorkspacesTable(src === "search"),
        onExportCsv: () => {
          const csv = ["Workspace,ID,Role,Active", ...filtered.map((w) => [w.workspaceName, w.workspaceId, w.role, w.active ? "yes" : "no"].map(csvEscape).join(","))].join("\n");
          downloadExport("agentmine-workspaces.csv", csv, "text/csv;charset=utf-8");
        },
        onExportJson: () => downloadExport("agentmine-workspaces.json", JSON.stringify(filtered, null, 2), "application/json;charset=utf-8"),
        onReset: () => {
          Object.assign(st, { search: "", role: "", sortBy: "workspaceName", sortDir: "asc", sortBy2: "", groupBy: "", page: 1 });
          st.selected.clear();
          renderWorkspacesTable();
        }
      });
    }
    const selAllEl = $("workspaces-sel-all");
    if (selAllEl) {
      selAllEl.disabled = filtered.length === 0;
      selAllEl.checked = filtered.length > 0 && st.selected.size === filtered.length;
      selAllEl.onchange = () => {
        if (selAllEl.checked) filtered.forEach((w) => st.selected.add(w.workspaceId));
        else st.selected.clear();
        renderWorkspacesTable(true);
      };
    }
    const deleteWorkspaces = async (ids) => {
      if (!ids.length) return;
      const accountIds = ids.filter((id) => accountWorkspaces.some((w) => w.workspaceId === id));
      if (accountUser && accountIds.length > 0) {
        try {
          if (accountIds.length === 1) {
            await api("/api/v1/workspaces/" + encodeURIComponent(accountIds[0]), { method: "DELETE" });
          } else {
            await api("/api/v1/me/workspaces/bulk-delete", { method: "POST", body: JSON.stringify({ workspaceIds: accountIds }) });
          }
        } catch (err) {
          if (err.status !== 403 && err.status !== 404) throw err;
        }
      }
      for (const id of ids) {
        if (isExt) {
          await sendBg({ type: "abb_cloud_forget_workspace", workspaceId: id });
        } else {
          try {
            const list = JSON.parse(localStorage.getItem(SAVED_WS_KEY) || "[]");
            if (Array.isArray(list)) {
              localStorage.setItem(SAVED_WS_KEY, JSON.stringify(list.filter((x) => x.workspaceId !== id)));
            }
          } catch {
          }
        }
      }
      if (ids.includes(workspaceId)) {
        workspaceId = "";
        if (isExt) await sendBg({ type: "abb_cloud_disconnect", forget: true });
        else {
          sessionToken = "";
          saveWebSession("");
        }
      }
      st.selected.clear();
      editingState.workspaceId = null;
      await fetchAccountMe();
      if (!workspaceId && accountWorkspaces[0]?.workspaceId) {
        workspaceId = accountWorkspaces[0].workspaceId;
      }
      renderWorkspaceSwitcher();
      renderWorkspacesTable();
      showBanner("ok", "Deleted " + ids.length + " workspace(s).", 3500);
    };
    renderBulkBar("workspaces-dg-bulk", {
      state: st,
      canEdit: true,
      selectedCount: st.selected.size,
      totalMatching: filtered.length,
      allSelected: filtered.length > 0 && st.selected.size === filtered.length,
      onToggleAll: (checked) => {
        if (checked) filtered.forEach((w) => st.selected.add(w.workspaceId));
        else st.selected.clear();
        renderWorkspacesTable(true);
      },
      onRedraw: () => renderWorkspacesTable(true),
      actions: [
        { label: "Delete", cls: "danger", onClick: () => deleteWorkspaces([...st.selected]).catch((err) => showBanner("err", err.message)) }
      ]
    });
    const pg = paginateSlice(filtered, st);
    renderPager("workspaces-dg-pager", {
      page: st.page,
      totalPages: pg.totalPages,
      start: pg.start,
      end: pg.end,
      total: pg.total,
      totalUnfiltered: allItems.length,
      pageSize: st.pageSize,
      onPage: (p) => {
        st.page = p;
        renderWorkspacesTable(true);
      },
      onPageSize: (sz) => {
        st.pageSize = sz;
        st.page = 1;
        renderWorkspacesTable(true);
      }
    });
    if (pg.pageRows.length === 0) {
      tbody.innerHTML = '<tr><td colspan="4" class="muted">' + (allItems.length === 0 ? "No workspaces yet. Create your first workspace above." : "No workspaces match your filter.") + "</td></tr>";
      return;
    }
    const rows = [];
    let lastGroup = null;
    for (const w of pg.pageRows) {
      if (st.groupBy) {
        const gVal = String(w[st.groupBy] || "Other");
        if (gVal !== lastGroup) {
          const cnt = pg.pageRows.filter((x) => String(x[st.groupBy] || "Other") === gVal).length;
          rows.push('<tr class="dg-group-row"><td colspan="4">' + esc(gVal.toUpperCase()) + " (" + cnt + ")</td></tr>");
          lastGroup = gVal;
        }
      }
      const isEditing = editingState.workspaceId === w.workspaceId;
      const checked = st.selected.has(w.workspaceId) ? " checked" : "";
      const activeBadge = w.active ? ' <span class="badge ok">active</span>' : "";
      const localOnlyBadge = !w.fromAccount ? ' <span class="badge warn">browser only</span>' : "";
      const canRename = w.fromAccount && (w.role === "owner" || w.role === "admin");
      const safeBtns = '<button type="button" class="sm' + (w.active ? " ok-btn" : " primary") + '" data-open-ws="' + esc(w.workspaceId) + '">' + (w.active ? "Current" : "Open") + "</button>" + (canRename ? '<button type="button" class="sm" data-edit-ws="' + esc(w.workspaceId) + '">Edit</button>' : "");
      const dangerBtns = '<button type="button" class="sm danger" data-delete-ws="' + esc(w.workspaceId) + '">Delete</button>';
      rows.push(
        '<tr><td class="td-chk"><input type="checkbox" class="dg-chk" data-sel-ws="' + esc(w.workspaceId) + '"' + checked + ' /></td><td class="td-primary"><div class="cell-name">' + esc(w.workspaceName) + activeBadge + localOnlyBadge + '</div><div class="cell-sub"><code>' + esc(w.workspaceId) + '</code></div></td><td data-label="Role"><span class="badge">' + esc(w.role) + '</span></td><td class="td-full"><div class="actions-bar"><div class="actions-safe">' + safeBtns + '</div><div class="actions-danger">' + dangerBtns + "</div></div></td></tr>"
      );
      if (isEditing) {
        rows.push(
          '<tr class="edit-row"><td colspan="4"><div class="edit-box"><div class="edit-fields-grid"><input id="edit-ws-name-' + esc(w.workspaceId) + '" value="' + esc(w.workspaceName) + '" placeholder="Workspace name" /></div><div class="edit-actions"><button type="button" class="sm primary" data-save-ws="' + esc(w.workspaceId) + '">Save</button><button type="button" class="sm" data-cancel-ws-edit="1">Cancel</button></div></div></td></tr>'
        );
      }
    }
    tbody.innerHTML = rows.join("");
    tbody.querySelectorAll("[data-sel-ws]").forEach((chk) => {
      chk.addEventListener("change", () => {
        if (chk.checked) st.selected.add(chk.dataset.selWs);
        else st.selected.delete(chk.dataset.selWs);
        renderWorkspacesTable(true);
      });
    });
    tbody.querySelectorAll("[data-open-ws]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.openWs;
        if (id === workspaceId) closeAddWorkspacePanel();
        else switchToWorkspace(id);
      });
    });
    tbody.querySelectorAll("[data-edit-ws]").forEach((btn) => {
      btn.addEventListener("click", () => {
        editingState.workspaceId = editingState.workspaceId === btn.dataset.editWs ? null : btn.dataset.editWs;
        renderWorkspacesTable(true);
      });
    });
    tbody.querySelectorAll("[data-cancel-ws-edit]").forEach((btn) => {
      btn.addEventListener("click", () => {
        editingState.workspaceId = null;
        renderWorkspacesTable(true);
      });
    });
    tbody.querySelectorAll("[data-save-ws]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const id = btn.dataset.saveWs;
        const name = ($("edit-ws-name-" + id)?.value || "").trim();
        if (!name) return;
        btn.disabled = true;
        btn.textContent = "Saving\u2026";
        try {
          await api("/api/v1/workspaces/" + encodeURIComponent(id), { method: "PATCH", body: JSON.stringify({ name }) });
          editingState.workspaceId = null;
          await fetchAccountMe();
          renderWorkspaceSwitcher();
          renderWorkspacesTable();
          showBanner("ok", 'Workspace renamed to "' + name + '".', 3e3);
        } catch (err) {
          btn.disabled = false;
          btn.textContent = "Save";
          showBanner("err", err.message);
        }
      });
    });
    tbody.querySelectorAll("[data-delete-ws]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        if (btn.dataset.confirmed !== "1") {
          btn.dataset.confirmed = "1";
          btn.textContent = "Confirm?";
          setTimeout(() => {
            if (btn.isConnected && btn.dataset.confirmed === "1") {
              btn.dataset.confirmed = "";
              btn.textContent = "Delete";
            }
          }, 4e3);
          return;
        }
        btn.disabled = true;
        btn.textContent = "Deleting\u2026";
        try {
          await deleteWorkspaces([btn.dataset.deleteWs]);
        } catch (err) {
          btn.disabled = false;
          btn.textContent = "Delete";
          showBanner("err", err.message);
        }
      });
    });
  }
  function renderSavedWorkspaceChips() {
    const sec = $("saved-ws-section");
    const host = $("saved-ws-list");
    if (!sec || !host) return;
    const saved = readSavedWorkspaces();
    host.textContent = "";
    if (saved.length === 0) {
      sec.classList.add("hidden");
      return;
    }
    for (const w of saved) {
      const btn = document.createElement("button");
      btn.type = "button";
      const isCurrent = Boolean(workspaceId && w.workspaceId === workspaceId);
      btn.className = isCurrent ? "sm ok-btn" : "sm";
      btn.textContent = w.workspaceName + " (" + w.workspaceId.slice(0, 9) + "\u2026)" + (isCurrent ? " \xB7 current" : "");
      btn.addEventListener("click", () => {
        if (isCurrent) {
          closeAddWorkspacePanel();
        } else {
          switchToWorkspace(w.workspaceId);
        }
      });
      host.appendChild(btn);
    }
    sec.classList.remove("hidden");
  }
  let manualAddWsOpen = false;
  function openAddWorkspacePanel({ manual = false } = {}) {
    manualAddWsOpen = Boolean(manual);
    const hasCurrent = isExt ? Boolean(extState?.cloudRelay?.workspaceId || workspaceId) : Boolean(workspaceId && (sessionToken || accountUser));
    renderAccountUi();
    renderSavedWorkspaceChips();
    const adv = $("advanced-auth-details");
    if (adv) adv.open = false;
    $("auth-cancel-btn")?.classList.toggle("hidden", !hasCurrent);
    if ($("auth-error")) $("auth-error").textContent = "";
    $("auth-card")?.classList.remove("hidden");
    $("dash")?.classList.add("hidden");
    $("mobile-bottom-nav")?.classList.add("hidden");
    renderWorkspaceSwitcher();
  }
  function closeAddWorkspacePanel() {
    manualAddWsOpen = false;
    $("auth-card")?.classList.add("hidden");
    $("auth-cancel-btn")?.classList.add("hidden");
    $("dash")?.classList.remove("hidden");
    if (isExt || sessionToken || accountUser) $("mobile-bottom-nav")?.classList.remove("hidden");
    renderWorkspaceSwitcher();
  }
  async function switchToWorkspace(targetId) {
    if (!targetId || targetId === "__add__") return;
    const prevToken = sessionToken;
    const prevWsId = workspaceId;
    if (isExt) {
      try {
        const msgType = accountSessionToken ? "abb_account_switch_workspace" : "abb_cloud_switch_workspace";
        const res = await sendBg({ type: msgType, workspaceId: targetId });
        if (res && res.ok === false) throw new Error(res.error || "Could not switch workspace.");
        closeAddWorkspacePanel();
        await reloadAll();
        showBanner("ok", "Switched workspace.", 3e3);
      } catch (err) {
        renderWorkspaceSwitcher();
        showBanner("err", "Could not switch workspace: " + err.message);
      }
      return;
    }
    const match = readSavedWorkspaces().find((w) => w.workspaceId === targetId);
    if (!match) {
      renderWorkspaceSwitcher();
      return;
    }
    if (match.fromAccount && accountUser) {
      sessionToken = "";
      workspaceId = match.workspaceId;
      try {
        localStorage.setItem(LAST_WS_KEY, workspaceId);
      } catch {
      }
    } else if (match.token) {
      sessionToken = match.token;
      workspaceId = match.workspaceId;
      saveWebSession(sessionToken);
    } else {
      renderWorkspaceSwitcher();
      showBanner("err", "Saved key for that workspace is unavailable. Sign in with its key.");
      return;
    }
    try {
      closeAddWorkspacePanel();
      await reloadAll();
      showBanner("ok", 'Switched to workspace "' + match.workspaceName + '".', 3e3);
    } catch (err) {
      sessionToken = prevToken;
      workspaceId = prevWsId;
      if (prevToken) saveWebSession(prevToken);
      renderWorkspaceSwitcher();
      showBanner("err", "Could not switch workspace: " + err.message);
    }
  }
  function saveWebSession(tok) {
    if (isExt) return;
    try {
      if (tok) {
        sessionStorage.setItem(STORAGE_KEY, tok);
        if ($("remember-session-chk")?.checked) localStorage.setItem(STORAGE_KEY, tok);
      } else {
        sessionStorage.removeItem(STORAGE_KEY);
        localStorage.removeItem(STORAGE_KEY);
      }
    } catch {
    }
  }
  function readWebSession() {
    if (isExt) return "";
    try {
      return sessionStorage.getItem(STORAGE_KEY) || localStorage.getItem(STORAGE_KEY) || "";
    } catch {
      return "";
    }
  }
  function setMobileSection(sec, { refresh = true } = {}) {
    activeTab = sec;
    document.body.classList.add("mobile-tabbed");
    document.querySelectorAll(".console-section").forEach((el) => {
      el.classList.toggle("mobile-active", el.dataset.mobileSection === sec);
    });
    document.querySelectorAll("#mobile-bottom-nav button").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.mobileTab === sec);
    });
    if (refresh) refreshIfStale(2e3);
  }
  function hasCloudAuth() {
    return Boolean(sessionToken || accountUser || accountSessionToken);
  }
  function refreshIfStale(minAgeMs = 2e3) {
    if (document.hidden || isSyncing) return;
    if (!hasCloudAuth() || !workspaceId) return;
    if (Date.now() - lastSyncAt < minAgeMs) return;
    reloadAll().catch(() => {
    });
  }
  function showTokenBanner(title, obj) {
    $("new-token-title").textContent = title || "Access Key Generated (save it now \u2014 shown only once)";
    $("new-token-pre").textContent = JSON.stringify(obj, null, 2);
    const quick = $("new-token-quick");
    quick.textContent = "";
    const entries = [];
    if (obj.owner?.token) entries.push({ label: "Owner Key (full workspace control)", value: obj.owner.token });
    if (obj.member?.token) entries.push({ label: "Access Key (" + displayRole(obj.member.role) + ")", value: obj.member.token });
    if (obj.agent?.token) entries.push({ label: "Access Key (" + displayRole(obj.agent.role) + ")", value: obj.agent.token });
    if (obj.defaultAgent?.token) entries.push({ label: "Default Viewer Key (" + displayRole(obj.defaultAgent.role) + ")", value: obj.defaultAgent.token });
    if (obj.browser?.token) entries.push({ label: "Browser Pairing Key (paste in extension)", value: obj.browser.token });
    if (obj.mcpConfig) {
      entries.push({ label: "Ready-to-paste MCP JSON config", value: JSON.stringify({ mcpServers: { "browser-bridge-cloud": obj.mcpConfig } }, null, 2), isBlock: true });
    }
    for (const item of entries) {
      const wrap = document.createElement("div");
      wrap.className = "token-box";
      const left = document.createElement("div");
      left.style.cssText = "flex:1;min-width:180px;";
      const lbl = document.createElement("div");
      lbl.className = "muted small";
      lbl.style.marginBottom = "4px";
      lbl.textContent = item.label;
      const val = document.createElement(item.isBlock ? "pre" : "div");
      val.className = item.isBlock ? "" : "token-val";
      val.textContent = item.value;
      left.append(lbl, val);
      const copyBtn = document.createElement("button");
      copyBtn.type = "button";
      copyBtn.className = "ok-btn sm";
      const btnLabel = item.isBlock ? "Copy MCP JSON" : "Copy Key";
      copyBtn.textContent = btnLabel;
      copyBtn.addEventListener("click", () => copyWithButtonFeedback(item.value, copyBtn, btnLabel));
      wrap.append(left, copyBtn);
      quick.appendChild(wrap);
    }
    $("new-token-banner").classList.remove("hidden");
    $("new-token-banner").scrollIntoView({ behavior: "smooth", block: "nearest" });
  }
  function applyPermissionsUI(data) {
    const authed = hasCloudAuth();
    const role = displayRole(data?.viewer?.role || (isExt && !authed ? "local" : "viewer"));
    const isAdmin = Boolean(data?.permissions?.isAdmin);
    const canPairBrowser = Boolean(data?.permissions?.canPairBrowser);
    currentPerms = { isAdmin, canPairBrowser };
    const warnBanner = $("role-warning-banner");
    if (warnBanner) {
      if (!isAdmin && authed && data) {
        $("role-warning-title").textContent = "Read-Only Console Session (role: " + role + ")";
        $("role-warning-desc").textContent = "You signed in with a " + role + " role. Creating keys, changing site rules, or managing workspace settings requires an Owner or Admin role.";
        warnBanner.classList.remove("hidden");
      } else {
        warnBanner.classList.add("hidden");
      }
    }
    $("ws-rename-toggle-btn")?.classList.toggle("hidden", !isAdmin);
    $("pop-ws-rename-btn")?.classList.toggle("hidden", !isAdmin);
    const hasCloudAdmin = Boolean(authed && data && isAdmin);
    const adminNote = !authed && isExt ? "Sign in or switch to Cloud Mode to manage remote access keys." : "Your current role (" + role + ") cannot edit workspace settings. Owner or Admin role required.";
    const browserNote = !authed && isExt ? "Sign in or switch to Cloud Mode to add and manage remote browsers." : "Your current role (" + role + ") cannot add browsers (Owner, Admin, or Operator required).";
    const lockForm = (formId, badgeId, noteId, allowed, noteText) => {
      const form = $(formId);
      if (form) form.querySelectorAll("input,select,button").forEach((el) => {
        el.disabled = !allowed;
      });
      $(badgeId)?.classList.toggle("hidden", allowed);
      const noteEl = $(noteId);
      if (noteEl) {
        noteEl.textContent = noteText;
        noteEl.classList.toggle("hidden", allowed);
      }
    };
    lockForm("create-access-form", "access-lock-badge", "access-lock-note", hasCloudAdmin, adminNote);
    lockForm("pair-browser-form", "browsers-lock-badge", "browsers-lock-note", Boolean(authed && data && canPairBrowser), browserNote);
    const canEditSites = isExt ? true : hasCloudAdmin;
    lockForm("policy-form", "policies-lock-badge", "policies-lock-note", canEditSites, adminNote);
  }
  function doLogout(focusLogin = false) {
    sessionToken = "";
    workspaceId = "";
    latestData = null;
    knownTokensById.clear();
    editingState = { accessKey: null, browserId: null };
    currentPerms = { isAdmin: false, canPairBrowser: false };
    saveWebSession("");
    document.body.classList.remove("has-session");
    if (!isExt) {
      $("dash")?.classList.add("hidden");
      $("logout-btn")?.classList.add("hidden");
      $("top-refresh-btn")?.classList.add("hidden");
      $("mobile-bottom-nav")?.classList.add("hidden");
      $("auth-card")?.classList.remove("hidden");
    }
    $("pop-ws-info")?.classList.add("hidden");
    $("pop-logout-btn")?.classList.add("hidden");
    $("ws-switcher")?.classList.add("hidden");
    $("new-token-banner")?.classList.add("hidden");
    $("role-warning-banner")?.classList.add("hidden");
    $("ws-rename-form")?.classList.add("hidden");
    $("auth-cancel-btn")?.classList.add("hidden");
    if (typeof disconnectConsoleEvents === "function") disconnectConsoleEvents();
    const adv = $("advanced-auth-details");
    if (adv) adv.open = Boolean(focusLogin);
    renderAccountUi();
    renderSavedWorkspaceChips();
    hideBanner();
    if (focusLogin && $("login-token")) {
      $("login-token").value = "";
      $("login-token").focus();
    }
  }
  function paginateSlice(list, st) {
    const total = list.length;
    const totalPages = Math.max(1, Math.ceil(total / st.pageSize));
    st.page = Math.min(totalPages, Math.max(1, st.page));
    const start = total === 0 ? 0 : (st.page - 1) * st.pageSize;
    const end = Math.min(total, start + st.pageSize);
    return { total, totalPages, start, end, pageRows: list.slice(start, end) };
  }
  function renderPager(elId, { page, totalPages, start, end, total, totalUnfiltered, pageSize, pageSizes = [10, 25, 50, 100], onPage, onPageSize }) {
    const host = $(elId);
    if (!host) return;
    host.textContent = "";
    if (totalUnfiltered === 0 && total === 0) return;
    const wrap = document.createElement("div");
    wrap.className = "dg-pager";
    const info = document.createElement("span");
    info.textContent = total === 0 ? "0 matching rows" : start + 1 + "\u2013" + end + " of " + total + (totalUnfiltered !== void 0 && totalUnfiltered !== total ? " (" + totalUnfiltered + " total)" : "");
    wrap.appendChild(info);
    const nav = document.createElement("div");
    nav.className = "dg-pager-nav";
    const mkBtn = (label, target, disabled, title) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "sm";
      b.textContent = label;
      b.title = title;
      b.disabled = disabled;
      b.addEventListener("click", () => onPage(target));
      return b;
    };
    nav.append(mkBtn("\xAB", 1, page <= 1, "First page"), mkBtn("\u2039", page - 1, page <= 1, "Previous page"));
    const inp = document.createElement("input");
    inp.type = "number";
    inp.min = "1";
    inp.max = String(totalPages);
    inp.value = String(page);
    inp.setAttribute("aria-label", "Page number");
    inp.addEventListener("change", () => onPage(Math.min(totalPages, Math.max(1, Math.floor(Number(inp.value) || 1)))));
    const ofLbl = document.createElement("span");
    ofLbl.textContent = "/ " + totalPages;
    nav.append(inp, ofLbl, mkBtn("\u203A", page + 1, page >= totalPages, "Next page"), mkBtn("\xBB", totalPages, page >= totalPages, "Last page"));
    const sel = document.createElement("select");
    sel.setAttribute("aria-label", "Rows per page");
    for (const sz of pageSizes) {
      const o = document.createElement("option");
      o.value = String(sz);
      o.textContent = sz + "/pg";
      if (sz === pageSize) o.selected = true;
      sel.appendChild(o);
    }
    sel.addEventListener("change", () => onPageSize(Number(sel.value) || pageSizes[0]));
    nav.appendChild(sel);
    wrap.appendChild(nav);
    host.appendChild(wrap);
  }
  function renderBulkBar(elId, { state, canEdit, selectedCount, totalMatching, allSelected, onToggleAll, onRedraw, actions }) {
    const host = $(elId);
    if (!host) return;
    host.textContent = "";
    if (!canEdit || totalMatching === 0) return;
    if (selectedCount === 0 && state) state.confirmAct = null;
    const bar = document.createElement("div");
    bar.className = "dg-bulk" + (selectedCount > 0 ? " active" : "");
    const left = document.createElement("div");
    left.className = "row";
    const selBtn = document.createElement("button");
    selBtn.type = "button";
    selBtn.className = "sm";
    selBtn.textContent = allSelected ? "Clear selection" : "Select all " + totalMatching + " matching";
    selBtn.addEventListener("click", () => {
      if (state) state.confirmAct = null;
      onToggleAll(!allSelected);
    });
    const lbl = document.createElement("span");
    lbl.className = "muted small";
    lbl.textContent = selectedCount > 0 ? selectedCount + " selected" : "";
    left.append(selBtn, lbl);
    bar.appendChild(left);
    if (selectedCount > 0) {
      const right = document.createElement("div");
      right.className = "row";
      actions.forEach((act, idx) => {
        const isDestructive = Boolean(act.confirm || act.cls && (act.cls.includes("danger") || act.cls.includes("warn-btn")));
        const isConfirming = state && state.confirmAct === idx;
        const b = document.createElement("button");
        b.type = "button";
        b.className = (act.cls || "sm") + " sm" + (isConfirming ? " dg-confirm-btn" : "");
        b.textContent = isConfirming ? "Confirm " + act.label + " (" + selectedCount + ")?" : act.label + " (" + selectedCount + ")";
        b.addEventListener("click", async () => {
          if (isDestructive && !isConfirming && state) {
            state.confirmAct = idx;
            if (onRedraw) onRedraw();
            return;
          }
          b.disabled = true;
          try {
            await act.onClick();
            if (state) state.confirmAct = null;
          } finally {
            b.disabled = false;
          }
        });
        right.appendChild(b);
        if (isConfirming) {
          const cBtn = document.createElement("button");
          cBtn.type = "button";
          cBtn.className = "sm";
          cBtn.textContent = "Cancel";
          cBtn.addEventListener("click", () => {
            state.confirmAct = null;
            if (onRedraw) onRedraw();
          });
          right.appendChild(cBtn);
        }
      });
      bar.appendChild(right);
    }
    host.appendChild(bar);
  }
  function renderTableToolbar(elId, { state, placeholder, pills = [], drawerFields = [], sortOptions = [], groupOptions = [], onUpdate, onExportCsv, onExportJson, onReset }) {
    const host = $(elId);
    if (!host) return;
    const hadFocus = document.activeElement && host.contains(document.activeElement) && document.activeElement.classList.contains("dg-search");
    const selStart = hadFocus ? document.activeElement.selectionStart : null;
    host.textContent = "";
    const bar = document.createElement("div");
    bar.className = "dg-bar ui-thumb-row";
    const search = document.createElement("input");
    search.type = "search";
    search.className = "dg-search";
    search.placeholder = placeholder;
    search.value = state.search || "";
    search.setAttribute("aria-label", placeholder);
    search.addEventListener("input", () => {
      state.search = search.value;
      state.page = 1;
      onUpdate("search");
    });
    const activeFilters = drawerFields.filter((f) => Boolean(state[f.key])).length + (state.groupBy ? 1 : 0);
    const gear = document.createElement("button");
    gear.type = "button";
    gear.className = "sm" + (state.drawer || activeFilters > 0 ? " primary" : "");
    gear.textContent = activeFilters > 0 ? "Filters (" + activeFilters + ")" : "Filter";
    gear.addEventListener("click", () => {
      state.drawer = !state.drawer;
      onUpdate("drawer");
    });
    bar.append(search, gear);
    host.appendChild(bar);
    if (pills.length > 0) {
      const pillWrap = document.createElement("div");
      pillWrap.className = "dg-pills";
      for (const p of pills) {
        const isAct = String(state[p.key] || "") === String(p.value);
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "dg-pill" + (isAct ? " active" : "");
        btn.textContent = p.label;
        btn.addEventListener("click", () => {
          state[p.key] = isAct && p.value !== "" ? "" : p.value;
          state.page = 1;
          onUpdate("pill");
        });
        pillWrap.appendChild(btn);
      }
      host.appendChild(pillWrap);
    }
    const chips = [];
    for (const f of drawerFields) {
      if (state[f.key]) {
        const opt = f.options?.find((o) => String(o.value) === String(state[f.key]));
        chips.push({ label: f.label + ": " + (opt ? opt.label : state[f.key]), clear: () => {
          state[f.key] = "";
          state.page = 1;
          onUpdate("chip");
        } });
      }
    }
    if (state.sortBy2) {
      const opt2 = sortOptions.find((o) => o.value === state.sortBy2);
      chips.push({ label: "Then sort: " + (opt2 ? opt2.label : state.sortBy2) + (state.sortDir2 === "desc" ? " \u2193" : " \u2191"), clear: () => {
        state.sortBy2 = "";
        onUpdate("chip");
      } });
    }
    if (state.groupBy) {
      const gopt = groupOptions.find((o) => o.value === state.groupBy);
      chips.push({ label: "Group: " + (gopt ? gopt.label : state.groupBy), clear: () => {
        state.groupBy = "";
        onUpdate("chip");
      } });
    }
    if (chips.length > 0) {
      const chipWrap = document.createElement("div");
      chipWrap.className = "dg-chips";
      for (const c of chips) {
        const cb = document.createElement("button");
        cb.type = "button";
        cb.className = "dg-chip";
        cb.textContent = c.label + " \xD7";
        cb.addEventListener("click", c.clear);
        chipWrap.appendChild(cb);
      }
      host.appendChild(chipWrap);
    }
    if (state.drawer) {
      const drawer = document.createElement("div");
      drawer.className = "dg-drawer";
      const grid = document.createElement("div");
      grid.className = "dg-drawer-grid";
      for (const f of drawerFields) {
        const lbl = document.createElement("label");
        lbl.className = "dg-field";
        const sp = document.createElement("span");
        sp.textContent = f.label;
        lbl.appendChild(sp);
        if (f.options) {
          const sel = document.createElement("select");
          for (const opt of f.options) {
            const o = document.createElement("option");
            o.value = opt.value;
            o.textContent = opt.label;
            if (String(state[f.key] || "") === String(opt.value)) o.selected = true;
            sel.appendChild(o);
          }
          sel.addEventListener("change", () => {
            state[f.key] = sel.value;
            state.page = 1;
            onUpdate("filter");
          });
          lbl.appendChild(sel);
        } else {
          const inp = document.createElement("input");
          inp.type = "text";
          inp.placeholder = f.placeholder || "Filter " + f.label + "\u2026";
          inp.value = state[f.key] || "";
          inp.addEventListener("input", () => {
            state[f.key] = inp.value;
            state.page = 1;
            onUpdate("filter");
          });
          lbl.appendChild(inp);
        }
        grid.appendChild(lbl);
      }
      if (sortOptions.length > 0) {
        const mkSort = (title, keyField, dirField, includeNone) => {
          const lbl = document.createElement("label");
          lbl.className = "dg-field";
          const sp = document.createElement("span");
          sp.textContent = title;
          const row = document.createElement("div");
          row.className = "row";
          row.style.flexWrap = "nowrap";
          const sel = document.createElement("select");
          sel.style.flex = "1";
          if (includeNone) {
            const no = document.createElement("option");
            no.value = "";
            no.textContent = "None";
            sel.appendChild(no);
          }
          for (const opt of sortOptions) {
            if (includeNone && !opt.value) continue;
            const o = document.createElement("option");
            o.value = opt.value;
            o.textContent = opt.label;
            if (state[keyField] === opt.value) o.selected = true;
            sel.appendChild(o);
          }
          sel.addEventListener("change", () => {
            state[keyField] = sel.value;
            state.page = 1;
            onUpdate("sort");
          });
          const dir = document.createElement("button");
          dir.type = "button";
          dir.className = "sm";
          dir.textContent = state[dirField] === "desc" ? "Desc" : "Asc";
          dir.addEventListener("click", () => {
            state[dirField] = state[dirField] === "desc" ? "asc" : "desc";
            state.page = 1;
            onUpdate("sort");
          });
          row.append(sel, dir);
          lbl.append(sp, row);
          grid.appendChild(lbl);
        };
        mkSort("Sort By (ORDER BY)", "sortBy", "sortDir", false);
        if ("sortBy2" in state && sortOptions.length > 2) mkSort("Then Sort By", "sortBy2", "sortDir2", true);
      }
      if (groupOptions.length > 0) {
        const lbl = document.createElement("label");
        lbl.className = "dg-field";
        const sp = document.createElement("span");
        sp.textContent = "Group By";
        const sel = document.createElement("select");
        for (const opt of groupOptions) {
          const o = document.createElement("option");
          o.value = opt.value;
          o.textContent = opt.label;
          if (state.groupBy === opt.value) o.selected = true;
          sel.appendChild(o);
        }
        sel.addEventListener("change", () => {
          state.groupBy = sel.value;
          onUpdate("group");
        });
        lbl.append(sp, sel);
        grid.appendChild(lbl);
      }
      drawer.appendChild(grid);
      const foot = document.createElement("div");
      foot.className = "row";
      const csvBtn = document.createElement("button");
      csvBtn.type = "button";
      csvBtn.className = "sm";
      csvBtn.textContent = "Export CSV";
      csvBtn.addEventListener("click", onExportCsv);
      const jsonBtn = document.createElement("button");
      jsonBtn.type = "button";
      jsonBtn.className = "sm";
      jsonBtn.textContent = "Export JSON";
      jsonBtn.addEventListener("click", onExportJson);
      const rstBtn = document.createElement("button");
      rstBtn.type = "button";
      rstBtn.className = "sm";
      rstBtn.textContent = "Reset";
      rstBtn.addEventListener("click", onReset);
      foot.append(csvBtn, jsonBtn, rstBtn);
      drawer.appendChild(foot);
      host.appendChild(drawer);
    }
    if (hadFocus) {
      search.focus();
      if (selStart != null) search.setSelectionRange(selStart, selStart);
    }
  }
  function buildUnifiedAccessList(data) {
    const items = [];
    for (const m of data?.members || []) {
      items.push({ key: "member:" + m.id, entity: "member", id: m.id, name: m.name, role: m.role, tokenPrefix: m.token_prefix || "", allowedDomains: null, capabilities: null, revokedAt: m.revoked_at || null, createdAt: m.created_at || "" });
    }
    for (const a of data?.agents || []) {
      items.push({ key: "agent:" + a.id, entity: "agent", id: a.id, name: a.name, role: a.role, tokenPrefix: a.tokenPrefix || "", allowedDomains: a.allowedDomains || null, capabilities: a.capabilities || null, revokedAt: a.revokedAt || null, createdAt: a.createdAt || "" });
    }
    const myId = data?.viewer?.agentId || "";
    items.sort((a, b) => {
      if (Boolean(a.revokedAt) !== Boolean(b.revokedAt)) return a.revokedAt ? 1 : -1;
      if (a.id === myId !== (b.id === myId)) return a.id === myId ? -1 : 1;
      const rr = roleRank(a.role) - roleRank(b.role);
      if (rr !== 0) return rr;
      return String(b.createdAt).localeCompare(String(a.createdAt));
    });
    return items;
  }
  function renderAccessTable(data, skipToolbar = false) {
    const isAdmin = currentPerms.isAdmin;
    const myId = data?.viewer?.agentId || "";
    const st = tableStates.access;
    const allItems = buildUnifiedAccessList(data);
    const q = st.search.trim().toLowerCase();
    let filtered = allItems.filter((item) => {
      const normRole = displayRole(item.role);
      const statusStr = item.revokedAt ? "revoked" : "active";
      const domStr = (item.allowedDomains || []).join(", ");
      if (st.role && normRole !== st.role) return false;
      if (st.status && statusStr !== st.status) return false;
      if (st.domain && !domStr.toLowerCase().includes(st.domain.trim().toLowerCase())) return false;
      if (q) {
        const corpus = (item.name + " " + normRole + " " + item.tokenPrefix + " " + domStr + " " + statusStr).toLowerCase();
        for (const term of q.split(/\s+/).filter(Boolean)) if (!corpus.includes(term)) return false;
      }
      return true;
    });
    if (st.sortBy || st.sortBy2) {
      const cmp = (a, b, f) => f === "name" ? String(a.name).localeCompare(String(b.name)) : f === "role" ? roleRank(a.role) - roleRank(b.role) : 0;
      filtered = [...filtered].sort((a, b) => {
        if (st.sortBy) {
          const c1 = cmp(a, b, st.sortBy);
          if (c1 !== 0) return st.sortDir === "desc" ? -c1 : c1;
        }
        if (st.sortBy2) {
          const c2 = cmp(a, b, st.sortBy2);
          if (c2 !== 0) return st.sortDir2 === "desc" ? -c2 : c2;
        }
        return 0;
      });
    }
    const selectable = filtered.filter((item) => item.id !== myId);
    const validSel = new Set(selectable.map((item) => item.key));
    for (const k of [...st.selected]) if (!validSel.has(k)) st.selected.delete(k);
    if (!skipToolbar) {
      renderTableToolbar("access-dg-controls", {
        state: st,
        placeholder: "Search keys by name, role, site, or prefix\u2026",
        pills: [
          { key: "role", value: "", label: "All roles" },
          { key: "role", value: "owner", label: "Owner" },
          { key: "role", value: "admin", label: "Admin" },
          { key: "role", value: "operator", label: "Operator" },
          { key: "role", value: "viewer", label: "Viewer" }
        ],
        drawerFields: [
          { key: "status", label: "Status", options: [{ value: "", label: "Any" }, { value: "active", label: "Active" }, { value: "revoked", label: "Revoked" }] },
          { key: "domain", label: "Allowed site", placeholder: "e.g. flow.google.com" }
        ],
        sortOptions: [{ value: "", label: "Default (role)" }, { value: "name", label: "Name" }, { value: "role", label: "Role" }],
        groupOptions: [{ value: "", label: "No grouping" }, { value: "role", label: "Role" }, { value: "status", label: "Status" }],
        onUpdate: (src) => renderAccessTable(latestData, src === "search" || src === "filter"),
        onExportCsv: () => {
          const csv = ["Name,Role,Allowed Sites,Status,Key Prefix", ...filtered.map((x) => [x.name, displayRole(x.role), (x.allowedDomains || ["*"]).join("; "), x.revokedAt ? "revoked" : "active", x.tokenPrefix].map(csvEscape).join(","))].join("\n");
          downloadExport("workspace-access-keys.csv", csv, "text/csv;charset=utf-8");
        },
        onExportJson: () => downloadExport("workspace-access-keys.json", JSON.stringify(filtered, null, 2), "application/json;charset=utf-8"),
        onReset: () => {
          Object.assign(st, { search: "", role: "", status: "", domain: "", sortBy: "", sortDir: "asc", sortBy2: "", groupBy: "", page: 1 });
          st.selected.clear();
          renderAccessTable(latestData);
        }
      });
    }
    const selAllEl = $("access-sel-all");
    if (selAllEl) {
      selAllEl.disabled = !isAdmin || selectable.length === 0;
      selAllEl.checked = selectable.length > 0 && st.selected.size === selectable.length;
      selAllEl.onchange = () => {
        if (selAllEl.checked) selectable.forEach((x) => st.selected.add(x.key));
        else st.selected.clear();
        renderAccessTable(latestData, true);
      };
    }
    const endpointFor = (key) => {
      const [entity, id] = key.split(":");
      return { entity, id, url: "/api/v1/workspaces/" + encodeURIComponent(workspaceId) + (entity === "member" ? "/members/" : "/agents/") + encodeURIComponent(id) };
    };
    renderBulkBar("access-dg-bulk", {
      state: st,
      canEdit: isAdmin,
      selectedCount: st.selected.size,
      totalMatching: selectable.length,
      allSelected: selectable.length > 0 && st.selected.size === selectable.length,
      onToggleAll: (checked) => {
        if (checked) selectable.forEach((x) => st.selected.add(x.key));
        else st.selected.clear();
        renderAccessTable(latestData, true);
      },
      onRedraw: () => renderAccessTable(latestData, true),
      actions: [
        { label: "Revoke", cls: "warn-btn", onClick: async () => {
          const keys = [...st.selected];
          for (const k of keys) await api(endpointFor(k).url, { method: "DELETE" });
          st.selected.clear();
          showBanner("ok", "Revoked " + keys.length + " access key(s).", 4500);
          await reloadAll();
        } },
        { label: "Delete", cls: "danger", onClick: async () => {
          const keys = [...st.selected];
          for (const k of keys) await api(endpointFor(k).url + "?permanent=1", { method: "DELETE" });
          st.selected.clear();
          showBanner("ok", "Deleted " + keys.length + " access key(s).", 4500);
          await reloadAll();
        } }
      ]
    });
    const pg = paginateSlice(filtered, st);
    renderPager("access-dg-pager", {
      page: st.page,
      totalPages: pg.totalPages,
      start: pg.start,
      end: pg.end,
      total: pg.total,
      totalUnfiltered: allItems.length,
      pageSize: st.pageSize,
      onPage: (p) => {
        st.page = p;
        renderAccessTable(latestData, true);
      },
      onPageSize: (sz) => {
        st.pageSize = sz;
        st.page = 1;
        renderAccessTable(latestData, true);
      }
    });
    if (pg.pageRows.length === 0) {
      $("access-tbody").innerHTML = '<tr><td colspan="5" class="muted">' + (allItems.length === 0 ? "No access keys yet." : "No access keys match your filters.") + "</td></tr>";
      return;
    }
    const rows = [];
    let lastGroup = null;
    for (const item of pg.pageRows) {
      const isSelf = item.id === myId;
      const isEditing = isAdmin && editingState.accessKey === item.key;
      const normRole = displayRole(item.role);
      if (st.groupBy) {
        const grpVal = st.groupBy === "status" ? item.revokedAt ? "revoked" : "active" : normRole;
        if (grpVal !== lastGroup) {
          const grpCount = pg.pageRows.filter((x) => (st.groupBy === "status" ? x.revokedAt ? "revoked" : "active" : displayRole(x.role)) === grpVal).length;
          rows.push('<tr class="dg-group-row"><td colspan="5">' + esc(grpVal.toUpperCase()) + " (" + grpCount + ")</td></tr>");
          lastGroup = grpVal;
        }
      }
      const capInfo = item.capabilities?.length ? ' <span class="badge info">' + item.capabilities.length + " custom</span>" : "";
      const siteLabel = item.allowedDomains?.length ? item.allowedDomains.join(", ") : "All allowed";
      const hasChk = isAdmin && !isSelf;
      const knownRaw = resolveKnownRawToken(item, isSelf);
      rows.push(
        '<tr><td class="' + (hasChk ? "td-chk" : "td-chk-empty") + '">' + (hasChk ? '<input type="checkbox" class="dg-chk" data-sel-access="' + esc(item.key) + '"' + (st.selected.has(item.key) ? " checked" : "") + " />" : "") + '</td><td class="td-primary"><div class="cell-name">' + esc(item.name) + (isSelf ? ' <span class="badge ok">you</span>' : "") + (item.revokedAt ? ' <span class="badge err">revoked</span>' : "") + '</div><div class="cell-sub"><code>' + esc(item.tokenPrefix) + '</code></div></td><td data-label="Role"><span class="badge ' + roleBadgeClass(item.role) + '">' + esc(normRole) + "</span>" + capInfo + '</td><td data-label="Allowed Sites">' + esc(siteLabel) + '</td><td class="td-full"><div class="actions-bar"><div class="actions-safe">' + (!isAdmin ? "" : '<button type="button" class="sm" data-edit-access="' + esc(item.key) + '">' + (isEditing ? "Close" : "Edit") + "</button>") + (knownRaw ? '<button type="button" class="sm ok-btn" data-copy-access-key="' + esc(item.id) + '" title="Copy access key">Copy Key</button><button type="button" class="sm" data-copy-access-mcp="' + esc(item.id) + '" title="Copy MCP JSON snippet for this key">MCP JSON</button>' : "") + '</div><div class="actions-danger">' + (!isAdmin || isSelf ? "" : item.revokedAt ? '<button type="button" class="ok-btn sm" data-reactivate-access="' + esc(item.key) + '">Reactivate</button><button type="button" class="danger sm" data-delete-access="' + esc(item.key) + '">Delete</button>' : '<button type="button" class="danger sm" data-revoke-access="' + esc(item.key) + '">Revoke</button>') + "</div></div></td></tr>"
      );
      if (isEditing) {
        const isAgent = item.entity === "agent";
        const availableRoles = isAgent ? UNIFIED_ROLE_OPTIONS.filter((r) => r.value !== "owner") : UNIFIED_ROLE_OPTIONS;
        const curVal = availableRoles.some((r) => r.value === normRole) ? normRole : isAgent ? "operator" : "admin";
        const roleOpts = availableRoles.map((r) => '<option value="' + r.value + '"' + (curVal === r.value ? " selected" : "") + ">" + esc(r.label) + "</option>").join("");
        const customEnabled = isAgent && Boolean(item.capabilities?.length);
        const capSet = new Set(item.capabilities || []);
        const capBoxes = ALL_CAPS.map((c) => '<label class="cap-chk"><input type="checkbox" data-edit-cap="' + c.id + '"' + (capSet.has(c.id) ? " checked" : "") + " />" + esc(c.label) + "</label>").join("");
        rows.push(
          '<tr class="edit-row"><td colspan="5"><div class="edit-panel"><div class="edit-fields-grid"><input id="edit-access-name-' + esc(item.id) + '" value="' + esc(item.name) + '" placeholder="Name" /><select id="edit-access-role-' + esc(item.id) + '">' + roleOpts + "</select>" + (isAgent ? '<input id="edit-access-domains-' + esc(item.id) + '" value="' + esc((item.allowedDomains || []).join(", ")) + '" placeholder="Allowed sites (blank = all)" />' : "") + "</div>" + (isAgent ? '<div><label style="display:flex;align-items:center;gap:6px;font-size:12px;color:var(--text);cursor:pointer;"><input type="checkbox" id="edit-access-custom-caps-' + esc(item.id) + '"' + (customEnabled ? " checked" : "") + ' style="width:auto;" />Customize granular permissions (optional)</label><div id="edit-access-caps-box-' + esc(item.id) + '" class="caps-grid' + (customEnabled ? "" : " hidden") + '">' + capBoxes + "</div></div>" : "") + '<div class="row" style="justify-content:space-between;"><div class="row"><button type="button" class="primary sm" data-save-access="' + esc(item.key) + '">Save</button><button type="button" class="warn-btn sm" data-rotate-access="' + esc(item.key) + '">Rotate Key</button><button type="button" class="sm" data-cancel-access="' + esc(item.key) + '">Cancel</button></div>' + (isSelf ? "" : '<button type="button" class="danger sm" data-delete-access="' + esc(item.key) + '">Delete Permanently</button>') + "</div></div></td></tr>"
        );
      }
    }
    $("access-tbody").innerHTML = rows.join("");
    document.querySelectorAll("[data-copy-access-key]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const item = allItems.find((x) => x.id === btn.dataset.copyAccessKey);
        const tok = item ? resolveKnownRawToken(item, item.id === myId) : "";
        if (!tok) return;
        copyWithButtonFeedback(tok, btn, (item?.name || "Access") + " key");
        setAdminStatus((item?.name || "Access") + " key copied.");
      });
    });
    document.querySelectorAll("[data-copy-access-mcp]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const item = allItems.find((x) => x.id === btn.dataset.copyAccessMcp);
        const tok = item ? resolveKnownRawToken(item, item.id === myId) : "";
        if (!tok) return;
        const snippet = JSON.stringify(
          { mcpServers: { "browser-bridge-cloud": { url: getApiOrigin() + "/mcp", headers: { Authorization: "Bearer " + tok } } } },
          null,
          2
        );
        copyWithButtonFeedback(snippet, btn, "MCP JSON config");
        setAdminStatus("MCP JSON config copied \u2014 ready to paste into Cursor, Claude, or Antigravity.");
      });
    });
    document.querySelectorAll("[data-sel-access]").forEach((chk) => {
      chk.addEventListener("change", () => {
        if (chk.checked) st.selected.add(chk.dataset.selAccess);
        else st.selected.delete(chk.dataset.selAccess);
        renderAccessTable(latestData, true);
      });
    });
    document.querySelectorAll("[data-edit-access]").forEach((btn) => {
      btn.addEventListener("click", () => {
        editingState.accessKey = editingState.accessKey === btn.dataset.editAccess ? null : btn.dataset.editAccess;
        renderAccessTable(latestData);
      });
    });
    document.querySelectorAll("[data-cancel-access]").forEach((btn) => {
      btn.addEventListener("click", () => {
        editingState.accessKey = null;
        renderAccessTable(latestData);
      });
    });
    document.querySelectorAll('[id^="edit-access-custom-caps-"]').forEach((chk) => {
      chk.addEventListener("change", () => {
        const id = chk.id.replace("edit-access-custom-caps-", "");
        $("edit-access-caps-box-" + id)?.classList.toggle("hidden", !chk.checked);
      });
    });
    document.querySelectorAll("[data-save-access]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const { entity, id, url } = endpointFor(btn.dataset.saveAccess);
        const name = ($("edit-access-name-" + id)?.value || "").trim();
        const role = $("edit-access-role-" + id)?.value || "operator";
        const payload = { name, role };
        if (entity === "agent") {
          const domRaw = ($("edit-access-domains-" + id)?.value || "").trim();
          payload.allowedDomains = domRaw ? domRaw.split(",").map((s) => s.trim()).filter(Boolean) : [];
          if ($("edit-access-custom-caps-" + id)?.checked) {
            const caps = [...document.querySelectorAll("#edit-access-caps-box-" + id + " input[data-edit-cap]:checked")].map((i) => i.dataset.editCap);
            if (!caps.length) {
              setFormMsg("access-form-msg", "err", "Select at least one custom permission or uncheck the option.");
              return;
            }
            payload.capabilities = caps;
          } else {
            payload.capabilities = [];
          }
        }
        btn.disabled = true;
        btn.textContent = "Saving\u2026";
        try {
          await api(url, { method: "PATCH", body: JSON.stringify(payload) });
          editingState.accessKey = null;
          setFormMsg("access-form-msg", "ok", 'Access key "' + name + '" updated (' + displayRole(role) + ").");
          showBanner("ok", 'Updated "' + name + '" (' + displayRole(role) + ").", 4e3);
          await reloadAll();
        } catch (err) {
          btn.disabled = false;
          btn.textContent = "Save";
          setFormMsg("access-form-msg", "err", err.message);
          showBanner("err", "Error updating key: " + err.message);
        }
      });
    });
    document.querySelectorAll("[data-rotate-access]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const { id, url } = endpointFor(btn.dataset.rotateAccess);
        btn.disabled = true;
        btn.textContent = "Rotating\u2026";
        try {
          const res = await api(url, { method: "PATCH", body: JSON.stringify({ rotateToken: true }) });
          const rec = res.member || res.agent || {};
          if (rec.token) rememberKnownRawToken(rec.id, rec.token);
          if (id === myId && rec.token) {
            sessionToken = rec.token;
            saveWebSession(sessionToken);
          }
          editingState.accessKey = null;
          showTokenBanner("New Access Key (" + (rec.name || "") + " \xB7 " + displayRole(rec.role) + ")", res);
          showBanner("ok", "Access key rotated.", 4500);
          await reloadAll();
        } catch (err) {
          btn.disabled = false;
          btn.textContent = "Rotate Key";
          showBanner("err", "Error rotating key: " + err.message);
        }
      });
    });
    document.querySelectorAll("[data-reactivate-access]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const { url } = endpointFor(btn.dataset.reactivateAccess);
        btn.disabled = true;
        try {
          await api(url, { method: "PATCH", body: JSON.stringify({ reactivate: true }) });
          showBanner("ok", "Access key reactivated.", 3500);
          await reloadAll();
        } catch (err) {
          btn.disabled = false;
          showBanner("err", err.message);
        }
      });
    });
    document.querySelectorAll("[data-revoke-access]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const { url } = endpointFor(btn.dataset.revokeAccess);
        btn.disabled = true;
        try {
          await api(url, { method: "DELETE" });
          editingState.accessKey = null;
          showBanner("ok", "Access key revoked.", 3500);
          await reloadAll();
        } catch (err) {
          btn.disabled = false;
          showBanner("err", err.message);
        }
      });
    });
    document.querySelectorAll("[data-delete-access]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const { url } = endpointFor(btn.dataset.deleteAccess);
        btn.disabled = true;
        try {
          await api(url + "?permanent=1", { method: "DELETE" });
          editingState.accessKey = null;
          showBanner("ok", "Access key permanently deleted.", 3500);
          await reloadAll();
        } catch (err) {
          btn.disabled = false;
          showBanner("err", err.message);
        }
      });
    });
  }
  function renderBrowsersTable(data, skipToolbar = false) {
    const isAdmin = currentPerms.isAdmin;
    const st = tableStates.browsers;
    const allBrowsers = data?.browsers || [];
    const thisBrowserId = isExt ? extState?.cloudRelay?.browserId || "" : "";
    const q = st.search.trim().toLowerCase();
    let filtered = allBrowsers.filter((b) => {
      const bStatus = b.revoked_at ? "revoked" : b.online ? "online" : "offline";
      if (st.status && bStatus !== st.status) return false;
      if (q) {
        const corpus = (b.name + " " + bStatus + " " + (b.token_prefix || "")).toLowerCase();
        for (const term of q.split(/\s+/).filter(Boolean)) if (!corpus.includes(term)) return false;
      }
      return true;
    });
    if (st.sortBy || st.sortBy2) {
      const cmp = (a, b, f) => f === "name" ? String(a.name).localeCompare(String(b.name)) : f === "status" ? (a.online ? 1 : 0) - (b.online ? 1 : 0) : f === "last_seen_at" ? String(a.last_seen_at || "").localeCompare(String(b.last_seen_at || "")) : 0;
      filtered = [...filtered].sort((a, b) => {
        if (st.sortBy) {
          const c1 = cmp(a, b, st.sortBy);
          if (c1 !== 0) return st.sortDir === "desc" ? -c1 : c1;
        }
        if (st.sortBy2) {
          const c2 = cmp(a, b, st.sortBy2);
          if (c2 !== 0) return st.sortDir2 === "desc" ? -c2 : c2;
        }
        return 0;
      });
    }
    const validSel = new Set(filtered.map((b) => b.id));
    for (const id of [...st.selected]) if (!validSel.has(id)) st.selected.delete(id);
    if (!skipToolbar) {
      renderTableToolbar("browsers-dg-controls", {
        state: st,
        placeholder: "Search browsers\u2026",
        pills: [{ key: "status", value: "", label: "All" }, { key: "status", value: "online", label: "Online" }, { key: "status", value: "offline", label: "Offline" }, { key: "status", value: "revoked", label: "Revoked" }],
        sortOptions: [{ value: "", label: "Default" }, { value: "name", label: "Name" }, { value: "status", label: "Status" }, { value: "last_seen_at", label: "Last Seen" }],
        onUpdate: (src) => renderBrowsersTable(latestData, src === "search"),
        onExportCsv: () => {
          const csv = ["Name,Status,Last Seen,Prefix", ...filtered.map((b) => [b.name, b.revoked_at ? "revoked" : b.online ? "online" : "offline", b.last_seen_at || "", b.token_prefix || ""].map(csvEscape).join(","))].join("\n");
          downloadExport("workspace-browsers.csv", csv, "text/csv;charset=utf-8");
        },
        onExportJson: () => downloadExport("workspace-browsers.json", JSON.stringify(filtered, null, 2), "application/json;charset=utf-8"),
        onReset: () => {
          Object.assign(st, { search: "", status: "", sortBy: "", sortDir: "desc", sortBy2: "", page: 1 });
          st.selected.clear();
          renderBrowsersTable(latestData);
        }
      });
    }
    const selAllEl = $("browsers-sel-all");
    if (selAllEl) {
      selAllEl.disabled = !isAdmin || filtered.length === 0;
      selAllEl.checked = filtered.length > 0 && st.selected.size === filtered.length;
      selAllEl.onchange = () => {
        if (selAllEl.checked) filtered.forEach((b) => st.selected.add(b.id));
        else st.selected.clear();
        renderBrowsersTable(latestData, true);
      };
    }
    renderBulkBar("browsers-dg-bulk", {
      state: st,
      canEdit: isAdmin,
      selectedCount: st.selected.size,
      totalMatching: filtered.length,
      allSelected: filtered.length > 0 && st.selected.size === filtered.length,
      onToggleAll: (checked) => {
        if (checked) filtered.forEach((b) => st.selected.add(b.id));
        else st.selected.clear();
        renderBrowsersTable(latestData, true);
      },
      onRedraw: () => renderBrowsersTable(latestData, true),
      actions: [
        { label: "Revoke", cls: "warn-btn", onClick: async () => {
          const ids = [...st.selected];
          for (const id of ids) await api("/api/v1/workspaces/" + encodeURIComponent(workspaceId) + "/browsers/" + encodeURIComponent(id), { method: "DELETE" });
          st.selected.clear();
          showBanner("ok", "Revoked " + ids.length + " browser(s).", 4e3);
          await reloadAll();
        } },
        { label: "Delete", cls: "danger", onClick: async () => {
          const ids = [...st.selected];
          for (const id of ids) await api("/api/v1/workspaces/" + encodeURIComponent(workspaceId) + "/browsers/" + encodeURIComponent(id) + "?permanent=1", { method: "DELETE" });
          st.selected.clear();
          showBanner("ok", "Deleted " + ids.length + " browser(s).", 4e3);
          await reloadAll();
        } }
      ]
    });
    const pg = paginateSlice(filtered, st);
    renderPager("browsers-dg-pager", {
      page: st.page,
      totalPages: pg.totalPages,
      start: pg.start,
      end: pg.end,
      total: pg.total,
      totalUnfiltered: allBrowsers.length,
      pageSize: st.pageSize,
      onPage: (p) => {
        st.page = p;
        renderBrowsersTable(latestData, true);
      },
      onPageSize: (sz) => {
        st.pageSize = sz;
        st.page = 1;
        renderBrowsersTable(latestData, true);
      }
    });
    if (pg.pageRows.length === 0) {
      $("browsers-tbody").innerHTML = '<tr><td colspan="5" class="muted">' + (allBrowsers.length === 0 ? "No paired browsers yet." : "No browsers match your filter.") + "</td></tr>";
      return;
    }
    const rows = [];
    for (const b of pg.pageRows) {
      const isEditing = isAdmin && editingState.browserId === b.id;
      const isThis = thisBrowserId && b.id === thisBrowserId;
      const devSummary = b.device?.summary ? b.device.summary + (b.device.extVersion ? " \xB7 v" + b.device.extVersion : "") : "";
      const wsIdText = latestData?.workspace?.id || workspaceId || "";
      rows.push(
        '<tr><td class="' + (isAdmin ? "td-chk" : "td-chk-empty") + '">' + (isAdmin ? '<input type="checkbox" class="dg-chk" data-sel-browser="' + esc(b.id) + '"' + (st.selected.has(b.id) ? " checked" : "") + " />" : "") + '</td><td class="td-primary"><div class="cell-name">' + esc(b.name) + (isThis ? ' <span class="badge info">this browser</span>' : "") + (b.revoked_at ? ' <span class="badge err">revoked</span>' : "") + "</div>" + (devSummary ? '<div class="cell-sub">' + esc(devSummary) + "</div>" : "") + '<div class="cell-sub">Browser ID: <code>' + esc(b.id || "") + "</code>" + (wsIdText ? " \xB7 Workspace: <code>" + esc(wsIdText) + "</code>" : "") + '</div></td><td data-label="Status"><span class="badge ' + (b.online ? "ok" : "") + '">' + (b.online ? "ONLINE" : "offline") + '</span></td><td data-label="Last Seen" title="' + esc(b.last_seen_at || "") + '">' + esc(fmtLocalDateTime(b.last_seen_at)) + '</td><td class="td-full"><div class="actions-bar"><div class="actions-safe">' + (!isAdmin ? "" : '<button type="button" class="sm" data-edit-browser="' + esc(b.id) + '">' + (isEditing ? "Close" : "Edit") + "</button>") + (isThis ? '<button type="button" class="sm" data-reconnect-browser="1" title="Reconnect this browser to the relay">Reconnect</button>' : "") + '</div><div class="actions-danger">' + (!isAdmin ? "" : b.revoked_at ? '<button type="button" class="ok-btn sm" data-reactivate-browser="' + esc(b.id) + '">Reactivate</button><button type="button" class="danger sm" data-delete-browser="' + esc(b.id) + '">Delete</button>' : '<button type="button" class="danger sm" data-revoke-browser="' + esc(b.id) + '">Revoke</button>') + "</div></div></td></tr>"
      );
      if (isEditing) {
        rows.push(
          '<tr class="edit-row"><td colspan="5"><div class="edit-panel"><div class="edit-fields-grid"><input id="edit-browser-name-' + esc(b.id) + '" value="' + esc(b.name) + '" placeholder="Browser name" /></div><div class="row" style="justify-content:space-between;"><div class="row"><button type="button" class="primary sm" data-save-browser="' + esc(b.id) + '">Save</button><button type="button" class="warn-btn sm" data-rotate-browser="' + esc(b.id) + '">Rotate Key</button><button type="button" class="sm" data-cancel-browser="' + esc(b.id) + '">Cancel</button></div><button type="button" class="danger sm" data-delete-browser="' + esc(b.id) + '">Delete Permanently</button></div></div></td></tr>'
        );
      }
    }
    $("browsers-tbody").innerHTML = rows.join("");
    document.querySelectorAll("[data-reconnect-browser]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        btn.disabled = true;
        btn.textContent = "Reconnecting\u2026";
        try {
          await sendBg({ type: "abb_reconnect_native" });
          await reloadAll();
          showBanner("ok", "Browser relay reconnected.", 3e3);
        } catch (err) {
          btn.disabled = false;
          btn.textContent = "Reconnect";
          showBanner("err", err.message);
        }
      });
    });
    document.querySelectorAll("[data-sel-browser]").forEach((chk) => {
      chk.addEventListener("change", () => {
        if (chk.checked) st.selected.add(chk.dataset.selBrowser);
        else st.selected.delete(chk.dataset.selBrowser);
        renderBrowsersTable(latestData, true);
      });
    });
    document.querySelectorAll("[data-edit-browser]").forEach((btn) => {
      btn.addEventListener("click", () => {
        editingState.browserId = editingState.browserId === btn.dataset.editBrowser ? null : btn.dataset.editBrowser;
        renderBrowsersTable(latestData);
      });
    });
    document.querySelectorAll("[data-cancel-browser]").forEach((btn) => {
      btn.addEventListener("click", () => {
        editingState.browserId = null;
        renderBrowsersTable(latestData);
      });
    });
    document.querySelectorAll("[data-save-browser]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const id = btn.dataset.saveBrowser;
        const name = ($("edit-browser-name-" + id)?.value || "").trim();
        btn.disabled = true;
        btn.textContent = "Saving\u2026";
        try {
          await api("/api/v1/workspaces/" + encodeURIComponent(workspaceId) + "/browsers/" + encodeURIComponent(id), { method: "PATCH", body: JSON.stringify({ name }) });
          editingState.browserId = null;
          setFormMsg("browser-form-msg", "ok", 'Browser renamed to "' + name + '".');
          showBanner("ok", 'Browser renamed to "' + name + '".', 3500);
          await reloadAll();
        } catch (err) {
          btn.disabled = false;
          btn.textContent = "Save";
          setFormMsg("browser-form-msg", "err", err.message);
        }
      });
    });
    document.querySelectorAll("[data-rotate-browser]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const id = btn.dataset.rotateBrowser;
        btn.disabled = true;
        try {
          const res = await api("/api/v1/workspaces/" + encodeURIComponent(workspaceId) + "/browsers/" + encodeURIComponent(id), { method: "PATCH", body: JSON.stringify({ rotateToken: true }) });
          editingState.browserId = null;
          showTokenBanner("New Browser Key (" + res.browser.name + ")", res);
          await reloadAll();
        } catch (err) {
          btn.disabled = false;
          showBanner("err", err.message);
        }
      });
    });
    document.querySelectorAll("[data-reactivate-browser]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        btn.disabled = true;
        try {
          await api("/api/v1/workspaces/" + encodeURIComponent(workspaceId) + "/browsers/" + encodeURIComponent(btn.dataset.reactivateBrowser), { method: "PATCH", body: JSON.stringify({ reactivate: true }) });
          await reloadAll();
        } catch (err) {
          btn.disabled = false;
          showBanner("err", err.message);
        }
      });
    });
    document.querySelectorAll("[data-revoke-browser]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        btn.disabled = true;
        try {
          await api("/api/v1/workspaces/" + encodeURIComponent(workspaceId) + "/browsers/" + encodeURIComponent(btn.dataset.revokeBrowser), { method: "DELETE" });
          editingState.browserId = null;
          await reloadAll();
        } catch (err) {
          btn.disabled = false;
          showBanner("err", err.message);
        }
      });
    });
    document.querySelectorAll("[data-delete-browser]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        btn.disabled = true;
        try {
          await api("/api/v1/workspaces/" + encodeURIComponent(workspaceId) + "/browsers/" + encodeURIComponent(btn.dataset.deleteBrowser) + "?permanent=1", { method: "DELETE" });
          editingState.browserId = null;
          await reloadAll();
        } catch (err) {
          btn.disabled = false;
          showBanner("err", err.message);
        }
      });
    });
  }
  function getSiteEntries() {
    if (isExt) {
      const map = extState?.allowlist || {};
      const cloudPolicies = latestData?.policies || {};
      return Object.entries(map).map(([domain, p]) => ({
        domain,
        enabled: p.enabled !== false,
        level: p.level || "confirm",
        updatedAt: cloudPolicies[domain]?.updatedAt || p.updatedAt || ""
      }));
    }
    return Object.entries(latestData?.policies || {}).map(([domain, p]) => ({
      domain,
      enabled: p.enabled !== false,
      level: p.level || "confirm",
      updatedAt: p.updatedAt || ""
    }));
  }
  function renderPoliciesTable(skipToolbar = false) {
    const canEdit = isExt ? true : currentPerms.isAdmin;
    const st = tableStates.policies;
    const allEntries = getSiteEntries();
    if ($("allowlist-count")) $("allowlist-count").textContent = String(allEntries.length);
    const q = st.search.trim().toLowerCase();
    let filtered = allEntries.filter((row) => {
      if (st.level && row.level !== st.level) return false;
      if (q) {
        const corpus = (row.domain + " " + row.level + " " + (row.addedBy || "") + " " + (row.updatedAt || "")).toLowerCase();
        for (const term of q.split(/\s+/).filter(Boolean)) if (!corpus.includes(term)) return false;
      }
      return true;
    });
    if (st.sortBy || st.sortBy2) {
      filtered = [...filtered].sort((a, b) => {
        if (st.sortBy) {
          const c1 = String(a[st.sortBy] || "").localeCompare(String(b[st.sortBy] || ""));
          if (c1 !== 0) return st.sortDir === "desc" ? -c1 : c1;
        }
        if (st.sortBy2) {
          const c2 = String(a[st.sortBy2] || "").localeCompare(String(b[st.sortBy2] || ""));
          if (c2 !== 0) return st.sortDir2 === "desc" ? -c2 : c2;
        }
        return 0;
      });
    }
    const validSel = new Set(filtered.map((r) => r.domain));
    for (const dom of [...st.selected]) if (!validSel.has(dom)) st.selected.delete(dom);
    if (!skipToolbar) {
      renderTableToolbar("policies-dg-controls", {
        state: st,
        placeholder: "Search sites (e.g. google, auto)\u2026",
        pills: [{ key: "level", value: "", label: "All" }, { key: "level", value: "autonomous", label: "Auto" }, { key: "level", value: "confirm", label: "Ask First" }, { key: "level", value: "blocked", label: "Blocked" }],
        sortOptions: [{ value: "domain", label: "Site (A\u2013Z)" }, { value: "level", label: "Mode" }, { value: "updatedAt", label: "Updated" }],
        groupOptions: [{ value: "", label: "No grouping" }, { value: "level", label: "Mode" }],
        onUpdate: (src) => renderPoliciesTable(src === "search"),
        onExportCsv: () => {
          const csv = ["Site,Mode,Enabled,Updated", ...filtered.map((r) => [r.domain, r.level, r.enabled, r.updatedAt || ""].map(csvEscape).join(","))].join("\n");
          downloadExport("workspace-site-rules.csv", csv, "text/csv;charset=utf-8");
        },
        onExportJson: () => downloadExport("workspace-site-rules.json", JSON.stringify(filtered, null, 2), "application/json;charset=utf-8"),
        onReset: () => {
          Object.assign(st, { search: "", level: "", sortBy: "domain", sortDir: "asc", sortBy2: "", groupBy: "", page: 1 });
          st.selected.clear();
          renderPoliciesTable();
        }
      });
    }
    const selAllEl = $("policies-sel-all");
    if (selAllEl) {
      selAllEl.disabled = !canEdit || filtered.length === 0;
      selAllEl.checked = filtered.length > 0 && st.selected.size === filtered.length;
      selAllEl.onchange = () => {
        if (selAllEl.checked) filtered.forEach((r) => st.selected.add(r.domain));
        else st.selected.clear();
        renderPoliciesTable(true);
      };
    }
    const applyBulkPolicies = async (buildEntry, label) => {
      const doms = [...st.selected];
      if (isExt) {
        for (const d of doms) {
          const entry = buildEntry(d);
          if (entry.remove) await sendBg({ type: "abb_remove_domain", domain: d });
          else await sendBg({ type: "abb_set_domain", domain: d, enabled: entry.enabled, level: entry.level });
        }
      } else {
        const policies = {};
        for (const d of doms) policies[d] = buildEntry(d);
        await api("/api/v1/workspaces/" + encodeURIComponent(workspaceId) + "/policies", { method: "PUT", body: JSON.stringify({ policies }) });
      }
      st.selected.clear();
      setFormMsg("policy-form-msg", "ok", label + " (" + doms.length + " site rule(s)).");
      showBanner("ok", label + " (" + doms.length + " site rule(s)).", 4e3);
      await reloadAll();
    };
    renderBulkBar("policies-dg-bulk", {
      state: st,
      canEdit,
      selectedCount: st.selected.size,
      totalMatching: filtered.length,
      allSelected: filtered.length > 0 && st.selected.size === filtered.length,
      onToggleAll: (checked) => {
        if (checked) filtered.forEach((r) => st.selected.add(r.domain));
        else st.selected.clear();
        renderPoliciesTable(true);
      },
      onRedraw: () => renderPoliciesTable(true),
      actions: [
        { label: "Set Auto", cls: "ok-btn", onClick: () => applyBulkPolicies(() => ({ enabled: true, level: "autonomous" }), "Updated to Auto") },
        { label: "Set Ask First", cls: "warn-btn", onClick: () => applyBulkPolicies(() => ({ enabled: true, level: "confirm" }), "Updated to Ask First") },
        { label: "Delete", cls: "danger", onClick: () => applyBulkPolicies(() => ({ remove: true }), "Deleted") }
      ]
    });
    const pg = paginateSlice(filtered, st);
    renderPager("policies-dg-pager", {
      page: st.page,
      totalPages: pg.totalPages,
      start: pg.start,
      end: pg.end,
      total: pg.total,
      totalUnfiltered: allEntries.length,
      pageSize: st.pageSize,
      onPage: (p) => {
        st.page = p;
        renderPoliciesTable(true);
      },
      onPageSize: (sz) => {
        st.pageSize = sz;
        st.page = 1;
        renderPoliciesTable(true);
      }
    });
    if (pg.pageRows.length === 0) {
      $("policies-tbody").innerHTML = '<tr><td colspan="5" class="muted">' + (allEntries.length === 0 ? "No site rules yet. Default-deny is active." : "No site rules match your filter.") + "</td></tr>";
      return;
    }
    const rows = [];
    let lastGroup = null;
    for (const p of pg.pageRows) {
      const dom = p.domain;
      if (st.groupBy) {
        const gVal = String(p[st.groupBy] || "Other");
        if (gVal !== lastGroup) {
          const cnt = pg.pageRows.filter((x) => String(x[st.groupBy] || "Other") === gVal).length;
          rows.push('<tr class="dg-group-row"><td colspan="5">' + esc(gVal.toUpperCase()) + " (" + cnt + ")</td></tr>");
          lastGroup = gVal;
        }
      }
      const levelCell = canEdit ? '<select class="inline-sel" data-update-policy-level="' + esc(dom) + '"><option value="confirm"' + (p.level === "confirm" ? " selected" : "") + '>Ask First</option><option value="autonomous"' + (p.level === "autonomous" ? " selected" : "") + '>Auto</option><option value="blocked"' + (p.level === "blocked" ? " selected" : "") + ">Blocked</option></select>" : '<span class="badge ' + (p.level === "autonomous" ? "ok" : p.level === "blocked" ? "err" : "warn") + '">' + esc(p.level) + "</span>";
      rows.push(
        '<tr><td class="' + (canEdit ? "td-chk" : "td-chk-empty") + '">' + (canEdit ? '<input type="checkbox" class="dg-chk" data-sel-policy="' + esc(dom) + '"' + (st.selected.has(dom) ? " checked" : "") + " />" : "") + '</td><td class="td-primary"><div class="cell-name"><code>' + esc(dom) + '</code></div></td><td data-label="Mode">' + levelCell + '</td><td data-label="Updated">' + esc(fmtLocalDateTime(p.updatedAt)) + '</td><td class="td-full"><div class="actions-bar"><div class="actions-safe"></div><div class="actions-danger">' + (!canEdit ? "" : '<button type="button" class="danger sm" data-delete-policy="' + esc(dom) + '">Delete</button>') + "</div></div></td></tr>"
      );
    }
    $("policies-tbody").innerHTML = rows.join("");
    document.querySelectorAll("[data-sel-policy]").forEach((chk) => {
      chk.addEventListener("change", () => {
        if (chk.checked) st.selected.add(chk.dataset.selPolicy);
        else st.selected.delete(chk.dataset.selPolicy);
        renderPoliciesTable(true);
      });
    });
    document.querySelectorAll("[data-update-policy-level]").forEach((sel) => {
      sel.addEventListener("change", async () => {
        const dom = sel.dataset.updatePolicyLevel;
        const level = sel.value;
        sel.disabled = true;
        try {
          if (isExt) {
            const res = await sendBg({ type: "abb_set_domain", domain: dom, enabled: level !== "blocked", level });
            if (!res?.ok) throw new Error(res?.error || "Could not update site rule");
          } else {
            await api("/api/v1/workspaces/" + encodeURIComponent(workspaceId) + "/policies", { method: "PUT", body: JSON.stringify({ policies: { [dom]: { enabled: level !== "blocked", level } } }) });
          }
          setFormMsg("policy-form-msg", "ok", 'Site rule for "' + dom + '" changed to ' + level + ".");
          await reloadAll();
        } catch (err) {
          sel.disabled = false;
          setFormMsg("policy-form-msg", "err", err.message);
          showBanner("err", "Error updating site rule: " + err.message);
        }
      });
    });
    document.querySelectorAll("[data-delete-policy]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const dom = btn.dataset.deletePolicy;
        btn.disabled = true;
        try {
          if (isExt) await sendBg({ type: "abb_remove_domain", domain: dom });
          else await api("/api/v1/workspaces/" + encodeURIComponent(workspaceId) + "/policies/" + encodeURIComponent(dom), { method: "DELETE" });
          setFormMsg("policy-form-msg", "ok", 'Site rule for "' + dom + '" deleted.');
          await reloadAll();
        } catch (err) {
          btn.disabled = false;
          setFormMsg("policy-form-msg", "err", err.message);
        }
      });
    });
  }
  async function loadAuditPage(skipToolbar = false) {
    const st = tableStates.audit;
    if (hasCloudAuth() && workspaceId) {
      const offset = (st.page - 1) * st.pageSize;
      const qs = new URLSearchParams({ limit: String(st.pageSize), offset: String(offset), sortBy: st.sortBy || "ts", sortDir: st.sortDir || "desc" });
      if (st.search.trim()) qs.set("search", st.search.trim());
      if (st.status) qs.set("status", st.status);
      if (st.role) qs.set("role", st.role);
      if (st.domain.trim()) qs.set("domain", st.domain.trim());
      if (st.lastMinutes) qs.set("lastMinutes", String(st.lastMinutes));
      try {
        const res = await api("/api/v1/workspaces/" + encodeURIComponent(workspaceId) + "/audit?" + qs.toString());
        st.total = Number(res.total ?? (res.events || []).length);
        st.events = res.events || [];
      } catch {
        st.events = latestData?.audit || [];
        st.total = Number(latestData?.auditTotal ?? st.events.length);
      }
    } else if (isExt) {
      let local = (extState?.auditLog || []).map((a) => ({
        ts: a.ts,
        actor_name: a.source || "local",
        actor_role: "local",
        method: a.action || a.method || "event",
        domain: a.host || a.domain || "",
        status: a.ok === false ? "error" : "ok",
        detail: a.detail || ""
      }));
      const q = st.search.trim().toLowerCase();
      if (st.status) local = local.filter((e) => e.status === st.status);
      if (st.domain.trim()) local = local.filter((e) => e.domain.toLowerCase().includes(st.domain.trim().toLowerCase()));
      if (q) local = local.filter((e) => (e.method + " " + e.domain + " " + e.detail + " " + e.actor_name).toLowerCase().includes(q));
      const pgLocal = paginateSlice(local, st);
      st.total = pgLocal.total;
      st.events = pgLocal.pageRows;
    } else {
      st.total = 0;
      st.events = [];
    }
    if (!skipToolbar) {
      renderTableToolbar("audit-dg-controls", {
        state: st,
        placeholder: "Search activity by actor, action, site, or detail\u2026",
        pills: [{ key: "status", value: "", label: "All" }, { key: "status", value: "ok", label: "OK" }, { key: "status", value: "denied_rbac", label: "Denied" }, { key: "status", value: "error", label: "Errors" }],
        drawerFields: [
          { key: "lastMinutes", label: "Time range", options: [{ value: "", label: "All time" }, { value: "15", label: "Last 15 min" }, { value: "60", label: "Last hour" }, { value: "1440", label: "Last 24 hours" }, { value: "10080", label: "Last 7 days" }] },
          { key: "role", label: "Actor role", options: [{ value: "", label: "Any" }, { value: "owner", label: "Owner" }, { value: "admin", label: "Admin" }, { value: "operator", label: "Operator" }, { value: "viewer", label: "Viewer" }] },
          { key: "domain", label: "Site", placeholder: "e.g. flow.google.com" }
        ],
        sortOptions: [{ value: "ts", label: "Time" }, { value: "actor_name", label: "Actor" }, { value: "method", label: "Action" }, { value: "domain", label: "Site" }, { value: "status", label: "Status" }],
        onUpdate: (src) => {
          if (src === "search" || src === "filter") {
            clearTimeout(auditDebounce);
            auditDebounce = setTimeout(() => loadAuditPage(true), 160);
          } else {
            loadAuditPage(false);
          }
        },
        onExportCsv: () => {
          const csv = ["Time,Actor,Role,Action,Site,Status,Detail", ...st.events.map((e) => [e.ts, e.actor_name, displayRole(e.actor_role), e.method, e.domain || "", e.status, e.detail || ""].map(csvEscape).join(","))].join("\n");
          downloadExport("workspace-activity-log.csv", csv, "text/csv;charset=utf-8");
        },
        onExportJson: () => downloadExport("workspace-activity-log.json", JSON.stringify(st.events, null, 2), "application/json;charset=utf-8"),
        onReset: () => {
          Object.assign(st, { search: "", status: "", role: "", domain: "", lastMinutes: "", sortBy: "ts", sortDir: "desc", page: 1 });
          loadAuditPage(false);
        }
      });
    }
    const totalPages = Math.max(1, Math.ceil(st.total / st.pageSize));
    const start = st.total === 0 ? 0 : (st.page - 1) * st.pageSize;
    const end = Math.min(st.total, start + st.events.length);
    renderPager("audit-dg-pager", {
      page: st.page,
      totalPages,
      start,
      end,
      total: st.total,
      pageSize: st.pageSize,
      pageSizes: [15, 25, 50, 100],
      onPage: (p) => {
        st.page = p;
        loadAuditPage(true);
      },
      onPageSize: (sz) => {
        st.pageSize = sz;
        st.page = 1;
        loadAuditPage(true);
      }
    });
    if (st.events.length === 0) {
      $("audit-tbody").innerHTML = '<tr><td colspan="7" class="muted">No activity matching your filters.</td></tr>';
      return;
    }
    $("audit-tbody").innerHTML = st.events.map((e) => '<tr><td data-label="Time" title="' + esc(e.ts) + '"><code>' + esc(fmtLocalTime(e.ts)) + '</code></td><td data-label="Actor">' + esc(e.actor_name) + '</td><td data-label="Role"><span class="badge">' + esc(displayRole(e.actor_role)) + '</span></td><td data-label="Action"><code>' + esc(e.method) + '</code></td><td data-label="Site">' + esc(e.domain || "\u2014") + '</td><td data-label="Status"><span class="badge ' + (e.status === "ok" ? "ok" : "err") + '">' + esc(e.status) + '</span></td><td data-label="Detail">' + esc(e.detail || "") + "</td></tr>").join("");
  }
  async function loadCurrentTab() {
    if (!isExt || !globalThis.chrome?.tabs?.query) return;
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab?.url) {
        currentTabInfo = null;
        return;
      }
      const u = new URL(tab.url);
      if (u.protocol === "http:" || u.protocol === "https:") {
        currentTabInfo = { host: u.hostname, url: tab.url };
      } else {
        currentTabInfo = { host: "", url: tab.url };
      }
    } catch {
      currentTabInfo = null;
    }
  }
  function renderExtensionPanels() {
    if (!isExt || !extState) return;
    const cloud = extState.cloudRelay || {};
    const activeCount = Object.keys(extState.tabLocks || {}).length;
    const ctrlBar = $("control-bar");
    if (ctrlBar) {
      const isIdle = activeCount === 0 && !extState.globalPaused;
      ctrlBar.classList.toggle("hidden", isIdle);
      ctrlBar.classList.toggle("idle", isIdle);
      ctrlBar.classList.toggle("has-active", activeCount > 0);
    }
    if ($("global-pause-btn")) $("global-pause-btn").textContent = extState.globalPaused ? "Resume Automation" : "Pause";
    if ($("stop-all-btn")) $("stop-all-btn").textContent = activeCount > 0 ? "Stop All (" + activeCount + " active)" : "Stop All";
    const approvals = extState.pendingApprovals || [];
    $("approvals-section")?.classList.toggle("hidden", approvals.length === 0);
    if ($("approvals-count")) $("approvals-count").textContent = String(approvals.length);
    const appList = $("approvals-list");
    if (appList) {
      appList.textContent = "";
      for (const ap of approvals) {
        const card = document.createElement("div");
        card.className = "approval-item";
        const t = document.createElement("div");
        t.style.fontWeight = "700";
        t.textContent = ap.title || ap.type || "Action approval required";
        const d = document.createElement("div");
        d.className = "muted small";
        d.textContent = ap.summary || ap.description || "";
        card.append(t, d);
        if (ap.maskedPreview) {
          const prev = document.createElement("div");
          prev.className = "approval-preview";
          prev.textContent = ap.secretName ? ap.secretName + " = " + ap.maskedPreview : ap.maskedPreview;
          card.appendChild(prev);
        }
        const acts = document.createElement("div");
        acts.className = "row";
        acts.style.justifyContent = "flex-end";
        const okBtn = document.createElement("button");
        okBtn.type = "button";
        okBtn.className = "primary sm btn-approve";
        okBtn.textContent = "Approve";
        okBtn.addEventListener("click", async () => {
          await sendBg({ type: "abb_resolve_approval", approvalId: ap.id, approved: true });
          await reloadAll();
        });
        const noBtn = document.createElement("button");
        noBtn.type = "button";
        noBtn.className = "danger sm";
        noBtn.textContent = "Deny";
        noBtn.addEventListener("click", async () => {
          await sendBg({ type: "abb_resolve_approval", approvalId: ap.id, approved: false });
          await reloadAll();
        });
        acts.append(noBtn, okBtn);
        card.appendChild(acts);
        appList.appendChild(card);
      }
    }
    const humans = extState.pendingHumanSteps || [];
    $("human-section")?.classList.toggle("hidden", humans.length === 0);
    if ($("human-count")) $("human-count").textContent = String(humans.length);
    const humList = $("human-list");
    if (humList) {
      humList.textContent = "";
      for (const h of humans) {
        const card = document.createElement("div");
        card.className = "approval-item";
        const t = document.createElement("div");
        t.style.fontWeight = "700";
        t.textContent = h.reason || "Human step required";
        const d = document.createElement("div");
        d.className = "muted small";
        d.textContent = h.instructions || "";
        const acts = document.createElement("div");
        acts.className = "row";
        const rBtn = document.createElement("button");
        rBtn.type = "button";
        rBtn.className = "primary sm";
        rBtn.textContent = "Resume Agent";
        rBtn.addEventListener("click", async () => {
          await sendBg({ type: "abb_resolve_human_step", stepId: h.id, resumed: true });
          await reloadAll();
        });
        acts.appendChild(rBtn);
        card.append(t, d, acts);
        humList.appendChild(card);
      }
    }
    const apps = extState.connectedApps || [];
    $("connected-apps-section")?.classList.toggle("hidden", apps.length === 0);
    if ($("connected-apps-count")) $("connected-apps-count").textContent = String(apps.length);
    const capList = $("connected-apps-list");
    if (capList) {
      capList.textContent = "";
      for (const app of apps) {
        const card = document.createElement("div");
        card.className = "approval-item";
        const row = document.createElement("div");
        row.className = "row";
        row.style.justifyContent = "space-between";
        const info = document.createElement("div");
        info.innerHTML = '<div style="font-weight:700;">' + esc(app.appName || app.origin) + '</div><div class="muted small">' + esc((app.allowedDomains || []).join(", ") || app.origin) + "</div>";
        const revBtn = document.createElement("button");
        revBtn.type = "button";
        revBtn.className = "danger sm";
        const nSites = (app.allowedDomains || []).length;
        revBtn.textContent = nSites > 0 ? "Revoke + " + nSites + " sites" : "Revoke";
        revBtn.addEventListener("click", async () => {
          await sendBg({ type: "abb_revoke_connected_app", origin: app.origin, removeDomains: nSites > 0 });
          await reloadAll();
        });
        row.append(info, revBtn);
        card.appendChild(row);
        capList.appendChild(card);
      }
    }
    const hasWs = Boolean(cloud.workspaceId || workspaceId);
    const hasOwner = Boolean(cloud.ownerToken || accountSessionToken);
    $("cloud-disconnected-box")?.classList.add("hidden");
    $("admin-unlock-box")?.classList.toggle("hidden", !hasWs || hasOwner);
    $("pop-ws-info")?.classList.toggle("hidden", !hasWs);
    $("cloud-disconnect-btn")?.classList.toggle("hidden", !hasWs || Boolean(accountUser));
    $("logout-btn")?.classList.toggle("hidden", !hasWs);
    $("pop-logout-btn")?.classList.add("hidden");
    if ($("cloud-ws-id")) $("cloud-ws-id").textContent = workspaceId || cloud.workspaceId || "\u2014";
    if ($("pop-ws-name")) $("pop-ws-name").textContent = latestData?.workspace?.name || cloud.workspaceName || "Cloud Workspace";
    if ($("pop-ws-role")) $("pop-ws-role").textContent = hasOwner ? displayRole(latestData?.viewer?.role || "owner") : "browser";
    renderAccountUi();
  }
  async function loadDashboardOverview() {
    if (!sessionToken && !accountUser && !accountSessionToken || !workspaceId) {
      latestData = null;
      applyPermissionsUI(null);
      renderAccessTable(null);
      renderBrowsersTable(null);
      renderPoliciesTable();
      await loadAuditPage(false);
      return;
    }
    const data = await api("/api/v1/workspaces/" + encodeURIComponent(workspaceId) + "/overview");
    latestData = data;
    const role = displayRole(data.viewer?.role || "viewer");
    const wsName = data.workspace?.name || "Workspace";
    const wsIdStr = data.workspace?.id || workspaceId;
    document.body.classList.add("has-session");
    if (!isExt) {
      $("auth-card")?.classList.add("hidden");
      $("dash")?.classList.remove("hidden");
      $("logout-btn")?.classList.remove("hidden");
      $("top-refresh-btn")?.classList.remove("hidden");
      $("mobile-bottom-nav")?.classList.remove("hidden");
      $("pop-logout-btn")?.classList.remove("hidden");
      $("cloud-disconnect-btn")?.classList.add("hidden");
      if (window.innerWidth <= 780 && !document.body.classList.contains("mobile-tabbed")) {
        setMobileSection("sites");
      }
      if (typeof connectConsoleEvents === "function") connectConsoleEvents();
    }
    $("pop-ws-info")?.classList.remove("hidden");
    if ($("ws-title")) $("ws-title").textContent = wsName + " (" + wsIdStr + ")";
    if ($("ws-meta")) $("ws-meta").textContent = "Signed in as: " + (data.viewer?.name || "User") + " \xB7 role: " + role;
    if ($("pop-ws-name")) $("pop-ws-name").textContent = wsName;
    if ($("pop-ws-role")) $("pop-ws-role").textContent = role;
    if ($("cloud-ws-id")) $("cloud-ws-id").textContent = wsIdStr;
    if (sessionToken) rememberWorkspace(wsIdStr, wsName, sessionToken);
    renderAccountUi();
    renderWorkspaceSwitcher();
    applyPermissionsUI(data);
    renderAccessTable(data);
    renderBrowsersTable(data);
    renderPoliciesTable();
    await loadAuditPage(false);
  }
  async function reloadAll() {
    isSyncing = true;
    try {
      if (isExt) {
        await loadCurrentTab();
        const res = await sendBg({ type: "abb_get_state" });
        extState = res?.state || res || {};
        const cloud = extState.cloudRelay || {};
        const acc = extState.account || {};
        relayOrigin = cloud.relayOrigin || "https://bridge.agentmine.org";
        accountSessionToken = acc.sessionToken || "";
        accountUser = acc.authenticated ? acc.user || null : null;
        accountWorkspaces = Array.isArray(acc.workspaces) ? acc.workspaces : [];
        if (accountSessionToken && (!accountWorkspaces.length || Date.now() - lastAccountSyncAt > 3e4)) {
          const meStatus = await fetchAccountMe();
          lastAccountSyncAt = Date.now();
          if (meStatus === "unauthenticated") {
            await sendBg({ type: "abb_account_logout" });
            accountSessionToken = "";
            accountUser = null;
            accountWorkspaces = [];
            workspaceId = "";
            sessionToken = "";
            renderAccountUi();
            openAddWorkspacePanel({ manual: false });
            showBanner("warn", "Your session ended. Sign in again to continue.", 4500);
            lastSyncAt = Date.now();
            return;
          }
          if (meStatus === "ok" && cloud.workspaceId && !cloud.ownerToken) {
            const stillMember = accountWorkspaces.some((w) => w.workspaceId === cloud.workspaceId);
            if (!stillMember) {
              await sendBg({ type: "abb_cloud_disconnect", forget: true });
              cloud.workspaceId = "";
              if (accountWorkspaces[0]?.workspaceId) {
                await sendBg({ type: "abb_account_switch_workspace", workspaceId: accountWorkspaces[0].workspaceId });
                cloud.workspaceId = accountWorkspaces[0].workspaceId;
              }
            }
          }
        }
        workspaceId = extState.localOnlyMode ? "" : cloud.workspaceId || accountWorkspaces[0]?.workspaceId || "";
        sessionToken = extState.localOnlyMode ? "" : cloud.ownerToken || "";
        if (workspaceId) document.body.classList.add("has-session");
        else document.body.classList.remove("has-session");
        renderAccountUi();
        renderWorkspaceSwitcher();
        renderExtensionPanels();
        const isLocalMode = !workspaceId && Boolean(extState.localOnlyMode || extState.nativeConnected);
        const needsSetupScreen = !workspaceId && !isLocalMode;
        if (needsSetupScreen) {
          openAddWorkspacePanel({ manual: false });
          lastSyncAt = Date.now();
          return;
        }
        if (!manualAddWsOpen) {
          closeAddWorkspacePanel();
        }
        if ((sessionToken || accountSessionToken) && workspaceId) {
          try {
            await loadDashboardOverview();
          } catch (err) {
            if (accountSessionToken && (err.status === 401 || err.code === "SESSION_EXPIRED")) {
              await sendBg({ type: "abb_account_logout" });
              accountSessionToken = "";
              accountUser = null;
              accountWorkspaces = [];
              workspaceId = "";
              sessionToken = "";
              renderAccountUi();
              openAddWorkspacePanel({ manual: false });
              showBanner("warn", "Your session expired. Sign in again to continue.", 4500);
              lastSyncAt = Date.now();
              return;
            }
            if (accountSessionToken && err.status === 403 && workspaceId && !sessionToken) {
              await sendBg({ type: "abb_cloud_disconnect", forget: true });
              await fetchAccountMe();
              lastAccountSyncAt = Date.now();
              if (accountWorkspaces[0]?.workspaceId) {
                await sendBg({ type: "abb_account_switch_workspace", workspaceId: accountWorkspaces[0].workspaceId });
                workspaceId = accountWorkspaces[0].workspaceId;
                await loadDashboardOverview();
                showBanner("ok", 'Switched to "' + (accountWorkspaces[0].workspaceName || workspaceId) + '" (previous workspace was deleted).', 4500);
              } else {
                workspaceId = "";
                renderAccountUi();
                openAddWorkspacePanel({ manual: false });
                showBanner("warn", "That workspace was deleted. Create a new workspace below.", 4500);
                lastSyncAt = Date.now();
                return;
              }
            } else {
              latestData = null;
              setAdminStatus("Could not load workspace details: " + err.message, true);
              applyPermissionsUI(null);
              renderAccessTable(null);
              renderBrowsersTable(null);
              renderPoliciesTable();
              await loadAuditPage(false);
            }
          }
        } else {
          latestData = null;
          applyPermissionsUI(null);
          renderAccessTable(null);
          renderBrowsersTable(null);
          renderPoliciesTable();
          await loadAuditPage(false);
        }
        renderExtensionPanels();
        lastSyncAt = Date.now();
        return;
      }
      await loadDashboardOverview();
      lastSyncAt = Date.now();
    } finally {
      isSyncing = false;
    }
  }
  document.querySelectorAll("#mobile-bottom-nav button").forEach((btn) => {
    btn.addEventListener("click", () => setMobileSection(btn.dataset.mobileTab));
  });
  document.querySelectorAll("th.sortable[data-sort-table]").forEach((th) => {
    th.addEventListener("click", () => {
      const tbl = th.dataset.sortTable;
      const key = th.dataset.sortKey;
      const st = tableStates[tbl];
      if (!st) return;
      if (st.sortBy === key) st.sortDir = st.sortDir === "asc" ? "desc" : "asc";
      else {
        st.sortBy = key;
        st.sortDir = key === "ts" || key === "last_seen_at" ? "desc" : "asc";
      }
      st.page = 1;
      if (tbl === "workspaces") renderWorkspacesTable(true);
      else if (tbl === "access") renderAccessTable(latestData);
      else if (tbl === "browsers") renderBrowsersTable(latestData);
      else if (tbl === "policies") renderPoliciesTable();
      else if (tbl === "audit") loadAuditPage(false);
    });
  });
  $("status-banner-close")?.addEventListener("click", hideBanner);
  $("close-token-banner-btn")?.addEventListener("click", () => $("new-token-banner")?.classList.add("hidden"));
  $("refresh-btn")?.addEventListener("click", () => reloadAll().catch((e) => showBanner("err", e.message)));
  $("top-refresh-btn")?.addEventListener("click", () => reloadAll().catch((e) => showBanner("err", e.message)));
  $("copy-mcp-url-btn")?.addEventListener("click", (ev) => copyWithButtonFeedback(getApiOrigin() + "/mcp", ev.currentTarget, "MCP URL"));
  $("logout-btn")?.addEventListener("click", () => {
    if (isExt) {
      $("ui-menu-popover")?.classList.remove("hidden");
      $("cloud-disconnect-btn")?.click();
    } else {
      doLogout(false);
    }
  });
  $("switch-admin-btn")?.addEventListener("click", () => doLogout(true));
  $("pop-logout-btn")?.addEventListener("click", () => {
    $("ui-menu-popover")?.classList.add("hidden");
    $("ui-menu-btn")?.setAttribute("aria-expanded", "false");
    if (isExt) {
      setMobileSection("access");
      $("cloud-disconnect-btn")?.click();
    } else {
      doLogout(false);
    }
  });
  $("account-signin-btn")?.addEventListener("click", () => startAccountSignIn({ method: "google" }));
  $("account-passkey-btn")?.addEventListener("click", () => startAccountSignIn({ method: "passkey" }));
  $("pop-account-signin-btn")?.addEventListener("click", () => {
    $("ui-menu-popover")?.classList.add("hidden");
    $("ui-menu-btn")?.setAttribute("aria-expanded", "false");
    openAddWorkspacePanel({ manual: true });
  });
  $("local-mode-signin-btn")?.addEventListener("click", () => startAccountSignIn({ method: "google" }));
  let pendingInlineEmail = "";
  $("inline-email-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    if ($("auth-error")) $("auth-error").textContent = "";
    const email = ($("inline-email-input")?.value || "").trim();
    if (!email) return;
    const btn = $("inline-email-btn");
    if (btn) {
      btn.disabled = true;
      btn.textContent = "Sending code\u2026";
    }
    try {
      const res = await fetch(AUTH_ORIGIN + "/api/v1/auth/email-code/send", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, client: isExt ? "extension" : "web", redirect: getApiOrigin() + "/console" })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) throw new Error(data.error || "Could not send sign-in code.");
      pendingInlineEmail = email;
      if ($("inline-code-hint")) $("inline-code-hint").textContent = "Enter the 6-digit code sent to " + email;
      $("inline-email-form")?.classList.add("hidden");
      $("inline-code-form")?.classList.remove("hidden");
      if ($("inline-code-input")) {
        $("inline-code-input").value = "";
        $("inline-code-input").focus();
      }
    } catch (err) {
      if ($("auth-error")) $("auth-error").textContent = err.message || "Could not send sign-in code.";
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.textContent = "Send Sign-In Code";
      }
    }
  });
  $("inline-code-back-btn")?.addEventListener("click", () => {
    $("inline-code-form")?.classList.add("hidden");
    $("inline-email-form")?.classList.remove("hidden");
    if ($("auth-error")) $("auth-error").textContent = "";
    $("inline-email-input")?.focus();
  });
  $("inline-code-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    if ($("auth-error")) $("auth-error").textContent = "";
    const code = ($("inline-code-input")?.value || "").replace(/\D+/g, "").slice(0, 6);
    if (!pendingInlineEmail || code.length !== 6) {
      if ($("auth-error")) $("auth-error").textContent = "Enter the 6-digit code from your email.";
      return;
    }
    const btn = $("inline-code-btn");
    if (btn) {
      btn.disabled = true;
      btn.textContent = "Verifying\u2026";
    }
    try {
      const res = await fetch(AUTH_ORIGIN + "/api/v1/auth/email-code/verify", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: pendingInlineEmail, code, client: isExt ? "extension" : "web" })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok || !data.sessionToken) throw new Error(data.error || "Invalid or expired code.");
      $("inline-code-form")?.classList.add("hidden");
      $("inline-email-form")?.classList.remove("hidden");
      if ($("inline-email-input")) $("inline-email-input").value = "";
      if ($("inline-code-input")) $("inline-code-input").value = "";
      await completeInlineAuthSession(data);
    } catch (err) {
      if ($("auth-error")) $("auth-error").textContent = err.message || "Could not verify code.";
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.textContent = "Verify & Sign In";
      }
    }
  });
  $("guest-claim-signin-btn")?.addEventListener("click", () => {
    if (!isExt && sessionToken && sessionToken.startsWith("abb_usr_")) {
      try {
        sessionStorage.setItem("abb_pending_claim_token", sessionToken);
      } catch {
      }
    }
    startAccountSignIn();
  });
  $("guest-copy-key-btn")?.addEventListener("click", (ev) => {
    const raw = sessionToken || (isExt ? extState?.cloudRelay?.ownerToken || "" : "");
    if (raw) copyWithButtonFeedback(raw, ev.currentTarget, "Copy Key");
  });
  $("pop-account-manage-btn")?.addEventListener("click", () => {
    const uiParam = encodeURIComponent(buildUiQueryParam());
    if (isExt) {
      const inFullTab = new URLSearchParams(window.location.search).get("tab") === "1";
      const target = AUTH_ORIGIN + "/account?ui=" + uiParam + "&from=extension" + (inFullTab ? "&inTab=1" : "");
      if (inFullTab) {
        window.location.href = target;
      } else if (chrome.tabs?.create) {
        chrome.tabs.create({ url: target });
      } else {
        window.location.href = target;
      }
    } else {
      window.location.href = AUTH_ORIGIN + "/account?ui=" + uiParam;
    }
  });
  $("pop-account-logout-btn")?.addEventListener("click", async () => {
    $("ui-menu-popover")?.classList.add("hidden");
    $("ui-menu-btn")?.setAttribute("aria-expanded", "false");
    if (isExt) {
      await sendBg({ type: "abb_account_logout" });
      accountUser = null;
      accountSessionToken = "";
      accountWorkspaces = [];
      await reloadAll();
      showBanner("ok", "Signed out of AgentMine account.", 3e3);
    } else {
      await fetch(getApiOrigin() + "/api/v1/me/logout", { method: "POST", credentials: "include" }).catch(() => {
      });
      accountUser = null;
      accountSessionToken = "";
      accountWorkspaces = [];
      doLogout(false);
      renderAccountUi();
      showBanner("ok", "Signed out of AgentMine account.", 3e3);
    }
  });
  $("auth-cancel-btn")?.addEventListener("click", () => closeAddWorkspacePanel());
  $("local-only-btn")?.addEventListener("click", async () => {
    await sendBg({ type: "abb_set_local_only_mode", enabled: true });
    closeAddWorkspacePanel();
    await reloadAll();
  });
  $("local-mode-exit-btn")?.addEventListener("click", async () => {
    await sendBg({ type: "abb_set_local_only_mode", enabled: false, reconnectCloud: false });
    manualAddWsOpen = false;
    await reloadAll();
  });
  document.querySelectorAll("[data-set-mode]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const targetMode = btn.dataset.setMode;
      $("ui-menu-popover")?.classList.add("hidden");
      $("ui-menu-btn")?.setAttribute("aria-expanded", "false");
      if (targetMode === "local") {
        await sendBg({ type: "abb_set_local_only_mode", enabled: true });
        manualAddWsOpen = false;
        await reloadAll();
        showBanner("ok", "Switched to Local Mode. Your Cloud account & workspaces stay saved.", 3500);
      } else if (targetMode === "cloud") {
        const res = await sendBg({ type: "abb_set_local_only_mode", enabled: false, reconnectCloud: true });
        manualAddWsOpen = false;
        await reloadAll();
        if (res?.reconnected || workspaceId) {
          showBanner("ok", "Switched to Cloud Mode.", 3e3);
        }
      }
    });
  });
  $("ws-switcher")?.addEventListener("change", async (ev) => {
    const target = ev.target.value;
    if (target === "__add__") {
      if (workspaceId) ev.target.value = workspaceId;
      openAddWorkspacePanel({ manual: true });
      return;
    }
    await switchToWorkspace(target);
  });
  $("ws-rename-toggle-btn")?.addEventListener("click", () => {
    const form = $("ws-rename-form");
    const willShow = form.classList.contains("hidden");
    form.classList.toggle("hidden", !willShow);
    if (willShow) {
      $("ws-rename-input").value = latestData?.workspace?.name || "";
      $("ws-rename-input").focus();
    }
  });
  $("ws-rename-cancel-btn")?.addEventListener("click", () => $("ws-rename-form")?.classList.add("hidden"));
  const handleRenameSubmit = async (inputEl, formEl, btnEl) => {
    const name = (inputEl?.value || "").trim();
    if (!name) return;
    if (btnEl) btnEl.disabled = true;
    try {
      await api("/api/v1/workspaces/" + encodeURIComponent(workspaceId), { method: "PATCH", body: JSON.stringify({ name }) });
      formEl?.classList.add("hidden");
      showBanner("ok", 'Workspace renamed to "' + name + '".', 3500);
      await reloadAll();
    } catch (err) {
      showBanner("err", "Could not rename workspace: " + err.message);
    } finally {
      if (btnEl) btnEl.disabled = false;
    }
  };
  $("ws-rename-form")?.addEventListener("submit", (e) => {
    e.preventDefault();
    handleRenameSubmit($("ws-rename-input"), $("ws-rename-form"), $("ws-rename-save-btn"));
  });
  $("pop-ws-rename-btn")?.addEventListener("click", () => {
    const f = $("pop-ws-rename-form");
    const show = f.classList.contains("hidden");
    f.classList.toggle("hidden", !show);
    if (show) {
      $("pop-ws-rename-input").value = latestData?.workspace?.name || "";
      $("pop-ws-rename-input").focus();
    }
  });
  $("pop-ws-rename-form")?.addEventListener("submit", (e) => {
    e.preventDefault();
    handleRenameSubmit($("pop-ws-rename-input"), $("pop-ws-rename-form"), $("pop-ws-rename-save"));
  });
  $("create-ws-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    $("auth-error").textContent = "";
    hideBanner();
    const btn = $("create-ws-btn");
    btn.disabled = true;
    btn.textContent = "Creating\u2026";
    try {
      const wsName = $("new-ws-name").value.trim();
      const ownerName = $("new-owner-name").value.trim() || accountUser?.name || "Owner";
      if (isExt) {
        const res2 = await sendBg({
          type: "abb_cloud_create_workspace",
          relayOrigin: getApiOrigin(),
          workspaceName: wsName || "Personal Workspace",
          ownerName,
          browserName: "Chrome Browser"
        });
        if (!res2?.ok) throw new Error(res2?.error || "Could not create workspace");
        $("new-ws-name").value = "";
        $("new-owner-name").value = "";
        closeAddWorkspacePanel();
        await reloadAll();
        showBanner("ok", 'Workspace "' + (wsName || "Personal Workspace") + '" created.', 4e3);
        return;
      }
      const res = await api("/api/v1/workspaces", { method: "POST", body: JSON.stringify({ name: wsName, ownerName }) });
      $("new-ws-name").value = "";
      $("new-owner-name").value = "";
      workspaceId = res.workspace.id;
      if (accountUser) {
        await fetchAccountMe();
        try {
          localStorage.setItem(LAST_WS_KEY, workspaceId);
        } catch {
        }
      } else {
        sessionToken = res.owner.token;
        saveWebSession(sessionToken);
      }
      rememberKnownRawToken(res.owner?.id, res.owner?.token);
      if (res.defaultAgent?.token) rememberKnownRawToken(res.defaultAgent?.id, res.defaultAgent?.token);
      closeAddWorkspacePanel();
      showTokenBanner("Workspace Created \u2014 Save Your Keys Now", res);
      showBanner("ok", 'Workspace "' + res.workspace.name + '" created. Signed in as Owner.', 4500);
      await reloadAll();
    } catch (err) {
      $("auth-error").textContent = err.message;
      showBanner("err", "Could not create workspace: " + err.message);
    } finally {
      btn.disabled = false;
      btn.textContent = "Create Workspace";
    }
  });
  $("login-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    $("auth-error").textContent = "";
    hideBanner();
    const rawVal = ($("login-token").value || "").trim();
    const info = parseTokenInfo(rawVal);
    if (!info) {
      $("auth-error").textContent = isExt ? "Invalid key format. Expected abb_usr_ws_... or abb_ext_ws_..." : "Invalid key format. Expected abb_usr_ws_... or abb_agt_ws_...";
      return;
    }
    if (!isExt && info.kind === "ext") {
      $("auth-error").textContent = "That is a browser token (abb_ext_...). Paste it inside the Browser Bridge extension instead; use an Owner or Admin key here.";
      return;
    }
    const btn = $("login-btn");
    btn.disabled = true;
    btn.textContent = isExt ? "Linking\u2026" : "Signing in\u2026";
    if (accountUser && info.kind === "usr") {
      try {
        const claimRes = await api("/api/v1/me/claim-workspace", { method: "POST", body: JSON.stringify({ ownerToken: rawVal }) });
        accountWorkspaces = Array.isArray(claimRes.workspaces) ? claimRes.workspaces : accountWorkspaces;
        workspaceId = info.workspaceId;
        if (!isExt) {
          sessionToken = "";
          try {
            localStorage.setItem(LAST_WS_KEY, workspaceId);
          } catch {
          }
        } else {
          await sendBg({ type: "abb_account_switch_workspace", workspaceId });
        }
        $("login-token").value = "";
        closeAddWorkspacePanel();
        await reloadAll();
        showBanner("ok", "Joined workspace " + workspaceId + ".", 3500);
      } catch (err) {
        $("auth-error").textContent = err.message;
        showBanner("err", "Could not join workspace: " + err.message);
      } finally {
        btn.disabled = false;
        btn.textContent = "Join Workspace";
      }
      return;
    }
    if (isExt) {
      try {
        const res = await sendBg({ type: "abb_cloud_connect", relayOrigin: getApiOrigin(), browserToken: rawVal });
        if (!res?.ok) throw new Error(res?.error || "Could not join workspace");
        $("login-token").value = "";
        closeAddWorkspacePanel();
        await reloadAll();
        showBanner("ok", "Joined workspace " + info.workspaceId + ".", 3500);
      } catch (err) {
        $("auth-error").textContent = err.message;
        showBanner("err", "Could not join workspace: " + err.message);
      } finally {
        btn.disabled = false;
        btn.textContent = "Join Workspace";
      }
      return;
    }
    const prevToken = sessionToken;
    const prevWsId = workspaceId;
    sessionToken = info.raw;
    workspaceId = info.workspaceId;
    try {
      await reloadAll();
      saveWebSession(sessionToken);
      $("login-token").value = "";
      closeAddWorkspacePanel();
      showBanner("ok", "Joined workspace " + workspaceId + ".", 3500);
    } catch (err) {
      sessionToken = prevToken;
      workspaceId = prevWsId;
      $("auth-error").textContent = "Could not join workspace: " + err.message;
      showBanner("err", "Could not join workspace: " + err.message);
    } finally {
      btn.disabled = false;
      btn.textContent = "Join Workspace";
    }
  });
  $("create-access-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    setFormMsg("access-form-msg", "", "");
    const name = $("access-name").value.trim();
    const role = $("access-role").value;
    const doms = $("access-domains").value.trim().split(",").map((s) => s.trim()).filter(Boolean);
    if (!name) {
      setFormMsg("access-form-msg", "err", "Enter a name for the access key.");
      return;
    }
    const btn = $("create-access-btn");
    btn.disabled = true;
    btn.textContent = "Creating\u2026";
    try {
      const useMember = role === "owner" || role === "admin" && doms.length === 0;
      const res = useMember ? await api("/api/v1/workspaces/" + encodeURIComponent(workspaceId) + "/members", { method: "POST", body: JSON.stringify({ name, role }) }) : await api("/api/v1/workspaces/" + encodeURIComponent(workspaceId) + "/agents", { method: "POST", body: JSON.stringify({ name, role, allowedDomains: doms }) });
      const created = res.member || res.agent || { name, role };
      if (created.token) rememberKnownRawToken(created.id, created.token);
      $("access-name").value = "";
      $("access-domains").value = "";
      setFormMsg("access-form-msg", "ok", 'Access key "' + created.name + '" (' + displayRole(created.role) + ") created.");
      showTokenBanner("Access Key Generated (" + created.name + " \xB7 " + displayRole(created.role) + ")", res);
      await reloadAll();
    } catch (err) {
      setFormMsg("access-form-msg", "err", err.message);
      showBanner("err", err.message);
    } finally {
      btn.disabled = !currentPerms.isAdmin;
      btn.textContent = "+ Add Access Key";
    }
  });
  $("pair-browser-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    setFormMsg("browser-form-msg", "", "");
    const name = $("browser-name").value.trim();
    if (!name) return;
    const btn = $("pair-browser-btn");
    btn.disabled = true;
    btn.textContent = "Generating\u2026";
    try {
      const res = await api("/api/v1/workspaces/" + encodeURIComponent(workspaceId) + "/browsers/pairing", { method: "POST", body: JSON.stringify({ name }) });
      $("browser-name").value = "";
      setFormMsg("browser-form-msg", "ok", 'Browser key "' + res.browser.name + '" created.');
      showTokenBanner("Browser Key Generated (" + res.browser.name + ")", res);
      await reloadAll();
    } catch (err) {
      setFormMsg("browser-form-msg", "err", err.message);
      showBanner("err", err.message);
    } finally {
      btn.disabled = !currentPerms.canPairBrowser;
      btn.textContent = "Add Browser";
    }
  });
  $("policy-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    setFormMsg("policy-form-msg", "", "");
    const dom = $("policy-domain").value.trim();
    const level = $("policy-level").value;
    if (!dom) {
      setFormMsg("policy-form-msg", "err", "Enter a site (e.g. flow.google.com).");
      return;
    }
    const btn = $("policy-submit-btn");
    btn.disabled = true;
    btn.textContent = "Saving\u2026";
    try {
      if (isExt) {
        const res = await sendBg({ type: "abb_set_domain", domain: dom, enabled: level !== "blocked", level });
        if (!res?.ok) throw new Error(res?.error || "Could not add site rule.");
      } else {
        await api("/api/v1/workspaces/" + encodeURIComponent(workspaceId) + "/policies", { method: "PUT", body: JSON.stringify({ policies: { [dom]: { enabled: level !== "blocked", level } } }) });
      }
      $("policy-domain").value = "";
      setFormMsg("policy-form-msg", "ok", 'Site rule for "' + dom + '" saved.');
      showBanner("ok", 'Site rule for "' + dom + '" saved.', 3500);
      await reloadAll();
    } catch (err) {
      setFormMsg("policy-form-msg", "err", err.message);
      showBanner("err", "Could not save site rule: " + err.message);
    } finally {
      btn.disabled = isExt ? false : !currentPerms.isAdmin;
      btn.textContent = "Save";
    }
  });
  if (isExt) {
    const isFullTab = new URLSearchParams(window.location.search).get("tab") === "1";
    if (isFullTab) $("popout-btn")?.classList.add("hidden");
    $("popout-btn")?.addEventListener("click", () => {
      chrome.tabs?.create?.({ url: chrome.runtime.getURL("popup/popup.html?tab=1") });
    });
    $("cloud-console-btn")?.addEventListener("click", () => {
      const params = [];
      if (sessionToken) params.push("token=" + encodeURIComponent(sessionToken));
      if (extState?.cloudRelay?.defaultAgentToken) params.push("agent=" + encodeURIComponent(extState.cloudRelay.defaultAgentToken));
      const hash = params.length ? "#" + params.join("&") : "";
      const uiParam = "?ui=" + encodeURIComponent(buildUiQueryParam());
      chrome.tabs?.create?.({ url: getApiOrigin() + "/console" + uiParam + hash });
    });
    $("global-pause-btn")?.addEventListener("click", async () => {
      await sendBg({ type: "abb_set_global_paused", paused: !extState?.globalPaused });
      await reloadAll();
    });
    $("stop-all-btn")?.addEventListener("click", async () => {
      await sendBg({ type: "abb_stop_all" });
      await reloadAll();
    });
    $("cloud-create-btn")?.addEventListener("click", async (ev) => {
      const btn = ev.currentTarget;
      btn.disabled = true;
      btn.textContent = "Creating\u2026";
      try {
        const res = await sendBg({ type: "abb_cloud_create_workspace", relayOrigin: getApiOrigin(), workspaceName: "My Browser Workspace", browserName: "Chrome Browser" });
        if (!res?.ok) throw new Error(res?.error || "Could not create workspace");
        await reloadAll();
        setAdminStatus("Cloud workspace created & connected.");
      } catch (err) {
        if ($("cloud-error")) {
          $("cloud-error").textContent = err.message;
          $("cloud-error").classList.remove("hidden");
        }
      } finally {
        btn.disabled = false;
        btn.textContent = "Create Cloud Workspace (1 Click)";
      }
    });
    $("cloud-pair-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const tok = ($("cloud-token-input")?.value || "").trim();
      if (!tok) return;
      const res = await sendBg({ type: "abb_cloud_connect", relayOrigin: getApiOrigin(), browserToken: tok });
      if (!res?.ok) {
        if ($("cloud-error")) {
          $("cloud-error").textContent = res?.error || "Invalid token";
          $("cloud-error").classList.remove("hidden");
        }
        return;
      }
      $("cloud-token-input").value = "";
      $("cloud-error")?.classList.add("hidden");
      await reloadAll();
    });
    $("admin-unlock-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      setAdminStatus("");
      const tok = ($("admin-unlock-input")?.value || "").trim();
      if (!tok) return;
      const res = await sendBg({ type: "abb_cloud_set_owner_token", ownerToken: tok });
      if (!res?.ok) {
        setAdminStatus(res?.error || "Could not unlock workspace.", true);
        return;
      }
      $("admin-unlock-input").value = "";
      await reloadAll();
      setAdminStatus("Workspace unlocked.");
    });
    $("cloud-disconnect-btn")?.addEventListener("click", async () => {
      if (extState?.cloudRelay?.ownerToken) {
        $("disconnect-guard-box")?.classList.remove("hidden");
        return;
      }
      await sendBg({ type: "abb_cloud_disconnect", forget: true });
      await reloadAll();
    });
    $("disc-copy-owner-btn")?.addEventListener("click", async () => {
      const tok = extState?.cloudRelay?.ownerToken || "";
      if (tok) {
        await copyRaw(tok);
        setAdminStatus("Owner Key copied safely.");
      }
    });
    $("disc-keep-btn")?.addEventListener("click", async () => {
      $("disconnect-guard-box")?.classList.add("hidden");
      await sendBg({ type: "abb_cloud_disconnect", forget: false });
      await reloadAll();
    });
    $("disc-forget-btn")?.addEventListener("click", async () => {
      $("disconnect-guard-box")?.classList.add("hidden");
      await sendBg({ type: "abb_cloud_disconnect", forget: true });
      await reloadAll();
    });
    $("disc-cancel-btn")?.addEventListener("click", () => $("disconnect-guard-box")?.classList.add("hidden"));
    let pendingBgRefresh = false;
    let bgRefreshTimer = null;
    const scheduleBgRefresh = () => {
      if (document.hidden) {
        pendingBgRefresh = true;
        return;
      }
      if (bgRefreshTimer) return;
      bgRefreshTimer = setTimeout(() => {
        bgRefreshTimer = null;
        pendingBgRefresh = false;
        reloadAll().catch(() => {
        });
      }, 250);
    };
    chrome.runtime?.onMessage?.addListener((msg) => {
      if (msg?.type === "abb_state_changed") scheduleBgRefresh();
    });
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden && pendingBgRefresh) {
        pendingBgRefresh = false;
        reloadAll().catch(() => {
        });
      }
    });
    setMobileSection("sites", { refresh: false });
    reloadAll().catch(() => {
    });
  }
  let consoleWs = null;
  let consoleWsId = "";
  let consoleWsReconnectTimer = null;
  let consoleWsAttempts = 0;
  let consoleWsRefreshTimer = null;
  function disconnectConsoleEvents() {
    if (consoleWsReconnectTimer) {
      clearTimeout(consoleWsReconnectTimer);
      consoleWsReconnectTimer = null;
    }
    if (consoleWsRefreshTimer) {
      clearTimeout(consoleWsRefreshTimer);
      consoleWsRefreshTimer = null;
    }
    const old = consoleWs;
    consoleWs = null;
    consoleWsId = "";
    if (old) {
      try {
        old.close(1e3, "cleanup");
      } catch {
      }
    }
  }
  function connectConsoleEvents() {
    if (isExt || document.hidden || !workspaceId || !accountUser && !sessionToken) {
      disconnectConsoleEvents();
      return;
    }
    if (consoleWs && consoleWsId === workspaceId && (consoleWs.readyState === WebSocket.OPEN || consoleWs.readyState === WebSocket.CONNECTING)) {
      return;
    }
    disconnectConsoleEvents();
    const targetWsId = workspaceId;
    try {
      const origin = getApiOrigin();
      const wsProto = origin.startsWith("https://") ? "wss://" : "ws://";
      const host = origin.replace(/^https?:\/\//i, "");
      let wsUrl = wsProto + host + "/ws/console?workspaceId=" + encodeURIComponent(targetWsId);
      if (!accountUser && sessionToken) {
        wsUrl += "&token=" + encodeURIComponent(sessionToken);
      }
      const ws = new WebSocket(wsUrl);
      consoleWs = ws;
      consoleWsId = targetWsId;
      ws.addEventListener("open", () => {
        if (consoleWs !== ws) {
          try {
            ws.close(1e3, "superseded");
          } catch {
          }
          return;
        }
        consoleWsAttempts = 0;
      });
      ws.addEventListener("message", (ev) => {
        if (consoleWs !== ws || document.hidden) return;
        let msg;
        try {
          msg = JSON.parse(String(ev.data || ""));
        } catch {
          return;
        }
        if (msg?.type === "workspace_changed") {
          if (consoleWsRefreshTimer) return;
          consoleWsRefreshTimer = setTimeout(() => {
            consoleWsRefreshTimer = null;
            if (!document.hidden && workspaceId === targetWsId) {
              reloadAll().catch(() => {
              });
            }
          }, 220);
        }
      });
      ws.addEventListener("close", () => {
        if (consoleWs !== ws) return;
        consoleWs = null;
        consoleWsId = "";
        if (!document.hidden && workspaceId === targetWsId && (accountUser || sessionToken)) {
          const delay = Math.min(3e4, 3e3 * Math.pow(2, Math.min(consoleWsAttempts, 3)));
          consoleWsAttempts += 1;
          consoleWsReconnectTimer = setTimeout(() => {
            consoleWsReconnectTimer = null;
            connectConsoleEvents();
          }, delay);
        }
      });
      ws.addEventListener("error", () => {
      });
    } catch {
    }
  }
  if (!isExt) {
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) {
        disconnectConsoleEvents();
      } else {
        connectConsoleEvents();
        refreshIfStale(1200);
      }
    });
    window.addEventListener("focus", () => {
      connectConsoleEvents();
      refreshIfStale(2500);
    });
    (async () => {
      const rawHash = window.location.hash || "";
      const hashMatch = /token=([^&]+)/.exec(rawHash);
      const agentMatch = /agent=([^&]+)/.exec(rawHash);
      if (agentMatch) {
        rememberKnownRawToken("", decodeURIComponent(agentMatch[1]));
      }
      if (hashMatch) {
        const candidate2 = decodeURIComponent(hashMatch[1]);
        history.replaceState(null, "", "/console");
        const info2 = parseTokenInfo(candidate2);
        if (info2 && info2.kind !== "ext") {
          sessionToken = info2.raw;
          workspaceId = info2.workspaceId;
          try {
            await fetchAccountMe();
            await reloadAll();
            saveWebSession(sessionToken);
            return;
          } catch (err) {
            sessionToken = "";
            workspaceId = "";
            saveWebSession("");
            if ($("auth-error")) $("auth-error").textContent = "Could not restore session: " + err.message;
          }
        }
      }
      const signedInAccount = await fetchAccountMe() === "ok";
      renderAccountUi();
      if (signedInAccount) {
        let pendingClaim = "";
        try {
          pendingClaim = sessionStorage.getItem("abb_pending_claim_token") || "";
          if (pendingClaim) sessionStorage.removeItem("abb_pending_claim_token");
        } catch {
        }
        if (pendingClaim && pendingClaim.startsWith("abb_usr_")) {
          try {
            const claimed = await api("/api/v1/me/claim-workspace", {
              method: "POST",
              body: JSON.stringify({ ownerToken: pendingClaim })
            });
            if (claimed?.workspaceId) {
              try {
                localStorage.setItem(LAST_WS_KEY, claimed.workspaceId);
              } catch {
              }
              saveWebSession("");
              await fetchAccountMe();
              showBanner("ok", "Workspace saved permanently to your AgentMine Account.", 4500);
            }
          } catch {
          }
        }
        let preferred = "";
        try {
          preferred = localStorage.getItem(LAST_WS_KEY) || "";
        } catch {
        }
        const targetWs = accountWorkspaces.find((w) => w.workspaceId === preferred)?.workspaceId || accountWorkspaces[0]?.workspaceId || "";
        if (targetWs) {
          workspaceId = targetWs;
          try {
            await reloadAll();
            return;
          } catch (err) {
            if ($("auth-error")) $("auth-error").textContent = "Could not load workspace: " + err.message;
          }
        } else {
          openAddWorkspacePanel();
          return;
        }
      }
      const candidate = readWebSession();
      const info = parseTokenInfo(candidate);
      if (info && info.kind !== "ext") {
        sessionToken = info.raw;
        workspaceId = info.workspaceId;
        try {
          await reloadAll();
          saveWebSession(sessionToken);
        } catch (err) {
          sessionToken = "";
          workspaceId = "";
          saveWebSession("");
          renderSavedWorkspaceChips();
          if ($("auth-error")) $("auth-error").textContent = "Could not restore session: " + err.message;
        }
      } else {
        renderSavedWorkspaceChips();
      }
    })();
  }
}

// shared/bridge-ui/entry-ext.mjs
initBridgeUi({ mode: "extension" });
