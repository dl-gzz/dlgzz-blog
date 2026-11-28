import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyAssistantPlan, buildAssistantRequest, isolatedRemixHtml, parseAssistantPlan,
  selectRemixSource, shapeFingerprint,
} from '../src/components/own-whiteboard/assistant/logic';
import { createShape } from '../src/components/own-whiteboard/core/model';

function fixtures(coursewareId = 'workbuddy-first-task') {
  const source = { ...createShape('embed', 30, 40, {
    coursewareId, title: '老师的原课件', url: '/courseware/' + coursewareId + '/index.html',
    coursewareConfig: { routeLength: 100 },
  }), id: 'original' };
  const other = { ...createShape('note', 15, 30, { text: '不相关的材料' }), id: 'other' };
  return { source, other, shapes: [source, other] };
}
const html = '<main>练习 <button onclick="this.textContent=30">试一试</button></main>';
const copyOp = { action: 'create', type: 'preview_html', props: { html, title: '改好的版本' } };
const json = (...operations: unknown[]) => JSON.stringify({ summary: '预览方案', operations });
const point = { x: 0, y: 0 };

test('request-mode selection is frozen; WorkBuddy copy context is the actual five-step offline lesson, not planting data', () => {
  const { source, other } = fixtures();
  const selection = [source];
  assert.equal(selectRemixSource(selection, '把示例换成整理周报'), source.id);
  assert.equal(selectRemixSource(selection, '给我克隆一份'), source.id);
  assert.equal(selectRemixSource(selection, '这里有哪些模式？'), undefined);
  assert.equal(selectRemixSource(selection, '改动要求', source.id), source.id);
  assert.throws(() => selectRemixSource([], '帮我复制 WorkBuddy 课件'), /只选中一张/);
  assert.throws(() => selectRemixSource([source, other], '做个副本'), /只选中一张/);
  assert.throws(() => selectRemixSource(selection, '做个副本', other.id), /只选中一张/);
  const request = buildAssistantRequest([{role: 'user', content: '做一个周报练习'}], selection, [], source.id);
  assert.equal(request.purpose, 'courseware');
  const material = JSON.parse(request.messages[1].content.split('\n')[1])[0];
  assert.equal(material.courseware.id, 'workbuddy-first-task');
  assert.equal(material.courseware.workflow.length, 5);
  const workflow = material.courseware.workflow.join('\n');
  for (const token of ['Ask', 'Plan', '默认模式', '安全沙箱', '工作空间', '离线', '派工', '新建任务', '不串台']) {
    assert.ok((workflow + material.courseware.runtime).includes(token), token);
  }
  assert.equal(material.courseware.currentConfig, undefined);
  assert.doesNotMatch(JSON.stringify(request), /不相关的材料|routeLength/);
  assert.match(material.courseware.runtime, /不继承原件的真实模型桥/);
});

test('copy parsing/previews/discard are read-only, confirmed copy is an independent new HTML shape', () => {
  const { source, other, shapes } = fixtures();
  const before = structuredClone(shapes);
  const plan = parseAssistantPlan(json({ ...copyOp, props: {
    ...copyOp.props, remixedFromTitle: '模型伪造', url: 'https://invalid.example/',
  }}), [source], [source.id], source.id);
  assert.equal(plan.skipped, 0);
  assert.equal(plan.remixSourceId, source.id);
  assert.equal(plan.snapshots[source.id], shapeFingerprint(source));
  assert.equal(plan.operations.length, 1);
  assert.equal(plan.operations[0].props.html, html);
  // The preview uses only the proposed HTML in an isolated document; discarding needs no rollback.
  const preview = isolatedRemixHtml(String(plan.operations[0].props.html));
  assert.ok(preview.indexOf('Content-Security-Policy') < preview.indexOf('<main>'));
  assert.match(preview, /connect-src 'none'; frame-src 'none'/);
  assert.deepEqual(shapes, before);
  const result = applyAssistantPlan(structuredClone(plan), shapes, point);
  assert.equal(result.skipped, 0);
  assert.equal(result.createdIds.length, 1);
  assert.deepEqual(result.updatedIds, []);
  assert.deepEqual(result.shapes.slice(0, 2), before);
  assert.deepEqual(shapes, before);
  assert.strictEqual(result.shapes[0], source);
  assert.strictEqual(result.shapes[1], other);
  const copy = result.shapes[2];
  assert.notEqual(copy.id, source.id);
  assert.equal(copy.type, 'preview_html');
  assert.equal(copy.props.remixedFrom, source.id);
  assert.equal(copy.props.remixedFromTitle, source.props.title);
  assert.equal(copy.props.coursewareId, undefined);
  assert.equal(copy.props.url, undefined);
  assert.equal(copy.props.html, html);
  assert.deepEqual([copy.x, copy.y, copy.w, copy.h], [source.x + source.w + 48, source.y, 960, 620]);
  const later = applyAssistantPlan(plan, result.shapes, point);
  assert.deepEqual(later.shapes.slice(0, 3), result.shapes);
  assert.equal(later.shapes[3].x, copy.x);
  assert.ok(later.shapes[3].y >= copy.y + copy.h + 24);
  assert.equal(selectRemixSource([copy], '再做个副本'), copy.id);
});

