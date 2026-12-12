# AgentMine Browser Bridge (`agentmine-browser-bridge` v2.5)

**Official Site & Downloads:** https://bridge.agentmine.org · **Web Dashboard:** https://bridge.agentmine.org/console · **Remote MCP:** `https://bridge.agentmine.org/mcp` · **Privacy Policy:** https://bridge.agentmine.org/privacy · **Architecture:** [ARCHITECTURE.md](ARCHITECTURE.md)

**Default-deny Chrome/Brave/Android MV3 extension + unified Bridge Dashboard (`bridge.agentmine.org/console`) + optional Cloudflare Durable Objects Cloud Relay (`bridge.agentmine.org/mcp`) + optional Local Native Messaging Host + RBAC + Tab Locks + zero-exposure Secret Vault.**

Turn authenticated web applications you already use into structured, permission-gated **MCP / API tools** — without exporting session cookies, sharing passwords, or exposing secrets to any AI model.

---

## Architecture

```mermaid
flowchart LR
    A["AI Agents (Antigravity, Claude, Codex, AgentMine Apps)"] -->|"Local MCP stdio OR Remote HTTP MCP (/mcp)"| B["Bridge MCP / Cloud Relay (bridge.agentmine.org)"]
    B <-->|"Unix Socket 0600 (Local) OR Encrypted WSS (Cloud)"| C["MV3 Extension (Service Worker + On-Demand Content Script)"]
    C <-->|"ARIA Snapshots / Structured Actions / Bounded Downloads"| D["Authenticated Tabs (Explicit Per-Domain Allowlist Only)"]
    B -->|"Atomic 0600 Write (Zero-Exposure)"| E["Local Secret Vault (vault.json)"]
```

### Security Model & Hard Guarantees

1. **Default-Deny Per-Domain Allowlist:** The extension is inactive on every website by default. No agent can read or interact with any tab until you explicitly enable its domain in the Bridge Dashboard or approve a 1-click consent prompt.
2. **3-Level Risk Policy per Domain:**
   - **Auto (green):** Structured ARIA snapshots and automation on explicitly trusted domains.
   - **Ask First (yellow):** Requires 1-click human confirmation before executing sensitive actions (creating API keys, publishing/posting, OAuth authorization).
   - **Blocked (red):** Payment/checkout pages (Stripe, PayPal, Google Pay/Payments), banking, crypto exchanges, wire transfers, and account-deletion flows are **permanently hard-blocked** in both the extension and the relay/bridge.
3. **Prompt-Injection Defense:** Every ARIA snapshot is tagged `trust: "untrusted_web_content"`, password and secret fields are redacted (`[REDACTED_SECRET_FIELD]`), and web pages can never trigger secret capture or navigate outside your allowlist.
4. **Zero-Exposure Secret Vault Capture:** When running `browser_capture_secret_to_vault`, you approve a masked preview (`ws_l••••4321`) in 1 click. The raw value travels strictly `Content Script -> Extension -> Local Native Host -> vault.json` (`0600` atomic write inside a `0700` folder); the AI model only receives `{ saved: true, name, masked }`.
5. **Honest Pause on 2FA / CAPTCHA / Login:** Never bypasses anti-bot checks, logins, or CAPTCHAs. Focuses the tab, notifies you, and pauses cleanly via `browser_request_human_step` until you click **Resume**.

---

## Quick Start

### Option A: Cloud Workspace (Zero Terminal Required)

