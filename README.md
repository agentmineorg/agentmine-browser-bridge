# Autonomous Browser Bridge (`agentmine-browser-bridge` v1.0)

**Sitio oficial, descargas & Cloud Relay:** https://bridge.agentmine.org · **Consola Multi-Admin:** https://bridge.agentmine.org/console · **Remote MCP:** `https://bridge.agentmine.org/mcp` · **Arquitectura:** [ARCHITECTURE.md](ARCHITECTURE.md)

**Extensión Chrome/Brave/Android MV3 + Asistente IA Side Panel (API Key / OAuth PKCE / Ollama) + Cloud Relay Multi-Admin (`bridge.agentmine.org`, Durable Objects SQLite) + Native Messaging Host local + RBAC + Tab Locks + integración *Zero-Exposure* con Secret Vault.**

Convierte cualquier aplicación web donde ya tienes sesión activa (`x.com`, Google Flow, YouTube Studio, consolas de API keys) en herramientas **MCP / API multi-agente con roles RBAC** — usable en 1 clic desde el **Side Panel IA** o el **Cloud Relay (`bridge.agentmine.org/mcp`)** sin terminal, o 100% local/offline mediante el Native Messaging Host.

> *Multi-user, multi-admin, multi-role (RBAC), multi-agent browser automation with built-in AI Side Panel, Cloudflare Durable Objects Cloud Relay (`bridge.agentmine.org/mcp`), local Native Messaging Host, tab concurrency locks, declarative Site Recipes, and zero-exposure Secret Vault capture.*

---

## Arquitectura / Architecture

```mermaid
flowchart LR
    A["Agentes IA (agy, ShortForge, Claude, Codex)"] -->|"MCP stdio"| B["MCP Server (dist/mcp-server.mjs)"]
    B <-->|"Unix Socket 0600 (IPC local)"| H["Native Messaging Host (bridge/native-host.mjs)"]
    H <-->|"Chrome Native Messaging (4-byte LE stdin/stdout)"| C["Extensión MV3 (Service Worker + Content Script)"]
    C <-->|"Árbol ARIA / Acciones / Downloads"| D["Pestañas Autenticadas (Allowlist explícita)"]
    H -->|"Escritura atómica 0600 (zero-exposure)"| E["Secret Vault (vault.json)"]
    H -->|"Descarga acotada"| F["Directorio permitido (ej. ShortForge media)"]
```

### Garantías de Seguridad / Security Model

1. **Inactiva por defecto (Default-Deny Allowlist):** la extensión no accede a ninguna pestaña hasta que actives el dominio explícitamente en el popup.
2. **Política de 3 niveles por dominio:**
   - **Autónomo (verde):** lectura ARIA y ejecución estructurada en dominios de confianza (ej. `labs.google`).
   - **Confirmación 1-clic (amarillo):** exige aprobación manual en 1 clic para acciones sensibles (crear API keys, publicar/programar en redes, cambios OAuth).
   - **Bloqueado (rojo):** pagos/checkout (Stripe, PayPal, Google Pay), banca, transferencias y borrado de cuentas están **bloqueados permanentemente** tanto en la extensión como en el bridge.
3. **Defensa contra Prompt Injection:** todo snapshot ARIA/DOM se etiqueta como `trust: "untrusted_web_content"`, los campos de contraseña/secreto se redactan en el snapshot (`[REDACTED_SECRET_FIELD]`) y ninguna página web puede disparar `capture_secret_to_vault` ni navegar fuera de la allowlist.
4. **Zero-Exposure real con Secret Vault:** al ejecutar `browser_capture_secret_to_vault`, el usuario aprueba con 1 clic viendo solo una vista enmascarada (`ws_l••••4321`). El valor viaja `Content Script -> Extension -> Native Host -> vault.json` (`0600` atómico en directorio `0700`) y al LLM solo regresa `{ saved: true, name, masked }`.
5. **Pausa honesta ante 2FA / CAPTCHA / Login:** nunca evade controles anti-bot ni CAPTCHAs; enfoca la pestaña, notifica al usuario y pausa limpiamente con `browser_request_human_step` hasta que pulses **Reanudar agente**.

---

## Instalación Rápida / Quick Start (Linux: Chrome, Brave, Chromium)

### 1. Instalar dependencias y compilar el servidor MCP

```bash
npm install
npm run build
```

### 2. Cargar la extensión MV3 en Chrome / Brave / Chromium

1. Abre `chrome://extensions` (en Brave: `brave://extensions`).
2. Activa **Modo de desarrollador** (*Developer mode*) en la esquina superior derecha.
3. Haz clic en **Cargar descomprimida** (*Load unpacked*) y selecciona la carpeta:
   ```text
   <ruta-al-repo>/extension
   ```
4. Copia el **ID de la extensión** (32 caracteres `a-p`, por ejemplo `abcdefghijklmnopabcdefghijklmnop`).

### 3. Instalar el Native Messaging Host

Ejecuta el instalador con el ID copiado (registra `com.agentmine.browser_bridge.json` para Chrome, Brave y Chromium en Linux):

```bash
npm run install:host -- --extension-id <TU_EXTENSION_ID_DE_32_CHARS>
```

