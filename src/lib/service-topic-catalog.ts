import { quoteCode, quoteTitle } from './quote-local/spec';
import { coursewareWhiteboardHref, getCourseware } from './courseware-catalog';
import workbuddyAutomation from '../../content/service-topics/workbuddy-automation.json';

type ResourceType = 'article' | 'video' | 'whiteboard' | 'skill';
type Link = { title: string; href: string };
type TopicResource = { type: ResourceType; title: string; url: string };
type Topic = {
  id: string; title: string; code?: string;
  aliases: readonly string[]; keywords: readonly string[]; context: readonly string[];
  article?: Link; video?: Link; coursewareId?: string; skill?: Link;
};

// A topic is a public, authored episode, NOT a search across private files or a
// list of everything branded WorkBuddy. Add video/skill links only after release.
const topics: readonly Topic[] = [workbuddyAutomation, {
 id:'quote-local',title:quoteTitle,code:quoteCode,
 aliases:['报价小程序','询价小程序','批发报价','自助报价','onework-quote','quote-local','定制询盘'],
 keywords:['报价','询盘'],context:['微信','小程序','客户','模板','独立工作者','报价单','服务','租赁'],
 article:{title:'D001 · 报价小程序，让客户自己算一张报价单',href:'/blog/quote-local'},coursewareId:'quote-local',
 skill:{title:'会员下载 · 报价小程序原版 ZIP',href:'/api/quote-local?download'}
}, {
 id:'mono-local',title:'独立工作者 · 黑白极简',aliases:['黑白极简','公众号排版'],keywords:['排版'],context:['公众号','独立工作者'],
 article:{title:'独立工作者 · 黑白极简',href:'/blog/mono-local'},coursewareId:'mono-local'
}];

const normalize = (s: string) => s.normalize('NFKC').toLowerCase().replace(/[\s\p{P}]+/gu, '');

function matches(topic: Topic, raw: string) {
  // Match whole video IDs only. D0010, AD001 and unknown IDs must not fall back to a title.
  const ids = Array.from(raw.normalize('NFKC').matchAll(/(?<![a-z0-9])d\s*(\d+)(?![a-z0-9])/gi),
    m => 'D' + m[1].padStart(3, '0'));
  if (ids.length) return ids.length === 1 && ids[0] === topic.code;
  const query = normalize(raw);
  if (!query) return false;
  if (topic.aliases.some(alias => query.includes(normalize(alias)))) return true;
  const words = topic.keywords.map(normalize);
  if (!words.some(word => query.includes(word))) return false;
  if (topic.context.some(context => query.includes(normalize(context)))) return true;
  // Also accept a short conversational lookup without granting a broad match
  // to unrelated named domains such as “家庭自动化”.
  return raw.split(/[？?！!，,。;；\n]/u).some(clause => {
    const core = normalize(clause)
      .replace(/^(?:请问|请|今天|这期|本期|我想了解|想了解|我想知道|想知道|如何|怎么|怎样|做|使用)+/u, '')
      .replace(/(?:怎么做|怎么办|如何做|怎么用|如何使用|的那期|那期|呢|呀|啊)$/u, '');
    return words.includes(core);
  });
}

function publicLink(link: Link, origin: string) {
  const url = new URL(link.href, origin);
  const siteRelative = /^\/(?!\/)/.test(link.href) && url.origin === new URL(origin).origin;
  if (!link.title.trim() || (!siteRelative && !/^https:\/\//i.test(link.href)) || url.username || url.password) {
    throw new Error('Topic resource must have a title and a published site path or HTTPS URL');
  }
  return url.href;
}

export function topicResources(topic: Topic, origin: string) {
  const resources: TopicResource[] = [];
  for (const type of ['article', 'video', 'whiteboard', 'skill'] as const) {
    if (type === 'whiteboard') {
      const lesson = getCourseware(topic.coursewareId);
      if (lesson) resources.push({ type, title: lesson.title, url: new URL(coursewareWhiteboardHref(lesson), origin).href });
    } else {
      const link = topic[type];
      if (link) resources.push({ type, title: link.title, url: publicLink(link, origin) });
    }
  }
  return resources;
}

export function findServiceTopics(query: string | undefined, origin: string) {
  return topics.filter(topic => query === undefined || matches(topic, query)).map(topic => ({
    id: topic.id, title: topic.title, ...(topic.code ? {code: topic.code} : {}), resources: topicResources(topic, origin),
  }));
}
