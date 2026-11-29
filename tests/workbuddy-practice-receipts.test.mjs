import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openPracticeStore, parsePractice } from '../src/lib/analytics/workbuddy-practice.mjs';

test('retry after restart counts once; separate practice and lesson count separately', async () => {
  const tmp = await mkdtemp(join(tmpdir(), 'workbuddy-receipts-'));
  let store = openPracticeStore(tmp);
  try {
    const event = { event: 'courseware_complete', targetId: 'workbuddy-first-task', attemptId: randomUUID() };
    const practice = parsePractice(event);
    assert.ok(practice);
    for (const change of [{event:'article_view'}, {targetId:'private'}, {attemptId:'other'}]) {
      assert.equal(parsePractice({...event, ...change}), null);
    }
    store.record(practice);
    store.close();
    store = openPracticeStore(tmp);
    store.record(practice);
    store.record({...practice, attemptId: randomUUID()});
    store.record({...practice, targetId:'workbuddy-automation', attemptId: randomUUID()});
    assert.deepEqual(JSON.parse(JSON.stringify(store.summary(7))), { days:7, totals:{courseware_complete:3}, byTarget:[
      {targetId:'workbuddy-automation', courseware_complete:1}, {targetId:'workbuddy-first-task', courseware_complete:2}
    ]});
  } finally { store.close(); await rm(tmp, {recursive:true, force:true}); }
});
