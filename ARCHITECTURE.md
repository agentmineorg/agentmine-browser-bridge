# Architecture — AgentMine Browser Bridge v2.5

**Default-Deny MV3 Extension · Unified Bridge Dashboard (`bridge.agentmine.org/console`) · Role-Based Access Control (RBAC) · Optional Cloud Relay (`bridge.agentmine.org`) · Optional Local Native Messaging Host.**

## 1. Unified Architecture Overview

```mermaid
flowchart TB
    subgraph EXT["Chrome / Brave / Android MV3 Extension (Unified Policy Engine)"]
        UI["Unified Bridge Dashboard (Popup or Full Tab)<br/>Sites · Access · Browsers · Activity"]
        PE["RBAC Policy Engine + Tab Locks + 1-Click Consent UI + Audit Log"]
        DOM["On-Demand Content Script (ARIA Tree / Structured Actions / Shadow Overlay)"]
        UI --> PE
        PE --> DOM
    end

    subgraph CLOUD["Optional Cloud Relay: bridge.agentmine.org (Cloudflare Worker + SQLite Durable Objects)"]
        W["Edge Router<br/>(/mcp, /api/v1/*, /ws/extension, /ws/console, /console)"]
        DO["WorkspaceRelayDO (1 Isolated SQLite DO per Workspace)<br/>• Hibernatable WebSockets (1..N Browsers)<br/>• Workspace Members & Admins<br/>• Scoped Agent Keys & Capabilities<br/>• Synced Domain Policies & Audit Log"]
        W --> DO
    end

    subgraph LOCAL["Optional Local Mode (Zero-Cloud / Secret Vault)"]
        NH["Native Messaging Host (bridge/native-host.mjs)<br/>User-Private Unix Socket (0600)"]
        LMCP["Local MCP Server (dist/mcp-server.mjs)<br/>--agent-id / --agent-role"]
        SV["Local Secret Vault (vault.json 0600)"]
        LMCP --> NH
        NH --> SV
    end

    EXT <-->|"Outbound wss://bridge.agentmine.org/ws/extension (Optional)"| DO
    EXT <-->|"Chrome Native Messaging (Optional Local Mode)"| NH

    A1["Remote MCP / REST Clients"] -->|"Streamable HTTP MCP (/mcp) or REST API (/api/v1/*)<br/>Bearer abb_agt_<wsId>_<secret>"| W
    A2["Local MCP Agents"] -->|"stdio MCP"| LMCP
```

## 2. How Domains & Apps Are Authorized

1. **Direct Site Rules (Recommended):** Open the **Sites** tab in either the Extension Dashboard or `https://bridge.agentmine.org/console`, add a domain, and set its mode (**Ask First**, **Auto**, or **Blocked**). Rules sync automatically across connected browsers in your workspace.
2. **1-Click App Pairing (`pairing-bridge.js`):** First-party AgentMine web apps (`*.agentmine.org`) can post an `ABB_PAIR_REQUEST` message listing specific domains they need. The extension renders a Shadow-DOM **1-Click Approval** modal showing the exact requesting app and domains — nothing is enabled until you click **Allow Access**.
3. **Browser-Enforced Restrictions:** Chrome blocks all extensions from scripting `chrome://`, `chromewebstore.google.com`, and `chrome.google.com/webstore/*` pages. Browser Bridge respects these platform boundaries and never attempts to bypass browser security checks.

## 3. Token Format & Cryptographic Isolation

All Cloud Relay tokens carry their workspace routing prefix while raw secrets are **never stored in plaintext** (SHA-256 hashed in SQLite):
- `abb_usr_<workspaceId>_<random>` — Human member key (`owner`, `admin`, `operator`, `viewer`)
- `abb_agt_<workspaceId>_<random>` — Scoped AI agent key (`analyst`, `drafter`, `operator`, `publisher`, `admin`)
- `abb_ext_<workspaceId>_<random>` — Browser extension pairing key (binds one browser instance to the workspace)

## 4. RBAC Model (`Principal × Capability × Domain`)

Every RPC call — whether from the Remote Cloud Relay or the Local Native Host — carries a principal `{ agentId, name, role, capabilities?, allowedDomains?, source }` and passes through the same RBAC matrix:

| Role | Default Capabilities | Intended Use |
| :--- | :--- | :--- |
| `analyst` | `list_tabs`, `read_snapshot`, `analyze_nuance`, `scroll_nav` | Strictly read-only research and page summarization |
| `drafter` | `analyst` + `fill_draft`, `request_human_step` | Prepares forms/drafts without clicking submit or publish buttons |
| `operator` | `drafter` + `act_click`, `download` | Standard automation (still requires 1-click on Ask First domains or publish buttons) |
| `publisher` | `operator` + `publish` | Allowed to request publish/post/reply clicks (always gated by 1-click confirmation) |
| `admin` / `owner` | All capabilities + `capture_secret`, `manage_policies`, `manage_agents`, `manage_members` | Full workspace administration and local Secret Vault capture |

### Permanent Hard Blocks (Cannot Be Overridden by Any Role)
- Payment/checkout hosts (Stripe, PayPal, Google Pay/Payments), banking, crypto exchanges, wire transfers, and account-deletion paths/buttons are permanently blocked in both the Extension and the Relay/Bridge.
- Password and secret inputs are always redacted (`[REDACTED_SECRET_FIELD]`) in ARIA snapshots.
- Publish, post, reply, OAuth, and API-key creation actions always enforce 1-click human confirmation.

## 5. Multi-Agent Concurrency (Tab Locks)

When an agent executes a mutating action (`browser_act`, `browser_capture_secret_to_vault`, `browser_request_human_step`) on a tab, the extension acquires a short TTL lease (`45s`, auto-renewed on activity) keyed by `tabId -> agentId`. Other agents attempting concurrent mutations receive `TAB_LOCKED_BY_OTHER_AGENT` with lock holder metadata instead of colliding on stale `refId`s. Read-only snapshots remain non-blocking, and agents can explicitly release locks via `browser_release_tab_lock`.
