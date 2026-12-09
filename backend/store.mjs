import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export function localStore(filename) {
  mkdirSync(dirname(filename), { recursive: true });
  const db = new DatabaseSync(filename);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS kingdom_responses (
      member_id TEXT NOT NULL,
      event TEXT NOT NULL,
      response TEXT NOT NULL CHECK (json_valid(response)),
      updated_at TEXT NOT NULL,
      PRIMARY KEY (member_id, event)
    ) STRICT;
  `);
  const read = db.prepare('SELECT event, response FROM kingdom_responses WHERE member_id = ?');
  const put = db.prepare(`
    INSERT INTO kingdom_responses (member_id, event, response, updated_at) VALUES (?, ?, ?, ?)
    ON CONFLICT (member_id, event) DO UPDATE SET response = excluded.response, updated_at = excluded.updated_at
  `);
  const remove = db.prepare('DELETE FROM kingdom_responses WHERE member_id = ? AND event = ?');
  const all = db.prepare('SELECT event, response, updated_at FROM kingdom_responses ORDER BY member_id, event');
  const decode = row => ({ ...row, response: JSON.parse(row.response) });

  return {
    read: member => read.all(member).map(decode),
    put: (member, event, response) => put.run(member, event, JSON.stringify(response), new Date().toISOString()),
    remove: (member, event) => remove.run(member, event),
    all: () => all.all().map(decode),
  };
}

export { supabaseStore } from './supabase-store.mjs';
