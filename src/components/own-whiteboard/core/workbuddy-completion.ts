export type WorkBuddyPractice = 'workbuddy-first-task' | 'workbuddy-automation';

/** Only an authored sandbox may count its own completed practice. Never relay
 * the child's payload, URL, text, or credentials to the server. */
export function isPracticeCompletion(
  event: Pick<MessageEvent, 'source' | 'origin' | 'data'>,
  child: Window | null | undefined, courseware: WorkBuddyPractice
) {
  const d: unknown = event.data;
  return Boolean(child && event.source === child && event.origin === 'null' &&
    d && typeof d === 'object' && !Array.isArray(d) &&
    'type' in d && d.type === 'courseware:sensor' &&
    'event' in d && d.event === 'courseware_complete' &&
    'coursewareId' in d && d.coursewareId === courseware);
}

export async function reportPracticeCompletion(
  courseware: WorkBuddyPractice, request: typeof fetch = fetch,
  pause = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms))
) {
  // The server deduplicates this UUID even if a write succeeded while its
  // response was lost. A new practice gets a new UUID, never a user identifier.
  const body = JSON.stringify({
    event: 'courseware_complete', targetId: courseware, attemptId: crypto.randomUUID(),
  });
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await request('/api/analytics/sensor', {
        method: 'POST', credentials: 'same-origin', redirect: 'error',
        headers: { 'Content-Type': 'application/json' }, keepalive: true, body,
        signal: AbortSignal.timeout(6_000),
      });
      if (res.ok || (res.status < 500 && res.status !== 429 && res.status !== 408)) return;
    } catch { /* lost response or unavailable connection; retry this attempt */ }
    if (attempt < 2) await pause(500 * (attempt + 1));
  }
}
