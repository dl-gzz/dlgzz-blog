import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
export function monoPackage() {
  const read = (file: string) =>
    readFileSync(join(process.cwd(), 'src/lib', file), 'utf8');
  const engine =
    read('worker-mono.js').replace(/export \{ renderWorkerMono \};\s*$/, '') +
    '\n' +
    read('mono-local/prepare.js');
  const html = read('mono-local/ui.html').replace('/*ENGINE*/', () => engine);
  const cli =
    engine +
    '\nconst offlinePage=' +
    JSON.stringify(html) +
    ';\n' +
    read('mono-local/cli.txt');
  return { html, cli, sha256: createHash('sha256').update(cli).digest('hex') };
}

import { createHmac, timingSafeEqual } from 'node:crypto';
export function signature(exp: number, hash: string) {
  const key = process.env.BETTER_AUTH_SECRET;
  if (!key || Buffer.byteLength(key)<32) throw new Error('Signing unavailable');
  return createHmac('sha256',key).update('onework:mono:v1:'+exp+':'+hash).digest('hex');
}
export function validDownload(exp:number,hash:string,sig:string){
  return Number.isSafeInteger(exp) && exp>Date.now() && /^[a-f0-9]{64}$/.test(sig) &&
    timingSafeEqual(Buffer.from(sig),Buffer.from(signature(exp,hash)));
}
