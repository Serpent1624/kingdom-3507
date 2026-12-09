import { serveApi } from '../../backend/netlify-api.mjs';

export const config = {
  path: '/api/admin/login',
  rateLimit: { windowLimit: 8, windowSize: 180, aggregateBy: ['ip', 'domain'] },
};

export default function login(request, context) {
  if (new URL(request.url).pathname !== '/api/admin/login') return new Response(null, { status: 404 });
  return serveApi(request, context);
}