test('any update (even normally permitted), wrong origin, mixed plan, malformed answer or ID override is rejected atomically', () => {
  const { source, other, shapes } = fixtures('zhi-shu-shi-yan');
  const before = structuredClone(shapes);
  const originalUpdate = { action: 'update', type: 'embed', id: source.id, props: { title: '别覆盖' } };
  const unrelatedUpdate = { action: 'update', type: 'note', id: other.id, props: { text: '不许改' } };
  const invalid = [
    json(originalUpdate), json(unrelatedUpdate), json(copyOp, originalUpdate), json(copyOp, unrelatedUpdate),
    json(copyOp, copyOp), json({ ...copyOp, id: source.id }),
    json({ ...copyOp, props: { ...copyOp.props, remixedFrom: other.id } }),
    json({ ...copyOp, remixedFrom: other.id }),
    json({ ...copyOp, endBinding: { shapeId: other.id } }),
    json({ ...copyOp, props: { title: '没有 HTML' } }),
    json({ ...copyOp, type: 'embed' }), json(), '模型没有返回方案', '{"operations":',
  ];
  for (const response of invalid) {
    const plan = parseAssistantPlan(response, shapes, [source.id], source.id);
    assert.equal(plan.operations.length, 0, response);
    assert.ok(plan.skipped > 0, response);
    const result = applyAssistantPlan(plan, shapes, point);
    assert.deepEqual(result.createdIds, []);
    assert.deepEqual(result.updatedIds, []);
    assert.deepEqual(result.shapes, before);
  }
  assert.deepEqual(shapes, before);
  // A normal, non-remix parameter update remains supported by the separate legacy flow.
  const regular = parseAssistantPlan(json(originalUpdate), [source], [source.id]);
  assert.deepEqual(applyAssistantPlan(regular, shapes, point).updatedIds, [source.id]);
});

test('confirmation revalidates persisted plan, origin and request-time snapshot; stale/deleted source is not retargeted', () => {
  const { source, other, shapes } = fixtures('zhi-shu-shi-yan');
  const plan = parseAssistantPlan(json({ ...copyOp, props: { ...copyOp.props, remixedFrom: source.id } }), [source], [source.id], source.id);
  const changed = { ...source, props: { ...source.props, title: '老师后来改过' } };
  for (const current of [[changed, other], [other]]) {
    const result = applyAssistantPlan(plan, current, point);
    assert.deepEqual(result.shapes, current);
    assert.ok(result.skipped > 0);
    assert.equal(result.createdIds.length, 0);
  }
  const forged = structuredClone(plan);
  forged.operations = [{ action: 'update', type: 'embed', id: source.id, props: { title: '替换原件' } }];
  const result = applyAssistantPlan(forged, shapes, point);
  assert.equal(result.createdIds.length, 0);
  assert.equal(result.updatedIds.length, 0);
  assert.deepEqual(result.shapes, shapes);
});
