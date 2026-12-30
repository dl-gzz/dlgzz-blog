import { publishedSkill, available } from '@/lib/xiaozhao';
import { policies } from '@/lib/cms-resources';
export const dynamic = 'force-dynamic';
export default async function Skills() {
  const skill = await publishedSkill();
  return (
    <main className="mx-auto max-w-5xl px-6 py-20">
      <p className="text-sm text-blue-600">ONEWORKOS</p>
      <h1 className="my-6 text-4xl font-bold">技能库</h1>
      {skill && (await available(await policies(), false)) ? (
        <a
          href={skill.path}
          className="block max-w-lg rounded-3xl border p-8 transition hover:border-blue-500"
        >
          <span className="text-sm text-blue-600">
            内容创作 · v{skill.version}
          </span>
          <h2 className="my-4 text-2xl font-semibold">{skill.name}</h2>
          <p className="leading-7 text-muted-foreground">{skill.description}</p>
          <span className="mt-6 block">查看详情 →</span>
        </a>
      ) : (
        <p>暂无可展示的技能</p>
      )}
    </main>
  );
}
