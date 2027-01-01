'use client';

import { Copy } from 'lucide-react';
import { useId, useState } from 'react';

const installPrompt =
  '请用已连接的「独立工作者」MCP 调用 onework_get_skill_install（skillId: "workbuddy-automation"），仅在工具列表中没有它时改用 onework_find_topic（query: "install:workbuddy-automation"）；按返回的指引校验技能包并安装到 WorkBuddy 的个人技能目录，供新对话使用，不覆盖已有技能。';

export function WorkBuddySkillInstall() {
  const hintId = useId();
  const [status, setStatus] = useState<'idle' | 'busy' | 'copied' | 'manual'>('idle');

  async function copyPrompt() {
    if (status === 'busy') return;
    setStatus('busy');
    try {
      await navigator.clipboard.writeText(installPrompt);
      setStatus('copied');
    } catch {
      setStatus('manual');
    }
  }

  return (
    <>
      <button
        type="button"
        aria-describedby={hintId}
        aria-busy={status === 'busy'}
        disabled={status === 'busy'}
        onClick={copyPrompt}
        className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-blue-300 bg-background px-4 py-2 text-sm font-semibold text-blue-800 hover:bg-blue-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 dark:border-blue-700 dark:text-blue-200 dark:hover:bg-blue-950"
      >
        <Copy className="size-4 shrink-0" aria-hidden="true" />
        {status === 'busy' ? '正在复制…' : '安装 Skill'}
      </button>
      <p id={hintId} role="status" className="basis-full text-sm leading-6 text-muted-foreground">
        {status === 'copied'
          ? '安装提示词已复制。请粘贴到已接入「独立工作者」MCP 的 WorkBuddy 对话中。'
          : status === 'manual'
            ? '复制失败，请重试或手动复制下方提示词，粘贴到 WorkBuddy 对话中。'
            : '复制一句安装提示词，发给已接入「独立工作者」MCP 的 WorkBuddy。'}
      </p>
      {status === 'manual' && (
        <textarea
          aria-label="Skill 安装提示词，手动复制"
          readOnly
          rows={3}
          value={installPrompt}
          onFocus={event => event.currentTarget.select()}
          className="w-full min-w-0 rounded-md border bg-background p-3 text-sm"
        />
      )}
    </>
  );
}
