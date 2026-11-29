// Runs the shipped HTML inside a whiteboard-like iframe, without paid AI or a live analytics site.
// Run with: node --test tests/whiteboard-workbuddy-completion.test.mjs (CHROME_BIN is optional).
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const chrome = [
  process.env.CHROME_BIN,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
].find((path) => path && existsSync(path));
const courseware = process.env.WORKBUDDY_COURSEWARE_DIR ||
  fileURLToPath(new URL('../public/courseware/', import.meta.url));

// This function runs in Chrome, with a real child window and real DOM event handlers.
async function runLesson(kind) {
  const id = kind === 'automation' ? 'workbuddy-automation' : 'workbuddy-first-task';
  const frame = document.querySelector('iframe');
  const completions = [];
  window.addEventListener('message', ({ source, data }) => {
    if (source === frame.contentWindow && data?.type === 'courseware:sensor' &&
        data.event === 'courseware_complete' && data.coursewareId === id) completions.push(data.detail);
  });
  const loaded = new Promise((resolve) => frame.addEventListener('load', resolve, { once: true }));
  frame.src = '/courseware/' + id + '/index.html';
  await loaded;
  const el = (selector) => {
    const result = frame.contentDocument.querySelector(selector);
    if (!result) throw new Error('Missing control: ' + selector);
    return result;
  };
  const click = (selector) => el(selector).click();
  const tick = () => new Promise((resolve) => setTimeout(resolve, 20));
  const check = async (expected, label) => {
    await tick(); // deliver the lesson's actual postMessage to this iframe host
    if (completions.length !== expected) {
      throw new Error(label + ': expected ' + expected + ', received ' + completions.length);
    }
  };
  const host = async (data) => { frame.contentWindow.postMessage(data, location.origin); await tick(); };
  const send = () => {
    el('#task-input').value = '请整理这份教学提纲';
    el('#task-input').dispatchEvent(new Event('input', { bubbles: true }));
    click('#btn-send');
  };
  const reachQuiz = () => {
    click('#quick-add-template');
    click('#btn-trial-first');
    click('#btn-fast-forward');
    click('#btn-pc-power');
    click('#btn-fast-forward');
    click('#btn-pc-power');
    if (el('#safety-quiz').hidden) throw new Error('Quiz is not available');
  };
  const correct = () => click('[data-quiz="copy_and_trial"]');
  const wrong = () => click('[data-quiz="hourly_overwrite"]');
  if (kind === 'automation') {
    reachQuiz(); wrong(); await check(0, 'Wrong answer');
    correct(); await check(1, 'First correct answer');
    correct(); wrong(); correct(); click('#quick-open-logs'); await check(1, 'Revisiting the quiz');
    await host({ type: 'courseware:preview-config', config: { title: '试览' } });
    await host({ type: 'courseware:restore-default' });
    reachQuiz(); correct(); await check(1, 'Restoring config in the same exercise');
    click('#reset'); reachQuiz(); correct(); correct(); await check(2, 'Next exercise');
  } else {
    click('#btn-new-task'); await check(0, 'New task without sending');
    send(); await check(0, 'First send');
    if (kind === 'new-task') click('#btn-new-task'); else send();
    await check(1, kind + ' completion');
    send(); send(); click('#btn-new-task'); await check(1, 'More work in completed exercise');
    click('[data-jump="5"]'); click('#btn-new-task'); await check(1, 'Revisiting a step');
    await host({ type: 'courseware:restore-default' });
    send(); send(); await check(1, 'Restoring config in the same exercise');
    click('#reset'); send(); send(); await check(2, 'Next exercise');
  }
}

let server, origin;
before(async () => {
  if (!chrome) return;
  server = createServer(async (req, res) => {
    const path = req.url;
    if (/^\/(automation|new-task|follow-up)$/.test(path)) {
      const script = '(' + runLesson + ')(' + JSON.stringify(path.slice(1)) +
        ').then(()=>{document.querySelector("output").textContent="PASS"}, ' +
        'e=>{document.querySelector("output").textContent=e.message})';
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.end('<!doctype html><iframe></iframe><output>PENDING</output><script>' + script + '</script>');
      return;
    }
    const file = /^\/courseware\/(workbuddy-(?:automation|first-task))\/(index\.html|lesson\.css|(?:config|model|lesson)\.js)$/.exec(path);
    if (!file) { res.writeHead(404).end(); return; }
    const type = file[2].endsWith('.js') ? 'application/javascript' : file[2].endsWith('.css') ? 'text/css' : 'text/html';
    try {
      const content = await readFile(join(courseware, file[1], file[2]));
      res.writeHead(200, { 'Content-Type': type + '; charset=utf-8' }).end(content);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = 'http://127.0.0.1:' + server.address().port;
});
after(async () => { if (server) await new Promise((resolve) => server.close(resolve)); });

for (const scenario of ['automation', 'new-task', 'follow-up']) {
  test('WorkBuddy completion per exercise: ' + scenario, {
    skip: !chrome && 'Set CHROME_BIN to a Chrome or Chromium executable',
  }, async () => {
    const profile = await mkdtemp(join(tmpdir(), 'owb-chrome-test-'));
    try {
      const { stdout } = await promisify(execFile)(chrome, [
        '--headless=new', '--disable-background-networking', '--disable-extensions', '--no-first-run',
        '--user-data-dir=' + profile, '--virtual-time-budget=5000', '--dump-dom', origin + '/' + scenario,
      ], { timeout: 20000 });
      assert.equal(/<output>([^<]*)<\/output>/.exec(stdout)?.[1], 'PASS');
    } finally { await rm(profile, { recursive: true, force: true, maxRetries: 3 }); }
  });
}
