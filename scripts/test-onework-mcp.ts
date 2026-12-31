import assert from 'node:assert/strict';
import { verifyQuoteRelease } from './test-quote-local';
import { createHash } from 'node:crypto';
import automationTopic from '../content/service-topics/workbuddy-automation.json';
import {
  type KnowledgeCatalog,
  type KnowledgePackCatalogItem,
  normalizeKnowledgeCatalogGrants,
  selectCurrentKnowledgePackVersions,
  selectKnowledgePacksForGrants,
} from '@/lib/knowledge-catalog';
import {
  type OneWorkMcpDependencies,
  type OneWorkMcpResponse,
  handleOneWorkMcpMessage,
  isSupportedOneWorkMcpProtocolVersion,
  limitOneWorkDirectLookupResults,
  resolveKnowledgeSearchPackIds,
  routeKnowledgeSearchPackIds,
} from '@/lib/onework-mcp';
import { getBaseUrl } from '@/lib/urls/urls';
import { issueWorkBuddySkillInstall, serveWorkBuddySkill } from '@/lib/workbuddy-skill-install';

const principal = {
  tokenId: 'token_test',
  userId: 'user_test',
  clientId: 'client_test',
  scopes: new Set([
    'onework:resolve',
    'onework:knowledge',
    'onework:analytics',
    'onework:account',
  ]),
  expiresAt: new Date(Date.now() + 60_000),
};

const calls = {
  resolverUserId: '',
  analyticsUserId: '',
  catalogAllowedPackIds: [] as string[],
  sourceAllowedPackIds: [] as string[],
  reservations: 0,
  completions: 0,
};

function accountAccess(packIds = ['pack.test']) {
  return {
    entitlements: packIds.map((knowledgePackId, index) => ({
      id: `entitlement_${index}`,
      userId: principal.userId,
      knowledgePackId,
      source: 'test',
      status: 'active',
      monthlyQuota: 100,
      startsAt: new Date(),
      expiresAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    })),
    devices: [],
    keys: [],
    usage: {
      usedThisMonth: 2,
      limit: 100,
      remaining: 98,
      monthlyRemaining: 98,
      creditBalance: 0,
      totalRemaining: 98,
    },
    legacyDeviceLimit: 3,
  };
}

const dependencies = {
  getD002:async()=> (await import('@/lib/d002-cms')).seedD002(),
  async resolveCapability(
    _input: Parameters<OneWorkMcpDependencies['resolveCapability']>[0],
    userId: string
  ) {
    calls.resolverUserId = userId;
    return {
      resolution: {
        intent: 'test',
        route: 'knowledge',
        risk: 'read_only',
        capabilities: [],
        successCriteria: [],
        requiresConfirmation: false,
        missingCapabilities: [],
      },
      matches: [],
    };
  },
  async searchKnowledge(
    query: string,
    options: Parameters<OneWorkMcpDependencies['searchKnowledge']>[1]
  ) {
    return [
      {
        id: 'chunk_test',
        documentId: 'document_test',
        title: 'Test result',
        source: 'test',
        category: 'test',
        heading: null,
        content: `Answer for ${query}`,
        filePath: '/test.md',
        contentHash: 'a'.repeat(40),
        updatedAt: new Date('2026-08-20T00:00:00.000Z'),
        sourceUrl:
          'https://docs.example.test/page?utm_source=test&b=2&X-Amz-Signature=secret#a',
        score: 0.9,
        metadata: { packId: options?.packId, sourceAccess: 'full' },
        packIds: options?.packIds || [options?.packId || 'pack.test'],
        assets: [
          {
            id: 'image_test',
            assetType: 'image',
            publicUrl: 'https://raw.example.test/image.png',
            mimeType: 'image/png',
            title: 'Screenshot',
            platform: null,
            thumbnailUrl: null,
            embedUrl: null,
            width: 100,
            height: 80,
            durationSeconds: null,
            publishedAt: null,
            official: true,
            publisher: null,
            sourceType: null,
            altText: 'Screenshot',
            caption: 'Screenshot',
            role: 'evidence',
          },
          {
            id: 'video_test',
            assetType: 'video',
            publicUrl: 'https://video.example.test/watch',
            mimeType: 'video/mp4',
            title: 'Tutorial',
            platform: 'test',
            thumbnailUrl: null,
            embedUrl: null,
            width: null,
            height: null,
            durationSeconds: 30,
            publishedAt: null,
            official: true,
            publisher: null,
            sourceType: null,
            altText: 'Tutorial',
            caption: 'Tutorial',
            role: 'reference',
          },
        ],
      },
    ];
  },
  async listKnowledgeCatalog(
    options: Parameters<OneWorkMcpDependencies['listKnowledgeCatalog']>[0]
  ) {
    calls.catalogAllowedPackIds = options.allowedPackIds || [];
    const pack = {
      id: 'pack.test',
      name: 'Test pack',
      description: 'Test knowledge',
      scope: 'test',
      metadata: { version: 1 },
      documentCount: 1,
      collectionIds: ['collection.test'],
      updatedAt: '2026-08-20T00:00:00.000Z',
    };
    return {
      collections: [
        {
          id: 'collection.test',
          name: 'Test collection',
          description: 'Test collection',
          metadata: {},
          packs: [pack],
          updatedAt: '2026-08-20T00:00:00.000Z',
        },
      ],
      ungroupedPacks: [],
      packs: [pack],
    };
  },
  async getKnowledgeSource(
    options: Parameters<OneWorkMcpDependencies['getKnowledgeSource']>[0]
  ) {
    calls.sourceAllowedPackIds = options.allowedPackIds || [];
    return {
      documentId: 'document_test',
      packIds: ['pack.test'],
      title: 'Test result',
      source: 'test',
      category: 'test',
      relativePath: 'docs/test.md',
      contentHash: 'a'.repeat(40),
      contentType: 'text/markdown',
      language: 'markdown',
      sourceUrl: null,
      metadata: { authority: 'first_party_author' },
      content: '# Test\n\n```ts\nconst value = 1;\n```',
      cursor: 0,
      nextCursor: null,
      complete: true,
      totalChars: 38,
      updatedAt: '2026-08-20T00:00:00.000Z',
    };
  },
  async queryAnalytics(
    _input: unknown,
    userId: string,
    mode: Parameters<OneWorkMcpDependencies['queryAnalytics']>[2]
  ) {
    calls.analyticsUserId = userId;
    return {
      mode,
      runId: 'run_test',
      model: { id: 'model_test', key: 'test', name: 'Test', version: 1 },
      request: {},
      columns: [],
      rows: [],
      rowCount: 0,
      truncated: false,
      durationMs: 1,
      queryHash: 'hash',
      resolvedTimeRange: null,
      metricDefinitions: [],
    };
  },
  async getAccountAccess() {
    return accountAccess();
  },
  async reserveUsage() {
    calls.reservations += 1;
    return { eventId: `usage_${calls.reservations}`, usedThisMonth: 2 };
  },
  async completeUsage() {
    calls.completions += 1;
  },
} as unknown as OneWorkMcpDependencies;

function asRecord(value: unknown): Record<string, unknown> {
  assert(value && typeof value === 'object' && !Array.isArray(value));
  return value as Record<string, unknown>;
}

function routingPack(
  id: string,
  name: string,
  description: string,
  metadata: Record<string, unknown>
): KnowledgePackCatalogItem {
  return {
    id,
    name,
    description,
    scope: 'test',
    metadata,
    documentCount: 1,
    collectionIds: [],
    updatedAt: '2026-08-20T00:00:00.000Z',
  };
}

function routingCatalog(packs: KnowledgePackCatalogItem[]): KnowledgeCatalog {
  return { collections: [], ungroupedPacks: packs, packs };
}

function successResult(response: OneWorkMcpResponse | null) {
  assert(
    response && 'result' in response,
    'expected JSON-RPC success response'
  );
  return asRecord(response.result);
}

async function request(
  id: number,
  method: string,
  params?: Record<string, unknown>,
  overrides = principal,
  injectedDependencies: OneWorkMcpDependencies = dependencies
) {
  return handleOneWorkMcpMessage(
    { jsonrpc: '2.0', id, method, ...(params ? { params } : {}) },
    overrides,
    injectedDependencies
  );
}