1. Install **AgentMine Browser Bridge** from the Chrome Web Store (or download the signed `.zip`/`.crx` from [bridge.agentmine.org](https://bridge.agentmine.org)).
2. Open the extension popup (or pop it out into a full browser tab).
3. Sign in with your AgentMine account (or use **Local Mode** offline), create or select a Workspace, and enable specific sites under **Sites → Site Rules**.
4. Connect any MCP client to `https://bridge.agentmine.org/mcp` with a scoped Agent Key (`abb_agt_<workspaceId>_<secret>`) generated in the **Access** tab.

### Option B: 100% Local Mode (Native Messaging Host + Local MCP)

#### 1. Install dependencies and build

```bash
npm install
npm run build
```

#### 2. Load the MV3 extension in Chrome / Brave / Chromium

1. Open `chrome://extensions` (or `brave://extensions`).
2. Enable **Developer mode** in the top-right corner.
3. Click **Load unpacked** and select the `<repo>/extension` directory.
4. Copy the 32-character **Extension ID**.

#### 3. Register the local Native Messaging Host

```bash
npm run install:host -- --extension-id <YOUR_32_CHAR_EXTENSION_ID>
```

Useful flags:
- `--browser brave,chrome` — install only for specific browsers.
- `--dry-run` — preview the Native Messaging manifest without writing to disk.

#### 4. Enable domains in the Bridge Dashboard

1. Click the **AgentMine Browser Bridge** icon in your browser toolbar.
2. Open the **Sites** tab and add the domains you want to enable (e.g., `labs.google`, `studio.youtube.com`) with **Auto** or **Ask First**.

---

## MCP Client & Antigravity Plugin Integration

This repository is a valid Antigravity plugin (`plugin.json`, `mcp_config.json`, `skills/browser-bridge/SKILL.md`, `rules/AGENTS.md`):

```bash
agy plugin validate . --strict
```

Manual `stdio` MCP client configuration:

```json
{
  "mcpServers": {
    "browser-bridge": {
      "command": "node",
      "args": [
        "/PATH/TO/agentmine-browser-bridge/dist/mcp-server.mjs",
        "--recipes-dir",
        "/PATH/TO/agentmine-browser-bridge/recipes"
      ]
    }
  }
}
```

---

## Core MCP Tools

| MCP Tool | Risk | Description |
| :--- | :--- | :--- |
| `browser_list_tabs` | Low (auto) | Lists open tabs strictly from domains enabled in your allowlist. |
| `browser_snapshot_a11y` | Low (auto) | Extracts a compact semantic ARIA tree with stable `refId`s and redacts password/secret fields. |
| `browser_act` | Medium (per domain) | Runs structured actions (`click`, `fill`, `select`, `wait_for`, `scroll`, `press_key`) by `refId` under domain policy & RBAC. |
| `browser_run_recipe` | Medium (per recipe) | Runs a declarative Site Recipe (`recipes/*.json`) with `ui_drift_fallback` when page markup changes. |
| `browser_download_to` | Low (bounded path) | Captures a download from an allowlisted tab into an allowed local folder (path-traversal protected). |
| `browser_capture_secret_to_vault` | High (1-click UI) | After 1-click approval, writes a credential atomically (`0600`) to local Secret Vault and returns only `{ saved, name, masked }`. |
| `browser_request_human_step` | Controlled pause | Focuses the tab, notifies you, and pauses cleanly on 2FA, login, CAPTCHA, or payment until resumed. |
| `browser_analyze_post_nuance` | Low (read-only) | Local read-only post nuance analyzer that drafts balanced replies without auto-posting. |

---

## Bundled Site Recipes (`recipes/`)

- **`google-flow.generate-short`** (`recipes/google-flow.generate-short.json`): Automates short-form media generation in your authenticated Google Flow session.
- **`provider-api-key.provision`** (`recipes/provider-api-key.provision.json`): 1-click-confirmed workflow to create a provider API key and store it directly into local Secret Vault with zero LLM exposure.
- **`youtube-studio.upload-short`** (`recipes/youtube-studio.upload-short.json`): Assists uploading/scheduling a Short in YouTube Studio with human file-picker pause and 1-click publish confirmation.
- **`social-post.extract-nuance`** (`recipes/social-post.extract-nuance.json`): Read-only post nuance extraction.

---

## Testing & Verification

```bash
# Unit + end-to-end integration suite (Native Host + Unix Socket + MCP + Cloud Relay DO + Policy + Vault)
npm test

# Real Chromium extension & console UI verification
npm run test:browser

# Build unified UI + package clean CWS .zip and signed .crx
npm run build && npm run package:ext
```

---

## AgentMine Ecosystem

AgentMine Browser Bridge is the open-source authenticated browser execution layer of the AgentMine ecosystem:

- **Core Protocol:** [agentmine.org](https://agentmine.org) ([GitHub](https://github.com/agentmineorg/agentmine))
- **Live Models & Pricing Directory:** [models.agentmine.org](https://models.agentmine.org) ([GitHub](https://github.com/agentmineorg/agentmine-models))
- **Shorts Production Studio:** [shorts.agentmine.org](https://shorts.agentmine.org)

Pull requests for new credential-free Site Recipes are welcome. Released under the [MIT License](LICENSE).
