import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const lessons = new Set(['workbuddy-first-task', 'workbuddy-automation']);
const uuid = /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i;

export function parsePractice(value) {
  if (!value || typeof value !== 'object' || value.event !== 'courseware_complete' ||
      !lessons.has(value.targetId) || typeof value.attemptId !== 'string' || !uuid.test(value.attemptId)) return null;
  return { targetId: value.targetId, attemptId: value.attemptId.toLowerCase() };
}

// Keep only anonymous completion receipts. A retry after a lost HTTP response or
// process restart must not increment the same practice a second time.
export function openPracticeStore(dir = join(process.cwd(), '.data')) {
  mkdirSync(dir, { recursive: true });
  const db = new DatabaseSync(join(dir, 'workbuddy-practice.sqlite'));
  db.exec(`PRAGMA busy_timeout=3000;
    CREATE TABLE IF NOT EXISTS completions (
      target TEXT NOT NULL, attempt TEXT NOT NULL, ts INTEGER NOT NULL,
      PRIMARY KEY (target, attempt)
    ) WITHOUT ROWID;
    CREATE INDEX IF NOT EXISTS completions_by_time ON completions(ts);`);
  const put = db.prepare('INSERT INTO completions VALUES (?, ?, ?) ON CONFLICT(target, attempt) DO NOTHING');
  const count = db.prepare('SELECT target AS targetId, COUNT(*) AS courseware_complete FROM completions WHERE ts >= ? GROUP BY target ORDER BY target');
  return {
    record(practice, now = Date.now()) { put.run(practice.targetId, practice.attemptId, now); },
    summary(days, now = Date.now()) {
      const n = Math.min(90, Math.max(1, Math.floor(Number(days)) || 7));
      const byTarget = count.all(now - n * 86400000);
      return { days: n, totals: { courseware_complete: byTarget.reduce((acc, row) => acc + Number(row.courseware_complete), 0) }, byTarget };
    },
    close() { db.close(); },
  };
}