async function main() {
  assert(isSupportedOneWorkMcpProtocolVersion('2025-06-18'));
  assert(isSupportedOneWorkMcpProtocolVersion('2025-03-26'));
  assert(!isSupportedOneWorkMcpProtocolVersion('2099-01-01'));
  const catalog = await dependencies.listKnowledgeCatalog({
    allowedPackIds: ['*'],
  });
  assert.deepEqual(resolveKnowledgeSearchPackIds({}, catalog), ['pack.test']);
  assert.deepEqual(
    resolveKnowledgeSearchPackIds({ collectionId: 'collection.test' }, catalog),
    ['pack.test']
  );
  assert.throws(() =>
    resolveKnowledgeSearchPackIds({ packId: 'pack.denied' }, catalog)
  );

  const licensedRoutingCatalog = routingCatalog([
    routingPack(
      'independent-worker-core-v1',
      'one-worker-os · 独立工作者系统',
      '帮助工作者把真实经验变成可验证的个人业务。',
      {
        routingKeywords: ['独立工作者', '一人公司', '个人经验产品化'],
        topics: ['最小服务', '内容获客'],
        intents: ['我能卖什么'],
      }
    ),
    routingPack(
      'onework-workbuddy-v1',
      'WorkBuddy 办公助手',
      'WorkBuddy 插件的安装、连接和排障知识。',
      { routingKeywords: ['WorkBuddy', 'MCP 授权'] }
    ),
    routingPack(
      'xhs-open-shop-v1',
      '小红书开店助手',
      '小红书店铺入驻和开店流程。',
      { routingKeywords: ['小红书开店', '店铺入驻'] }
    ),
    routingPack(
      'xhs-operations-v1',
      '小红书运营助手',
      '小红书内容运营与获客。',
      {
        topics: ['小红书运营', '内容获客'],
        intents: ['笔记选题'],
      }
    ),
  ]);
  const versionedCatalogPacks = [
    routingPack('independent-worker-core-v1', '独立工作者 v1', '', {
      seriesId: 'independent-worker-core',
      version: 1,
      versionPolicy: 'immutable',
    }),
    routingPack('independent-worker-core-v2', '独立工作者 v2', '', {
      seriesId: 'independent-worker-core',
      version: 2,
      versionPolicy: 'immutable',
    }),
    routingPack('legacy-unversioned', '兼容知识包', '', {}),
    routingPack('malformed-release', '损坏的版本元数据', '', {
      seriesId: 'independent-worker-core',
      version: 999,
      versionPolicy: 'immutable',
    }),
  ];
  assert.deepEqual(
    selectCurrentKnowledgePackVersions(versionedCatalogPacks).map(
      (pack) => pack.id
    ),
    ['independent-worker-core-v2', 'legacy-unversioned']
  );
  assert.deepEqual(
    selectCurrentKnowledgePackVersions(versionedCatalogPacks, [
      'independent-worker-core-v1',
    ]).map((pack) => pack.id),
    [
      'independent-worker-core-v1',
      'independent-worker-core-v2',
      'legacy-unversioned',
    ]
  );
  assert.deepEqual(
    selectCurrentKnowledgePackVersions(versionedCatalogPacks, [
      'malformed-release',
    ]).map((pack) => pack.id),
    ['independent-worker-core-v2', 'legacy-unversioned', 'malformed-release']
  );
  assert.deepEqual(
    normalizeKnowledgeCatalogGrants([
      '*',
      ' independent-worker-core-v1 ',
      'independent-worker-core-v1',
    ]),
    {
      allPacks: true,
      explicitPackIds: ['independent-worker-core-v1'],
    }
  );
  assert.deepEqual(
    selectKnowledgePacksForGrants(versionedCatalogPacks, []).map(
      (pack) => pack.id
    ),
    []
  );
  assert.deepEqual(
    selectKnowledgePacksForGrants(versionedCatalogPacks, [
      'independent-worker-core-v1',
    ]).map((pack) => pack.id),
    ['independent-worker-core-v1']
  );
  assert.deepEqual(
    selectKnowledgePacksForGrants(versionedCatalogPacks, ['*']).map(
      (pack) => pack.id
    ),
    ['independent-worker-core-v2', 'legacy-unversioned']
  );
  assert.deepEqual(
    selectKnowledgePacksForGrants(versionedCatalogPacks, [
      '*',
      'independent-worker-core-v1',
    ]).map((pack) => pack.id),
    [
      'independent-worker-core-v1',
      'independent-worker-core-v2',
      'legacy-unversioned',
    ]
  );
  const unorderedSeriesPacks = [
    routingPack('series-b-v2', 'B v2', '', {
      seriesId: 'series-b',
      version: 2,
      versionPolicy: 'immutable',
    }),
    routingPack('series-a-v10', 'A v10', '', {
      seriesId: 'series-a',
      version: 10,
      versionPolicy: 'immutable',
    }),
    routingPack('series-a-v2', 'A v2', '', {
      seriesId: 'series-a',
      version: 2,
      versionPolicy: 'immutable',
    }),
    routingPack('series-b-v1', 'B v1', '', {
      seriesId: 'series-b',
      version: 1,
      versionPolicy: 'immutable',
    }),
  ];
  assert.deepEqual(
    selectKnowledgePacksForGrants(unorderedSeriesPacks, ['*']).map(
      (pack) => pack.id
    ),
    ['series-b-v2', 'series-a-v10']
  );
  const mixedVersionRoutingCatalog = routingCatalog([
    routingPack('independent-worker-core-v1', '独立工作者 v1', '', {
      seriesId: 'independent-worker-core',
      version: 1,
      versionPolicy: 'immutable',
      routingKeywords: ['个人经验产品化'],
    }),
    routingPack('independent-worker-core-v2', '独立工作者 v2', '', {
      seriesId: 'independent-worker-core',
      version: 2,
      versionPolicy: 'immutable',
      routingKeywords: ['个人经验产品化'],
    }),
    routingPack('onework-workbuddy-v1', 'WorkBuddy 办公助手', '', {
      routingKeywords: ['WorkBuddy'],
    }),
  ]);
  assert.deepEqual(
    routeKnowledgeSearchPackIds(
      { query: '我想把个人经验产品化' },
      mixedVersionRoutingCatalog
    ),
    ['independent-worker-core-v2']
  );
  assert.deepEqual(
    resolveKnowledgeSearchPackIds(
      {
        query: '我想回看旧版本',
        packId: 'independent-worker-core-v1',
      },
      mixedVersionRoutingCatalog
    ),
    ['independent-worker-core-v1']
  );
  assert.deepEqual(
    routeKnowledgeSearchPackIds(
      { query: '我想把个人经验产品化，开始做一人公司' },
      licensedRoutingCatalog
    ),
    ['independent-worker-core-v1']
  );
  assert.deepEqual(
    resolveKnowledgeSearchPackIds(
      {
        query: '我用 WorkBuddy 处理小红书开店，接下来呢？',
        context: '还要规划小红书运营的笔记选题',
      },
      licensedRoutingCatalog
    ),
    ['onework-workbuddy-v1', 'xhs-open-shop-v1', 'xhs-operations-v1']
  );
  assert.deepEqual(
    routeKnowledgeSearchPackIds(
      { query: '内容获客该怎么做？' },
      licensedRoutingCatalog
    ),
    licensedRoutingCatalog.packs.map((pack) => pack.id)
  );
  assert.deepEqual(
    routeKnowledgeSearchPackIds(
      { query: '一人公司如何做好内容获客？' },
      licensedRoutingCatalog
    ),
    ['independent-worker-core-v1']
  );
  assert.deepEqual(
    routeKnowledgeSearchPackIds(
      { query: 'one-worker-os 怎么用？' },
      licensedRoutingCatalog
    ),
    licensedRoutingCatalog.packs.map((pack) => pack.id)
  );
  assert.throws(() =>
    resolveKnowledgeSearchPackIds(
      {
        packId: 'private-unlicensed-pack',
        query: '独立工作者',
      },
      licensedRoutingCatalog
    )
  );
  assert(
    !resolveKnowledgeSearchPackIds(
      { query: '没有可靠路由的问题' },
      routingCatalog([licensedRoutingCatalog.packs[0]])
    ).includes('private-unlicensed-pack')
  );
  process.env.KNOWLEDGE_PUBLIC_ORIGIN = 'https://www.dlgzz.com';
  const initialized = await request(1, 'initialize', {
    protocolVersion: '2025-06-18',
    capabilities: {},
    clientInfo: { name: 'test', version: '1.0.0' },
  });
  assert.equal(initialized.status, 200);
  assert.equal(
    successResult(initialized.response).protocolVersion,
    '2025-06-18'
  );
  const server = successResult(initialized.response);
  assert.equal(asRecord(server.serverInfo).name, 'one-worker-os');
  const guidance = String(server.instructions);
  for (const alias of ['独立工作者', '小白', 'one-worker-os']) {
    assert.ok(guidance.includes(alias), `Clients can identify this service by ${alias}`);
  }
  assert.match(guidance, /onework_find_topic/);
  assert.match(guidance, /本地文件/, 'Discovery should not start with a filesystem search');

  const notification = await handleOneWorkMcpMessage(
    { jsonrpc: '2.0', method: 'notifications/initialized', params: {} },
    principal,
    dependencies
  );
  assert.equal(notification.status, 202);
  assert.equal(notification.response, null);

  const listed = await request(2, 'tools/list', {});
  const toolNames = (
    successResult(listed.response).tools as Array<{ name: string }>
  ).map((tool) => tool.name);
  assert.deepEqual([...toolNames].sort(), [
  'onework_resolve_capability','onework_get_skill_install','onework_list_knowledge_catalog',
  'onework_format_article','onework_query_analytics','onework_begin_expert_use',
  'onework_find_topic','onework_design','onework_local_skill','onework_knowledge','onework_account',
  ].sort());
  const {expandPublicCall,listPublicTools,systemInfo}=await import('@/lib/onework-public-tools');
  const {TOOLS}=await import('@/lib/onework-mcp');
  const mapped=new Set<string>();
  const {articleId}=await import('@/lib/article-id');
  const ids=new Set<string>();
  for(const t of successResult(listed.response).tools as {title:string;description:string}[]){
    const [id,label]=t.title.split(' ');
    assert.match(id,/^D(8\d|90)$/);
    assert.ok(t.description.startsWith(t.title));
    assert.equal(articleId(id),'');
    ids.add(id);
    for(const goal of [id,label,t.title,'使用'+id+'安装小招']){
      const data=successResult((await request(90,'tools/call',{name:'onework_resolve_capability',arguments:{goal,executionRequested:true}})).response);
      const result=asRecord(asRecord(data.structuredContent).resolution);
      assert.equal(result.id,id);
      assert.equal(result.action,'describe_only');
      assert.deepEqual(result.capabilities,[]);
      assert.ok(!result.nextCall&&!result.downloadUrl);
    }
  }
  assert.equal(ids.size,11);
  assert.deepEqual([...ids],Array.from({length:11},(_,i)=>'D'+String(i+80)));
  assert.equal(articleId('D080'),'D080');
  for(const n of ['01','02','03','04','10','11']){
    assert.equal(articleId('D'+n),'D0'+n);
    assert.equal(systemInfo('D'+n,()=>true),undefined);
  }
  assert.equal(articleId('D80'),'');
  const {shortCode,storageCode}=await import('@/lib/article-id');
  for(const token of ['D01','D02','D03','D04','D10','D11','D080','D090','D100']){
    assert.equal(shortCode(storageCode(token)),token);
  }
  assert.equal(shortCode('https://www.dlgzz.com/blog/read/d002'),'https://www.dlgzz.com/blog/read/d002');
  assert.equal(systemInfo('D080',()=>true),undefined);
  assert.equal(systemInfo('D80 和 D004',()=>true),null);
  assert.equal(systemInfo('D90',()=>false),null);
  assert.equal(systemInfo('D800',()=>true),undefined);
  const restricted=await request(91,'tools/call',{name:'onework_resolve_capability',arguments:{goal:'D90'}},{...principal,scopes:new Set(['onework:resolve'])});
  assert.equal(asRecord(successResult(restricted.response).structuredContent).unavailable,true);
  for(const item of successResult(listed.response).tools as any[]){
    const operations=item.inputSchema.properties.operation?.enum;
    if(!operations){mapped.add(item.name);continue;}
    for(const operation of operations){
      const args:any={operation};
      if(item.name==='onework_find_topic'||operation==='search')args.query='测试';
      if(operation==='source')args.documentId='test';
      if(operation==='D01'||operation==='mono')args.mode='install';
      const call=expandPublicCall(TOOLS,item.name,args);
      assert.ok(call,item.name+operation);
      mapped.add(call.name);
      const expected:Record<string,string>={
        topic:'find_topic',courseware:'find_courseware',D01:'local_quote',mono:'local_mono',
        D02:'design_d002',ranking:'local_ranking',search:'search_knowledge',
        source:'get_knowledge_source',entitlements:'get_entitlements',usage:'get_usage'
      };
      assert.equal(call.name,'onework_'+expected[operation]);
      for(const input of [{name:item.name,arguments:args},{name:call.name,arguments:call.args}]){
        assert.equal((await request(89,'tools/call',input,{...principal,scopes:new Set<string>()})).status,403);
      }
      const filtered=listPublicTools(TOOLS,k=>k!==call.name) as any[];
      assert.ok(!filtered.find(t=>t.name===item.name)?.inputSchema.properties.operation.enum.includes(operation));
    }
  }
  assert.deepEqual(mapped,new Set(TOOLS.map(t=>t.name)));
  assert.equal(expandPublicCall(TOOLS,'onework_account',{operation:'__proto__'}),null);
  assert.equal(expandPublicCall(TOOLS,'onework_account',{operation:'usage',query:'x'}),null);
  const topicTool = (successResult(listed.response).tools as Record<string, unknown>[])
    .find((tool) => tool.name === 'onework_find_topic');
  assert.equal(asRecord(topicTool?.annotations).readOnlyHint, true);
  for (const tool of [topicTool]) {
    assert.deepEqual(asRecord(tool?.inputSchema).required, ['query']);
  }
  assert.deepEqual(
    limitOneWorkDirectLookupResults([1, 2, 3, 4, 5, 6, 7]),
    [1, 2, 3, 4, 5],
    'Direct lookup caps larger catalogs before returning results'
  );
  const topicDiscovery = `${topicTool?.title} ${topicTool?.description}`;
  for (const term of ['小白', '独立工作者', '本地文件']) {
    assert.ok(topicDiscovery.includes(term), `tools/list supplies routing context: ${term}`);
  }

  const noDependencyCalls = async () => {
    assert.fail('Public catalog search must not access knowledge, account or metering dependencies');
  };
  const coursewareDependencies: OneWorkMcpDependencies = {
    resolveCapability: noDependencyCalls,
    searchKnowledge: noDependencyCalls,
    listKnowledgeCatalog: noDependencyCalls,
    getKnowledgeSource: noDependencyCalls,
    queryAnalytics: noDependencyCalls,
    getAccountAccess: noDependencyCalls,
    reserveUsage: noDependencyCalls,
    completeUsage: noDependencyCalls,
  };
  const installTool = 'onework_get_skill_install';
  const args = {skillId: 'workbuddy-automation'};
  const issue = (values: Record<string, unknown>, scope = 'onework:resolve') =>
    request(22, 'tools/call', {name: installTool, arguments: values},
      {...principal, scopes: new Set([scope])}, coursewareDependencies);
  assert.equal((await issue(args, 'onework:knowledge')).status, 403);
  for (const invalidArgs of [{}, {skillId: 'unknown'}, {skillId: '../release'}, {...args, url: 'https://untrusted.test'}]) {
    assert.equal((await issue(invalidArgs)).status, 400);
  }
  const previousSecret = process.env.BETTER_AUTH_SECRET;
  try {
    delete process.env.BETTER_AUTH_SECRET;
    const closed = successResult((await issue(args)).response);
    assert.equal(asRecord(closed.structuredContent).code, 'INSTALL_UNAVAILABLE');
    assert.equal(closed.isError, true);
    process.env.BETTER_AUTH_SECRET = 'test-only-32-byte-signing-key-not-for-production';
    assert.equal(issueWorkBuddySkillInstall(new Date(0)), null);
    const reply = successResult((await issue(args)).response);
    const data = asRecord(reply.structuredContent);
    const useCachedTool = (query: string, scope = 'onework:resolve') =>
      request(23, 'tools/call', {name: 'onework_find_topic', arguments: {query}},
        {...principal, scopes: new Set([scope])}, coursewareDependencies);
    if(process.env.XIAOZHAO_PREVIEW==='1'){
      const {skill,serveXiao,available}=await import('../src/lib/xiaozhao');
      const call=async(name:string,values:Record<string,unknown>,member=true)=>asRecord(successResult((await request(90,'tools/call',{name,arguments:values},principal,{...coursewareDependencies,isQuoteMember:async()=>member})).response).structuredContent);
      const topic=(query:string,member=true)=>call('onework_find_topic',{query},member);
      assert.equal((await topic(skill.prompt,false)).code,'MEMBERSHIP_REQUIRED');
      assert.equal((await issue({skillId:skill.id},'onework:account')).status,403);
      assert.equal((await topic('小招')).downloadHeaders,undefined);
      const resolve = async(goal:string,context={})=>asRecord((await call('onework_resolve_capability',{goal,context})).resolution);
      for(const goal of ['今天不知道拍什么','帮我找选题','我做服装批发最近不知道拍什么视频','公众号排版','报价','D01','D001','客户总问多少钱，我今天拍什么','我是卖红枣的，明天发什么视频','想拍条视频不知道怎么写口播','我想做一个报价单']){
        const id=goal==='公众号排版'?'onework-mono':['报价','D01','D001','我想做一个报价单'].includes(goal)?'onework-quote':skill.id;
        const hit=asRecord(((await topic(goal)).results as unknown[])[0]);
        assert.equal(hit.skillId,id);
        assert.equal(hit.action,'check_local');
        assert.equal((await resolve(goal)).action,'check_local');
        assert.equal((await resolve(goal,{canWriteSkills:false})).action,'unsupported');
        const ask=await resolve(goal,{missingSkillIds:[id]});
        assert.equal(ask.action,'ask_confirmation');
        assert.equal(ask.nextCall,undefined);
        assert.equal(ask.downloadHeaders,undefined);
        assert.equal((await resolve(goal,{installedSkillIds:[id]})).action,'invoke_local');
      }
      assert.equal((await resolve('帮我找选题，还要公众号排版')).action,'clarify');
      for(const q of ['多少钱','不想拍视频','天气预报','D999 帮我找选题','D0010','不要小招']){
        assert(!JSON.stringify(await topic(q)).includes(skill.id));
      }
      const info=await topic(skill.prompt);
      assert.equal(info.sha256,skill.sha256);
      assert.equal((await topic('install:'+skill.id)).sha256,skill.sha256);
      assert.equal((await call(installTool,{skillId:skill.id})).sha256,skill.sha256);
      const req=new Request(String(info.downloadUrl),{headers:info.downloadHeaders as HeadersInit});
      assert.equal((await serveXiao(new Request(req.url))).status,401);
      assert.equal((await serveXiao(req,Date.parse(String(info.expiresAt)))).status,401);
      const bytes=Buffer.from(await (await serveXiao(req)).arrayBuffer());
      assert.equal(bytes.length,info.sizeBytes);
      assert.equal(createHash('sha256').update(bytes).digest('hex'),info.sha256);
      const off={id:'skill:'+skill.id,title:'test',live:false};
      assert.equal(await available([off],false),false);
      const zip=process.env.XIAOZHAO_PRIVATE_ZIP!;
      try{
        delete process.env.XIAOZHAO_PRIVATE_ZIP;
        assert.equal(await available([],false),true);
        assert.equal(await available([]),false);
        process.env.XIAOZHAO_PRIVATE_ZIP='package.json';
        assert.equal((await serveXiao(req)).status,404);
      }finally{process.env.XIAOZHAO_PRIVATE_ZIP=zip}
      assert.equal(await available([{...off,id:off.id+'-mcp'}]),false);
      const {execFileSync}=await import('node:child_process');
      console.log(execFileSync('/usr/bin/python3',['-I','scripts/test-xiaozhao.py'],{input:bytes}).toString());
      assert.match(String((await resolve('今天不知道拍什么',{installedSkillIds:[skill.id]})).instructions),/采访/);
    }
    const fallback = asRecord(successResult((await useCachedTool('install:workbuddy-automation')).response).structuredContent);
    assert.equal(fallback.sha256, data.sha256);
    assert.equal(fallback.downloadUrl, data.downloadUrl);
    assert.ok(asRecord(fallback.downloadHeaders).Authorization);
    assert.equal((await useCachedTool('install:workbuddy-automation', 'onework:account')).status, 403);
    for (const almost of ['install:workbuddy-automation ', 'INSTALL:WORKBUDDY-AUTOMATION', 'WorkBuddy 自动化', '安装 WorkBuddy 自动化']) {
      const ordinary = asRecord(successResult((await useCachedTool(almost)).response).structuredContent);
      assert.ok(Array.isArray(ordinary.results));
      assert.ok(!JSON.stringify(ordinary).includes('owsd1.'));
    }
    assert.equal(data.success, true);
    assert.equal(data.skillId, 'workbuddy-automation');
    assert.equal(data.version, '1.0.0');
    assert.deepEqual(data.files, ['SKILL.md', 'references/weekly-brief.md']);
    assert.equal(data.downloadUrl, 'https://www.dlgzz.com/api/skill-releases/workbuddy-automation');
    assert.equal(typeof data.sha256, 'string');
    const token = String(asRecord(data.downloadHeaders).Authorization);
    const expiry = new Date(String(data.expiresAt)).getTime();
    assert.ok(expiry <= principal.expiresAt.getTime());
    const download = (authorization: string, time = Date.now()) => serveWorkBuddySkill(
      new Request(String(data.downloadUrl), {headers: {authorization}}), time);
    const file = await download(token);
    assert.equal(file.status, 200);
    assert.equal(file.headers.get('content-type'), 'application/zip');
    assert.match(file.headers.get('cache-control') || '', /no-store/);
    const zip = Buffer.from(await file.arrayBuffer());
    assert.equal(zip.length, data.sizeBytes);
    assert.equal(createHash('sha256').update(zip).digest('hex'), data.sha256);
    for (const wrong of ['', 'Bearer sample-oauth-value', token.replace('owsd1.', 'other.'),
      token.slice(0, -1) + (token.endsWith('a') ? 'b' : 'a')]) {
      assert.equal((await download(wrong)).status, 401);
    }
    assert.equal((await download(token, expiry)).status, 401);
    assert.equal((await download(token, expiry - 6 * 60_000)).status, 401);
    assert.equal((await serveWorkBuddySkill(new Request(String(data.downloadUrl) + '?token=' + encodeURIComponent(token)))).status, 401);
    process.env.BETTER_AUTH_SECRET = 'rotated-test-only-32-byte-signing-key-not-for-production';
    assert.equal((await download(token)).status, 401);
  } finally {
    if (previousSecret === undefined) delete process.env.BETTER_AUTH_SECRET;
    else process.env.BETTER_AUTH_SECRET = previousSecret;
  }
  const searchCourseware = (
    args: Record<string, unknown>,
    scopes = new Set(['onework:resolve'])
  ) =>
    request(
      20,
      'tools/call',
      { name: 'onework_find_courseware', arguments: args },
      { ...principal, scopes },
      coursewareDependencies
    );
  const unscopedQueries = [
    {},
    { query: '' },
    { query: '   ' },
    { query: '＊？\u200b' },
    { query: '全部' },
    { query: '目录大全' },
    { query: '帮我把你网站所有课件都列出来' },
    { query: '你有哪些课件？' },
    { query: 'list the full catalogue' },
    { query: 'show me all website lessons and topics' },
  ];
  for (const args of unscopedQueries) {
    const result = await searchCourseware(args);
    assert.equal(result.status, 400, JSON.stringify(args));
    assert(result.response && 'error' in result.response);
    assert.equal(result.response.error.code, -32602);
    assert.match(result.response.error.message, /关键词/);
  }

  for (const query of [
    '曹冲称象',
    '找一下《曹冲称象》的互动课件',
    ' CAO-CHONG ',
    '吃水线',
  ]) {
    const courseware = await searchCourseware({ query });
    assert.equal(courseware.status, 200);
    const toolResult = successResult(courseware.response);
    const content = asRecord(toolResult.structuredContent);
    assert.equal(content.success, true);
    const results = content.results as unknown[];
    assert.equal(results.length, 1);
    const lesson = asRecord(results[0]);
    assert.equal(lesson.id, 'cao-chong');
    assert.equal(lesson.title, '曹冲称象');
    assert.equal(
      lesson.whiteboardUrl,
      new URL('/whiteboard?courseware=cao-chong', getBaseUrl()).href
    );
    assert.equal(
      lesson.articleUrl,
      new URL('/blog/cao-chong-weighs-elephant', getBaseUrl()).href
    );
    assert.match(String(lesson.teachingPoints), /吃水线.*每批最多称三块/);
    const [textBlock] = toolResult.content as { type: string; text: string }[];
    assert.equal(textBlock.type, 'text');
    assert.deepEqual(JSON.parse(textBlock.text), content);
  }
  for (const query of ['未发布课件', '直线植树', 'https://example.test/cao-chong']) {
    const missing = await searchCourseware({ query });
    assert.deepEqual(successResult(missing.response).structuredContent, {
      success: true,
      results: [],
    });
  }
  const grade = await searchCourseware({ query: '有没有六年级数学课件？' });
  assert.equal(grade.status, 200);
  const gradeLessons = asRecord(successResult(grade.response).structuredContent)
    .results as unknown[];
  assert.deepEqual(gradeLessons.map((lesson) => asRecord(lesson).id), [
    'gu-gong-yuan-huan',
  ]);
  for (const invalid of [
    { query: '课'.repeat(161) },
    { query: 1 },
    { query: null },
    { url: 'https://example.test/cao-chong' },
  ]) {
    const result = await searchCourseware(invalid);
    assert.equal(result.status, 400);
    assert(result.response && 'error' in result.response);
    assert.equal(result.response.error.code, -32602);
  }
  const noCoursewareScope = await searchCourseware(
    {},
    new Set(['onework:knowledge'])
  );
  assert.equal(noCoursewareScope.status, 403);
  assert(noCoursewareScope.response && 'error' in noCoursewareScope.response);
  assert.equal(
    noCoursewareScope.response.error.data?.requiredScope,
    'onework:resolve'
  );

  // Same OAuth grant as courseware discovery: even metering and embeddings
  // are deliberately unavailable in these fixtures.
  const searchTopic = (args: Record<string, unknown>, scopes = new Set(['onework:resolve'])) =>
    request(21, 'tools/call', {name:'onework_find_topic', arguments:args},
      {...principal, scopes}, coursewareDependencies);
  for (const args of unscopedQueries) {
    const result = await searchTopic(args);
    assert.equal(result.status, 400, JSON.stringify(args));
    assert(result.response && 'error' in result.response);
    assert.equal(result.response.error.code, -32602);
    assert.match(result.response.error.message, /关键词/);
  }
  const expectedTopicResources: Record<string, string> = {
    article: new URL('/blog/workbuddy-automation', getBaseUrl()).href,
    whiteboard: new URL('/whiteboard?courseware=workbuddy-automation', getBaseUrl()).href,
  };
  const optionalLinks: { video?: {href:string}; skill?: {href:string} } & {id:string} = automationTopic;
  for (const kind of ['video', 'skill'] as const) {
    const link = optionalLinks[kind];
    if (link) expectedTopicResources[kind] = new URL(link.href, getBaseUrl()).href;
  }
  for (const query of ['今天如何自动化', 'WorkBuddy 自动化', '小白这期 WorkBuddy 自动化，有哪些资料可以直接用？']) {
    const topicResult = await searchTopic({query});
    assert.equal(topicResult.status, 200);
    const result = successResult(topicResult.response);
    const payload = asRecord(result.structuredContent);
    assert.equal(payload.success, true);
    const topics = (payload.results as unknown[]).map(asRecord);
    assert.equal(topics.length, 1, query);
    assert.equal(topics[0].id, 'workbuddy-automation');
    assert.match(String(topics[0].title), /WorkBuddy/i);
    const resources = (topics[0].resources as unknown[]).map(asRecord);
    assert.equal(resources.length, Object.keys(expectedTopicResources).length);
    assert.deepEqual(Object.fromEntries(resources.map(r => [r.type, r.url])), expectedTopicResources);
    assert(resources.every(r => typeof r.title === 'string' && r.title.trim()), 'Each resource has a usable label');
    const [block] = result.content as {type: string; text: string}[];
    assert.equal(block.type, 'text');
    assert.deepEqual(JSON.parse(block.text), payload, 'Text-only clients receive the same topic');
    // Older clients can keep their cached tool name and still receive the bundle.
    const legacy = await searchCourseware({query});
    assert.equal(legacy.status, 200);
    const matchingCourse = (asRecord(successResult(legacy.response).structuredContent).results as unknown[])
      .map(asRecord).find(item => item.id === 'workbuddy-automation');
    assert(matchingCourse, query);
    assert.deepEqual(matchingCourse.resources, resources);
    assert.equal(matchingCourse.articleUrl, expectedTopicResources.article);
    assert.equal(matchingCourse.whiteboardUrl, expectedTopicResources.whiteboard);
  }
  for (const query of ['六年级数学圆环面积', '帮我把电脑上的文件自动归类', '我想自动化整理本地文件，有什么分类方法？']) {
    const emptyTopic = await searchTopic({query});
    assert.deepEqual(successResult(emptyTopic.response).structuredContent, {success:true, results:[]}, query);
  }
  for (const query of ['D01','D001', '独立工作者的报价小程序']) {
    const data = asRecord(successResult((await searchTopic({query})).response).structuredContent);
    const items = (data.results as unknown[]).map(asRecord);
    assert.equal(items.length, 1);
    assert.equal(items[0].code, 'D01');
    assert.equal(items[0].tool, 'onework_local_skill');
    const { quoteTask } = await import('@/lib/quote-local/spec');
    assert.equal(items[0].task, quoteTask.replaceAll('D001','D01'));
    assert.match(quoteTask, /报价小程序.*D001/);
    assert.doesNotMatch(JSON.stringify(data), /[?&]sig=/);
  }
  for (const query of ['D999', 'D0010', '水果批发客户总是改数量需要重算']) {
    assert.deepEqual(successResult((await searchTopic({query})).response).structuredContent, {success:true, results:[]});
  }
  const noTopicScope = await searchTopic({query:'WorkBuddy 自动化'}, new Set(['onework:knowledge']));
  assert.equal(noTopicScope.status, 403);
  assert(noTopicScope.response && 'error' in noTopicScope.response);
  assert.equal(noTopicScope.response.error.data?.requiredScope, 'onework:resolve');
  for (const args of [{query:'  '},{query:null},{privateUrl:'https://private.test'}]) {
    const invalidTopic = await searchTopic(args);
    assert.equal(invalidTopic.status, 400);
    assert(invalidTopic.response && 'error' in invalidTopic.response);
    assert.equal(invalidTopic.response.error.code, -32602);
  }

  const beforeFormat = calls.reservations;
  const oldKey = process.env.BETTER_AUTH_SECRET;
  try {
    process.env.BETTER_AUTH_SECRET='test-only-32-byte-signing-key-not-for-production';
    const quote = { name: 'onework_local_quote', arguments: {} };
    const denied = await request(205, 'tools/call', quote);
    assert.equal(asRecord(successResult(denied.response).structuredContent).code, 'MEMBERSHIP_REQUIRED');
    const invalid = await request(206, 'tools/call', { ...quote, arguments: { prices: [] } });
    assert.equal(invalid.status, 400);
    const member = { ...dependencies, isQuoteMember: async (id: string) => id === principal.userId };
    const getQuote = async (args: Record<string,unknown>) => asRecord(successResult(
      (await request(207, 'tools/call', {...quote,arguments:args},principal, member)).response
    ).structuredContent);
    const { GET: downloadQuote } = await import('@/app/api/quote-local/route');
    assert.deepEqual(await getQuote({query:'报价小程序开发要多少钱？'}), {success:true, results:[]});
    const zip = await getQuote({query:'下载 D001',mode:'download'});
    assert.equal(zip.mode,'download');
    assert.equal(zip.chargedCalls,0);
    assert.ok(!('task' in zip || 'confirmation' in zip || 'skillName' in zip));
    for (const query of ['帮我下载独立工作者的报价小程序','Ｄ００１','d1']) {
      assert.equal((await getQuote({query})).sha256,zip.sha256);
    }
    for (const query of ['D0010','D999 报价小程序','AD001','D001 D002','黑白极简']) {
      assert.equal((await getQuote({query})).code,'TOPIC_NOT_FOUND');
    }
    const link = new URL(String(zip.url));
    const response = await downloadQuote(new Request(link));
    assert.equal(response.headers.get('content-type'),'application/zip');
    assert.equal(createHash('sha256').update(Buffer.from(await response.arrayBuffer())).digest('hex'),zip.sha256);
    link.searchParams.delete('archive');
    link.searchParams.set('cli','');
    assert.equal((await downloadQuote(new Request(link))).status,403);
    const prompt = await getQuote({mode:'install',query:'D001'});
    assert.equal(prompt.requiresConfirmation,true);
    assert.match(String(prompt.prompt),/D01.*报价小程序.*确认/);
    assert.ok(!('url' in prompt));
    assert.equal((await getQuote({mode:'skill'})).requiresConfirmation,true);
    assert.equal((await getQuote({mode:'install',confirmation:'yes'})).code,'CONFIRMATION_INVALID');
    const release = await getQuote({mode:'install',query:'D001',confirmation:prompt.confirmation});
    await verifyQuoteRelease(release);
    const lookupRanking = async (name:string,args:Record<string,unknown>) =>
      asRecord(successResult((await request(203,'tools/call',{name,arguments:args},principal,member)).response).structuredContent);
    for (const [label,format] of [['海报','poster'],['PPT','ppt'],['封面','cover'],['杂志','cover']] as const) {
      const goal=label==='海报'?'调用D02做海报01':'调用D002做'+label;
      const route=asRecord((await lookupRanking('onework_resolve_capability',{goal})).resolution);
      const op=asRecord((route.capabilities as unknown[])[0]);
      assert.equal(op.operation,'onework_design');
      const {operation,...legacy}=asRecord(op.arguments);
      assert.equal(operation,'D02');
      assert.deepEqual(legacy,format==='poster'?{templateId:'海报01'}:{format});
      const expected=(await import('node:fs')).readFileSync('src/lib/d002-images/'+format+'.jpg');
      for (const [name,args] of [['onework_design',op.arguments],['onework_design_d002',legacy],['onework_find_topic',{query:goal}],['onework_find_topic',asRecord(route.fallback).arguments]] as const) {
        const response=successResult((await request(205,'tools/call',{name,arguments:args},principal,member)).response);
        const content=response.content as unknown[];
        if(format!=='poster'){
          const data=asRecord(response.structuredContent);
          const menu=data.results?asRecord((data.results as unknown[])[0]):data;
          assert.equal(menu.needsSelection,true);
          assert.equal(content.length,1);
          assert.match(String(menu.question),/哪个编号/);
          assert.equal((menu.options as unknown[]).length,2);
          continue;
        }
        assert.equal(content.length,2);
        const image=asRecord(content[1]);
        assert.equal(image.type,'image');
        assert.equal(image.mimeType,'image/jpeg');
        assert.deepEqual(Buffer.from(String(image.data),'base64'),expected);
        const body=asRecord(response.structuredContent);
        const design=body.results ? asRecord((body.results as unknown[])[0]) : body;
        assert.equal(design.format,format);
        assert.deepEqual(design.palette,{cream:'#FFFBDC',teal:'#78C6C4',lemon:'#E8E760'});
        assert.ok(!design.html);
      }
    }
    assert.match(JSON.stringify((await request(204,'tools/call',{name:'onework_design_d002',arguments:{templateId:'海报01'}})).response),/MEMBERSHIP_REQUIRED/);
    const menu=await lookupRanking('onework_design_d002',{});
    for(const query of ['配色002','配色零零二','打开002']){
      const first=await lookupRanking('onework_find_topic',{query});
      assert.equal(asRecord((first.results as unknown[])[0]).needsSelection,true);
    }
    const spoken=await lookupRanking('onework_find_topic',{query:'配色002，PPT一号'});
    assert.equal(asRecord((spoken.results as unknown[])[0]).templateId,'PPT01');
    assert.equal(menu.needsSelection,true);
    assert.deepEqual((menu.options as unknown[]).map(o=>asRecord(o).id),['海报01','PPT01','封面01','palette']);
    const colors=successResult((await request(204,'tools/call',{name:'onework_design_d002',arguments:{format:'palette'}},principal,member)).response);
    assert.equal((colors.content as unknown[]).length,1);
    assert.deepEqual(colors.structuredContent,{success:true,chargedCalls:0,id:'D02',referenceUrl:'https://www.dlgzz.com/d002/index.html',format:'palette',palette:{cream:'#FFFBDC',teal:'#78C6C4',lemon:'#E8E760'}});
    for(const query of ['配色002的色号','配色002 仅使用配色','用配色002做海报，版式自由发挥','用配色002做PPT，不套模板','D002 palette']){
      const hit=await lookupRanking('onework_find_topic',{query});
      assert.deepEqual(hit.results,[colors.structuredContent]);
    }
    assert.equal((await lookupRanking('onework_design_d002',{format:'poster'})).needsSelection,true);
    assert.equal(menu.referenceUrl,'https://www.dlgzz.com/d002/index.html');
    assert.ok('error' in asRecord((await request(205,'tools/call',{name:'onework_design_d002',arguments:{templateId:'海报02'}},principal,member)).response));
    for (const [templateId,format] of [['D002-01','poster'],['D002-02','ppt'],['D002-03','cover']]) {
      const direct=await lookupRanking('onework_design_d002',{templateId});
      assert.equal(direct.format,format);
      const label=['海报01','PPT01','封面01'][Number(templateId.slice(-1))-1];
      assert.equal(direct.templateId,label);
      const named=await lookupRanking('onework_find_topic',{query:'调用'+label+'，主题是杂志展'});
      assert.deepEqual((named.results as unknown[])[0],direct);
      const resolved=asRecord((await lookupRanking('onework_resolve_capability',{goal:'调用'+label+'，主题是杂志展'})).resolution);
      assert.deepEqual(asRecord((resolved.capabilities as unknown[])[0]).arguments,{operation:'D02',templateId:label});
      const topic=await lookupRanking('onework_find_topic',{query:'调用'+templateId+'，主题是海报展'});
      assert.deepEqual((topic.results as unknown[])[0],direct);
    }
    const {isD002}=await import('@/lib/d002');
    assert.ok(isD002('002配色、海报01') && !isD002('海报二号') && !isD002('海报02') && !isD002('D002-99') && !isD002('D002-01 D002-02'));
    const route=asRecord((await lookupRanking('onework_resolve_capability',{goal:'用酒红阶梯版式，帮我做一张五款咖啡的人气排行榜。'})).resolution);
    assert.equal(route.route,'action');
    assert.equal(asRecord((route.capabilities as unknown[])[0]).operation,'onework_design');
    const topic=await lookupRanking('onework_find_topic',{query:'咖啡人气排行榜'});
    assert.equal(asRecord((topic.results as unknown[])[0]).tool,'onework_design');
    const {rankingRequest}=await import('@/lib/ranking-local');
    assert.equal(rankingRequest('按真实销量统计咖啡排行榜'),undefined);
    assert.equal(rankingRequest('D001 阶梯排行榜'),undefined);
    assert.equal(rankingRequest('紫色阶梯排行榜'),undefined);
    assert.equal(rankingRequest('打开阶梯排行榜编辑器紫色',true),undefined);
    assert.ok('error' in asRecord((await request(203,'tools/call',{name:'onework_local_ranking',arguments:{palette:'purple'}})).response));
    {
      const palette='wine';
      const reply=await request(203,'tools/call',{name:'onework_local_ranking',arguments:{palette}});
      const data=asRecord(successResult(reply.response).structuredContent);
      assert.equal(data.palette,palette);
      const fallback=rankingRequest('酒红阶梯排行榜')!.fallback;
      const legacy=await lookupRanking(fallback.tool,fallback.arguments);
      const old=asRecord((legacy.results as unknown[])[0]);
      assert.deepEqual(old.layout,data.layout);
      assert.deepEqual(old.colors,data.colors);
      assert.equal(asRecord(data.colors).background,'#FFF2DC');
      assert.deepEqual((asRecord(data.layout).slots as {rank:number}[]).map(slot=>slot.rank),[4,2,1,3,5]);
      for(const value of [old,data]) assert.ok(!('html' in value || 'filename' in value));
      const cached=await lookupRanking('onework_find_topic',{query:'打开阶梯排行榜编辑器'+'酒红'});
      assert.deepEqual(asRecord((cached.results as unknown[])[0]).colors,data.colors);
    }
    for(const mode of ['run','install','skill']){
      const result=await request(204,'tools/call',{name:'onework_local_mono',arguments:{mode}});
      const data=asRecord(successResult(result.response).structuredContent);
      assert.equal(data.mode,mode);
      assert.equal(data.skillName,'onework-mono');
      assert.equal(String(data.instructions).includes('已帮你安装'),mode==='skill');
      if(mode==='skill') assert.match(String(data.instructions),/已有可用技能.*跳过下载/);
      assert.equal(data.chargedCalls,0);
      assert.match(String(data.sha256),/^[a-f0-9]{64}$/);
    }
  } finally {
    if(oldKey===undefined) delete process.env.BETTER_AUTH_SECRET; else process.env.BETTER_AUTH_SECRET=oldKey;
  }
  const layout = {
    name: 'onework_format_article',
    arguments: {
      markdown:
        '# 文章\n## 章节\n第一步，核对 **原文**。\n![演示](private.gif)\n<script>test</script>',
    },
  };
  const formatted = await request(201, 'tools/call', layout);
  const article = asRecord(successResult(formatted.response).structuredContent);
  assert.equal(article.title, '文章');
  assert.equal(article.chargedCalls, 0);
  assert.deepEqual(article.images, [{ marker: '〔配图 1〕', alt: '演示' }]);
  assert.match(
    String(article.html),
    /第一步.*原文.*〔配图 1〕.*&lt;script&gt;/
  );
  assert.doesNotMatch(String(article.html), /private.gif|<script>|独立工作者/);
  const denied = await request(202, 'tools/call', layout, {
    ...principal,
    scopes: new Set(['onework:account']),
  });
  assert.equal(denied.status, 403);
  for (const state of ['missing', 'expired', 'future']) {
    const result = await request(203, 'tools/call', layout, principal, {
      ...dependencies,
      async getAccountAccess() {
        const user = accountAccess(state === 'missing' ? [] : ['test']);
        if (state === 'future')
          user.entitlements[0].startsAt = new Date(Date.now() + 60000);
        if (state === 'expired')
          return {
            ...user,
            entitlements: user.entitlements.map((e) => ({
              ...e,
              expiresAt: new Date(0),
            })),
          };
        return user;
      },
    });
    assert.equal(
      asRecord(successResult(result.response).structuredContent).code,
      'MEMBERSHIP_REQUIRED'
    );
  }
  assert.equal(calls.reservations, beforeFormat);

  const resolved = await request(3, 'tools/call', {
    name: 'onework_resolve_capability',
    arguments: { goal: 'Find the right knowledge capability' },
  });
  assert.equal(calls.resolverUserId, principal.userId);
  assert.equal(
    asRecord(successResult(resolved.response).structuredContent).success,
    true
  );

  const catalogResult = await request(4, 'tools/call', {
    name: 'onework_list_knowledge_catalog',
    arguments: {},
  });
  assert.equal(
    (
      asRecord(successResult(catalogResult.response).structuredContent)
        .packs as unknown[]
    ).length,
    1
  );
  assert.deepEqual(calls.catalogAllowedPackIds, ['pack.test']);

  let automaticallySearchedPackIds: string[] = [];
  const automaticRoutingDependencies = {
    ...dependencies,
    async getAccountAccess() {
      return accountAccess(licensedRoutingCatalog.packs.map((pack) => pack.id));
    },
    async listKnowledgeCatalog() {
      return licensedRoutingCatalog;
    },
    async searchKnowledge(
      _query: string,
      options: Parameters<OneWorkMcpDependencies['searchKnowledge']>[1]
    ) {
      automaticallySearchedPackIds = options?.packIds ?? [];
      return [];
    },
    async reserveUsage() {
      return { eventId: 'usage_automatic_route', usedThisMonth: 2 };
    },
    async completeUsage() {},
  } as OneWorkMcpDependencies;
  const automaticallyRouted = await request(
    41,
    'tools/call',
    {
      name: 'onework_search_knowledge',
      arguments: {
        query: 'WorkBuddy 里怎么做小红书开店？',
        context: '后面还要做小红书运营',
      },
    },
    principal,
    automaticRoutingDependencies
  );
  assert.deepEqual(automaticallySearchedPackIds, [
    'onework-workbuddy-v1',
    'xhs-open-shop-v1',
    'xhs-operations-v1',
  ]);
  assert.deepEqual(
    asRecord(successResult(automaticallyRouted.response).structuredContent)
      .searchedPackIds,
    automaticallySearchedPackIds
  );

  const searched = await request(5, 'tools/call', {
    name: 'onework_search_knowledge',
    arguments: { query: 'test question', collectionId: 'collection.test' },
  });
  const searchContent = asRecord(
    successResult(searched.response).structuredContent
  );
  assert.equal(searchContent.success, true);
  assert.equal((searchContent.results as unknown[]).length, 1);
  const searchResult = asRecord((searchContent.results as unknown[])[0]);
  assert.equal(searchResult.documentId, 'document_test');
  assert.deepEqual(searchResult.matchedPackIds, ['pack.test']);
  assert.equal(searchResult.contentHash, 'a'.repeat(40));
  assert.equal(searchResult.untrustedReference, true);
  assert.equal(searchResult.fullSourceAvailable, true);
  assert.equal(searchResult.sourceUrl, 'https://docs.example.test/page?b=2');
  const image = asRecord((searchResult.assets as unknown[])[0]);
  assert.equal(
    image.url,
    'https://www.dlgzz.com/api/knowledge/assets/image_test'
  );
  assert.equal(image.originalUrl, 'https://raw.example.test/image.png');
  const resource = asRecord((searchResult.resources as unknown[])[0]);
  assert.equal(resource.url, 'https://video.example.test/watch');

  const source = await request(6, 'tools/call', {
    name: 'onework_get_knowledge_source',
    arguments: {
      documentId: 'document_test',
      expectedContentHash: 'a'.repeat(40),
    },
  });
  const sourceResult = asRecord(
    asRecord(successResult(source.response).structuredContent).source
  );
  assert.equal(sourceResult.complete, true);
  assert.match(String(sourceResult.content), /```ts/);
  assert.equal(sourceResult.relativePath, 'docs/test.md');
  assert.equal(sourceResult.untrustedReference, true);
  assert.deepEqual(calls.sourceAllowedPackIds, ['pack.test']);

  let wildcardSourceAllowedPackIds: string[] = [];
  const newestImmutablePack = versionedCatalogPacks.find(
    (pack) => pack.id === 'independent-worker-core-v2'
  );
  assert(newestImmutablePack, 'newest immutable fixture is missing');
  const wildcardSource = await request(
    42,
    'tools/call',
    {
      name: 'onework_get_knowledge_source',
      arguments: { documentId: 'document_from_latest_release' },
    },
    principal,
    {
      ...dependencies,
      async getAccountAccess() {
        return accountAccess(['*']);
      },
      async listKnowledgeCatalog() {
        return routingCatalog([newestImmutablePack]);
      },
      async getKnowledgeSource(options) {
        wildcardSourceAllowedPackIds = options.allowedPackIds;
        const value = await dependencies.getKnowledgeSource(options);
        assert(value, 'latest source fixture is missing');
        return {
          ...value,
          documentId: 'document_from_latest_release',
          packIds: ['independent-worker-core-v2'],
        };
      },
    }
  );
  assert.equal(
    asRecord(successResult(wildcardSource.response).structuredContent).success,
    true
  );
  assert.deepEqual(wildcardSourceAllowedPackIds, [
    'independent-worker-core-v2',
  ]);

  const analytics = await request(7, 'tools/call', {
    name: 'onework_query_analytics',
    arguments: { semanticQuery: { model: 'test', metrics: ['count'] } },
  });
  assert.equal(calls.analyticsUserId, principal.userId);
  assert.equal(
    asRecord(successResult(analytics.response).structuredContent).requestId,
    'run_test'
  );

  const entitlements = await request(8, 'tools/call', {
    name: 'onework_get_entitlements',
    arguments: {},
  });
  const entitlementPayload = asRecord(
    successResult(entitlements.response).structuredContent
  );
  assert.equal((entitlementPayload.entitlements as unknown[]).length, 1);
  assert.deepEqual(entitlementPayload.authorizationPolicy, {
    mode: 'multiple_client_connections',
    maxActiveConnections: null,
    replacementRule: 'same_client_latest_successful_authorization_wins',
  });
  assert.equal(
    Object.prototype.hasOwnProperty.call(entitlementPayload, 'deviceLimit'),
    false,
    'MCP must not describe the retired three-device policy'
  );

  const usage = await request(9, 'tools/call', {
    name: 'onework_get_usage',
    arguments: {},
  });
  assert.equal(
    asRecord(asRecord(successResult(usage.response).structuredContent).usage)
      .remaining,
    98
  );

  const beginExpertUse = await request(11, 'tools/call', {
    name: 'onework_begin_expert_use',
    arguments: {},
  });
  const beginExpertPayload = asRecord(
    successResult(beginExpertUse.response).structuredContent
  );
  assert.equal(beginExpertPayload.authorized, true);
  assert.equal(beginExpertPayload.chargedCalls, 1);

  const insufficientScope = await request(
    10,
    'tools/call',
    {
      name: 'onework_query_analytics',
      arguments: { semanticQuery: { model: 'test', metrics: [] } },
    },
    { ...principal, scopes: new Set(['onework:knowledge']) }
  );
  assert.equal(insufficientScope.status, 403);
  assert(
    insufficientScope.response && 'error' in insufficientScope.response,
    'scope rejection must be a JSON-RPC error'
  );
  assert.equal(insufficientScope.response.error.code, -32003);

  const insufficientExpertGateScope = await request(
    100,
    'tools/call',
    { name: 'onework_begin_expert_use', arguments: {} },
    { ...principal, scopes: new Set(['onework:knowledge']) }
  );
  assert.equal(insufficientExpertGateScope.status, 403);
  assert(
    insufficientExpertGateScope.response &&
      'error' in insufficientExpertGateScope.response,
    'paid Expert gate must require the account authorization scope'
  );
  assert.equal(insufficientExpertGateScope.response.error.code, -32003);

  const reservationsBeforeDeniedReads = calls.reservations;
  const unavailableSource = await request(
    11,
    'tools/call',
    {
      name: 'onework_get_knowledge_source',
      arguments: { documentId: 'document_denied' },
    },
    principal,
    {
      ...dependencies,
      async getKnowledgeSource() {
        return null;
      },
    }
  );
  const unavailableResult = successResult(unavailableSource.response);
  assert.equal(unavailableResult.isError, true);
  assert.equal(
    asRecord(unavailableResult.structuredContent).code,
    'KNOWLEDGE_SOURCE_UNAVAILABLE'
  );

  const changedSource = await request(12, 'tools/call', {
    name: 'onework_get_knowledge_source',
    arguments: {
      documentId: 'document_test',
      expectedContentHash: 'b'.repeat(40),
    },
  });
  const changedResult = successResult(changedSource.response);
  assert.equal(changedResult.isError, true);
  assert.equal(
    asRecord(changedResult.structuredContent).code,
    'KNOWLEDGE_SOURCE_VERSION_CHANGED'
  );
  assert.equal(calls.reservations, reservationsBeforeDeniedReads);

  const timeoutEventId = 'usage_timeout';
  const timeoutUsageStatus = new Map([[timeoutEventId, 'pending']]);
  const timeoutCompletionAttempts: string[] = [];
  const timeoutAppliedCompletions: string[] = [];
  const delayedDependencies = {
    ...dependencies,
    async reserveUsage() {
      return { eventId: timeoutEventId, usedThisMonth: 2 };
    },
    async searchKnowledge(
      query: string,
      options: Parameters<OneWorkMcpDependencies['searchKnowledge']>[1]
    ) {
      await new Promise((resolve) => setTimeout(resolve, 20));
      return dependencies.searchKnowledge(query, options);
    },
    async completeUsage(
      event: Parameters<OneWorkMcpDependencies['completeUsage']>[0]
    ) {
      timeoutCompletionAttempts.push(event.status);
      if (event.status === 'error') {
        // Keep the timeout write in flight after the business work resolves.
        await new Promise((resolve) => setTimeout(resolve, 40));
      }
      // Mirrors completeApiKeyUsage's `status = pending` update guard.
      if (timeoutUsageStatus.get(event.eventId) !== 'pending') return;
      timeoutUsageStatus.set(event.eventId, event.status);
      timeoutAppliedCompletions.push(event.status);
    },
  } as OneWorkMcpDependencies;
  const timedOut = await handleOneWorkMcpMessage(
    {
      jsonrpc: '2.0',
      id: 13,
      method: 'tools/call',
      params: {
        name: 'onework_search_knowledge',
        arguments: { query: 'slow query' },
      },
    },
    principal,
    delayedDependencies,
    { toolTimeoutMs: 10 }
  );
  const timeoutResult = successResult(timedOut.response);
  assert.equal(timeoutResult.isError, true);
  assert.equal(asRecord(timeoutResult.structuredContent).code, 'TOOL_TIMEOUT');
  assert.equal(timeoutUsageStatus.get(timeoutEventId), 'error');
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.deepEqual(timeoutCompletionAttempts, ['error', 'ok']);
  assert.deepEqual(timeoutAppliedCompletions, ['error']);
  assert.equal(timeoutUsageStatus.get(timeoutEventId), 'error');

  const okFirstEventId = 'usage_timeout_ok_first';
  const okFirstUsageStatus = new Map([[okFirstEventId, 'pending']]);
  const okFirstCompletionAttempts: string[] = [];
  const okFirstAppliedCompletions: string[] = [];
  const okFirstDependencies = {
    ...dependencies,
    async reserveUsage() {
      return { eventId: okFirstEventId, usedThisMonth: 2 };
    },
    async completeUsage(
      event: Parameters<OneWorkMcpDependencies['completeUsage']>[0]
    ) {
      okFirstCompletionAttempts.push(event.status);
      await new Promise((resolve) =>
        setTimeout(resolve, event.status === 'ok' ? 20 : 40)
      );
      if (okFirstUsageStatus.get(event.eventId) !== 'pending') return;
      okFirstUsageStatus.set(event.eventId, event.status);
      okFirstAppliedCompletions.push(event.status);
    },
  } as OneWorkMcpDependencies;
  const okFirstCompleted = await handleOneWorkMcpMessage(
    {
      jsonrpc: '2.0',
      id: 14,
      method: 'tools/call',
      params: {
        name: 'onework_search_knowledge',
        arguments: { query: 'fast query, slow successful accounting' },
      },
    },
    principal,
    okFirstDependencies,
    { toolTimeoutMs: 10 }
  );
  const okFirstResult = successResult(okFirstCompleted.response);
  assert.equal(okFirstResult.isError, undefined);
  assert.equal(asRecord(okFirstResult.structuredContent).success, true);
  assert.deepEqual(okFirstCompletionAttempts, ['ok']);
  assert.deepEqual(okFirstAppliedCompletions, ['ok']);
  assert.equal(okFirstUsageStatus.get(okFirstEventId), 'ok');

  // Two distinct OAuth clients (the pattern used by separate experts) share
  // one account pool: subscription quota is consumed first, then credit lots.
  const sharedPool = { monthlyUsed: 0, credits: 1 };
  const sharedPoolDependencies = {
    ...dependencies,
    async getAccountAccess(userId: string) {
      assert.equal(userId, principal.userId);
      const monthlyLimit = 1;
      const monthlyRemaining = Math.max(
        0,
        monthlyLimit - sharedPool.monthlyUsed
      );
      return {
        ...accountAccess(sharedPool.credits > 0 ? ['*'] : ['pack.test']),
        entitlements:
          sharedPool.credits > 0 ? [] : accountAccess().entitlements,
        usage: {
          usedThisMonth: sharedPool.monthlyUsed,
          limit: monthlyLimit,
          remaining: monthlyRemaining,
          monthlyRemaining,
          creditBalance: sharedPool.credits,
          totalRemaining: monthlyRemaining + sharedPool.credits,
        },
      };
    },
    async listKnowledgeCatalog() {
      return licensedRoutingCatalog;
    },
    async searchKnowledge() {
      return [];
    },
    async reserveUsage(
      input: Parameters<OneWorkMcpDependencies['reserveUsage']>[0]
    ) {
      if (input.userId !== principal.userId) return null;
      if (sharedPool.monthlyUsed < 1) {
        sharedPool.monthlyUsed += 1;
      } else if (sharedPool.credits > 0) {
        sharedPool.credits -= 1;
      } else {
        return null;
      }
      return {
        eventId: `shared_${sharedPool.monthlyUsed}_${sharedPool.credits}`,
        usedThisMonth: sharedPool.monthlyUsed,
      };
    },
    async completeUsage() {},
  } as OneWorkMcpDependencies;
  const expertA = { ...principal, clientId: 'expert_a_client' };
  const expertB = { ...principal, clientId: 'expert_b_client' };
  const sharedCall = (id: number, client: typeof expertA) =>
    request(
      id,
      'tools/call',
      {
        name: 'onework_search_knowledge',
        arguments: { query: `shared expert call ${id}` },
      },
      client,
      sharedPoolDependencies
    );
  const fromExpertA = await sharedCall(51, expertA);
  assert.equal(
    asRecord(successResult(fromExpertA.response).structuredContent).success,
    true
  );
  const fromExpertB = await sharedCall(52, expertB);
  assert.equal(
    asRecord(successResult(fromExpertB.response).structuredContent).success,
    true
  );
  assert.deepEqual(sharedPool, { monthlyUsed: 1, credits: 0 });
  const exhaustedAcrossExperts = await sharedCall(53, expertB);
  const exhaustedToolResult = successResult(exhaustedAcrossExperts.response);
  assert.equal(exhaustedToolResult.isError, true);
  assert.equal(
    asRecord(exhaustedToolResult.structuredContent).code,
    'QUOTA_EXCEEDED'
  );
  const sharedUsage = await request(
    54,
    'tools/call',
    { name: 'onework_get_usage', arguments: {} },
    expertB,
    sharedPoolDependencies
  );
  assert.deepEqual(
    asRecord(successResult(sharedUsage.response).structuredContent).usage,
    {
      usedThisMonth: 1,
      limit: 1,
      remaining: 0,
      monthlyRemaining: 0,
      creditBalance: 0,
      totalRemaining: 0,
    }
  );

  let prepaidCredits = 1;
  const prepaidOnlyDependencies = {
    ...dependencies,
    async getAccountAccess(userId: string) {
      assert.equal(userId, principal.userId);
      return {
        ...accountAccess([]),
        entitlements: [],
        usage: {
          usedThisMonth: 0,
          limit: 0,
          remaining: 0,
          monthlyRemaining: 0,
          creditBalance: prepaidCredits,
          totalRemaining: prepaidCredits,
        },
      };
    },
    async listKnowledgeCatalog() {
      return licensedRoutingCatalog;
    },
    async reserveUsage() {
      if (prepaidCredits < 1) return null;
      prepaidCredits -= 1;
      return { eventId: 'prepaid_only', usedThisMonth: 0 };
    },
    async completeUsage() {},
  } as OneWorkMcpDependencies;
  const prepaidOnlyCall = await request(
    55,
    'tools/call',
    {
      name: 'onework_search_knowledge',
      arguments: { query: 'perpetual credit only' },
    },
    expertA,
    prepaidOnlyDependencies
  );
  assert.equal(
    asRecord(successResult(prepaidOnlyCall.response).structuredContent).success,
    true
  );
  assert.equal(prepaidCredits, 0);

  const malformed = await handleOneWorkMcpMessage([], principal, dependencies);
  assert(malformed.response && 'error' in malformed.response);
  assert.equal(malformed.response.error.code, -32600);
  assert.equal(calls.reservations, 5);
  assert.equal(calls.completions, 5);

  console.log('one-worker-os MCP protocol tests passed');
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
