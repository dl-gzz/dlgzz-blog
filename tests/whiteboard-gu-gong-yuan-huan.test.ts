import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import configLib from '../public/courseware/gu-gong-yuan-huan/config.js';
import model from '../public/courseware/gu-gong-yuan-huan/model.js';
import {
  buildAssistantRequest,
} from '../src/components/own-whiteboard/assistant/logic';
import {
  buildStandaloneCoursewareHtml,
  coursewareForShape,
  coursewareWhiteboardHref,
  getCourseware,
  prepareCoursewareBoard,
} from '../src/components/own-whiteboard/core/courseware';
import { findPublishedCourseware } from '../src/lib/courseware-catalog';
import { createDocument } from '../src/components/own-whiteboard/core/model';

test('gu-gong-yuan-huan is registered in whiteboard courseware catalog with article and static files', () => {
  const product = getCourseware('gu-gong-yuan-huan');
  assert.ok(product);
  assert.equal(product.title, '故宫修复台 · 青玉圆环');
  assert.equal(product.entryHref, '/courseware/gu-gong-yuan-huan/index.html');
  assert.equal(
    coursewareWhiteboardHref(product),
    '/whiteboard?courseware=gu-gong-yuan-huan'
  );

  const dir = new URL('../public/courseware/gu-gong-yuan-huan/', import.meta.url);
  for (const file of ['index.html', 'lesson.css', 'lesson.js', 'model.js', 'config.js', 'cover.svg']) {
    assert.ok(existsSync(new URL(file, dir)), `missing ${file}`);
  }

  const articlePath = new URL(`../content${product.articleHref}.zh.mdx`, import.meta.url);
  assert.ok(existsSync(articlePath), 'missing blog article');
  const article = readFileSync(articlePath, 'utf8');
  assert.match(article, /<CoursewareLaunch id="gu-gong-yuan-huan" \/>/);

  const board = prepareCoursewareBoard(createDocument(), product, { w: 1200, h: 800 });
  const card = board.document.pages[0].shapes.find((s) => s.id === board.shapeId);
  assert.ok(card);
  assert.equal(coursewareForShape(card)?.id, 'gu-gong-yuan-huan');
});

test('Qing-Jade Bi Disc textbook example computes accurate ring area and eccentric area invariance', () => {
  const s = model.initialState(13.15, 2.7, 'qingyu');
  const data = model.readout(s, 3.14);
  assert.equal(data.D, 26.3);
  assert.equal(data.d, 5.4);
  assert.equal(data.ringAreaRounded1, 520.1);
  assert.equal(data.isEccentric, false);

  // Moving inner hole off-center keeps ring area 100% invariant
  const moved = model.setOffset(s, 4.5, -3.2);
  const movedData = model.readout(moved, 3.14);
  assert.equal(movedData.isEccentric, true);
  assert.equal(movedData.ringArea, data.ringArea);
});

test('evaluateAnswer detects π(R-r)² trap, diameter trap, and passes accurate answers', () => {
  const cfg = configLib.defaultConfig();
  const m1 = cfg.missions[0]; // D=26.3, d=5.4 -> ~520.1

  // Correct answer
  assert.equal(model.evaluateAnswer('520.1', m1).passed, true);

  // Classic wrong formula π(R - r)² = 3.14 * 10.45² ≈ 342.9
  const wrongTrap = model.evaluateAnswer('342.9', m1);
  assert.equal(wrongTrap.passed, false);
  assert.match(wrongTrap.feedback, /错法/);

  // Forgot to divide diameter by 2: 3.14 * (26.3² - 5.4²) ≈ 2080.3
  const diameterTrap = model.evaluateAnswer('2080.3', m1);
  assert.equal(diameterTrap.passed, false);
  assert.match(diameterTrap.feedback, /除以 2/);

  // Mission 3: innerR=4, ringWidth=5 => outerR=9 => 3.14 * (81 - 16) = 204.1
  assert.equal(model.evaluateAnswer('204.1', cfg.missions[2]).passed, true);
});

test('offline HTML packaging neutralizes script-closing injection and builds cross-agent prompt pack', () => {
  const dir = new URL('../public/courseware/gu-gong-yuan-huan/', import.meta.url);
  const templateHtml = readFileSync(new URL('index.html', dir), 'utf8');
  const css = readFileSync(new URL('lesson.css', dir), 'utf8');
  const configJs = readFileSync(new URL('config.js', dir), 'utf8');
  const modelJs = readFileSync(new URL('model.js', dir), 'utf8');
  const lessonJs = readFileSync(new URL('lesson.js', dir), 'utf8');

  const cfg = configLib.normalizeConfig(
    { title: '故宫圆环</script><img src=x onerror=alert(1)>' },
    configLib.defaultConfig()
  );
  const standalone = buildStandaloneCoursewareHtml(
    templateHtml,
    { css, configJs, modelJs, lessonJs },
    cfg,
    (value) => (value && typeof value === 'object' ? (value as Record<string, unknown>) : null)
  );
  assert.doesNotMatch(standalone, /<img src=x onerror=/i);
  assert.match(standalone, /Content-Security-Policy/);

  const pack = configLib.buildAgentPromptPack(cfg);
  assert.match(pack, /π\(R² − r²\)/);
  assert.match(pack, /DeepSeek/);
});

test('gu-gong-yuan-huan is discoverable by search terms and provides remix teaching points to whiteboard assistant', () => {
  assert.deepEqual(
    findPublishedCourseware('圆环').map(({ id }) => id),
    ['gu-gong-yuan-huan']
  );
  assert.deepEqual(
    findPublishedCourseware('圆盘').map(({ id }) => id),
    ['gu-gong-yuan-huan']
  );

  const product = getCourseware('gu-gong-yuan-huan')!;
  const board = prepareCoursewareBoard(createDocument(), product, { w: 1200, h: 800 });
  const shapes = board.document.pages[0].shapes;
  const card = shapes.find((s) => s.id === board.shapeId)!;

  const req = buildAssistantRequest(
    [{ role: 'user', content: '把情境改成校园环形花坛，外半径 12 米、内半径 5 米' }],
    [card],
    [],
    card.id
  );
  const materialMsg = req.messages.find((m) => m.content.includes('本轮选中材料快照'))!;
  assert.match(materialMsg.content, /gu-gong-yuan-huan/);
  assert.match(materialMsg.content, /鎏金卡尺/);
});
