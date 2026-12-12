# Chrome Web Store Submission Kit — AgentMine Browser Bridge (v2.5.0)

Use the exact copy, URLs, and asset paths below to submit **AgentMine Browser Bridge** in the [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole).

---

## 1. Package Upload

- **ZIP file to upload:** `site/public/downloads/agentmine-browser-bridge.zip`
- **Version:** `2.5.0`
- **Manifest version:** MV3 (`extension/manifest.json`)
- **Zero dead files / zero external remote code:** Verified (only local bundled MV3 JS/CSS/HTML).

---

## 2. Store Listing

- **Title:** `AgentMine Browser Bridge`
- **Summary (≤ 132 chars, matches `manifest.json`):**
  `Default-deny AI browser bridge with 1-click site rules, Cloud Relay MCP/API, local Native Host, and zero-exposure Secret Vault.`
- **Category:** `Developer Tools` (or `Workflow & Planning`)
- **Language:** `English (United States)`
- **Official URL / Homepage URL:** `https://bridge.agentmine.org`
- **Support URL:** `https://github.com/agentmineorg/agentmine-browser-bridge/issues`
- **Privacy Policy URL:** `https://bridge.agentmine.org/privacy`
- **Contact Email:** `agentmine8@gmail.com`

### Detailed Description

```text
AgentMine Browser Bridge lets you connect your existing authenticated browser tabs to local or remote Model Context Protocol (MCP) AI agents — with strict default-deny security, 1-click site rules, and permanent blocks on sensitive financial pages.

KEY FEATURES
• Default-Deny Per-Domain Allowlist: Inactive on every website by default. No agent can view or interact with any tab until you explicitly add its domain in the Bridge Dashboard or approve a 1-click consent prompt.
• 3-Level Risk Policy per Domain:
  - Auto: Structured ARIA snapshots and actions on domains you trust.
  - Ask First: Requires 1-click in-page confirmation before sensitive actions (creating API keys, publishing posts, OAuth approvals).
  - Blocked: Payments/checkout (Stripe, PayPal, Google Payments), banking, crypto exchanges, wire transfers, and account-deletion flows are permanently hard-blocked.
• Two Flexible Operating Modes:
  - Local Mode (100% Offline): Communicates solely with your local Native Messaging Host over a user-private Unix socket (0600) with zero cloud traffic.
  - Optional Cloud Workspace (bridge.agentmine.org): Sign in to sync site rules, paired browsers, scoped RBAC agent keys, and remote MCP/API access across devices.
• Unified Popup & Full-Tab Dashboard: Manage Sites, Access keys, Browsers, and Activity logs in one responsive interface with Dark/Light themes.
• Zero-Exposure Secret Handling: Password inputs are automatically redacted ([REDACTED_SECRET_FIELD]) in ARIA snapshots. Local API key capture writes directly to your local Secret Vault (0600) after 1-click confirmation without ever exposing raw values to an AI model.
• Honest Human Handoff: Never bypasses CAPTCHAs, 2FA, logins, or payment gates — pauses cleanly and notifies you whenever human action is needed.
• 100% Open Source (MIT): Full source code is auditable at https://github.com/agentmineorg/agentmine-browser-bridge.
```

---

## 3. Graphic Assets (`assets/cws/`)

- **Store icon (`128×128` PNG):** `assets/cws/store-icon-128.png`
- **Small promo tile (`440×280` JPEG):** `assets/cws/promo-tile-440x280.jpg`
- **Screenshots (`1280×800` JPEG):**
  1. `assets/cws/cws-screenshot-1-dashboard-v250.jpg` — Unified Bridge Dashboard v2.5.0 (Sites, Access, Browsers, Activity + Dark/Light controls)
  2. `assets/cws/cws-screenshot-2-bridge-site-v250.jpg` — Official `bridge.agentmine.org` English portal & security guarantees
  3. `assets/cws/cws-screenshot-3-privacy-v250.jpg` — Transparent Privacy Policy & default-deny architecture

---

## 4. Privacy Practices — Single Purpose & Permission Justifications

