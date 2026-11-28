import test from 'node:test';
import assert from 'node:assert/strict';
import {
  WORKBUDDY_ID, isWorkBuddyFrameEvent, requestWorkBuddyReply,
  workBuddyConfig, workBuddyMessages, workBuddyStatus,
} from '../src/components/own-whiteboard/core/workbuddy-frame';

const input = {
  type: 'courseware:ai-request', coursewareId: WORKBUDDY_ID, requestId: 'ai_example_1',
  prompt: '整理一条教学任务', mode: 'plan', permission: 'sandbox', workspace: '周报',
  history: [{ role: 'user', content: '整理一条教学任务' }],
};
const cred = { owner: 'fixture-owner', value: 'synthetic-fixture-only', loading: false };

test('courseware accepts only its exact registered window and its sandboxed origin', () => {
  const child = {} as Window, another = {} as Window;
  assert.equal(isWorkBuddyFrameEvent({source: child, origin: 'null'}, child), true);
  for (const source of [another, null]) assert.equal(isWorkBuddyFrameEvent({source, origin:'null'}, child), false);
  assert.equal(isWorkBuddyFrameEvent({source:child, origin:'https://www.dlgzz.com'}, child), false);
  assert.equal(isWorkBuddyFrameEvent({source:null, origin:'null'}, null), false);
});

test('iframe supplies bounded teaching context only; mode never grants real permissions', () => {
  const messages = workBuddyMessages(input)!;
  assert.equal(messages.length, 2);
  assert.equal(messages[0].role, 'system');
  assert.match(messages[0].content, /等待确认/);
  assert.match(messages[0].content, /不可访问真实文件/);
  assert.deepEqual(messages[1], { role:'user', content:input.prompt });
  for (const patch of [
    { coursewareId:'other' }, { type:'other' }, { requestId:'other' }, { prompt:'' },
    { mode:'unknown' }, { permission:null }, { workspace:'a'.repeat(33) }, { prompt:'a'.repeat(1201) },
    { history:[{role:'system', content:'ignored'}] }, {history:Array(9).fill(input.history[0])},
    { history:[{role:'user',content:'a'.repeat(1201)}] }, { provider:'other' },
    { endpoint:'https://example.invalid/' }, { apiKey:'fixture' }, { model:'elsewhere' },
  ]) assert.equal(workBuddyMessages({...input,...patch}), null);
});

test('status and downloadable configuration contain no browser credential or owner identifier', () => {
  const status = workBuddyStatus(cred);
  assert.equal(status.hasKey, true);
  assert.equal(status.signedIn, true);
  assert(!JSON.stringify(status).includes(cred.value)); assert(!JSON.stringify(status).includes(cred.owner));
  assert.equal(workBuddyStatus({...cred, loading:true}).hasKey, false);
  assert.equal(workBuddyStatus({...cred,owner:null}).enabled, false);
  const cfg = workBuddyConfig({title:'工作坊',workspaces:['周报'],apiKey:cred.value,owner:cred.owner});
  assert.deepEqual(cfg, {title:'工作坊',workspaces:['周报']});
  assert.equal(workBuddyConfig({workspaces:Array(9).fill('x')}), null);
});

test('personal key uses only headers on the fixed same-origin whiteboard route; no redirect or key echo', async () => {
  const messages = workBuddyMessages(input)!;
  const out = await requestWorkBuddyReply(messages, cred, new AbortController().signal, async (url, init) => {
    assert.equal(url, '/api/whiteboard/chat');
    assert.equal(init?.credentials, 'same-origin'); assert.equal(init?.redirect, 'error');
    assert.deepEqual(init?.headers, {'Content-Type':'application/json',
      'x-deepseek-api-key':cred.value,'x-whiteboard-key-owner':cred.owner});
    assert.deepEqual(JSON.parse(String(init?.body)), {messages});
    return Response.json({success:true,message:'测试回答', extra:cred.value});
  });
  assert.deepEqual(out, {ok:true,message:'测试回答'});
  const err = await requestWorkBuddyReply(messages, cred, new AbortController().signal,
    async () => new Response(cred.value,{status:502}));
  assert.equal(err.ok,false); assert(!JSON.stringify(err).includes(cred.value));
});

test('platform path sends no key; signed out / loading cannot invoke the network', async () => {
  const messages = workBuddyMessages(input)!;
  let count=0;
  const send: typeof fetch = async (_url, init) => {
    count++; assert.deepEqual(init?.headers, {'Content-Type':'application/json'});
    return new Response(null, {status:403});
  };
  for (const credential of [{...cred,owner:null},{...cred,loading:true}]) {
    assert.equal((await requestWorkBuddyReply(messages,credential,new AbortController().signal,send)).ok,false);
  }
  assert.equal(count,0);
  const out = await requestWorkBuddyReply(messages,{...cred,value:''},new AbortController().signal,send);
  assert.equal(count,1);
  assert(!out.ok && out.error.includes('付费会员'));
});