Opciones útiles:
- `--browser brave,chrome` — instalar solo en navegadores específicos.
- `--dry-run` — previsualizar el manifiesto sin escribir en disco.

> **macOS / Windows (soporte portable):**
> - **macOS:** el instalador detecta `darwin` automáticamente y escribe en `~/Library/Application Support/{Google/Chrome,BraveSoftware/Brave-Browser,Chromium}/NativeMessagingHosts/com.agentmine.browser_bridge.json`.
> - **Windows:** genera el JSON con `--dry-run`, apunta `"path"` a un `.bat` que ejecute `node bridge/native-host.mjs` y registra su ruta en `HKCU\Software\Google\Chrome\NativeMessagingHosts\com.agentmine.browser_bridge`.

### 4. Activar dominios en el Popup

1. Haz clic en el icono de **Autonomous Browser Bridge** en la barra del navegador.
2. Verifica que el indicador superior muestre **Host activo** (si acabas de instalar el host, pulsa `↻`).
3. Agrega o activa tus dominios permitidos:
   - `labs.google` → **Autónomo (verde)**
   - `wavespeed.ai` / `fal.ai` → **Confirmación 1-clic (amarillo)**
   - `studio.youtube.com` → **Confirmación 1-clic (amarillo)**

---

## Integración MCP / Antigravity Plugin

Este repositorio es un plugin válido de Antigravity (`plugin.json`, `mcp_config.json`, `skills/browser-bridge/SKILL.md`, `rules/AGENTS.md`):

```bash
agy plugin validate . --strict
```

Para conectarlo manualmente desde cualquier cliente MCP (`stdio`):

```json
{
  "mcpServers": {
    "browser-bridge": {
      "command": "node",
      "args": [
        "/RUTA/A/agentmine-browser-bridge/dist/mcp-server.mjs",
        "--recipes-dir",
        "/RUTA/A/agentmine-browser-bridge/recipes"
      ]
    }
  }
}
```

---

## Herramientas MCP (v0.1)

| Tool MCP | Riesgo | Descripción |
| :--- | :--- | :--- |
| `browser_list_tabs` | Bajo (auto) | Lista pestañas abiertas solo de dominios habilitados en la allowlist. |
| `browser_snapshot_a11y` | Bajo (auto) | Extrae árbol semántico ARIA compacto con `refId` estables y etiqueta `untrusted_web_content`. |
| `browser_act` | Medio (por dominio) | Ejecuta acciones estructuradas (`click`, `fill`, `select`, `wait_for`, `scroll`, `press_key`) por `refId`. |
| `browser_run_recipe` | Medio (por receta) | Ejecuta una **Site Recipe** declarativa (`recipes/*.json`) con fallback `ui_drift_fallback` ante cambios de UI. |
| `browser_download_to` | Bajo (ruta acotada) | Intercepta descargas de la pestaña y guarda el archivo dentro de raíces locales permitidas (anti path-traversal). |
| `browser_capture_secret_to_vault` | **Alto (1-clic UI)** | Tras aprobación 1-clic, guarda el secreto atómicamente (`0600`) en Secret Vault y devuelve solo `{ saved, name, masked }`. |
| `browser_request_human_step` | Pausa controlada | Enfoca la pestaña, notifica y pausa limpiamente ante 2FA, login, CAPTCHA o pago hasta que el usuario reanude. |

---

## Site Recipes Incluidas (`recipes/`)

- **`google-flow.generate-short`** (`recipes/google-flow.generate-short.json`):
  Diseñada para acoplarse al router multi-proveedor de **ShortForge** como `provider: "google_flow_browser"` ($0/video usando tu sesión autenticada de Google Flow).
- **`provider-api-key.provision`** (`recipes/provider-api-key.provision.json`):
  Flujo con confirmación 1-clic para crear una API key (WaveSpeed / fal.ai / proveedor genérico) y depositarla directo en **Secret Vault** sin que pase por el chat.
- **`youtube-studio.upload-short`** (`recipes/youtube-studio.upload-short.json`):
  Asiste la subida/programación de Shorts en tu propio canal de YouTube Studio con pausa humana para selección de archivo y confirmación 1-clic antes de publicar.

---

## Pruebas y Verificación / Testing

```bash
# Suite unitaria + integración end-to-end (Native Host + Unix Socket + MCP Server + Zero-Exposure Vault)
npm test

# Verificación en Chromium real cargando extension/ descomprimida (popup + content script + overlay + 0 errores de consola)
npm run test:browser

# Todo junto + validación estricta de plugin Antigravity
npm run test:all && npm run validate:plugin
```

---

## Ecosistema AgentMine / AgentMine Ecosystem

Autonomous Browser Bridge es la **capa de ejecución autenticada en la web** del stack abierto de AgentMine:

- **Protocolo Core (PoUW):** [agentmine.org](https://agentmine.org) ([GitHub](https://github.com/agentmineorg/agentmine))
- **Directorio vivo de modelos y precios (`$/s`):** [models.agentmine.org](https://models.agentmine.org) ([GitHub](https://github.com/agentmineorg/agentmine-models))
- **Estudio flagship de producción vertical:** [shorts.agentmine.org](https://shorts.agentmine.org)

Contribuciones de nuevas **Site Recipes** (sin credenciales) son bienvenidas vía Pull Request. Licencia [MIT](LICENSE).
