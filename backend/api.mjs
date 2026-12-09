import { createHmac, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import schema from '../response-schema.js';

export async function createApi({ store, mode, password, sessionSecret }) {
  if (!password || password.length < 8 || password.length > 256) throw new Error('Set a valid KINGDOM_ADMIN_PASSWORD.');
  const hash = promisify(scrypt);
  const passwordSalt = sessionSecret
    ? createHmac('sha256', sessionSecret).update('kingdom-3507-admin-password').digest()
    : randomBytes(16);
  const adminHash = await hash(password, passwordSalt, 64);

  const sessions = new Map();
  const attempts = new Map();
  const adminLifetime = 8 * 60 * 60;
  const attemptWindow = 15 * 60 * 1000;

  const memberCookie = 'kingdom_member';
  const adminCookie = 'kingdom_admin';

  function getCookie(request, name) {
    return request.headers.cookie?.split(';').map(part => part.trim()).find(part => part.startsWith(`${name}=`))?.slice(name.length + 1);
  }

  function setCookie(request, response, name, value, age) {
    const secure = request.origin.protocol === 'https:' ? '; Secure' : '';
    response.setHeader('Set-Cookie', `${name}=${value}; Max-Age=${age}; HttpOnly; SameSite=Strict; Path=/${secure}`);
  }

  function send(response, status, body) {
    response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    response.end(JSON.stringify(body));
  }

  async function readJson(request) {
    if (request.headers['content-type']?.split(';')[0] !== 'application/json') return null;
    let size = 0;
    const chunks = [];
    for await (const chunk of request) {
      size += chunk.length;
      if (size > 4096) return null;
      chunks.push(chunk);
    }
    try { return JSON.parse(Buffer.concat(chunks).toString()); }
    catch { return null; }
  }

  function attendanceReport(rows) {
    const votes = new Map();
    const ark = [];
    const mge = [];
    for (const row of rows) {
      const response = schema.normalize(row.event, row.response);
      if (!response) continue;
      if (row.event === 'karuak') votes.set(response.time, (votes.get(response.time) ?? 0) + 1);
      if (row.event === 'osiris') ark.push({ ...response, updatedAt: row.updated_at });
      if (row.event === 'governor') mge.push({ ...response, updatedAt: row.updated_at });
    }
    return {
      karuak: [...votes].map(([time, count]) => ({ time, count })).sort((a, b) => b.count - a.count || a.time.localeCompare(b.time)),
      ark: ark.sort((a, b) => b.attendance.localeCompare(a.attendance) || a.player.localeCompare(b.player)),
      mge: mge.sort((a, b) => a.player.localeCompare(b.player)),
    };
  }

  function pruneSessions() {
    const now = Date.now();
    for (const [token, expiration] of sessions) if (expiration <= now) sessions.delete(token);
    for (const [address, record] of attempts) if (record.expires <= now) attempts.delete(address);
  }
  setInterval(pruneSessions, 60_000).unref();

  function signature(payload) {
    return createHmac('sha256', sessionSecret).update(adminHash).update(payload).digest();
  }

  function validSession(token) {
    if (!sessionSecret) return sessions.get(token) > Date.now();
    const match = /^(\d{13})\.([a-f0-9]{64})\.([a-f0-9]{64})$/.exec(token ?? '');
    if (!match || Number(match[1]) <= Date.now()) return false;
    return timingSafeEqual(signature(`${match[1]}.${match[2]}`), Buffer.from(match[3], 'hex'));
  }

  async function signIn(request, response) {
    const address = request.socket.remoteAddress;
    const now = Date.now();
    const last = attempts.get(address);
    const record = last?.expires > now ? last : { count: 0, expires: now + attemptWindow };
    if (record.count >= 8) {
      response.setHeader('Retry-After', Math.ceil((record.expires - now) / 1000));
      return send(response, 429, { error: 'Too many attempts. Try again in a few minutes.' });
    }
    const input = await readJson(request);
    if (typeof input?.password !== 'string' || input.password.length > 256) return send(response, 400, { error: 'Enter the admin password.' });
    const current = attempts.get(address);
    const active = current?.expires > Date.now() ? current : record;
    if (++active.count > 8) return send(response, 429, { error: 'Too many attempts. Try again in a few minutes.' });
    attempts.set(address, active);
    if (!timingSafeEqual(await hash(input.password, passwordSalt, 64), adminHash)) return send(response, 401, { error: 'Incorrect password.' });
    attempts.delete(address);
    const expiration = Date.now() + adminLifetime * 1000;
    const nonce = randomBytes(32).toString('hex');
    let token = nonce;
    if (sessionSecret) {
      const payload = `${expiration}.${nonce}`;
      token = `${payload}.${signature(payload).toString('hex')}`;
    } else {
      sessions.delete(getCookie(request, adminCookie));
      sessions.set(token, expiration);
    }
    setCookie(request, response, adminCookie, token, adminLifetime);
    return send(response, 200, { ok: true });
  }

  const roundChanged = { error: 'A new response round started. Check the current round and try again.' };
  const validRound = value => Number.isInteger(value) && value > 0 && value < 2147483647;

  async function currentSnapshot(read) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const round = await store.round();
      const rows = await read();
      if (round === await store.round()) return { round, rows };
    }
    throw new Error('Response round changed while reading.');
  }

  async function handleApi(request, response, path) {
    const { method, headers } = request;
    if (headers['sec-fetch-site'] === 'cross-site' || (method !== 'GET' && headers.origin && headers.origin !== request.origin.origin)) {
      return send(response, 403, { error: 'Request origin rejected.' });
    }
    if (path === '/api/admin/login' && method === 'POST') return signIn(request, response);
    if (path === '/api/admin/session' && method === 'DELETE') {
      sessions.delete(getCookie(request, adminCookie));
      setCookie(request, response, adminCookie, '', 0);
      return send(response, 200, { ok: true });
    }
    if (path === '/api/admin/responses' && method === 'GET') {
      if (!validSession(getCookie(request, adminCookie))) return send(response, 401, { error: 'Sign in to view responses.' });
      const { round, rows } = await currentSnapshot(() => store.all());
      return send(response, 200, { mode, round, ...attendanceReport(rows) });
    }
    if (path === '/api/admin/reset-responses' && method === 'POST') {
      if (!validSession(getCookie(request, adminCookie))) return send(response, 401, { error: 'Sign in to reset responses.' });
      const input = await readJson(request);
      if (!validRound(input?.round)) return send(response, 400, { error: 'Choose a response round to reset.' });
      const result = await store.reset(input.round);
      return result ? send(response, 200, result) : send(response, 409, roundChanged);
    }
    const event = path.match(/^\/api\/responses\/(karuak|osiris|governor)$/)?.[1];
    if (!(path === '/api/responses' && method === 'GET') && !(event && ['PUT', 'DELETE'].includes(method))) {
      return send(response, 404, { error: 'API endpoint unavailable.' });
    }

    let member = getCookie(request, memberCookie);
    if (!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(member ?? '')) {
      member = randomUUID();
      setCookie(request, response, memberCookie, member, 365 * 24 * 60 * 60);
    }
    if (method === 'GET') {
      const { round, rows } = await currentSnapshot(() => store.read(member));
      const responses = Object.fromEntries(rows.map(row => [row.event, schema.normalize(row.event, row.response)]).filter(([, value]) => value));
      return send(response, 200, { mode, round, responses });
    }
    const round = Number(headers['x-kingdom-round']);
    if (!validRound(round)) return send(response, 409, roundChanged);
    const value = method === 'PUT' ? schema.normalize(event, await readJson(request)) : null;
    if (method === 'PUT' && !value) return send(response, 400, { error: 'Check the required fields and try again.' });
    if (!await store.change(round, member, event, value)) return send(response, 409, roundChanged);
    return send(response, 200, { ok: true });
  }

  return handleApi;
}
