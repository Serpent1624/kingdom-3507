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
    CREATE TABLE IF NOT EXISTS kingdom_response_round (
      id INTEGER PRIMARY KEY CHECK (id = 1), round INTEGER NOT NULL
    ) STRICT;
    INSERT OR IGNORE INTO kingdom_response_round (id, round) VALUES (1, 1);
    CREATE TABLE IF NOT EXISTS kingdom_response_archive (
      round INTEGER PRIMARY KEY, archived_at TEXT NOT NULL, responses TEXT NOT NULL CHECK (json_valid(responses))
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
  const round = db.prepare('SELECT round FROM kingdom_response_round WHERE id = 1');
  const advance = db.prepare('UPDATE kingdom_response_round SET round = round + 1 WHERE id = 1 AND round = ?');
  const snapshot = db.prepare('SELECT * FROM kingdom_responses');
  const archive = db.prepare('INSERT INTO kingdom_response_archive (round, archived_at, responses) VALUES (?, ?, ?)');
  const clear = db.prepare('DELETE FROM kingdom_responses');

  function transaction(work) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = work();
      db.exec('COMMIT');
      return result;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  return {
    round: () => round.get().round,
    read: member => read.all(member).map(decode),
    change: (expected, member, event, response) => transaction(() => {
      if (round.get().round !== expected) return false;
      if (response) put.run(member, event, JSON.stringify(response), new Date().toISOString());
      else remove.run(member, event);
      return true;
    }),
    reset: expected => transaction(() => {
      if (!advance.run(expected).changes) return null;
      const rows = snapshot.all().map(decode);
      archive.run(expected, new Date().toISOString(), JSON.stringify(rows));
      clear.run();
      return { round: expected + 1, archived: rows.length };
    }),
    all: () => all.all().map(decode),
  };
}

export { supabaseStore } from './supabase-store.mjs';
