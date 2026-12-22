import {policies,disabled} from '@/lib/cms-resources';
import { serveWorkBuddySkill } from '@/lib/workbuddy-skill-install';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
 if(disabled(await policies(),'skill:workbuddy-automation'))return new Response(null,{status:404});
  return serveWorkBuddySkill(request);
}
