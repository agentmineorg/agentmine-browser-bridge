import http from 'node:http';
import { createGoogleFlowDriver, estimateFlowCredits } from './flow-driver.mjs';

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

async function readJsonBody(req, maxBytes = 1024 * 1024) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > maxBytes) throw new Error('Payload too large');
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  return JSON.parse(raw);
}

/**
 * Turns Google Flow (driven safely via Autonomous Browser Bridge extension)
 * into a clean local REST API:
 *   GET  /health
 *   GET  /v1/flow/status
 *   GET  /v1/flow/credits
 *   GET  /v1/flow/clips
 *   POST /v1/flow/estimate
 *   POST /v1/flow/videos
 *   GET  /v1/flow/healer
 */
export function createFlowApiServer({ driver = null, driverOptions = {} } = {}) {
  const flow = driver || createGoogleFlowDriver(driverOptions);

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', 'http://127.0.0.1');
      const method = (req.method || 'GET').toUpperCase();

      if (method === 'GET' && url.pathname === '/health') {
        return sendJson(res, 200, { ok: true, service: 'agentmine-flow-api', mode: flow.mode });
      }
      if (method === 'GET' && url.pathname === '/v1/flow/status') {
        return sendJson(res, 200, await flow.getStatus());
      }
      if (method === 'GET' && url.pathname === '/v1/flow/credits') {
        const allowOpenTab = url.searchParams.get('open') === '1';
        return sendJson(res, 200, await flow.readCreditsBalance({ allowOpenTab }));
      }
      if (method === 'GET' && url.pathname === '/v1/flow/clips') {
        const flowProjectUrl = url.searchParams.get('projectUrl') || '';
        return sendJson(res, 200, await flow.listClips({ flowProjectUrl }));
      }
      if (method === 'GET' && url.pathname === '/v1/flow/healer') {
        return sendJson(res, 200, flow.healer.getSnapshot());
      }
      if (method === 'POST' && url.pathname === '/v1/flow/estimate') {
        const body = await readJsonBody(req);
        return sendJson(res, 200, estimateFlowCredits(body));
      }
      if (method === 'POST' && url.pathname === '/v1/flow/videos') {
        const body = await readJsonBody(req);
        if (!body.prompt || !String(body.prompt).trim()) {
          return sendJson(res, 400, { ok: false, error: 'prompt is required' });
        }
        const result = await flow.generateVideo(body);
        const code = result.ok ? 200 : result.status === 'needs_human_step' ? 409 : 502;
        return sendJson(res, code, result);
      }
      if (method === 'POST' && url.pathname === '/v1/flow/music') {
        const body = await readJsonBody(req);
        if (!body.prompt || !String(body.prompt).trim()) {
          return sendJson(res, 400, { ok: false, error: 'music prompt is required' });
        }
        const result = await flow.generateMusic(body);
        const code = result.ok ? 200 : result.status === 'needs_human_step' ? 409 : 502;
        return sendJson(res, code, result);
      }
      return sendJson(res, 404, { ok: false, error: 'Not found' });
    } catch (err) {
      return sendJson(res, 500, { ok: false, error: err.message });
    }
  });

  return { server, driver: flow };
}
