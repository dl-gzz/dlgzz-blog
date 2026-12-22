import {policies,disabled} from '@/lib/cms-resources';
import { monoPackage, validDownload } from '@/lib/mono-local/package';
export async function GET(req:Request){
 if(new URL(req.url).searchParams.has('cli')&&disabled(await policies(),'skill:mono-local'))return new Response(null,{status:404});
 const params=new URL(req.url).searchParams;
 const pkg=monoPackage();
 if(!params.has('cli')) return new Response(pkg.html,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-cache','Referrer-Policy':'no-referrer'}});
 if(!validDownload(Number(params.get('exp')),pkg.sha256,params.get('sig')||'')) return new Response(null,{status:403});
 return new Response(pkg.cli,{headers:{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'private, no-store','Content-Disposition':'attachment; filename="mono.mjs"'}});
}
