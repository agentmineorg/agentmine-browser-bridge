import { BRIDGE_UI_CSS, BRIDGE_UI_JS, BRIDGE_WEB_BODY_HTML } from './ui-bundle.js';

export function renderConsoleHtml(_baseUrl) {
  // Escape closing script tag defensively in case any string ever contains it
  const safeJs = BRIDGE_UI_JS.replaceAll('</script>', '<\\/script>');
  return `<!doctype html>
<html lang="en" data-skin="x" data-theme="dark" data-hand="right">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Bridge Dashboard — AgentMine Browser Bridge</title>
  <link rel="icon" type="image/svg+xml" href="/favicon.ico" />
  <style>
${BRIDGE_UI_CSS}
  </style>
</head>
<body>
${BRIDGE_WEB_BODY_HTML}
  <script>
${safeJs}
  </script>
</body>
</html>`;
}
