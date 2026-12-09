export function supabaseStore(projectUrl, key) {
  const project = new URL(projectUrl);
  if (project.protocol !== 'https:' || project.username || project.password || project.pathname !== '/' || project.search || project.hash) {
    throw new Error('SUPABASE_URL must be an HTTPS project URL.');
  }
  const headers = { apikey: key, 'Content-Type': 'application/json' };
  if (!key.startsWith('sb_secret_')) headers.Authorization = `Bearer ${key}`;

  async function request(path, query, options = {}) {
    const url = new URL(`/rest/v1/${path}`, project);
    url.search = new URLSearchParams(query).toString();
    const reply = await fetch(url, {
      ...options,
      headers: { ...headers, ...options.headers },
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
    });
    if (!reply.ok) throw new Error(`Supabase Data API returned HTTP ${reply.status}.`);
    return reply.json();
  }

  const rpc = (name, args) => request(`rpc/${name}`, {}, { method: 'POST', body: JSON.stringify(args) });

  return {
    async round() {
      const [state] = await request('kingdom_response_round', { select: 'round', id: 'eq.1' });
      return state.round;
    },
    read: member => request('kingdom_responses', { select: 'event,response', member_id: `eq.${member}` }),
    change: (round, member, event, response) => rpc('kingdom_change_response', {
      expected_round: round, player_id: member, event_id: event, response_value: response,
    }),
    reset: round => rpc('kingdom_reset_responses', { expected_round: round }),
    async all() {
      const rows = [];
      const pageSize = 100;
      for (let offset = 0; ; offset += pageSize) {
        const page = await request('kingdom_responses', { select: 'event,response,updated_at', order: 'member_id.asc,event.asc', limit: String(pageSize), offset: String(offset) });
        rows.push(...page);
        if (page.length < pageSize) return rows;
      }
    },
  };
}
