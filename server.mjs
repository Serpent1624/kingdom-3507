import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { localStore, supabaseStore } from './backend/store.mjs';
import { createApi } from './backend/api.mjs';

function send(response, status, body) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(body));
}

const env = process.env;
const { SUPABASE_URL, SUPABASE_SECRET_KEY, KINGDOM_ADMIN_PASSWORD } = env;
if (!KINGDOM_ADMIN_PASSWORD || KINGDOM_ADMIN_PASSWORD.length < 8) throw new Error('Set KINGDOM_ADMIN_PASSWORD to at least eight characters.');
if (Boolean(SUPABASE_URL) !== Boolean(SUPABASE_SECRET_KEY)) throw new Error('Set both SUPABASE_URL and SUPABASE_SECRET_KEY.');
const mode = SUPABASE_URL ? 'supabase' : 'local';
const port = Number(env.PORT ?? 8048);
const host = env.HOST ?? '127.0.0.1';
const publicOrigin = new URL(env.PUBLIC_ORIGIN ?? `http://127.0.0.1:${port}`);
if (publicOrigin.protocol !== 'https:' && !['127.0.0.1', 'localhost'].includes(publicOrigin.hostname)) {
  throw new Error('Use an HTTPS PUBLIC_ORIGIN for a shared deployment.');
}
const store = mode === 'supabase'
  ? supabaseStore(SUPABASE_URL, SUPABASE_SECRET_KEY)
  : localStore(resolve(env.KINGDOM_DB_PATH ?? '.data/kingdom.sqlite'));
const handleApi = await createApi({ store, mode, password: KINGDOM_ADMIN_PASSWORD });
delete env.KINGDOM_ADMIN_PASSWORD;

const files = new Map([
  ['/', 'index.html'], ['/index.html', 'index.html'], ['/admin', 'admin.html'], ['/admin.html', 'admin.html'],
  ...['styles.css', 'admin.css', 'app.js', 'admin.js', 'response-schema.js'].map(file => [`/${file}`, file]),
  ...['fortress', 'karuak', 'osiris', 'governor'].map(name => [`/assets/${name}.webp`, `assets/${name}.webp`]),
  ['/assets/kingdom-3507.png', 'assets/kingdom-3507.png'],
]);
const types = { html: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8', webp: 'image/webp', png: 'image/png' };
const server = createServer(async (request, response) => {
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Referrer-Policy', 'same-origin');
  response.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
  try {
    const localHost = !env.PUBLIC_ORIGIN && request.headers.host === `localhost:${port}`;
    if (request.headers.host !== publicOrigin.host && !localHost) return send(response, 421, { error: 'Unrecognized host.' });
    const path = new URL(request.url, publicOrigin).pathname;
    if (path.startsWith('/api/')) {
      request.origin = localHost ? new URL(`http://localhost:${port}`) : publicOrigin;
      return await handleApi(request, response, path);
    }
    const file = files.get(path);
    if (!file || request.method !== 'GET') return send(response, 404, { error: 'Page unavailable.' });
    const body = await readFile(new URL(file, import.meta.url));
    response.writeHead(200, { 'Content-Type': types[file.split('.').at(-1)], 'Cache-Control': 'no-cache' });
    return response.end(body);
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'Unexpected server error.');
    if (!response.headersSent) return send(response, 503, { error: 'The server couldn’t complete that request. Try again.' });
    response.end();
  }
});

server.listen(port, host, () => console.log(`Kingdom 3507 is available at ${publicOrigin.origin} (${mode} storage).`));
