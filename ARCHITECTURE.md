# Architecture — Autonomous Browser Bridge v1.0

**Multi-User · Multi-Admin · Multi-Role (RBAC) · Multi-Agent · Cloud Relay (`bridge.agentmine.org`) + Built-in AI Side Panel + Local Native Host.**

## 1. Unified Architecture Overview

```mermaid
flowchart TB
    subgraph EXT["Chrome / Brave / Android MV3 Extension (Unified Policy Engine)"]
        SP["Side Panel AI Assistant<br/>(API Keys / OAuth PKCE / Ollama / Custom Bearer)"]
        PE["RBAC Policy Engine + Tab Locks + 1-Click UI + Audit Log"]
        DOM["Content Scripts (ARIA Tree / Structured Actions / Shadow Overlay)"]
        SP --> PE
        PE --> DOM
    end

    subgraph CLOUD["bridge.agentmine.org (Cloudflare Worker + SQLite Durable Objects)"]
        W["Edge Router<br/>(/mcp, /api/v1/*, /ws/extension, /console)"]
        DO["WorkspaceRelayDO (1 SQLite DO per Workspace)<br/>• WebSocket Hibernation (1..N Browsers)<br/>• Users & Multi-Admins (members)<br/>• Agents & Scoped Tokens (agents)<br/>• Synced Policies & Audit Log"]
        W --> DO
    end

    subgraph LOCAL["Local Mode (Zero-Cloud / Secret Vault)"]
        NH["Native Messaging Host (bridge/native-host.mjs)<br/>Unix Socket 0600"]
        LMCP["Local MCP Server (dist/mcp-server.mjs)<br/>--agent-id / --agent-role"]
        SV["Secret Vault (vault.json 0600)"]
        LMCP --> NH
        NH --> SV
    end

    EXT <-->|"Outbound wss://bridge.agentmine.org/ws/extension"| DO
    EXT <-->|"Chrome Native Messaging (Optional Local Mode)"| NH

    A1["External Agents (Antigravity, Claude, Codex, ShortForge, Cloud Agents)"] -->|"Streamable HTTP MCP (/mcp) or REST API (/api/v1/*)<br/>Bearer abb_agt_<wsId>_<secret>"| W
    A2["Local MCP Agents"] -->|"stdio MCP"| LMCP
```

## 2. Why `bridge.agentmine.org` Hosts the Cloud Relay

Chrome MV3 extensions cannot open listening HTTP/TCP ports. Routing outbound WebSockets from the extension to `wss://bridge.agentmine.org/ws/extension` solves three problems simultaneously:
1. **Zero-Friction Onboarding:** Users install the extension and either use the built-in AI Side Panel (API key / OAuth / Ollama) or click **Connect Workspace** — no terminal, no Node.js, and no manual Extension ID copying.
2. **Remote MCP & REST API for Any Agent:** External agents connect to `https://bridge.agentmine.org/mcp` with a scoped Bearer token (`abb_agt_<workspaceId>_<secret>`). The Worker extracts `<workspaceId>` deterministically and routes to `env.WORKSPACE_RELAY.getByName(workspaceId)` (one Durable Object per workspace — zero global bottleneck).
3. **True Multi-User & Multi-Admin Governance:** Each workspace Durable Object stores its own SQLite tables for members/co-admins, agents, paired browsers, synced domain policies, and immutable audit logs.

## 3. Token Format & Cryptographic Isolation

All tokens carry their routing prefix while secrets are **never stored in plaintext** (SHA-256 hashed in SQLite):
- `abb_usr_<workspaceId>_<random>` — Human member token (`owner`, `admin`, `operator`, `viewer`)
- `abb_agt_<workspaceId>_<random>` — Scoped AI agent token (`analyst`, `drafter`, `operator`, `publisher`, `admin`)
- `abb_ext_<workspaceId>_<random>` — Browser extension pairing token (binds one browser instance to the workspace)

## 4. RBAC Model (`Principal × Capability × Domain`)

Every call — whether from the **Built-in AI Side Panel**, a **Remote MCP/API Agent**, or the **Local Native Host** — carries a principal `{ agentId, name, role, capabilities?, allowedDomains?, source }` and passes through the same RBAC matrix:

| Role | Default Capabilities | Intended Use |
| :--- | :--- | :--- |
| `analyst` | `list_tabs`, `read_snapshot`, `analyze_nuance`, `scroll_nav` | Strictly read-only research, summarization, Contra-Ruido analysis |
| `drafter` | `analyst` + `fill_draft`, `request_human_step` | Prepares forms/drafts without clicking submit/publish buttons |
| `operator` | `drafter` + `act_click`, `download` | Standard web automation (still requires 1-click on yellow domains or publish buttons) |
| `publisher` | `operator` + `publish` | Allowed to request publish/post/reply clicks (always gated by 1-click confirmation) |
| `admin` / `owner` | All capabilities + `capture_secret`, `manage_policies`, `manage_agents`, `manage_members` | Full workspace administration and Secret Vault capture |

### Permanent Hard Blocks (Cannot Be Overridden by Any Role)
- Payment/checkout hosts (Stripe, PayPal, Google Pay), banking/exchanges, wire transfers, and account deletion paths/buttons are permanently blocked at both the Worker/Relay layer and inside the Extension.
- Password/secret inputs are always redacted (`[REDACTED_SECRET_FIELD]`) in ARIA snapshots.
- Publish/post/reply/OAuth/API-key actions always enforce 1-click human confirmation.

## 5. Multi-Agent Concurrency (Tab Locks)

When an agent executes a mutating action (`browser_act`, `browser_capture_secret_to_vault`, `browser_request_human_step`) on a tab, the extension acquires a short TTL lease (`45s`, auto-renewed on activity) keyed by `tabId -> agentId`. Other agents attempting concurrent mutations receive `TAB_LOCKED_BY_OTHER_AGENT` with lock holder metadata instead of colliding on stale `refId`s. Read-only snapshots remain non-blocking, and agents can explicitly release locks via `browser_release_tab_lock`.

## 6. Built-in AI Side Panel (`extension/sidepanel/`)

Users can connect their preferred AI directly in Chrome's Side Panel:
- **OpenRouter (OAuth PKCE 1-click or API Key)**
- **Google Gemini (API Key)**
- **OpenAI (API Key)**
- **Anthropic Claude (API Key)**
- **Ollama / Local OpenAI-Compatible (No key required)**
- **Custom OAuth / Bearer Endpoint**

Credentials remain exclusively in `chrome.storage.local` (never exposed to page DOMs or external MCP agents), and the built-in assistant runs under an explicit selectable role (`analyst`, `drafter`, `operator`, `publisher`) through the exact same RBAC Policy Engine and 1-click confirmation overlay.
