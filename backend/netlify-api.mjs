import { Readable } from 'node:stream';
import { createApi } from './api.mjs';
import { supabaseStore } from './supabase-store.mjs';

const json = (status, error) => Response.json({ error }, { status, headers: { 'Cache-Control': 'no-store' } });
let api;

export async function serveApi(request, context) {
  const origin = new URL(request.url);
  if (origin.protocol !== 'https:' && origin.hostname !== 'localhost' && origin.hostname !== '127.0.0.1') return json(403, 'Use HTTPS.');
  const { SUPABASE_URL, SUPABASE_SECRET_KEY, KINGDOM_ADMIN_PASSWORD, KINGDOM_SESSION_SECRET } = process.env;
  if (!SUPABASE_URL || !SUPABASE_SECRET_KEY || !KINGDOM_ADMIN_PASSWORD || (KINGDOM_SESSION_SECRET?.length ?? 0) < 32) {
    return json(503, 'The site owner needs to configure the server.');
  }
  try {
    api ??= createApi({
      mode: 'supabase',
      store: supabaseStore(SUPABASE_URL, SUPABASE_SECRET_KEY),
      password: KINGDOM_ADMIN_PASSWORD,
      sessionSecret: KINGDOM_SESSION_SECRET,
    });
    const handleApi = await api;
    const nodeRequest = request.body ? Readable.fromWeb(request.body) : Readable.from([]);
    Object.assign(nodeRequest, { method: request.method, headers: Object.fromEntries(request.headers), origin, socket: { remoteAddress: context.ip } });
    const headers = new Headers({ 'X-Content-Type-Options': 'nosniff' });
    let status = 500;
    let body;
    await handleApi(nodeRequest, {
      setHeader: (name, value) => headers.set(name, value),
      writeHead(code, values) {
        status = code;
        for (const [name, value] of Object.entries(values)) headers.set(name, value);
      },
      end(value) { body = value; },
    }, origin.pathname);
    return new Response(body, { status, headers });
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'Unexpected API error.');
    return json(503, 'The response server is unavailable. Try again.');
  }
}
