import {labelPattern} from '@/lib/template-label';
import { timingSafeEqual } from 'node:crypto';
import { catalog, mutate } from '@/lib/cms';
export const runtime = 'nodejs';
const tools = [
  {
    name: 'cms_get',
    description: '读取当前文章和版本',
    inputSchema: {
      type: 'object',
      required: ['id'],
      properties: { id: { type: 'string' } },
    },
  },
  {
    name: 'cms_list',
    description: '列出标签和内容元数据，不返回正文',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: 'cms_create_draft',
    description:
      '新建未发布的文章或 HTTPS 网站。先用 cms_list 获取版本号。不能修改已有内容或发布。',
    inputSchema: {
      type: 'object',
      required: ['version', 'kind', 'title'],
      additionalProperties: false,
      properties: {
        version: { type: 'integer' },
        kind: { enum: ['article', 'site'], type: 'string' },
        title: { type: 'string' },
        summary: { type: 'string' },
        grouping:{type:'object',properties:{section:{type:'string'},series:{type:'string'}},required:['section','series']},
        tags: { type: 'array', items: { type: 'string' } },
        links: { type: 'array', items: { type: 'string' } },
        palette: { type: 'array', items: { type: 'string' } },
        templateRules: {
          type:'object', description:'按原稿编号逐款更新，未提供的款号保留原值。每款含 layout 构图、colors 用色、output 规格、reference 参考名、name 类型。',
          additionalProperties:{type:'object',required:['layout'],properties:{
            layout:{type:'string'},colors:{type:'string'},output:{type:'string'},reference:{type:'string'},name:{type:'string'}
          }}
        },
        originals: {
          description:'完整原稿列表，保留已有编号和地址。新编号为类型名加两位序号，url 可为 HTTPS 或 JPEG/PNG/WebP data URL，单次合计最多 1 MiB。同步填写 templateRules。',
          type: 'array',
          items: {
            type: 'object',
            required: ['label', 'url'],
            properties: { pages: {type:'array',items:{type:'string'},maxItems:7,description:'首图以外的后续页，上传 data URL 或保留原存储路径'}, label: { type: 'string' }, url: { type: 'string' } },
          },
        },
        mcp: { type: 'boolean' },
        usage: { type: 'string' },
        body: { type: 'string', description: '文章必填 Markdown' },
        coverWebp: {
          type: 'string',
          description: '可选 WebP 文件的纯 base64，最大 1 MB',
        },
        url: { type: 'string', description: '网站必填 HTTPS 地址' },
      },
    },
  },
];
const draft = tools.find((t) => t.name === 'cms_create_draft')!;
const update = {
  name: 'cms_update_draft',
  description: '按版本局部修改未发布文章',
  inputSchema: {
    type: 'object',
    required: ['id', 'version'],
    properties: { ...draft.inputSchema.properties, id: { type: 'string' } },
  },
};
const available = [...tools, update];
export function GET() {
  return new Response(null, { status: 405 });
}
export async function POST(req: Request) {
  const secret = process.env.CMS_MCP_TOKEN;
  const auth = Buffer.from(req.headers.get('authorization') || '');
  const expected = Buffer.from('Bearer ' + secret);
  if (
    !secret ||
    secret.length < 32 ||
    auth.length !== expected.length ||
    !timingSafeEqual(auth, expected)
  )
    return new Response(null, { status: 401 });
  if (
    req.headers.has('origin') &&
    req.headers.get('origin') !== new URL(req.url).origin
  )
    return new Response(null, { status: 403 });
  const versions = ['2025-06-18', '2025-03-26', '2024-11-05'];
  if (
    !versions.includes(req.headers.get('mcp-protocol-version') || versions[0])
  )
    return new Response(null, { status: 400 });
  const raw = await req.text();
  if (raw.length > 1550000) return new Response(null, { status: 413 });
  const m = await Promise.resolve()
    .then(() => JSON.parse(raw))
    .catch(() => null);
  if (m?.jsonrpc !== '2.0' || typeof m.method !== 'string')
    return new Response(null, { status: 400 });
  if (m.id === undefined) return new Response(null, { status: 202 });
  const reply = (result: unknown) =>
    Response.json({ jsonrpc: '2.0', id: m.id, result });
  if (m.method === 'initialize')
    return reply({
      protocolVersion: versions.includes(m.params?.protocolVersion)
        ? m.params.protocolVersion
        : versions[0],
      capabilities: { tools: {} },
      serverInfo: { name: 'onework-content-admin', version: '1.0.0' },
    });
  if (m.method === 'ping') return reply({});
  if (m.method === 'tools/list') return reply({ tools: available });
  if (
    m.method !== 'tools/call' ||
    !available.some((t) => t.name === m.params?.name)
  )
    return Response.json({
      jsonrpc: '2.0',
      id: m.id,
      error: { code: -32601, message: 'Unknown method or tool' },
    });
  const result = (data: unknown) =>
    reply({ content: [{ type: 'text', text: JSON.stringify(data) }] });
  try {
    if (m.params.name === 'cms_list') {
      const {
        items,
        assets: _assets,
        retiredPosts: _retired,
        ...meta
      } = await catalog();
      return result({
        ...meta,
        items: items
          .filter((i) => !i.deletedAt)
          .map(({ id, title, live, tags, grouping, kind }) => ({
            id,
            title,
            live,
            tags, grouping,
            kind,
          })),
      });
    }
    if (['cms_get', 'cms_update_draft'].includes(m.params.name)) {
      const c = await catalog();
      const { id, version, ...changes } = m.params.arguments;
      const row = c.items.find(
        (i) => i.id === id && !i.deletedAt && i.kind === 'article'
      );
      if (!row) throw Error('missing');
      if (m.params.name === 'cms_get')
        return result({ version: c.version, entry: row });
      if (row.live || row.legacy || version !== c.version || changes.coverWebp)
        throw Error('invalid');
      if(changes.templateRules!==undefined){
        if(!changes.templateRules || typeof changes.templateRules!=='object'||Array.isArray(changes.templateRules))throw Error('invalid');
        const rules={...row.templateRules};
        for(const [label,rule] of Object.entries(changes.templateRules)){
          if(!labelPattern.test(label)||!rule||typeof rule!=='object'||Array.isArray(rule))throw Error('invalid');
          rules[label]={...rules[label],...rule};
        }
        changes.templateRules=rules;
      }
      if(Array.isArray(changes.originals)){
        const keys=new Set(changes.originals.map((o:{label:string})=>o.label));
        changes.templateRules=Object.fromEntries(Object.entries(changes.templateRules??row.templateRules??{}).filter(([k])=>keys.has(k)));
      }
      const saved = await mutate({
        action: 'save',
        id,
        version,
        entry: { ...row, ...changes },
      });
      return result({ version: saved.version, id, live: false });
    }
    const {
      templateRules,
      palette,
      originals,
      mcp,
      usage,
      version,
      kind,
      title,
      summary = '',
      url = '',
      tags = [],
      links = [],
      body = '',
      coverWebp,
    } = m.params.arguments;
    const image = coverWebp
      ? new File(
          [Uint8Array.from(Buffer.from(coverWebp, 'base64'))],
          'cover.webp',
          { type: 'image/webp' }
        )
      : undefined;
    const c = await mutate(
      {
        action: 'save',
        version,
        entry: {
          templateRules,
          palette,
          originals,
          mcp,
          usage,
          kind,
          title,
          summary,
          url,
          tags,
          links,
          body,
        },
      },
      image
    );
    return result({ id: c.items[0].id, version: c.version, live: false });
  } catch {
    return reply({
      isError: true,
      content: [
        { type: 'text', text: '操作未完成，请重新读取版本并检查输入。' },
      ],
    });
  }
}
