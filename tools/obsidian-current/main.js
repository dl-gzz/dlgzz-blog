const { Plugin, Modal, Notice, TFile } = require('obsidian');
const http = require('node:http'),
  crypto = require('node:crypto'),
  fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os');
const site = 'https://www.dlgzz.com';
const folder = '网站同步稿';
const hash = (s) => crypto.createHash('sha256').update(s).digest('hex');
function bridge(op, open) {
  const secret = crypto.randomBytes(32).toString('hex');
  let used = false;
  return new Promise((resolve, reject) => {
    const server = http.createServer(async (req, res) => {
      const host = '127.0.0.1:' + server.address().port;
      const end = (code, data = '') => {
        res.writeHead(code);
        res.end(data);
      };
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Referrer-Policy', 'no-referrer');
      res.setHeader(
        'Content-Security-Policy',
        "default-src 'none'; script-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'"
      );
      if (req.headers.host !== host) return end(403);
      if (req.method === 'GET' && req.url === '/') {
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        return end(
          200,
          `<!doctype html><meta charset="utf-8"><title>独立工作者 · 本机同步</title>
     <button id="go">打开网站核对当前文章</button><p id="info">如未自动打开，请点击上方按钮。3 分钟内有效。</p>
     <script>
     const secret=location.hash.slice(1), site='https://www.dlgzz.com';
     history.replaceState(null,'','/');
     let child;
     const call=(url,data)=>fetch(url,{method:'POST',headers:{'X-Binding':secret},body:JSON.stringify(data)});
     window.onmessage=async e=>{
       if(!child||e.source!==child||e.origin!==site)return;
       if(e.data==='ready'){
         const r=await call('/request',{});
         if(r.ok)child.postMessage(await r.json(),site);
       }else if(e.data?.data||e.data?.error){
         const r=await call('/done',e.data);
         document.querySelector('#info').textContent=r.ok?'已回传 Obsidian，请查看笔记。':'请返回笔记重试。';
         child=null;
       }
     };
     function start(){child=window.open(site+'/api/admin/obsidian#'+location.origin,'_blank')}
     document.querySelector('#go').onclick=start;
     if(secret)start();
     </script>`
        );
      }
      if (
        req.method !== 'POST' ||
        req.headers.origin !== 'http://' + host ||
        req.headers['x-binding'] !== secret
      )
        return end(403);
      if (req.url === '/request' && !used) {
        used = true;
        return end(200, JSON.stringify(op));
      }
      if (req.url !== '/done' || !used) return end(403);
      try {
        let raw = '';
        req.setEncoding('utf8');
        for await (const part of req) {
          raw += part;
          if (raw.length > 180000) throw Error();
        }
        const data = JSON.parse(raw);
        end(200);
        stop();
        if (data.error) reject(Error(data.error));
        else resolve(data.data);
      } catch {
        end(400);
      }
    });
    const stop = () => {
      clearTimeout(timer);
      server.close();
    };
    const timer = setTimeout(() => {
      stop();
      reject(Error('同步窗口已过期，请重新发起。'));
    }, 180000);
    server.on('error', () => {
      stop();
      reject(Error('无法打开本地核对窗口'));
    });
    server.listen(0, '127.0.0.1', () =>
      open('http://127.0.0.1:' + server.address().port + '/#' + secret)
    );
  });
}
class Pull extends Modal {
  onOpen() {
    this.contentEl.createEl('h3', { text: '拉取并绑定公开文章' });
    const input = this.contentEl.createEl('input', {
      placeholder: 'D04 或正式文章网址',
    });
    this.contentEl.createEl('button', {
      text: '拉取新副本（不覆盖）',
    }).onclick = () => {
      let key = input.value.trim();
      if (key.startsWith(site + '/blog/')) key = new URL(key).pathname;
      if (!/^(?:D\d{2,}|\/blog\/(?:read\/)?[a-z0-9-]+)$/i.test(key))
        return new Notice('请输入编号或正式文章网址');
      this.close();
      this.done(key);
    };
  }
}
module.exports = class Current extends Plugin {
  onload() {
    this.addCommand({
      id: 'pull',
      name: '拉取并绑定线上文章',
      callback: () => {
        const modal = new Pull(this.app);
        modal.done = (key) => this.run(key);
        modal.open();
      },
    });
    this.addCommand({
      id: 'sync',
      name: '同步当前绑定文章',
      callback: () => this.run(),
    });
    this.addRibbonIcon('upload-cloud', '同步当前绑定文章', () => this.run());
  }
  async run(key) {
    if (this.busy) return new Notice('当前有一篇文章正在核对');
    this.busy = true;
    try {
      const vault = this.app.vault;
      const dir = path.join(
        os.homedir(),
        '.dlgzz-article-bindings',
        hash(vault.adapter.getBasePath())
      );
      const binding = (p) => path.join(dir, hash(p) + '.json');
      const send = (op) => bridge(op, (url) => window.open(url, '_blank'));
      let file, row, marker;
      if (key) {
        row = await send({ action: 'pull', key });
        marker = crypto.randomUUID();
        if (!vault.getAbstractFileByPath(folder))
          await vault.createFolder(folder);
        const title = row.text.title
          .replace(/[\\/:*?"<>|#^[\]]/g, '-')
          .slice(0, 60);
        const note =
          '---\nbinding: ' +
          marker +
          '\ntitle: ' +
          JSON.stringify(row.text.title) +
          '\nsummary: ' +
          JSON.stringify(row.text.summary) +
          '\n---\n\n' +
          row.text.body +
          '\n';
        file = await vault.create(
          folder + '/' + title + ' ' + marker.slice(0, 8) + '.md',
          note
        );
      } else {
        file = this.app.workspace.getActiveFile();
        if (
          !(file instanceof TFile) ||
          file.parent?.path !== folder ||
          !fs.existsSync(binding(file.path))
        )
          throw Error('当前笔记未绑定，请先拉取线上文章');
        const meta = JSON.parse(fs.readFileSync(binding(file.path), 'utf8'));
        const view = this.app.workspace.activeEditor;
        const raw =
          view?.file === file ? view.editor.getValue() : await vault.read(file);
        const m = raw
          .replace(/\r/g, '')
          .match(
            /^---\nbinding: ([a-f0-9-]+)\ntitle: (.*)\nsummary: (.*)\n---\n([\s\S]+)$/
          );
        if (!m || m[1] !== meta.marker)
          throw Error('绑定或属性格式已改变，请重新拉取并合并');
        marker = meta.marker;
        const parse = (s) => (s.startsWith('"') ? JSON.parse(s) : s);
        const text = {
          title: parse(m[2]),
          summary: parse(m[3]),
          body: m[4].trim(),
        };
        if (
          /%%|\[\[|<!--|(?:file|obsidian):\/\/|\/Users\//i.test(
            JSON.stringify(text)
          )
        )
          throw Error('请移除私注、本地地址或双链再同步');
        row = await send({
          action: 'sync',
          key: meta.id,
          revision: meta.revision,
          text,
        });
        if (row.id !== meta.id) throw Error('文章不匹配');
      }
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      fs.writeFileSync(
        binding(file.path),
        JSON.stringify({ marker, id: row.id, revision: row.revision }),
        { mode: 0o600 }
      );
      if (key) await this.app.workspace.getLeaf('tab').openFile(file);
      new Notice((key ? '已绑定：' : '已同步：') + row.text.title);
    } catch (e) {
      new Notice(e.message || '同步失败', 10000);
    } finally {
      this.busy = false;
    }
  }
};
