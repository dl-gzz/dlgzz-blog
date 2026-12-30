import { serveXiao } from '@/lib/xiaozhao';
export const dynamic = 'force-dynamic';
export function GET(request: Request) {
  return serveXiao(request);
}
