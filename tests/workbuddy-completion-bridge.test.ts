import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { isPracticeCompletion, reportPracticeCompletion } from '../src/components/own-whiteboard/core/workbuddy-completion';
import { coursewareWhiteboardHref, getCourseware } from '../src/lib/courseware-catalog';

test('only the matching trusted, opaque iframe can submit its completion', () => {
  const child = {} as Window;
  for (const coursewareId of ['workbuddy-first-task', 'workbuddy-automation'] as const) {
    const data = { type: 'courseware:sensor', event: 'courseware_complete', coursewareId };
    const event = { source: child, origin: 'null', data };
    assert.ok(isPracticeCompletion(event, child, coursewareId));
    assert.equal(isPracticeCompletion(event, null, coursewareId), false);
    assert.equal(isPracticeCompletion({ ...event, source: {} as Window }, child, coursewareId), false);
    assert.equal(isPracticeCompletion({ ...event, origin: 'https://example.org' }, child, coursewareId), false);
    for (const invalid of [{ type: 'courseware:ai-request' }, { event: 'article_view' }, { coursewareId: 'other' }]) {
      assert.equal(isPracticeCompletion({ ...event, data: { ...data, ...invalid } }, child, coursewareId), false);
    }
  }
});

test('loss of a response retries the same anonymous ID, not a second completion', async () => {
  let calls: RequestInit[] = [];
  const post: typeof fetch = async (url, init) => {
    assert.equal(url, '/api/analytics/sensor');
    calls.push(init!);
    if (calls.length === 1) throw new Error('response lost');
    return new Response(null, { status: 200 });
  };
  await reportPracticeCompletion('workbuddy-automation', post, async () => {});
  assert.equal(calls.length, 2);
  assert.equal(calls[0].body, calls[1].body);
  const first = JSON.parse(calls[0].body as string);
  assert.deepEqual(Object.keys(first).sort(), ['attemptId', 'event', 'targetId']);
  assert.equal(first.event, 'courseware_complete');
  assert.equal(first.targetId, 'workbuddy-automation');
  assert.match(first.attemptId, /^[0-9a-f-]{36}$/i);
  await reportPracticeCompletion('workbuddy-automation', post);
  assert.notEqual(JSON.parse(calls[2].body as string).attemptId, first.attemptId);
  calls = [];
  await reportPracticeCompletion('workbuddy-first-task', async (_url, init) => {
    calls.push(init!); return new Response(null, { status: 400 });
  });
  assert.equal(calls.length, 1);
});

test('automation article launches the registered whiteboard simulator', () => {
  const product = getCourseware('workbuddy-automation');
  assert.ok(product);
  assert.equal(coursewareWhiteboardHref(product), '/whiteboard?courseware=workbuddy-automation');
  assert.equal(product.entryHref, '/courseware/workbuddy-automation/index.html');
  assert.match(readFileSync(new URL('../content/blog/workbuddy-automation.zh.mdx', import.meta.url), 'utf8'), /<CoursewareLaunch id="workbuddy-automation" \/>/);
});
