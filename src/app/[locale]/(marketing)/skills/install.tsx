'use client';
import { useRef, useState } from 'react';
export function Install({ prompt }: { prompt: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [message, set] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => {
          set('');
          dialog.current?.showModal();
        }}
        className="rounded-xl bg-[#0071E3] px-8 py-4 font-semibold text-white hover:bg-blue-700"
      >
        安装 Skill
      </button>
      <dialog
        ref={dialog}
        aria-label="安装说明"
        className="fixed inset-0 m-auto w-[min(92vw,480px)] rounded-3xl bg-white p-7 text-[#23272f] shadow-xl backdrop:bg-black/40"
      >
        <button
          className="float-right text-sm"
          onClick={() => dialog.current?.close()}
        >
          关闭
        </button>
        <h2 className="mb-5 text-xl font-semibold">在 WorkBuddy 中安装</h2>
        <p className="mb-4 leading-7">
          先用有效会员账号连接独立工作者 MCP，再把下面这句话发给 WorkBuddy。
        </p>
        <a href="/onework" className="text-[#0066CC] underline">
          查看连接帮助
        </a>
        <input
          aria-label="安装口令"
          readOnly
          value={prompt}
          onFocus={(e) => e.target.select()}
          className="my-5 w-full rounded-xl border bg-transparent p-4"
        />
        <button
          className="w-full rounded-xl bg-[#0071E3] p-3 text-white"
          type="button"
          aria-busy={busy}
          disabled={busy || !prompt}
          onClick={async () => {
            if (busy) return;
            setBusy(true);
            set('');
            try {
              await navigator.clipboard.writeText(prompt);
              set('已复制，请粘贴到 WorkBuddy。');
            } catch {
              set('复制失败，请重试或手动复制上方口令。');
            } finally {
              setBusy(false);
            }
          }}
        >
          {busy ? '正在复制…' : '复制给 AI'}
        </button>
        <p role="status" className="my-3 text-sm">
          {message}
        </p>
        <p className="text-sm leading-6 text-muted-foreground">
          复制不代表安装完成。请核对客户端的文件校验结果，再开新对话试用。
        </p>
      </dialog>
    </>
  );
}
