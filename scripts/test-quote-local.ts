import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { GET } from '@/app/api/quote-local/route';
import { quoteCode } from '@/lib/quote-local/spec';

export async function verifyQuoteRelease(data: Record<string, unknown>) {
  assert.equal(data.skillName, 'onework-quote');
  assert.equal(data.chargedCalls, 0);
  assert.equal(data.code, quoteCode.replace('D001','D01'));
  assert.equal(data.mode, 'install');
  assert.ok(!('task' in data));
  assert.match(String(data.instructions), /已帮你安装/);
  const url = new URL(String(data.url));
  const response = await GET(new Request(url));
  assert.equal(response.status, 200);
  const body = await response.text();
  assert.equal(createHash('sha256').update(body).digest('hex'), data.sha256);
  assert.doesNotMatch(
    body,
    /数字桂盟|wx[0-9a-f]{16}|https?:\/\/(?!(?:open\.feishu\.cn\/open-apis|commons\.wikimedia\.org\/wiki\/File:))|\/Users\/|(?:cli_|['"](?:tbl|vew))[a-zA-Z0-9]{10,}/
  );
  url.searchParams.set('sig', '0'.repeat(64));
  assert.equal((await GET(new Request(url))).status, 403);
  const dir = mkdtempSync(join(tmpdir(), 'quote-test-'));
  try {
    const script = join(dir, 'quote.mjs');
    const skills = join(dir, 'skills');
    const installed = join(skills, 'onework-quote', 'quote.mjs');
    const exec = (args: string[], ok = true) => {
      const result = spawnSync(process.execPath, args, {
        encoding: 'utf8',
        cwd: dir,
        env: { HOME: dir, NODE_ENV: 'test' },
      });
      if (!ok) {
        assert.notEqual(result.status, 0);
        return;
      }
      assert.equal(result.status, 0, result.stderr);
      return JSON.parse(result.stdout);
    };
    writeFileSync(script, body);
    exec([script, 'skill', skills]);
    const kit = join(skills, 'onework-quote');
    assert.equal(data.sourceDirectory, 'source/');
    assert.equal(data.version, '3.0.0');
    for (const f of ['业务逻辑.md','修改指南.md','接口说明.md','验收标准.md']) {
      assert.ok(readFileSync(join(kit,f),'utf8').length > 150);
    }
    const master = join(kit, 'source');
    const copy = join(dir, 'custom-store');
    const home = 'miniprogram/pages/intro/intro.wxml';
    const original = readFileSync(join(master, home), 'utf8');
    exec([installed,'fork',copy]);
    exec([installed,'fork',copy],false);
    exec([installed,'fork',join(master,'nested')],false);
    assert.equal(readFileSync(join(copy,home),'utf8'),original);
    const customTag = '仅副本 · 3 箱起批';
    writeFileSync(join(copy,home),original.replace('快速报价',customTag));
    const preview = join(dir,'forked.html');
    exec([installed,'preview',copy,preview]);
    exec([installed,'preview',copy,preview],false);
    assert.ok(readFileSync(preview,'utf8').includes(customTag));
    assert.equal(readFileSync(join(master,home),'utf8'),original);
    assert.ok(!readFileSync(join(master,'preview.html'),'utf8').includes(customTag));
    assert.doesNotMatch(readFileSync(preview,'utf8'),/FEISHU_APP_SECRET|createInquiryRecord/);
    const time = statSync(installed).mtimeMs;
    exec([script, 'skill', skills], false);
    const examples = exec([installed, 'list']);
    for (const [name, expected] of Object.entries({
      wholesale: 80650,
      rental: 25000,
      custom: null,
    })) {
      const output = join(dir, name);
      const { result } = exec([installed, 'run', name, output]);
      assert.equal(result.totalCents, expected);
      if (expected === null) assert.equal(result.summary, '待人工报价');
      const sample = readFileSync(join(output, 'sample.json'), 'utf8');
      assert.deepEqual(JSON.parse(sample), result);
      const read = (f: string) => readFileSync(join(output, f), 'utf8');
      if (name === 'wholesale') {
        const pages = JSON.parse(read('miniprogram/app.json')).pages;
        assert.deepEqual(pages, ['pages/intro/intro','pages/index/index','pages/product/product']);
        for (const page of pages) {
          for (const ext of ['wxss', 'wxml', 'js']) assert.ok(read('miniprogram/'+page+'.'+ext).length);
        }
        assert.equal(JSON.parse(read('project.config.json')).appid, 'touristappid');
        assert.match(read('miniprogram/data/store.js'), /"cloudEnvId": ""/);
        assert.match(read('preview.html'), /试算示例/);
        const [beforeScript] = read('preview.html').split('<script>');
        assert.match(beforeScript, /id="catalog-snapshot"/);
        assert.ok(beforeScript.includes(result.summary));
        assert.match(beforeScript, /connect-src 'none'/);
        assert.doesNotMatch(beforeScript, /(?:script-src|default-src) |<script src=/);
        assert.doesNotMatch(read('preview.html'), /<script[^>]* src=/i);
        assert.match(read('miniprogram/pages/index/index.js'), /showShareImageMenu/);
        assert.match(read('cloudfunctions/quotation/feishu.js'), /FEISHU_APP_SECRET/);
      } else assert.match(read('preview.html'), /自助报价/);
      exec([installed, 'run', name, output], false);
      assert.equal(sample, readFileSync(join(output, 'sample.json'), 'utf8'));
    }
    const input = join(dir, 'config.json');
    function check(config: unknown, ok: boolean) {
      writeFileSync(input, JSON.stringify(config));
      return exec([installed, 'check', input], ok);
    }
    const tea = {
      title: '茶叶批发',
      mode: 'fixed',
      fields: [],
      items: [{ name: '红茶', unit: '盒', cents: 6800 }],
      sample: { quantities: [2], answers: [] },
    };
    assert.equal(check(tea, true).totalCents, 13600);
    const shop = {
      ...tea,
      title: '果满仓 · 干果批发',
      items: [
        { name: '开心果', unit: '箱', cents: 16800, kg: 5 },
        { name: '腰果', unit: '箱', cents: 12650, kg: 4 },
        { name: '葡萄干', unit: '袋', cents: 3500, kg: 1 },
      ],
      fields: ['提货日期', '提货方式'],
      sample: { quantities: [3, 5, 4], answers: ['周五', '自提'] },
    };
    assert.equal(check(shop, true).totalCents, 127650);
    const fruit = join(dir, 'fruit');
    exec([installed, 'run', input, fruit]);
    const catalog = readFileSync(join(fruit, 'miniprogram/data/catalog.js'), 'utf8');
    assert.equal(catalog, readFileSync(join(fruit, 'cloudfunctions/quotation/catalog.js'), 'utf8'));
    assert.match(catalog, /"quoteUnit": "袋"/);
    for (const id of [1, 2, 3]) {
      const photo = join(fruit, 'miniprogram/assets/p' + id + '.jpg');
      assert.ok(statSync(photo).size > 1000);
      assert.ok(readFileSync(join(fruit, 'preview.html'), 'utf8').includes(readFileSync(photo).toString('base64')));
    }
    check({ ...shop, items: [{ ...shop.items[0], kg: -1 }], sample: {...shop.sample, quantities: [1]} }, false);
    check({ ...tea, sample: { quantities: [-1], answers: [] } }, false);
    check({ ...tea, sample: { quantities: [0.5], answers: [] } }, false);
    check({ ...tea, token: 'do not embed' }, false);
    check(
      { ...examples.rental, sample: { ...examples.rental.sample, days: 0 } },
      false
    );
    check(
      {
        ...examples.custom,
        sample: { ...examples.custom.sample, answers: ['', '单色', '周五'] },
      },
      false
    );
    writeFileSync(join(master,home), 'local edit');
    exec([installed,'fork',join(dir,'modified')],false);
    assert.equal(readFileSync(join(master,home),'utf8'),'local edit');
    assert.equal(statSync(installed).mtimeMs, time);
    assert.equal(readFileSync(installed, 'utf8'), body);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
