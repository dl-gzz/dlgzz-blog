import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import model from '../public/courseware/workbuddy-first-task/model.js';
import { coursewareForShape, coursewareWhiteboardHref, getCourseware, prepareCoursewareBoard } from '../src/components/own-whiteboard/core/courseware';
import { createDocument } from '../src/components/own-whiteboard/core/model';

test('the WorkBuddy task-bar article opens its own registered lesson; reopening reuses the original', () => {
  const product = getCourseware('workbuddy-first-task');
  assert.ok(product);
  assert.equal(product.articleHref, '/blog/workbuddy-task-bar');
  assert.equal(coursewareWhiteboardHref(product), '/whiteboard?courseware=workbuddy-first-task');
  const article = readFileSync(new URL('../content/blog/workbuddy-task-bar.zh.mdx', import.meta.url), 'utf8');
  assert.match(article, /<CoursewareLaunch id="workbuddy-first-task" \/>/);
  for (const name of ['index.html', 'config.js', 'model.js', 'lesson.js', 'lesson.css', 'cover.svg']) {
    assert.ok(existsSync(new URL('../public/courseware/workbuddy-first-task/' + name, import.meta.url)));
  }
  const opened = prepareCoursewareBoard(createDocument(), product, { w: 1200, h: 800 });
  const reopened = prepareCoursewareBoard(opened.document, product, { w: 1200, h: 800 });
  assert.equal(reopened.shapeId, opened.shapeId);
  const shapes = reopened.document.pages.flatMap(page => page.shapes);
  assert.equal(shapes.length, 1);
  assert.equal(coursewareForShape(shapes[0])?.id, product.id);
});

test('WorkBuddy five-step task preserves choices and completes with an independent new conversation', () => {
  let state = model.initialState('task-bar');
  assert.equal(state.currentStep, 1);
  state = model.selectMode(state, 'plan');
  assert.equal(state.currentStep, 2);
  state = model.selectWorkspace(state, '周报');
  assert.equal(state.currentStep, 3);
  state = model.selectPermission(state, 'sandbox');
  state = model.selectModel(state, 'DeepSeek');
  assert.equal(state.currentStep, 4);
  state = model.sendMessage(model.setDraftPrompt(state, '整理本周工作重点'));
  assert.equal(state.currentStep, 5);
  assert.equal(state.completed, false);
  assert.equal(model.startNewChat(state).completed, true);
});
