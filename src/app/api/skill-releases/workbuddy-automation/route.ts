import { serveWorkBuddySkill } from '@/lib/workbuddy-skill-install';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export function GET(request: Request) {
  return serveWorkBuddySkill(request);
}
