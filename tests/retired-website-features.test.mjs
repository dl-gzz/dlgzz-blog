import assert from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
import test from 'node:test';

test('retired website APIs and pages no longer expose a route', () => {
  const endpoints = readdirSync('src/app/api', { recursive: true }).filter(
    (file) => /\/route\.[jt]sx?$/.test(file)
  );
  for (const path of [
    'circle-search',
    'ai/video-analyze',
    'skill/wxvideo-download',
    'skill/wxvideo-proxy',
    'storage/upload',
    'files/download',
    'teacher/courseware',
    'hermes',
    'learning-assistant',
    'workers/instances/[instanceId]/activation',
    'workers/companion',
    'workers/checkout',
  ]) {
    assert.deepEqual(
      endpoints.filter((file) => file.startsWith(path + '/')),
      [],
      path
    );
  }
  for (const page of [
    '(fullscreen)/teacher/courseware',
    '(fullscreen)/parent-bind',
    '(marketing)/bots',
  ]) {
    assert.equal(
      existsSync('src/app/[locale]/' + page + '/page.tsx'),
      false,
      page
    );
  }
});

test('login, membership, published lessons and whiteboard chat stay available', () => {
  for (const endpoint of [
    'wechat/official',
    'membership/redeem',
    'mp/membership',
    'onework/activation/redeem',
    'webhooks/xorpay',
    'xorpay/checkout-ticket',
    'xorpay/check-status',
    'whiteboard/chat',
    'whiteboard/blog-posts',
    'whiteboard/courseware-mdx',
  ]) {
    assert.ok(existsSync('src/app/api/' + endpoint + '/route.ts'), endpoint);
  }
});