### Single Purpose Description

```text
AgentMine Browser Bridge provides a default-deny bridge between user-approved browser tabs and user-authorized local or cloud MCP AI agents, allowing structured accessibility-tree inspection and user-permitted actions strictly on domains explicitly enabled by the user.
```

### Permission Justifications (paste each into its corresponding CWS field)

- **`activeTab`:**
  `Allows the user to inspect and toggle the current active tab's domain directly inside the extension popup without reading non-allowlisted tabs in the background.`

- **`tabs`:**
  `Used to list open tabs that match domains explicitly enabled in the user's allowlist, focus tabs when a human step (login, 2FA, or CAPTCHA) is needed, and open or switch to the full-tab Bridge Dashboard.`

- **`scripting`:**
  `Injects the on-demand content script strictly into tabs whose domains have been explicitly enabled by the user in the allowlist, to extract semantic ARIA snapshots (with passwords redacted) and execute user-requested actions.`

- **`storage`:**
  `Persists the user's domain allowlist, per-domain risk levels (Auto / Ask First / Blocked), UI preferences (theme/skin), and optional Cloud Workspace connection state locally in chrome.storage.local.`

- **`nativeMessaging`:**
  `Connects optionally in Local Mode to the user's locally installed Native Messaging Host (com.agentmine.browser_bridge) for 100% offline MCP execution and local zero-exposure Secret Vault storage.`

- **`downloads`:**
  `Handles explicit user- or recipe-requested media downloads from allowlisted tabs so files can be saved inside user-configured bounded local folders.`

- **`notifications`:**
  `Notifies the user whenever an action requires 1-click confirmation or when automation pauses for a human step (such as login, 2FA, or CAPTCHA).`

- **`alarms`:**
  `Maintains reliable MV3 service-worker WebSocket keepalive heartbeats strictly while an optional Cloud Workspace is actively connected (cleared immediately when disconnected or in Local Mode).`

- **Host permissions (`http://*/*`, `https://*/*`):**
  `Required because users choose which arbitrary web applications (e.g., creator studios, internal dashboards, developer consoles, or localhost apps) to add to their personal default-deny allowlist. The extension never injects content scripts on non-allowlisted sites, and payment, checkout, banking, and account-deletion domains/paths are permanently hard-blocked.`

- **Are you using remote code?**
  **No.** All executable JavaScript and CSS are bundled statically inside the extension package (`extension/`). No remote scripts, `eval()`, or externally fetched code are executed.

---

## 5. Data Usage Disclosures (Privacy Practices Tab)

- **Does the extension collect or use user data?**
  Select **Website content** (only on user-allowlisted domains when the user invokes an MCP action/snapshot) and **Authentication information** (only if the user opts into signing in to an optional AgentMine Cloud Workspace via `auth.agentmine.org`).
  - Do **NOT** check Financial/Payment information (payments & banking are permanently hard-blocked).
  - Do **NOT** check Web History, Health, Location, Personal Communications, or User Activity tracking.
- **Certifications (check all 3 Limited Use certifications):**
  - `[x]` I do not sell or transfer user data to third parties, outside of the approved use cases.
  - `[x]` I do not use or transfer user data for purposes that are unrelated to the item's single purpose.
  - `[x]` I do not use or transfer user data to determine creditworthiness or for lending purposes.

---

## 6. Testing Instructions for CWS Reviewer (Optional Notes)

```text
1. Install the extension and click the toolbar icon to open the Bridge Dashboard.
2. You can test completely offline without an account by expanding "Advanced: Join Workspace or Local Mode" -> "Use Local Mode".
3. In the "Sites" tab, add any benign site (for example, example.com) with mode "Ask First" or "Auto". Confirm that non-allowlisted sites remain blocked by default.
4. Attempt to add a payment domain (for example, payments.google.com or checkout.stripe.com) and confirm that the extension permanently rejects it with a payment/banking safety policy error.
5. No test account is required to verify the default-deny allowlist, Local Mode, or hard-blocked payment protections.
```
