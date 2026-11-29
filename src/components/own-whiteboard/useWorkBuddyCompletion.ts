'use client';

import { type RefObject, useEffect } from 'react';
import {
  isPracticeCompletion, reportPracticeCompletion, type WorkBuddyPractice,
} from './core/workbuddy-completion';

export default function useWorkBuddyCompletion(
  frame: RefObject<HTMLIFrameElement | null>, courseware: WorkBuddyPractice
) {
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (isPracticeCompletion(event, frame.current?.contentWindow, courseware)) {
        void reportPracticeCompletion(courseware).catch(() => undefined);
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [frame, courseware]);
}
