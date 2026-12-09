(() => {
  if (window.__ABB_CONTENT_SCRIPT_LOADED__) return;
  window.__ABB_CONTENT_SCRIPT_LOADED__ = true;

  const OVERLAY_HOST_ID = 'agentmine-browser-bridge-overlay-host';
  const EXT_VERSION = (() => {
    try {
      return chrome.runtime.getManifest()?.version || 'dev';
    } catch {
      return 'dev';
    }
  })();
  const BLOCKED_TEXT_RE =
    /\b(pay\s*now|place\s*order|confirm\s*payment|complete\s*purchase|submit\s*payment|wire\s*transfer|send\s*money|transfer\s*funds|delete\s*(my\s*)?account|permanently\s*delete\s*account|close\s*(my\s*)?account|deactivate\s*account|checkout\s*now)\b/i;

  const refMap = new Map(); // refId -> Element
  let overlayRoot = null;
  let overlayState = {
    visible: false,
    paused: false,
    status: 'idle',
    actionLabel: '',
    approval: null,
    humanStep: null,
  };

  function maskSecret(value) {
    const str = String(value ?? '');
    if (!str) return '';
    if (str.length <= 8) return '••••••••';
    return `${str.slice(0, 4)}••••${str.slice(-4)}`;
  }

  function isSliderLikeElement(el) {
    if (!el || el.nodeType !== Node.ELEMENT_NODE) return false;
    const tag = el.tagName.toLowerCase();
    const role = (el.getAttribute('role') || '').toLowerCase();
    if (role === 'slider' || role === 'spinbutton') return true;
    if (tag === 'input' && (el.getAttribute('type') || '').toLowerCase() === 'range') return true;
    if (tag.includes('slider')) return true;
    if (el.hasAttribute('aria-valuenow') && role !== 'progressbar' && role !== 'meter') return true;
    return false;
  }

  function getVisualParent(el) {
    if (!el) return null;
    if (el.parentElement) return el.parentElement;
    const root = el.getRootNode && el.getRootNode();
    return root && root.host ? root.host : null;
  }

  function isElementVisible(el, { allowZeroOpacity = false } = {}) {
    if (!el || el.nodeType !== Node.ELEMENT_NODE) return false;
    if (el.id === OVERLAY_HOST_ID || el.closest?.(`#${OVERLAY_HOST_ID}`)) return false;
    if (el.id === 'agentmine-browser-bridge-pairing-modal-host' || el.closest?.('#agentmine-browser-bridge-pairing-modal-host')) return false;
    const style = window.getComputedStyle(el);
    if (!style || style.display === 'none' || style.visibility === 'hidden') {
      return false;
    }
    if (!allowZeroOpacity && style.opacity === '0') {
      return false;
    }
    const rect = el.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) return true;
    if (allowZeroOpacity) {
      // Visually hidden / overlaid <input type="range"> or slider thumb inside a visible slider track
      let cur = getVisualParent(el);
      for (let depth = 0; cur && depth < 4; depth += 1) {
        const ps = window.getComputedStyle(cur);
        const pr = cur.getBoundingClientRect();
        if (ps && ps.display !== 'none' && ps.visibility !== 'hidden' && ps.opacity !== '0' && pr.width > 8 && pr.height > 4) {
          return true;
        }
        cur = getVisualParent(cur);
      }
    }
    return false;
  }

  function queryAllDeep(root, selector) {
    const out = [];
    const seen = new Set();
    const visit = (node) => {
      if (!node || typeof node.querySelectorAll !== 'function') return;
      for (const match of node.querySelectorAll(selector)) {
        if (!seen.has(match)) {
          seen.add(match);
          out.push(match);
        }
      }
      for (const el of node.querySelectorAll('*')) {
        if (el.id === OVERLAY_HOST_ID || el.id === 'agentmine-browser-bridge-pairing-modal-host') continue;
        if (el.shadowRoot) visit(el.shadowRoot);
      }
    };
    visit(root);
    return out;
  }

  function inferRole(el) {
    const explicit = el.getAttribute('role');
    if (explicit) return explicit.toLowerCase();
    const tag = el.tagName.toLowerCase();
    if (tag.includes('slider')) return 'slider';
    if (el.hasAttribute('aria-valuenow') && tag !== 'progress' && tag !== 'meter') return 'slider';
    if (tag === 'button') return 'button';
    if (tag === 'a' && el.hasAttribute('href')) return 'link';
    if (tag === 'textarea') return 'textbox';
    if (tag === 'select') return 'combobox';
    if (tag === 'input') {
      const type = (el.getAttribute('type') || 'text').toLowerCase();
      if (['button', 'submit', 'reset'].includes(type)) return 'button';
      if (type === 'checkbox') return 'checkbox';
      if (type === 'radio') return 'radio';
      if (type === 'range') return 'slider';
      if (type === 'number') return 'spinbutton';
      if (type === 'search') return 'searchbox';
      return 'textbox';
    }
    if (tag === 'video') return 'video';
    if (/^h[1-6]$/.test(tag)) return 'heading';
    if (tag === 'dialog') return 'dialog';
    if (el.isContentEditable) return 'textbox';
    return null;
  }

  function getAccessibleName(el) {
    const ariaLabel = el.getAttribute('aria-label');
    if (ariaLabel && ariaLabel.trim()) return ariaLabel.trim();

    const labelledBy = el.getAttribute('aria-labelledby');
    if (labelledBy) {
      const parts = labelledBy
        .split(/\s+/)
        .map((id) => document.getElementById(id)?.textContent?.trim())
        .filter(Boolean);
      if (parts.length > 0) return parts.join(' ');
    }

    if (el.id) {
      const lbl = document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
      if (lbl?.textContent?.trim()) return lbl.textContent.trim();
    }

    const parentLabel = el.closest('label');
    if (parentLabel?.textContent?.trim()) {
      return parentLabel.textContent.trim().slice(0, 120);
    }

    const placeholder = el.getAttribute('placeholder');
    if (placeholder && placeholder.trim()) return placeholder.trim();

    const title = el.getAttribute('title');
    if (title && title.trim()) return title.trim();

    const alt = el.getAttribute('alt');
    if (alt && alt.trim()) return alt.trim();

    const text = (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
    return text.slice(0, 140);
  }

  function isSecretLikeElement(el) {
    const tag = el.tagName.toLowerCase();
    const type = (el.getAttribute('type') || '').toLowerCase();
    if (tag === 'input' && type === 'password') return true;
    const hint = [
      el.getAttribute('name'),
      el.getAttribute('id'),
      el.getAttribute('aria-label'),
      el.getAttribute('data-secret'),
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    return /\b(password|passcode|secret|api[-_ ]?key|token)\b/.test(hint);
  }

  function detectHumanChallenge() {
    // Passive detection only — NEVER bypasses CAPTCHAs, 2FA, or logins.
    const captchaSelectors = [
      'iframe[src*="recaptcha"]',
      'iframe[src*="hcaptcha"]',
      'iframe[src*="challenges.cloudflare.com"]',
      '.g-recaptcha',
      '.h-captcha',
      '.cf-turnstile',
      '[data-sitekey]',
    ];
    for (const sel of captchaSelectors) {
      const found = document.querySelector(sel);
      if (found && isElementVisible(found)) {
        return {
          detected: true,
          type: 'captcha',
          message: 'Se detectó una verificación CAPTCHA/anti-bot. Completa el desafío manualmente y reanuda.',
        };
      }
    }

    const otpInput = document.querySelector(
      'input[autocomplete="one-time-code"], input[name*="otp" i], input[name*="totp" i], input[name*="2fa" i]'
    );
    if (otpInput && isElementVisible(otpInput)) {
      return {
        detected: true,
        type: '2fa',
        message: 'Se detectó un paso de verificación en dos pasos (2FA/OTP). Ingrésalo manualmente y reanuda.',
      };
    }

    const pwdInput = document.querySelector('input[type="password"]');
    if (pwdInput && isElementVisible(pwdInput)) {
      return {
        detected: true,
        type: 'login',
        message: 'Se detectó un formulario de inicio de sesión. Inicia sesión manualmente y reanuda.',
      };
    }

    return { detected: false, type: null, message: null };
  }

  function listPageMediaCandidates() {
    const out = [];
    const seen = new Set();
    const videos = [...document.querySelectorAll('video')];
    for (const v of videos) {
      if (v.id === OVERLAY_HOST_ID || v.closest(`#${OVERLAY_HOST_ID}`)) continue;
      // Note: Google Flow mounts finished <video> elements with opacity: 0 behind the poster thumbnail
      // until hovered/played, so we check for a real media src rather than rejecting opacity: 0!
      const url = String(v.currentSrc || v.src || v.querySelector('source')?.src || '').trim();
      if (!url || seen.has(url)) continue;
      seen.add(url);
      const durationSec =
        Number.isFinite(v.duration) && v.duration > 0 ? Math.round(v.duration * 10) / 10 : null;
      out.push({
        url,
        kind: 'video',
        ready: v.readyState >= 1 || Boolean(url),
        durationSec,
      });
    }
    const links = [...document.querySelectorAll('a[download][href], a[href*=".mp4"], a[href^="blob:"]')];
    for (const a of links) {
      if (a.closest(`#${OVERLAY_HOST_ID}`)) continue;
      const url = String(a.href || '').trim();
      if (!url || seen.has(url)) continue;
      seen.add(url);
      out.push({ url, kind: 'link', ready: true, durationSec: null });
    }
    return out;
  }

  function detectMediaInfo() {
    const candidates = listPageMediaCandidates();
    const first = candidates[0] || null;
    return {
      videoCount: candidates.length,
      ready: Boolean(first),
      durationSec: first?.durationSec ?? null,
      mediaUrls: candidates.map((c) => c.url).slice(0, 30),
    };
  }

  function extractPercentFromText(raw) {
    const str = String(raw || '');
    if (!str) return null;
    const match = str.match(/(?:^|[^\d])(\d{1,3})\s*%/);
    if (!match) return null;
    const val = Number.parseInt(match[1], 10);
    if (!Number.isFinite(val) || val < 0 || val > 100) return null;
    return val;
  }

  function detectMediaRenderProgress(excludedLabels) {
    // 1. Primary: Google Flow active generation card ([role="group"]) showing e.g. "13%", "64%", or nested progressbar
    const groups = [...document.querySelectorAll('[role="group"]')];
    for (const grp of groups) {
      if (grp.id === OVERLAY_HOST_ID || grp.closest(`#${OVERLAY_HOST_ID}`)) continue;
      if (!isElementVisible(grp)) continue;
      const ariaLabel = String(grp.getAttribute('aria-label') || '').trim();
      if (ariaLabel && excludedLabels?.has(ariaLabel.toLowerCase())) continue;
      // Ignore already-finished video cards
      if (grp.querySelector('video[src], video source[src]')) continue;

      const pb = grp.querySelector('[role="progressbar"]');
      if (pb && isElementVisible(pb)) {
        const nowAttr = pb.getAttribute('aria-valuenow');
        if (nowAttr !== null && nowAttr !== '') {
          const minV = Number(pb.getAttribute('aria-valuemin') || 0);
          const maxV = Number(pb.getAttribute('aria-valuemax') || 100);
          const rawV = Number(nowAttr);
          if (Number.isFinite(rawV) && maxV > minV) {
            const pct = Math.max(0, Math.min(100, Math.round(((rawV - minV) / (maxV - minV)) * 100)));
            return { percent: pct, statusText: ariaLabel || `${pct}%` };
          }
        }
        const pbPct = extractPercentFromText(pb.getAttribute('aria-valuetext') || pb.getAttribute('aria-label') || pb.textContent);
        if (pbPct !== null) return { percent: pbPct, statusText: ariaLabel || `${pbPct}%` };
      }

      const txtPct = extractPercentFromText(grp.textContent);
      if (txtPct !== null) {
        return { percent: txtPct, statusText: `${txtPct}%` };
      }
      const labelPct = extractPercentFromText(ariaLabel);
      if (labelPct !== null) {
        return { percent: labelPct, statusText: `${labelPct}%` };
      }
    }

    // 2. Secondary: standalone visible [role="progressbar"] anywhere in main document
    const progressBars = [...document.querySelectorAll('[role="progressbar"]')];
    for (const pb of progressBars) {
      if (pb.id === OVERLAY_HOST_ID || pb.closest(`#${OVERLAY_HOST_ID}`)) continue;
      if (!isElementVisible(pb)) continue;
      const nowAttr = pb.getAttribute('aria-valuenow');
      if (nowAttr !== null && nowAttr !== '') {
        const minV = Number(pb.getAttribute('aria-valuemin') || 0);
        const maxV = Number(pb.getAttribute('aria-valuemax') || 100);
        const rawV = Number(nowAttr);
        if (Number.isFinite(rawV) && maxV > minV) {
          const pct = Math.max(0, Math.min(100, Math.round(((rawV - minV) / (maxV - minV)) * 100)));
          return { percent: pct, statusText: `${pct}%` };
        }
      }
      const pbPct = extractPercentFromText(pb.getAttribute('aria-valuetext') || pb.getAttribute('aria-label') || pb.textContent);
      if (pbPct !== null) return { percent: pbPct, statusText: `${pbPct}%` };
    }

    // 3. Fallback: standalone leaf percentage label (e.g. <span>42%</span>) outside toolbars/nav/buttons
    const candidates = document.querySelectorAll('span, div, p');
    for (const el of candidates) {
      if (el.children.length > 0) continue;
      if (el.id === OVERLAY_HOST_ID || el.closest(`#${OVERLAY_HOST_ID}`)) continue;
      if (el.closest('header, nav, button, select, option, [role="toolbar"], [role="menu"], [role="menuitem"], [role="slider"]')) continue;
      const raw = String(el.textContent || '').trim();
      if (!/^\d{1,3}\s*%$/.test(raw)) continue;
      if (!isElementVisible(el)) continue;
      const pct = extractPercentFromText(raw);
      if (pct !== null && pct < 100) {
        return { percent: pct, statusText: `${pct}%` };
      }
    }

    return null;
  }

  function findFinishedFlowGroupCard(excludedLabels) {
    const groups = [...document.querySelectorAll('[role="group"][aria-label]')];
    for (const grp of groups) {
      if (grp.id === OVERLAY_HOST_ID || grp.closest(`#${OVERLAY_HOST_ID}`)) continue;
      if (!isElementVisible(grp)) continue;
      const label = String(grp.getAttribute('aria-label') || '').trim();
      if (!label || excludedLabels.has(label.toLowerCase())) continue;
      const txt = String(grp.textContent || '');
      // Skip cards still showing render percentage (e.g. "13%", "64%")
      if (/\b\d{1,3}%\b/.test(txt)) continue;
      // A finished Google Flow card displays a rendered poster <img> thumbnail before opening /edit/
      const img = grp.querySelector('img[src]');
      if (!img) continue;
      return { el: grp, label };
    }
    return null;
  }

  /**
   * Event-driven DOM media watcher (zero network polling!):
   * Uses MutationObserver + capture-phase <video> loadeddata/canplay/loadedmetadata listeners
   * to resolve the exact millisecond Google Flow injects or finishes a new video.
   * Also streams live render percentage (0..100%) to the service worker whenever Google Flow
   * updates the card progress text/progressbar.
   * On Google Flow's mobile/desktop project grid, a finished video first appears as a [role="group"]
   * thumbnail card (no <video> yet); clicking that group card immediately opens /edit/<clipId>
   * where <video> mounts and triggers the observer!
   */
  function waitForNewMedia({ excludeUrls = [], excludeCardLabels = [], autoOpenCard = true, timeoutMs = 180_000, progressId = '' } = {}) {
    const excluded = new Set((excludeUrls || []).map((u) => String(u || '').trim()).filter(Boolean));
    const excludedCards = new Set((excludeCardLabels || []).map((l) => String(l || '').trim().toLowerCase()).filter(Boolean));
    const maxWait = Math.min(280_000, Math.max(2000, Number(timeoutMs) || 180_000));
    const clickedCardAt = new Map();

    const findNewCandidate = () => {
      const candidates = listPageMediaCandidates();
      return candidates.find((c) => c.url && !excluded.has(c.url)) || null;
    };

    const sendProgressEvent = (percent, statusText = '') => {
      if (!progressId || !Number.isFinite(percent)) return;
      const clamped = Math.max(0, Math.min(100, Math.round(percent)));
      chrome.runtime
        .sendMessage({
          type: 'abb_media_progress',
          progressId,
          percent: clamped,
          statusText: String(statusText || `${clamped}%`).slice(0, 120),
          url: window.location.href,
        })
        .catch(() => {});
    };

    const immediate = findNewCandidate();
    if (immediate) {
      sendProgressEvent(100, 'Video listo');
      return Promise.resolve({
        ok: true,
        eventDriven: true,
        mediaUrl: immediate.url,
        durationSec: immediate.durationSec,
        videoCount: listPageMediaCandidates().length,
      });
    }

    return new Promise((resolve) => {
      let settled = false;
      let observer = null;
      let timer = null;
      let progressFallbackInterval = null;
      let progressThrottleTimer = null;
      let lastSentPct = null;
      let lastSentStatus = '';
      let lastSentAt = 0;
      let pendingProgress = null;

      const flushProgress = (force = false) => {
        if (!pendingProgress || settled) return;
        const { percent, statusText } = pendingProgress;
        if (percent === lastSentPct && statusText === lastSentStatus) {
          pendingProgress = null;
          return;
        }
        const now = Date.now();
        if (!force && now - lastSentAt < 350) {
          if (!progressThrottleTimer) {
            progressThrottleTimer = setTimeout(() => {
              progressThrottleTimer = null;
              flushProgress(true);
            }, 360 - (now - lastSentAt));
          }
          return;
        }
        pendingProgress = null;
        lastSentPct = percent;
        lastSentStatus = statusText;
        lastSentAt = now;
        sendProgressEvent(percent, statusText);
      };

      const reportProgress = (percent, statusText = '', force = false) => {
        if (!progressId || !Number.isFinite(percent)) return;
        const clamped = Math.max(0, Math.min(100, Math.round(percent)));
        const cleanStatus = String(statusText || `${clamped}%`).slice(0, 120);
        if (clamped === lastSentPct && cleanStatus === lastSentStatus) return;
        pendingProgress = { percent: clamped, statusText: cleanStatus };
        flushProgress(force);
      };

      const cleanup = () => {
        if (observer) {
          observer.disconnect();
          observer = null;
        }
        if (timer) {
          clearTimeout(timer);
          timer = null;
        }
        if (progressFallbackInterval) {
          clearInterval(progressFallbackInterval);
          progressFallbackInterval = null;
        }
        if (progressThrottleTimer) {
          clearTimeout(progressThrottleTimer);
          progressThrottleTimer = null;
        }
        document.removeEventListener('loadedmetadata', onMediaEvent, true);
        document.removeEventListener('loadeddata', onMediaEvent, true);
        document.removeEventListener('canplay', onMediaEvent, true);
      };

      const finish = (payload) => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(payload);
      };

      const checkNow = () => {
        const challenge = detectHumanChallenge();
        if (challenge?.detected) {
          finish({ ok: false, status: 'needs_human_step', humanChallenge: challenge });
          return;
        }
        const hit = findNewCandidate();
        if (hit) {
          sendProgressEvent(100, 'Video listo');
          finish({
            ok: true,
            eventDriven: true,
            mediaUrl: hit.url,
            durationSec: hit.durationSec,
            videoCount: listPageMediaCandidates().length,
          });
          return;
        }
        if (progressId) {
          const prog = detectMediaRenderProgress(excludedCards);
          if (prog && Number.isFinite(prog.percent)) {
            reportProgress(prog.percent, prog.statusText);
          }
        }
        if (autoOpenCard) {
          const card = findFinishedFlowGroupCard(excludedCards);
          if (card) {
            const key = card.label.toLowerCase();
            const lastTs = clickedCardAt.get(key) || 0;
            if (Date.now() - lastTs > 2500) {
              clickedCardAt.set(key, Date.now());
              reportProgress(99, 'Abriendo video listo…', true);
              try {
                card.el.scrollIntoView({ block: 'center', behavior: 'instant' });
                card.el.click();
              } catch {
                // ignore transient click errors
              }
            }
          }
        }
      };

      const onMediaEvent = () => checkNow();

      document.addEventListener('loadedmetadata', onMediaEvent, true);
      document.addEventListener('loadeddata', onMediaEvent, true);
      document.addEventListener('canplay', onMediaEvent, true);

      observer = new MutationObserver(() => checkNow());
      observer.observe(document.documentElement || document.body, {
        childList: true,
        subtree: true,
        characterData: true,
        attributes: true,
        attributeFilter: ['src', 'href', 'aria-label', 'aria-valuenow', 'aria-valuetext'],
      });

      // Lightweight local fallback check (zero network unless percentage changes)
      progressFallbackInterval = setInterval(() => checkNow(), 1500);

      // Check immediately in case a finished card or progress indicator is already visible
      checkNow();

      timer = setTimeout(() => {
        finish({ ok: false, status: 'timeout', error: `No apareció ningún video nuevo en ${Math.round(maxWait / 1000)}s.` });
      }, maxWait);
    });
  }

  function collectPopoverDebugSummary() {
    // Safe read-only structural summary of open popovers/menus/dialogs (redacts secrets)
    const roots = [
      ...document.querySelectorAll('[data-radix-popper-content-wrapper], [role="dialog"], [role="menu"], [data-state="open"]'),
    ].filter((el) => isElementVisible(el) && el.id !== OVERLAY_HOST_ID && !el.closest(`#${OVERLAY_HOST_ID}`));
    // Also check common ancestor of visible radiogroups (covers Flow settings popover)
    const radioGroups = [...document.querySelectorAll('[role="radiogroup"]')].filter((el) => isElementVisible(el));
    if (radioGroups.length > 0) {
      let common = radioGroups[0].parentElement;
      while (common && common !== document.body && !radioGroups.every((rg) => common.contains(rg))) {
        common = common.parentElement;
      }
      if (common && common !== document.body && !roots.includes(common)) {
        roots.push(common);
      }
    }
    const target = roots[roots.length - 1];
    if (!target) return null;
    const rawText = (target.innerText || target.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 600);
    const interesting = queryAllDeep(
      target,
      'input, [role], [aria-valuenow], [aria-valuemin], [aria-valuemax], [data-orientation], button, select, textarea, span[tabindex], div[tabindex]'
    )
      .slice(0, 80)
      .map((el) => {
        const st = window.getComputedStyle(el);
        const r = el.getBoundingClientRect();
        const tag = el.tagName.toLowerCase();
        const isSecret = isSecretLikeElement(el);
        return {
          tag,
          type: el.getAttribute('type') || undefined,
          role: el.getAttribute('role') || undefined,
          ariaLabel: el.getAttribute('aria-label') || undefined,
          ariaValueNow: el.getAttribute('aria-valuenow') || undefined,
          ariaValueMin: el.getAttribute('aria-valuemin') || undefined,
          ariaValueMax: el.getAttribute('aria-valuemax') || undefined,
          ariaValueText: el.getAttribute('aria-valuetext') || undefined,
          ariaHidden: el.getAttribute('aria-hidden') || undefined,
          dataOrientation: el.getAttribute('data-orientation') || undefined,
          dataState: el.getAttribute('data-state') || undefined,
          min: el.getAttribute('min') || undefined,
          max: el.getAttribute('max') || undefined,
          value: isSecret ? '[REDACTED]' : tag === 'input' ? String(el.value ?? '').slice(0, 40) : undefined,
          text: isSecret ? '[REDACTED]' : (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 60) || undefined,
          opacity: st?.opacity,
          w: Math.round(r.width),
          h: Math.round(r.height),
        };
      });
    return {
      containerTag: target.tagName.toLowerCase(),
      containerRole: target.getAttribute('role') || undefined,
      text: rawText,
      controlCount: interesting.length,
      controls: interesting,
    };
  }

  function buildA11ySnapshot(maxNodes = 180, { includePopoverDebug = false } = {}) {
    refMap.clear();
    const nodes = [];
    let counter = 0;

    const selector = [
      'a[href]',
      'button',
      'input',
      'textarea',
      'select',
      '[role]',
      '[aria-valuenow]',
      '[contenteditable="true"]',
      'h1, h2, h3',
      'video',
      '[data-secret]',
      'code',
    ].join(',');

    const elements = queryAllDeep(document, selector);
    for (const el of elements) {
      if (nodes.length >= maxNodes) break;
      const sliderLike = isSliderLikeElement(el);
      if (!isElementVisible(el, { allowZeroOpacity: sliderLike })) continue;
      if (!sliderLike && el.getAttribute('aria-hidden') === 'true') continue;

      const role = inferRole(el) || (el.hasAttribute('data-secret') ? 'code' : null);
      if (!role) continue;

      let name = getAccessibleName(el);
      if (!name && sliderLike) {
        const parent = getVisualParent(el);
        const parentText = (parent?.innerText || parent?.textContent || '').replace(/\s+/g, ' ').trim();
        if (parentText && parentText.length <= 80) name = parentText;
      }
      // Skip empty generic headings/containers (NEVER skip form controls or ARIA sliders/spinbuttons!)
      if (!name && !['textbox', 'combobox', 'searchbox', 'video', 'checkbox', 'radio', 'slider', 'spinbutton'].includes(role)) {
        continue;
      }

      counter += 1;
      const refId = `e${counter}`;
      refMap.set(refId, el);

      const node = {
        refId,
        role,
        name: name.slice(0, 140),
      };

      if (el.hasAttribute('placeholder')) {
        node.placeholder = el.getAttribute('placeholder');
      }
      if (el.disabled || el.getAttribute('aria-disabled') === 'true') {
        node.disabled = true;
      }
      if (role === 'checkbox' || role === 'radio') {
        node.checked = Boolean(
          el.checked ||
          el.getAttribute('aria-checked') === 'true' ||
          el.getAttribute('data-state') === 'checked' ||
          el.getAttribute('data-state') === 'on'
        );
      }
      if (role === 'slider' || role === 'spinbutton') {
        const minAttr = el.getAttribute('aria-valuemin') ?? el.getAttribute('min');
        const maxAttr = el.getAttribute('aria-valuemax') ?? el.getAttribute('max');
        const nowAttr =
          el.getAttribute('aria-valuenow') ??
          (el.tagName.toLowerCase() === 'input' || typeof el.value === 'number' || typeof el.value === 'string'
            ? el.value
            : null);
        const stepAttr = el.getAttribute('step');
        const valText = el.getAttribute('aria-valuetext');
        if (minAttr !== null && minAttr !== '') node.min = Number(minAttr);
        if (maxAttr !== null && maxAttr !== '') node.max = Number(maxAttr);
        if (nowAttr !== null && nowAttr !== '') node.value = String(nowAttr);
        if (stepAttr !== null && stepAttr !== '') node.step = Number(stepAttr);
        if (valText) node.valueText = String(valText).slice(0, 80);
      }
      if (role === 'textbox' || role === 'searchbox' || role === 'combobox') {
        if (isSecretLikeElement(el)) {
          node.value = '[REDACTED_SECRET_FIELD]';
          node.sensitive = true;
        } else {
          const val = el.isContentEditable ? el.textContent || '' : el.value || '';
          if (val) node.value = String(val).slice(0, 120);
        }
      }
      if (role === 'combobox' && el.tagName.toLowerCase() === 'select') {
        node.options = [...el.options].slice(0, 20).map((o) => ({
          value: o.value,
          label: o.textContent.trim(),
        }));
      }

      nodes.push(node);
    }

    const result = {
      url: window.location.href,
      title: document.title || '',
      nodeCount: nodes.length,
      nodes,
      humanChallenge: detectHumanChallenge(),
      media: detectMediaInfo(),
    };
    if (includePopoverDebug) {
      result.popoverDebug = collectPopoverDebugSummary();
    }
    return result;
  }

  function setInputValue(el, value) {
    el.focus();
    if (el.isContentEditable) {
      el.textContent = value;
      el.dispatchEvent(new InputEvent('input', { bubbles: true, data: value }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return;
    }
    const proto =
      el.tagName.toLowerCase() === 'textarea'
        ? window.HTMLTextAreaElement.prototype
        : window.HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
    if (setter) {
      setter.call(el, value);
    } else {
      el.value = value;
    }
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }

  async function setSliderValue(el, rawValue) {
    const targetNum = Number(String(rawValue ?? '').replace(/[^\d.-]/g, ''));
    if (!Number.isFinite(targetNum)) {
      throw new Error(`Valor numérico inválido para slider: "${rawValue}"`);
    }
    const minVal = Number(el.getAttribute('aria-valuemin') ?? el.getAttribute('min') ?? 0);
    const maxVal = Number(el.getAttribute('aria-valuemax') ?? el.getAttribute('max') ?? 100);
    const clamped = Math.max(
      Number.isFinite(minVal) ? minVal : targetNum,
      Math.min(Number.isFinite(maxVal) ? maxVal : targetNum, targetNum)
    );
    const readNow = () => {
      const raw =
        el.getAttribute('aria-valuenow') ??
        (el.tagName.toLowerCase() === 'input' || typeof el.value === 'number' || typeof el.value === 'string'
          ? el.value
          : null);
      const n = Number(raw);
      return Number.isFinite(n) ? n : null;
    };
    const prevVal = readNow();
    el.focus();

    // 1. Native <input type="range"> (direct, inside shadowRoot, or hidden range sibling inside same slider root)
    const rangeInput =
      el.tagName.toLowerCase() === 'input' && (el.getAttribute('type') || '').toLowerCase() === 'range'
        ? el
        : el.shadowRoot?.querySelector('input[type="range"]') ||
          el.closest?.('[data-orientation], [role="group"], div')?.querySelector('input[type="range"]') ||
          null;
    if (rangeInput) {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
      if (setter) setter.call(rangeInput, String(clamped));
      else rangeInput.value = String(clamped);
      rangeInput.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
      rangeInput.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
      await new Promise((r) => setTimeout(r, 40));
    } else if (el.tagName.toLowerCase().includes('slider') && 'value' in el) {
      el.value = clamped;
      el.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
      el.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
      await new Promise((r) => setTimeout(r, 40));
    }

    // 2. ARIA / Radix UI custom slider: step cleanly via ArrowRight / ArrowLeft (guaranteed React/Radix state sync!)
    let cur = readNow();
    if (cur !== null && Math.abs(cur - clamped) >= 0.5) {
      const maxSteps = Math.min(80, Math.ceil(Math.abs(maxVal - minVal)) + 4);
      for (let i = 0; i < maxSteps; i += 1) {
        cur = readNow();
        if (cur === null || Math.abs(cur - clamped) < 0.5) break;
        const key = cur < clamped ? 'ArrowRight' : 'ArrowLeft';
        const code = key;
        const keyCode = key === 'ArrowRight' ? 39 : 37;
        el.dispatchEvent(new KeyboardEvent('keydown', { key, code, keyCode, which: keyCode, bubbles: true, cancelable: true, composed: true }));
        el.dispatchEvent(new KeyboardEvent('keyup', { key, code, keyCode, which: keyCode, bubbles: true, cancelable: true, composed: true }));
        await new Promise((r) => setTimeout(r, 20));
      }
    }

    // 3. Fallback: pointer click at exact horizontal ratio on slider track if keyboard didn't move it
    cur = readNow();
    if (cur !== null && Math.abs(cur - clamped) >= 0.5 && Number.isFinite(minVal) && Number.isFinite(maxVal) && maxVal > minVal) {
      const track = el.closest?.('[data-orientation="horizontal"]') || getVisualParent(el) || el;
      const rect = track.getBoundingClientRect();
      if (rect.width > 10) {
        const ratio = Math.max(0, Math.min(1, (clamped - minVal) / (maxVal - minVal)));
        const clientX = rect.left + rect.width * ratio;
        const clientY = rect.top + rect.height / 2;
        for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) {
          const Evt = type.startsWith('pointer') ? PointerEvent : MouseEvent;
          track.dispatchEvent(new Evt(type, { bubbles: true, cancelable: true, composed: true, clientX, clientY, button: 0, buttons: 1 }));
        }
        await new Promise((r) => setTimeout(r, 50));
      }
    }

    return { previousValue: prevVal, value: readNow() ?? clamped, target: clamped };
  }

  async function runStructuredAction({ action, refId, value, timeoutMs = 15000 }) {
    if (action === 'scroll') {
      const dir = String(value || 'down').toLowerCase();
      if (dir === 'top') window.scrollTo({ top: 0, behavior: 'smooth' });
      else if (dir === 'bottom') window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' });
      else if (dir === 'up') window.scrollBy({ top: -500, behavior: 'smooth' });
      else window.scrollBy({ top: 500, behavior: 'smooth' });
      return { ok: true, status: 'scrolled', direction: dir };
    }

    if (action === 'wait_for') {
      const query = String(value || '').trim();
      const deadline = Date.now() + Number(timeoutMs || 15000);
      while (Date.now() <= deadline) {
        if (!query) return { ok: true, status: 'ready' };
        let matched = false;
        try {
          const bySel = document.querySelector(query);
          if (bySel && isElementVisible(bySel)) matched = true;
        } catch {
          // Treat as plain text search
        }
        if (!matched && (document.body?.innerText || '').toLowerCase().includes(query.toLowerCase())) {
          matched = true;
        }
        if (matched) return { ok: true, status: 'found', query };
        await new Promise((r) => setTimeout(r, 200));
      }
      return { ok: false, status: 'timeout', query };
    }

    if (action === 'press_key') {
      const target = (refId && refMap.get(refId)) || document.activeElement || document.body;
      const key = String(value || 'Enter');
      target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
      target.dispatchEvent(new KeyboardEvent('keyup', { key, bubbles: true }));
      return { ok: true, status: 'key_pressed', key };
    }

    const el = refMap.get(refId);
    if (!el || !el.isConnected) {
      throw new Error(`Elemento "${refId}" no encontrado o expiró. Toma un nuevo browser_snapshot_a11y.`);
    }

    const label = getAccessibleName(el);
    if (BLOCKED_TEXT_RE.test(label)) {
      throw new Error(`Acción bloqueada permanentemente sobre "${label}".`);
    }

    el.scrollIntoView({ block: 'center', behavior: 'instant' });

    if (action === 'click') {
      el.click();
      return { ok: true, status: 'clicked', refId, label };
    }

    if (action === 'set_slider' || (action === 'fill' && inferRole(el) === 'slider')) {
      const sliderRes = await setSliderValue(el, value);
      return { ok: true, status: 'slider_set', refId, label, ...sliderRes };
    }

    if (action === 'fill') {
      setInputValue(el, String(value ?? ''));
      return { ok: true, status: 'filled', refId, label };
    }

    if (action === 'select') {
      if (el.tagName.toLowerCase() === 'select') {
        const want = String(value ?? '');
        const opt = [...el.options].find(
          (o) => o.value === want || o.textContent.trim().toLowerCase() === want.toLowerCase()
        );
        if (!opt) {
          throw new Error(`Opción "${want}" no encontrada en select ${refId}.`);
        }
        el.value = opt.value;
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
        return { ok: true, status: 'selected', refId, value: opt.value };
      }
      el.click();
      return { ok: true, status: 'clicked_combobox', refId };
    }

    throw new Error(`Acción no soportada: ${action}`);
  }

  function resolveSecretElement(refId, cssSelector) {
    if (refId && refMap.has(refId)) {
      const el = refMap.get(refId);
      if (el && el.isConnected) return el;
    }
    if (cssSelector) {
      try {
        const el = document.querySelector(cssSelector);
        if (el) return el;
      } catch {
        // invalid selector
      }
    }
    return null;
  }

  function readElementRawText(el) {
    if (!el) return '';
    if ('value' in el && typeof el.value === 'string' && el.value.trim()) {
      return el.value.trim();
    }
    return (el.textContent || '').trim();
  }

  // --- Floating Shadow-DOM Active Agent Indicator + 1-Click Approval / Human Step Card ---

  function ensureOverlay() {
    if (overlayRoot) return overlayRoot;
    const host = document.createElement('div');
    host.id = OVERLAY_HOST_ID;
    host.style.cssText = 'position:fixed;bottom:12px;left:8px;right:8px;pointer-events:none;z-index:2147483647;font-family:Inter,system-ui,-apple-system,sans-serif;';
    const shadow = host.attachShadow({ mode: 'open' });
    shadow.innerHTML = `
      <style>
        .abb-wrap { display: flex; flex-direction: column; gap: 10px; align-items: flex-end; max-width: 100%; }
        .abb-pill {
          pointer-events: auto;
          display: inline-flex; align-items: center; gap: 8px;
          max-width: 100%; box-sizing: border-box;
          background: rgba(11, 17, 32, 0.94); color: #F8FAFC;
          border: 1px solid rgba(56, 189, 248, 0.45);
          border-radius: 999px; padding: 7px 12px;
          box-shadow: 0 10px 30px rgba(0,0,0,0.45);
          font-size: 12px; line-height: 1.2;
        }
        .abb-pill.paused { border-color: rgba(148, 163, 184, 0.5); }
        .abb-dot {
          width: 8px; height: 8px; flex-shrink: 0; border-radius: 50%; background: #22C55E;
          box-shadow: 0 0 8px #22C55E;
        }
        .abb-pill.paused .abb-dot { background: #94A3B8; box-shadow: none; }
        .abb-title { font-weight: 600; letter-spacing: 0.01em; white-space: nowrap; flex-shrink: 0; }
        .abb-ver {
          font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
          font-size: 10px; font-weight: 700; color: #38BDF8; flex-shrink: 0;
          background: rgba(56, 189, 248, 0.14); border: 1px solid rgba(56, 189, 248, 0.35);
          border-radius: 999px; padding: 2px 6px;
        }
        .abb-sub { color: #94A3B8; flex: 1 1 auto; min-width: 0; max-width: 180px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .abb-btn {
          border: 1px solid rgba(148,163,184,0.3); background: #1E293B; color: #F8FAFC; flex-shrink: 0;
          border-radius: 999px; padding: 4px 10px; font-size: 11px; font-weight: 600; cursor: pointer;
        }
        .abb-btn:hover { background: #334155; }
        .abb-btn.stop { border-color: rgba(239,68,68,0.5); color: #FCA5A5; }
        .abb-btn.approve { background: #16A34A; border-color: #22C55E; color: #FFFFFF; }
        .abb-btn.approve:hover { background: #15803D; }
        .abb-card {
          pointer-events: auto;
          width: min(320px, 100%); box-sizing: border-box;
          background: rgba(11, 17, 32, 0.97); color: #F8FAFC;
          border: 1px solid rgba(245, 158, 11, 0.6); border-radius: 14px; padding: 14px;
          box-shadow: 0 14px 36px rgba(0,0,0,0.55); font-size: 12px;
        }
        @media (max-width: 520px) {
          .abb-title, .abb-ver { display: none; }
          .abb-pill { width: 100%; justify-content: space-between; gap: 6px; padding: 7px 10px; }
          .abb-sub { max-width: none; }
        }
        .abb-card-h { font-weight: 700; font-size: 13px; margin-bottom: 6px; color: #FDE68A; }
        .abb-card-p { color: #CBD5E1; margin: 0 0 10px 0; line-height: 1.4; }
        .abb-card-actions { display: flex; gap: 8px; justify-content: flex-end; }
        .hidden { display: none !important; }
      </style>
      <div class="abb-wrap hidden" id="abb-wrap">
        <div class="abb-card hidden" id="abb-approval-card">
          <div class="abb-card-h" id="abb-approval-title"></div>
          <p class="abb-card-p" id="abb-approval-summary"></p>
          <div class="abb-card-actions">
            <button class="abb-btn stop" id="abb-deny-btn">Rechazar</button>
            <button class="abb-btn approve" id="abb-approve-btn">Aprobar 1-clic</button>
          </div>
        </div>
        <div class="abb-card hidden" id="abb-human-card">
          <div class="abb-card-h" id="abb-human-title">Paso humano requerido</div>
          <p class="abb-card-p" id="abb-human-instructions"></p>
          <div class="abb-card-actions">
            <button class="abb-btn stop" id="abb-human-cancel">Cancelar</button>
            <button class="abb-btn approve" id="abb-human-resume">Reanudar agente</button>
          </div>
        </div>
        <div class="abb-pill" id="abb-pill">
          <span class="abb-dot"></span>
          <span class="abb-title" id="abb-pill-title">Agente activo</span>
          <span class="abb-ver" id="abb-pill-ver">v${EXT_VERSION}</span>
          <span class="abb-sub" id="abb-pill-sub"></span>
          <button class="abb-btn" id="abb-pause-btn">Pausar</button>
          <button class="abb-btn stop" id="abb-stop-btn">Detener</button>
        </div>
      </div>
    `;

    shadow.getElementById('abb-pause-btn').addEventListener('click', () => {
      chrome.runtime.sendMessage({ type: 'abb_tab_pause' }).catch(() => {});
    });
    shadow.getElementById('abb-stop-btn').addEventListener('click', () => {
      chrome.runtime.sendMessage({ type: 'abb_tab_stop' }).catch(() => {});
    });
    shadow.getElementById('abb-approve-btn').addEventListener('click', () => {
      if (overlayState.approval?.id) {
        chrome.runtime
          .sendMessage({
            type: 'abb_resolve_approval',
            approvalId: overlayState.approval.id,
            approved: true,
          })
          .catch(() => {});
      }
    });
    shadow.getElementById('abb-deny-btn').addEventListener('click', () => {
      if (overlayState.approval?.id) {
        chrome.runtime
          .sendMessage({
            type: 'abb_resolve_approval',
            approvalId: overlayState.approval.id,
            approved: false,
          })
          .catch(() => {});
      }
    });
    shadow.getElementById('abb-human-resume').addEventListener('click', () => {
      if (overlayState.humanStep?.id) {
        chrome.runtime
          .sendMessage({
            type: 'abb_resolve_human_step',
            stepId: overlayState.humanStep.id,
            resumed: true,
          })
          .catch(() => {});
      }
    });
    shadow.getElementById('abb-human-cancel').addEventListener('click', () => {
      if (overlayState.humanStep?.id) {
        chrome.runtime
          .sendMessage({
            type: 'abb_resolve_human_step',
            stepId: overlayState.humanStep.id,
            resumed: false,
          })
          .catch(() => {});
      }
    });

    (document.documentElement || document.body).appendChild(host);
    overlayRoot = shadow;
    return shadow;
  }

  function renderOverlay(nextState) {
    overlayState = { ...overlayState, ...nextState };
    const root = ensureOverlay();
    const wrap = root.getElementById('abb-wrap');
    const pill = root.getElementById('abb-pill');
    const pillTitle = root.getElementById('abb-pill-title');
    const pillSub = root.getElementById('abb-pill-sub');
    const pauseBtn = root.getElementById('abb-pause-btn');
    const approvalCard = root.getElementById('abb-approval-card');
    const humanCard = root.getElementById('abb-human-card');

    if (!overlayState.visible) {
      wrap.classList.add('hidden');
      return;
    }
    wrap.classList.remove('hidden');

    pill.classList.toggle('paused', Boolean(overlayState.paused));
    pillTitle.textContent = overlayState.paused ? 'Agente pausado' : 'Agente activo';
    pillSub.textContent = overlayState.actionLabel || '';
    pauseBtn.textContent = overlayState.paused ? 'Reanudar' : 'Pausar';

    if (overlayState.approval) {
      approvalCard.classList.remove('hidden');
      root.getElementById('abb-approval-title').textContent = overlayState.approval.title || 'Confirmación 1-clic';
      root.getElementById('abb-approval-summary').textContent = overlayState.approval.summary || '';
    } else {
      approvalCard.classList.add('hidden');
    }

    if (overlayState.humanStep) {
      humanCard.classList.remove('hidden');
      root.getElementById('abb-human-title').textContent = `Paso humano (${overlayState.humanStep.reason})`;
      root.getElementById('abb-human-instructions').textContent = overlayState.humanStep.instructions || '';
    } else {
      humanCard.classList.add('hidden');
    }
  }

  function bytesToBase64(bytes) {
    const chunkSize = 0x8000;
    let binary = '';
    for (let i = 0; i < bytes.length; i += chunkSize) {
      binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
    }
    return btoa(binary);
  }

  async function captureTabMedia({ mediaSelector = '', targetMediaUrl = '', excludeUrls = [], maxBytes = 64 * 1024 * 1024 } = {}) {
    let mediaUrl = String(targetMediaUrl || '').trim();
    let durationSec = null;
    const excluded = new Set((excludeUrls || []).map((u) => String(u || '').trim()).filter(Boolean));

    if (!mediaUrl && mediaSelector) {
      const el = document.querySelector(mediaSelector);
      if (el) {
        mediaUrl = el.currentSrc || el.src || el.href || el.querySelector?.('source')?.src || '';
        if (el.tagName?.toLowerCase() === 'video' && Number.isFinite(el.duration) && el.duration > 0) {
          durationSec = Math.round(el.duration * 10) / 10;
        }
      }
    }

    if (!mediaUrl) {
      const candidates = listPageMediaCandidates();
      const fresh = candidates.find((c) => c.url && !excluded.has(c.url)) || candidates[0] || null;
      if (fresh) {
        mediaUrl = fresh.url;
        durationSec = fresh.durationSec;
      }
    }

    if (!mediaUrl) {
      return { ok: false, error: 'No se encontró ningún video (<video> o enlace de descarga) listo en esta pestaña.' };
    }

    // For blob: URLs (which only the page origin can read), or same-origin URLs, try reading bytes here
    if (mediaUrl.startsWith('blob:') || mediaUrl.startsWith('data:')) {
      const resp = await fetch(mediaUrl);
      if (!resp.ok) {
        return { ok: false, error: `No se pudo leer el video blob (HTTP ${resp.status}).` };
      }
      const buf = await resp.arrayBuffer();
      if (buf.byteLength === 0) {
        return { ok: false, error: 'El video capturado está vacío (0 bytes).' };
      }
      if (buf.byteLength > maxBytes) {
        return { ok: false, error: `El video (${Math.round(buf.byteLength / 1048576)} MB) excede el límite permitido.` };
      }
      return {
        ok: true,
        mode: 'inline_base64',
        base64: bytesToBase64(new Uint8Array(buf)),
        bytes: buf.byteLength,
        contentType: resp.headers.get('content-type') || 'video/mp4',
        durationSec,
        mediaUrl,
      };
    }

    // For http/https media URLs, let the MV3 service worker fetch with host_permissions (avoids CORS limits)
    return {
      ok: true,
      mode: 'url_for_background',
      mediaUrl,
      durationSec,
    };
  }

  const PAIRING_MODAL_HOST_ID = 'agentmine-browser-bridge-pairing-modal-host';
  let pairingModalOpen = false;

  function showPairingConsentModal({ appName, requesterOrigin, allowDomains, openUrl }) {
    return new Promise((resolve) => {
      if (pairingModalOpen) {
        resolve({ approved: false, reason: 'Ya hay una solicitud de permiso abierta.' });
        return;
      }
      pairingModalOpen = true;

      const existing = document.getElementById(PAIRING_MODAL_HOST_ID);
      if (existing) existing.remove();

      const host = document.createElement('div');
      host.id = PAIRING_MODAL_HOST_ID;
      host.style.all = 'initial';
      host.style.position = 'fixed';
      host.style.inset = '0';
      host.style.zIndex = '2147483647';

      const shadow = host.attachShadow({ mode: 'open' });
      const style = document.createElement('style');
      style.textContent = `
        * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
        .backdrop {
          position: fixed; inset: 0; background: rgba(2, 6, 23, 0.72);
          backdrop-filter: blur(6px); display: flex; align-items: center; justify-content: center; padding: 16px;
        }
        .modal {
          width: 100%; max-width: 420px; background: #0f172a; color: #f8fafc;
          border: 1px solid rgba(56, 189, 248, 0.45); border-radius: 16px; padding: 20px;
          box-shadow: 0 24px 60px rgba(0, 0, 0, 0.6);
        }
        .badge {
          display: inline-flex; align-items: center; gap: 6px; font-size: 11px; font-weight: 700;
          padding: 4px 10px; border-radius: 999px; background: rgba(34, 197, 94, 0.16); color: #86efac;
          border: 1px solid rgba(34, 197, 94, 0.35); margin-bottom: 10px;
        }
        h2 { margin: 0 0 8px; font-size: 17px; line-height: 1.3; color: #ffffff; }
        p { margin: 0 0 12px; font-size: 13px; color: #cbd5e1; line-height: 1.45; }
        .box {
          background: rgba(15, 23, 42, 0.8); border: 1px solid rgba(148, 163, 184, 0.22);
          border-radius: 12px; padding: 11px 12px; margin-bottom: 14px; font-size: 12.5px;
        }
        .row { display: flex; justify-content: space-between; gap: 8px; margin-bottom: 6px; }
        .row:last-child { margin-bottom: 0; }
        .lbl { color: #94a3b8; }
        .val { color: #38bdf8; font-weight: 700; word-break: break-all; text-align: right; }
        .safe { font-size: 11.5px; color: #94a3b8; margin-bottom: 16px; line-height: 1.4; }
        .actions { display: flex; gap: 8px; }
        button {
          flex: 1; border: none; border-radius: 10px; padding: 11px 14px; font-size: 13px;
          font-weight: 700; cursor: pointer;
        }
        .approve { background: linear-gradient(135deg, #22c55e, #10b981); color: #052e16; }
        .deny { background: #1e293b; color: #e2e8f0; border: 1px solid rgba(148, 163, 184, 0.28); flex: 0.65; }
      `;

      const backdrop = document.createElement('div');
      backdrop.className = 'backdrop';
      const modal = document.createElement('div');
      modal.className = 'modal';

      const badge = document.createElement('div');
      badge.className = 'badge';
      badge.textContent = `🛡️ Browser Bridge v${EXT_VERSION} · Permiso en 1 clic`;

      const h2 = document.createElement('h2');
      h2.textContent = `¿Permitir que ${appName} maneje Google Flow?`;

      const desc = document.createElement('p');
      desc.textContent = `${requesterOrigin} solicita conectar este navegador para generar videos automáticamente en la pestaña autorizada y recibir el MP4 resultante.`;

      const box = document.createElement('div');
      box.className = 'box';

      const r1 = document.createElement('div');
      r1.className = 'row';
      const l1 = document.createElement('span');
      l1.className = 'lbl';
      l1.textContent = 'Dominio autorizado';
      const v1 = document.createElement('span');
      v1.className = 'val';
      v1.textContent = allowDomains.join(', ');
      r1.append(l1, v1);

      const r2 = document.createElement('div');
      r2.className = 'row';
      const l2 = document.createElement('span');
      l2.className = 'lbl';
      l2.textContent = 'App solicitante';
      const v2 = document.createElement('span');
      v2.className = 'val';
      v2.textContent = requesterOrigin;
      r2.append(l2, v2);

      box.append(r1, r2);

      const safe = document.createElement('div');
      safe.className = 'safe';
      safe.textContent = '🔒 Solo se autoriza ese dominio. Nunca accede a otras pestañas, contraseñas, pagos ni banca. Puedes pausar o desconectar en 1 clic desde la extensión.';

      const actions = document.createElement('div');
      actions.className = 'actions';

      const denyBtn = document.createElement('button');
      denyBtn.type = 'button';
      denyBtn.className = 'deny';
      denyBtn.textContent = 'Cancelar';

      const okBtn = document.createElement('button');
      okBtn.type = 'button';
      okBtn.className = 'approve';
      okBtn.textContent = openUrl ? '✅ Doy permiso y abrir pestaña' : '✅ Doy permiso';

      const cleanup = (result) => {
        pairingModalOpen = false;
        host.remove();
        resolve(result);
      };

      denyBtn.addEventListener('click', () => cleanup({ approved: false, cancelled: true }));
      okBtn.addEventListener('click', () => cleanup({ approved: true }));
      backdrop.addEventListener('click', (ev) => {
        if (ev.target === backdrop) cleanup({ approved: false, cancelled: true });
      });

      actions.append(denyBtn, okBtn);
      modal.append(badge, h2, desc, box, safe, actions);
      backdrop.appendChild(modal);
      shadow.append(style, backdrop);
      (document.documentElement || document.body).appendChild(host);
    });
  }

  window.addEventListener('message', async (ev) => {
    if (ev.source !== window || !ev.data || typeof ev.data !== 'object') return;
    const msg = ev.data;

    if (msg.type === 'ABB_EXT_PING') {
      window.postMessage(
        {
          type: 'ABB_EXT_PONG',
          requestId: msg.requestId || '',
          installed: true,
          version: EXT_VERSION,
        },
        window.location.origin
      );
      return;
    }

    if (msg.type === 'ABB_PAIR_REQUEST') {
      const requestId = String(msg.requestId || '');
      const browserToken = String(msg.browserToken || '').trim();
      const relayOrigin = String(msg.relayOrigin || 'https://bridge.agentmine.org').trim();
      const appName = String(msg.appName || window.location.hostname || 'App externa').slice(0, 60);
      const allowDomains = Array.isArray(msg.allowDomains)
        ? msg.allowDomains.map((d) => String(d || '').trim().toLowerCase()).filter(Boolean)
        : [];
      const openUrl = String(msg.openUrl || '').trim();
      const browserName = String(msg.browserName || '').trim();
      const isGrantMode = msg.mode === 'grant_app' || !browserToken;

      if (allowDomains.length === 0 || (!isGrantMode && !browserToken.startsWith('abb_ext_'))) {
        window.postMessage(
          { type: 'ABB_PAIR_RESULT', requestId, ok: false, error: 'Solicitud de vinculación inválida.' },
          window.location.origin
        );
        return;
      }

      const decision = await showPairingConsentModal({
        appName,
        requesterOrigin: window.location.origin,
        allowDomains,
        openUrl,
      });

      if (!decision.approved) {
        window.postMessage(
          {
            type: 'ABB_PAIR_RESULT',
            requestId,
            ok: false,
            cancelled: Boolean(decision.cancelled),
            error: decision.reason || 'Permiso cancelado por el usuario.',
          },
          window.location.origin
        );
        return;
      }

      try {
        const res = isGrantMode
          ? await chrome.runtime.sendMessage({
              type: 'abb_grant_app_access',
              appName,
              role: msg.role || 'operator',
              relayOrigin,
              allowDomains,
              openUrl,
              openActive: Boolean(msg.openActive),
              browserName,
              requesterOrigin: window.location.origin,
            })
          : await chrome.runtime.sendMessage({
              type: 'abb_approve_app_pairing',
              browserToken,
              relayOrigin,
              allowDomains,
              openUrl,
              openActive: Boolean(msg.openActive),
              browserName,
              requesterOrigin: window.location.origin,
            });
        window.postMessage(
          {
            type: 'ABB_PAIR_RESULT',
            requestId,
            ok: Boolean(res?.ok),
            error: res?.error || null,
            agentToken: res?.agentToken || null,
            agentId: res?.agentId || null,
            workspaceId: res?.workspaceId || null,
            relayOrigin: res?.relayOrigin || relayOrigin,
            browserId: res?.browserId || null,
            browserName: res?.browserName || browserName,
            allowedDomains: res?.allowedDomains || allowDomains,
            openedTabId: res?.openedTabId ?? null,
          },
          window.location.origin
        );
      } catch (err) {
        window.postMessage(
          {
            type: 'ABB_PAIR_RESULT',
            requestId,
            ok: false,
            error: err?.message || 'Error activando la vinculación en la extensión.',
          },
          window.location.origin
        );
      }
    }
  });

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    (async () => {
      switch (msg?.type) {
        case 'abb_get_version': {
          sendResponse({ version: EXT_VERSION });
          return;
        }
        case 'abb_snapshot_a11y': {
          const snap = buildA11ySnapshot(msg.maxNodes || 180, {
            includePopoverDebug: Boolean(msg.includePopoverDebug),
          });
          sendResponse(snap);
          return;
        }
        case 'abb_inspect_ref': {
          const el = refMap.get(msg.refId);
          sendResponse({
            found: Boolean(el && el.isConnected),
            role: el ? inferRole(el) : null,
            label: el ? getAccessibleName(el) : '',
          });
          return;
        }
        case 'abb_act': {
          const res = await runStructuredAction(msg);
          sendResponse(res);
          return;
        }
        case 'abb_extract_secret_preview': {
          const el = resolveSecretElement(msg.refId, msg.cssSelector);
          const val = readElementRawText(el);
          sendResponse({
            found: Boolean(el && val),
            masked: maskSecret(val),
            length: val.length,
          });
          return;
        }
        case 'abb_extract_secret_value': {
          const el = resolveSecretElement(msg.refId, msg.cssSelector);
          const val = readElementRawText(el);
          sendResponse({
            found: Boolean(el && val),
            rawValue: val,
          });
          return;
        }
        case 'abb_wait_for_media': {
          const waited = await waitForNewMedia({
            excludeUrls: Array.isArray(msg.excludeUrls) ? msg.excludeUrls : [],
            excludeCardLabels: Array.isArray(msg.excludeCardLabels) ? msg.excludeCardLabels : [],
            autoOpenCard: msg.autoOpenCard !== false,
            timeoutMs: Number(msg.timeoutMs || 180_000),
            progressId: String(msg.progressId || '').trim(),
          });
          sendResponse(waited);
          return;
        }
        case 'abb_capture_tab_media': {
          const cap = await captureTabMedia({
            mediaSelector: msg.mediaSelector || '',
            targetMediaUrl: msg.targetMediaUrl || '',
            excludeUrls: Array.isArray(msg.excludeUrls) ? msg.excludeUrls : [],
            maxBytes: Number(msg.maxBytes || 64 * 1024 * 1024),
          });
          sendResponse(cap);
          return;
        }
        case 'abb_overlay_update': {
          renderOverlay(msg.payload || {});
          sendResponse({ ok: true });
          return;
        }
        default:
          sendResponse({ ok: false, error: 'Unknown content message' });
      }
    })().catch((err) => {
      sendResponse({ ok: false, error: err?.message || String(err) });
    });
    return true;
  });
})();
