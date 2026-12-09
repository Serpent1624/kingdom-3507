export function supabaseStore(projectUrl, key) {
  const project = new URL(projectUrl);
  if (project.protocol !== 'https:' || project.username || project.password || project.pathname !== '/' || project.search || project.hash) {
    throw new Error('SUPABASE_URL must be an HTTPS project URL.');
  }
  const endpoint = new URL('/rest/v1/kingdom_responses', project);
  const headers = { apikey: key, 'Content-Type': 'application/json' };
  if (!key.startsWith('sb_secret_')) headers.Authorization = `Bearer ${key}`;

  async function request(query, options = {}) {
    const url = new URL(endpoint);
    url.search = new URLSearchParams(query).toString();
    const reply = await fetch(url, {
      ...options,
      headers: { ...headers, ...options.headers },
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
    });
    if (!reply.ok) throw new Error(`Supabase Data API returned HTTP ${reply.status}.`);
    return options.method ? undefined : reply.json();
  }

  return {
    read: member => request({ select: 'event,response', member_id: `eq.${member}` }),
    put: (member, event, response) => request({ on_conflict: 'member_id,event' }, {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify({ member_id: member, event, response, updated_at: new Date().toISOString() }),
    }),
    remove: (member, event) => request({ member_id: `eq.${member}`, event: `eq.${event}` }, { method: 'DELETE' }),
    async all() {
      const rows = [];
      const pageSize = 100;
      for (let offset = 0; ; offset += pageSize) {
        const page = await request({ select: 'event,response,updated_at', order: 'member_id.asc,event.asc', limit: String(pageSize), offset: String(offset) });
        rows.push(...page);
        if (page.length < pageSize) return rows;
      }
    },
  };
}
