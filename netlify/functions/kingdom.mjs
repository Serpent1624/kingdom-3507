import { serveApi } from '../../backend/netlify-api.mjs';

export const config = {
  path: ['/api/responses', '/api/responses/*', '/api/admin/responses', '/api/admin/reset-responses', '/api/admin/session'],
};

export default function handler(request, context) {
  const path = new URL(request.url).pathname;
  if (path === '/api/admin/login') return new Response(null, { status: 404 });
  return serveApi(request, context);
}
