import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';

type EventName = 'block_copy' | 'block_cli_copy' | 'snippet_copy';

interface BlockProps {
  title?: string;
  category?: string;
  code: string;
  eventName: EventName;
}

export const useCopyToClipboard = (block: BlockProps) => {
  const { code } = block;
  const [busy, setBusy] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const [copied, setCopied] = useState(false);

  const copy = async (e: React.MouseEvent<HTMLButtonElement, MouseEvent>) => {
    e.preventDefault();
    if (busy || !code) return;
    clearTimeout(timer.current);
    setCopied(false);
    setBusy(true);
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      timer.current = setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error('复制失败，请重试或手动复制。');
    } finally {
      setBusy(false);
    }
  };

  return { copied, copy, busy };
};
