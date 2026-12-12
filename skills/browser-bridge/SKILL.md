---
name: browser-bridge
description: Control authenticated Chrome/Brave web apps via the AgentMine Browser Bridge MCP tools (allowlisted tabs, semantic ARIA snapshots, structured actions, declarative Site Recipes, bounded downloads, human-step pauses, and zero-exposure Secret Vault capture).
---

# AgentMine Browser Bridge Skill

Use **AgentMine Browser Bridge** (`browser-bridge` MCP server) whenever a workflow interacts with an authenticated web application in the user's real Chrome/Brave browser (e.g., Google Flow, YouTube Studio, provider API key consoles).

## Core Tools (v2.5)

1. `browser_list_tabs()` — List open tabs restricted to domains explicitly enabled in the extension's allowlist.
2. `browser_snapshot_a11y(tabId, maxNodes?)` — Extract a compact, untrusted-tagged ARIA accessibility tree with stable `refId`s (e.g. `e1`, `e2`).
3. `browser_act(tabId, action, refId?, value?, timeoutMs?)` — Perform structured actions (`click`, `fill`, `select`, `wait_for`, `scroll`, `press_key`) referencing `refId` from the latest snapshot.
4. `browser_run_recipe(recipeId, inputs, tabId?)` — Run a declarative Site Recipe from `recipes/` (e.g. `google-flow.generate-short`, `provider-api-key.provision`, `youtube-studio.upload-short`). If UI drift occurs, fall back to `browser_snapshot_a11y` and propose a recipe patch.
5. `browser_download_to(tabId, destinationDir, filename?, timeoutSec?)` — Intercept a download triggered on an allowlisted tab and move it into an allowed local directory.
6. `browser_capture_secret_to_vault(tabId, secretName, refId?, cssSelector?, description?)` — Request 1-click user approval in the extension UI, read the sensitive value in the extension, write it atomically (`0600`) to Secret Vault via the Native Host, and return only `{ saved: true, name, masked }`.
7. `browser_request_human_step(tabId, reason, instructions?, timeoutSec?)` — Focus the tab, notify the user, and pause cleanly whenever 2FA, login, CAPTCHA, or payment appears.

## Safety & Permission Levels

- **Auto (green):** Read-only snapshots and low-risk automation inside explicitly allowlisted domains.
- **Ask First (yellow):** Creating API keys, publishing content, or changing OAuth/account settings — requires 1-click approval in the extension UI.
- **Blocked (red):** Payments/checkout, banking, transfers, and account deletion are permanently blocked.
