import { policies, disabled } from '@/lib/cms-resources';
import { findPublishedCourseware } from '@/lib/courseware-catalog';
export const dynamic = 'force-dynamic';
export async function GET(req: Request) {
  const rules = await policies(),
    id = new URL(req.url).searchParams.get('id');
  const boards = [
    ...findPublishedCourseware()
      .filter((p) => !disabled(rules, 'board:' + p.id))
      .map((p) => ({
        id: p.id,
        title: rules.find((a) => a.id === 'board:' + p.id)?.title ?? p.title,
      })),
    ...rules
      .filter((a) => a.board && a.live && !a.deletedAt)
      .map((a) => ({ id: a.id.slice(6), title: a.title, custom: true })),
  ];
  const board = rules.find(
    (a) => a.board && a.live && !a.deletedAt && a.id === 'board:' + id
  );
  return Response.json(
    {
      boards,
      board: board?.board,
      install: !disabled(rules, 'skill:workbuddy-automation'),
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
