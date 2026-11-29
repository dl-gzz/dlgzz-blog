'use client';

import { useRef } from 'react';
import useWorkBuddyCompletion from './useWorkBuddyCompletion';

/** The simulation only gets a completion bridge, not the first lesson's
 * privileged AI, credentials or file-export bridge. */
export default function WorkBuddyAutomationFrame({ title }: { title: string }) {
  const frame = useRef<HTMLIFrameElement>(null);
  useWorkBuddyCompletion(frame, 'workbuddy-automation');
  return <iframe ref={frame} title={title} src="/courseware/workbuddy-automation/index.html"
    sandbox="allow-scripts" allowFullScreen referrerPolicy="no-referrer"
    style={{ width: '100%', height: '100%' }} />;
}
