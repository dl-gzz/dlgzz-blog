import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import examples from './examples.json';
import { version } from './spec';

export function quotePackage() {
  const read = (name: string) =>
    readFileSync(join(process.cwd(), 'src/lib/quote-local', name), 'utf8');
  // Distribute only the sanitized template and explicitly selected sample assets.
  const names = [
    'miniprogram/app.js','miniprogram/app.json','miniprogram/app.wxss',
    'miniprogram/data/product.js','miniprogram/sitemap.json',
    ...['intro','index','product'].flatMap(page =>
      ['js','wxml','wxss','json'].map(ext => 'miniprogram/pages/'+page+'/'+page+'.'+ext)),
    ...['index.js','inquiry-guard.js','feishu.js','package.json'].map(f=>'cloudfunctions/quotation/'+f)
  ];
  const assets = {
    reference: JSON.parse(read('storefront/reference.json')),
    docs: Object.fromEntries(['业务逻辑.md','修改指南.md','接口说明.md','验收标准.md'].map(f=>[f, read('storefront/'+f)])),
    storefront: Object.fromEntries(names.map(f=>[f, read('storefront/'+f)])),
    storePreview: read('storefront/preview.html'),
    storeGuide: read('storefront/guide.md'),
    photos: Object.fromEntries(['cashew','pistachio','raisin','received'].map(k=>[k,
      readFileSync(join(process.cwd(),'src/lib/quote-local/storefront/photos',k+'.jpg')).toString('base64')])),
    ui: read('ui.html'),
    engine: read('engine.js'),
    page: read('mini/index.js'),
    layout: read('mini/index.wxml'),
    styles: read('mini/app.wxss'),
    skill: read('skill.md'),
    readme: read('guide.md'),
  };
  const html = assets.ui
    .replace('/*ENGINE*/', () => assets.engine)
    .replace('/*DATA*/', () =>
      JSON.stringify([assets.reference, examples.rental, examples.custom]).replace(/</g, '\\u003c')
    );
  const cli = [
    assets.engine,
    'const version=' + JSON.stringify(version) + ';',
    'const examples=' + JSON.stringify(examples) + ';',
    'const assets=' + JSON.stringify(assets) + ';',
    read('storefront/build.txt'),
    read('storefront/source.txt'),
    read('cli.txt'),
  ].join('\n');
  return { cli, html, sha256: createHash('sha256').update(cli).digest('hex') };
}
function sign(exp: number, hash: string) {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret || Buffer.byteLength(secret) < 32) return null;
  return createHmac('sha256', secret)
    .update(['onework-quote', version, exp, hash].join(':'))
    .digest('hex');
}
export function issueQuote(origin: string, expiresAt: Date, kind: 'cli' | 'archive' = 'cli') {
  const exp = Math.min(Date.now() + 300000, expiresAt.getTime());
  const { sha256 } = kind === 'archive' ? quoteArchive() : quotePackage();
  const sig = sign(exp, sha256);
  if (!sig || !Number.isSafeInteger(exp) || exp <= Date.now()) return null;
  return {
    url: origin + '/api/quote-local?' + kind + '&exp=' + exp + '&sig=' + sig,
    sha256,
    expiresAt: new Date(exp).toISOString(),
  };
}
export function validQuote(exp: number, hash: string, sig: string) {
  if (
    !Number.isSafeInteger(exp) ||
    exp <= Date.now() ||
    !/^[a-f0-9]{64}$/.test(sig)
  )
    return false;
  const expected = sign(exp, hash);
  return !!expected && timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
}

// The ZIP contains only a sanitized project. No CLI or installation step.
export const archiveName = `onework-quote-${version}.zip`;
export function quoteArchive() {
  const bytes = readFileSync(join(process.cwd(), 'skill-releases', 'onework-quote', version, archiveName));
  return { bytes, sha256: createHash('sha256').update(bytes).digest('hex') };
}

// A separate, short-lived challenge binds the second call to this member and build.
// The client is responsible for obtaining the user's explicit reply.
export function installChallenge(user: string, expiresAt: Date, time?: number) {
  const exp = time ?? Math.min(Date.now() + 300000, expiresAt.getTime());
  if (!Number.isSafeInteger(exp) || exp <= Date.now() || exp > expiresAt.getTime()) return null;
  const mac = sign(exp, JSON.stringify(['confirm-install',user,quotePackage().sha256]));
  return mac ? exp + '.' + mac : null;
}
export function verifyChallenge(user: string, expiresAt: Date, token: string) {
  if (!/^\d{13}\.[a-f0-9]{64}$/.test(token)) return false;
  const expected = installChallenge(user, expiresAt, Number(token.split('.')[0]));
  return !!expected && timingSafeEqual(Buffer.from(token), Buffer.from(expected));
}
