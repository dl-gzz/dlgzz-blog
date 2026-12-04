import assert from 'node:assert/strict';
import test from 'node:test';
import automation from '../content/service-topics/workbuddy-automation.json';
import { findServiceTopics, topicResources } from '../src/lib/service-topic-catalog';

const origin = 'https://example.org';
test('one episode, even inside a question asking for several resource types', () => {
  for (const query of ['今天如何自动化？把这期的文章、视频、白板和 Skill 给我。', 'Work Buddy 的定时任务怎么用？']) {
    assert.deepEqual(findServiceTopics(query, origin).map(t => t.id), [automation.id]);
  }
  for (const query of ['家庭自动化', 'WorkBuddy 新建任务栏', '怎么做', '']) {
    assert.deepEqual(findServiceTopics(query, origin), []);
  }
});

test('only configured resources appear; a published video or Skill is added to the same topic', () => {
  const video = { title: 'Demo clip', href: 'https://video.example.org/watch/1' };
  const skill = { title: 'Example Skill', href: '/downloads/example.zip' };
  const resources = topicResources({...automation, video, skill}, origin);
  assert.deepEqual(resources.map(r => r.type), ['article', 'video', 'whiteboard', 'skill']);
  assert.equal(resources[1].url, video.href);
  assert.equal(resources[3].url, origin + skill.href);
  assert.deepEqual(topicResources({...automation, article: undefined, coursewareId: undefined, skill: undefined, video}, origin),
    [{type:'video', title:video.title, url:video.href}]);
  for (const href of ['file:///tmp/draft.mp4', '//other.example.org/clip', 'javascript:alert(1)']) {
    assert.throws(() => topicResources({...automation, video:{...video, href}}, origin));
  }
});

test('the automation episode exposes a durable guide, not a download credential', () => {
  const [topic] = findServiceTopics('小白这期 WorkBuddy 自动化', origin);
  assert.deepEqual(topic.resources.map(resource => resource.type), ['article', 'whiteboard', 'skill']);
  assert.equal(topic.resources.find(resource => resource.type === 'skill')?.url,
    origin + '/skill-guides/workbuddy-automation.md');
});
