'use client';

import { useCallback, useEffect, useMemo, useRef } from 'react';
import useWorkBuddyCompletion from './useWorkBuddyCompletion';
import { useWorkbenchCredential } from './assistant/WorkbenchCredential';
import { buildStandaloneCoursewareHtml } from './core/courseware';
import { downloadBlob } from './core/export';
import {
  WORKBUDDY_DIR, WORKBUDDY_ID, isWorkBuddyFrameEvent, requestWorkBuddyReply,
  workBuddyConfig, workBuddyMessages, workBuddyStatus,
} from './core/workbuddy-frame';

/** Mount only for the registered original, never for generated HTML. Because
 * this sandbox has an opaque origin, postMessage must use '*' for delivery;
 * the source window, null origin and fixed courseware ID are all checked.
 */
export default function WorkBuddyLessonFrame({ title, config }: { title: string; config?: unknown }) {
  const frame = useRef<HTMLIFrameElement>(null);
  useWorkBuddyCompletion(frame, WORKBUDDY_ID);
  const { value, owner, loading } = useWorkbenchCredential();
  const current = useMemo(() => workBuddyConfig(config), [config]);
  const credential = useMemo(() => ({ value, owner, loading }), [value, owner, loading]);
  const status = useMemo(() => workBuddyStatus(credential), [credential]);
  const syncConfig = useCallback(() => {
    frame.current?.contentWindow?.postMessage(current
      ? { type: 'courseware:preview-config', config: current }
      : { type: 'courseware:restore-default' }, '*');
  }, [current]);
  useEffect(syncConfig, [syncConfig]);
  useEffect(() => { frame.current?.contentWindow?.postMessage(status, '*'); }, [status]);

  useEffect(() => {
    const life = new AbortController();
    let busy = false;
    let exporting = false;
    const handled = new Set<string>();
    const onMessage = async (event: MessageEvent) => {
      const child = frame.current?.contentWindow;
      if (!child || !isWorkBuddyFrameEvent(event, child)) return;
      const d = event.data;
      if (!d || typeof d !== 'object' || Array.isArray(d) || d.coursewareId !== WORKBUDDY_ID) return;
      const currentChild = () => !life.signal.aborted && child === frame.current?.contentWindow;
      const reply = (data: Record<string, unknown>) => {
        if (currentChild()) child.postMessage({ coursewareId: WORKBUDDY_ID, ...data }, '*');
      };
      if (d.type === 'courseware:ai-status-request') { reply(status); return; }
      const id = d.requestId;
      if (typeof id !== 'string' || handled.has(id)) return;
      if (d.type === 'courseware:ai-request') {
        if (!/^ai_[a-z0-9_]{1,48}$/.test(id)) return;
        const respond = (payload: Record<string, unknown>) =>
          reply({ type: 'courseware:ai-result', requestId: id, ...payload });
        const messages = workBuddyMessages(d);
        if (!messages || busy) {
          respond({ ok: false, error: busy ? '上一条请求尚未完成。' : '课件任务无效，请检查长度和任务设置。' });
          return;
        }
        if (handled.size >= 64) handled.delete(handled.values().next().value!);
        handled.add(id);
        busy = true;
        try {
          const result = await requestWorkBuddyReply(messages, credential,
            AbortSignal.any([life.signal, AbortSignal.timeout(60_000)]));
          if (!result.ok) respond(result);
          else respond({
            ok: true, provider: 'deepseek', providerLabel: 'DeepSeek', message: result.message,
            result: {
              reply: result.message, steps: [], workspaceFiles: [],
              artifactFile: { name: 'WorkBuddy-对话整理.md', preview: result.message,
                size: Math.max(1, Math.ceil(new Blob([result.message]).size / 1024)) + ' KB' },
            },
          });
        } finally { busy = false; }
        return;
      }
      if (d.type !== 'courseware:export-request' || !/^exp_[a-z0-9_]{1,48}$/.test(id)) return;
      const respond = (ok: boolean, detail: string) => reply({
        type: 'courseware:export-result', requestId: id, ok, ...(ok ? { message: detail } : { error: detail }),
      });
      if (exporting) { respond(false, '正在打包，请稍候再试。'); return; }
      const basename = (typeof d.filename === 'string' ? d.filename.slice(0, 120) : WORKBUDDY_ID)
        .replace(/[\\/:*?"<>|\x00-\x1f\u202a-\u202e\u2066-\u2069]/g, '-').trim().slice(0, 64) || WORKBUDDY_ID;
      exporting = true;
      try {
        if (d.format === 'markdown' && typeof d.markdown === 'string' && d.markdown.length <= 96_000) {
          downloadBlob(new Blob([d.markdown], { type: 'text/markdown;charset=utf-8' }),
            basename.endsWith('.md') ? basename : basename + '.md');
        } else if (d.format === 'html' && workBuddyConfig(d.config)) {
          const signal = AbortSignal.any([life.signal, AbortSignal.timeout(15_000)]);
          const [template, css, configJs, modelJs, lessonJs] = await Promise.all(
            ['index.html','lesson.css','config.js','model.js','lesson.js'].map(async (name) => {
              const res = await fetch(WORKBUDDY_DIR + '/' + name, { credentials: 'omit', signal, redirect: 'error' });
              if (!res.ok) throw new Error('asset');
              return res.text();
            }));
          if (!currentChild()) return;
          const html = buildStandaloneCoursewareHtml(template, { css, configJs, modelJs, lessonJs }, d.config, workBuddyConfig);
          downloadBlob(new Blob([html], { type: 'text/html;charset=utf-8' }),
            basename.endsWith('.html') ? basename : basename + '.html');
        } else {
          respond(false, '不支持的导出格式或课件配置。');
          return;
        }
        respond(true, '已提交下载。');
      } catch { respond(false, '课件打包失败，请重试。'); }
      finally { exporting = false; }
    };
    window.addEventListener('message', onMessage);
    return () => { life.abort(); window.removeEventListener('message', onMessage); };
  }, [credential, status]);

  return <iframe ref={frame} title={title} src={WORKBUDDY_DIR + '/index.html'}
    sandbox="allow-scripts" allowFullScreen referrerPolicy="no-referrer"
    onLoad={() => { syncConfig(); frame.current?.contentWindow?.postMessage(status, '*'); }}
    style={{ width: '100%', height: '100%' }} />;
}
