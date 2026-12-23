// Invoked only by test-cms-original.cjs, in-memory database and synthetic admin session.
module.exports = async function browserTest({
  catalog,
  post,
  read,
  file,
  member,
}) {
  const assert = require('node:assert/strict');
  const pw = require(
    require.resolve('playwright', { paths: [process.env.CMS_BROWSER_DEPS] })
  );
  const js = require('esbuild').buildSync({
    stdin: {
      contents: `
    import {createRoot} from 'react-dom/client';
    import {ContentPanel} from './src/components/dashboard/content-panel';
    import {ArticleGallery} from './src/components/article-gallery';
    const root=createRoot(document.body);
    window.admin=c=>root.render(<ContentPanel initial={c}/>);
    window.gallery=props=>root.render(<ArticleGallery {...props}/>);
  `,
      resolveDir: process.cwd(),
      loader: 'tsx',
    },
    bundle: true,
    jsx: 'automatic',
    write: false,
  }).outputFiles[0].text;
  const css = await require('postcss')([
    require('@tailwindcss/postcss')(),
  ]).process(
    '@import "tailwindcss" source(none);@source "./src/components/dashboard/content-panel.tsx";@source "./src/components/article-gallery.tsx";',
    { from: 'test.css' }
  );
  const b = await pw.chromium.launch({ channel: 'chrome' });
  try {
    for (const width of [390, 1366]) {
      const p = await b.newPage({ viewport: { width, height: 844 } });
      p.setDefaultTimeout(4000);
      await p.route('**/*', async (r) => {
        const path = new URL(r.request().url()).pathname;
        if (path.startsWith('/api/cms-original/')) {
          const response = await read(path);
          return r.fulfill({
            status: response.status,
            contentType: 'image/webp',
            body: Buffer.from(await response.arrayBuffer()),
          });
        }
        return r.fulfill({ path: file });
      });
      await p.setContent(
        '<base href="http://localhost/"><style>' + css.css + '</style>'
      );
      await p.addScriptTag({ content: js });
      await p.exposeFunction('saveAdmin', async (op) => {
        const res = await post(op);
        assert.equal(res.status, 200);
        return res.json();
      });
      await p.evaluate(
        (c) => {
          window.fetch = async (url, opts) =>
            Response.json(
              await window.saveAdmin(JSON.parse(opts.body.get('op')))
            );
          window.admin(c);
        },
        { ...(await catalog()), assets: [] }
      );
      await p.getByText('编辑', { exact: true }).first().click();
      await p.getByText('＋ 添加模板').click();
      const last = p.locator('details').last();
      const label = width === 390 ? '烘焙包装01' : '烘焙包装02';
      await last.getByPlaceholder('电商主图01').fill(label);
      await last.getByLabel('上传原稿',{exact:true}).setInputFiles(file);
      await last.getByAltText('待保存原稿').waitFor();
      await last
        .locator('textarea')
        .first()
        .fill('专属' + label);
      await p.getByText('保存并更新').click();
      await p.getByRole('dialog').waitFor({ state: 'hidden' });
      const item = (await catalog()).items.find((i) => i.id === 'd002');
      assert.equal(item.templateRules[label].layout, '专属' + label);
      const result = (await member('D002 ' + label)).response.result;
      assert.equal(
        result.structuredContent.results[0].design.layout,
        '专属' + label
      );
      assert.equal(result.content.length, 2);
      await p.evaluate(
        ({ palette, originals }) => window.gallery({ palette, originals }),
        item
      );
      const figure = async (label) =>
        p.getByText(label, { exact: true }).boundingBox();
      const a = await figure('海报01'),
        second = await figure('海报02'),
        ppt = await figure('PPT01');
      assert.ok(
        width === 390 ? second.y > a.y : second.y === a.y && second.x > a.x
      );
      assert.ok(ppt.y > second.y);
      await p.getByRole('button', { name: '放大' + label }).click();
      await p.getByRole('button', { name: '切换缩放' }).click();
      await p.waitForFunction(
        () => document.querySelector('dialog[open] img')?.naturalWidth > 0
      );
      await p.getByText('关闭', { exact: true }).click();
      assert.ok(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth
        )
      );
      console.log('PASS Chrome upload, query, grouping and zoom', width, label);
      if(process.env.PALETTE_FIXTURE){
        const dir=process.env.PALETTE_FIXTURE;
        const data=require(dir+'/模板资料.json');
        const src=f=>'data:image/png;base64,'+require('fs').readFileSync(dir+'/'+f,'base64');
        await p.evaluate(originals=>window.gallery({originals}),data.originals.map(o=>({label:o.label,url:src(o.file),pages:o.pages?.slice(1).map(src)})));
        await p.getByAltText('PPT01 第2页').waitFor();
        await p.evaluate(()=>Promise.all([...document.images].map(i=>i.decode())));
        const [left,right]=await Promise.all(['抖音封面01','抖音横封面01'].map(name=>p.getByAltText(name,{exact:true}).boundingBox()));
        assert.ok(left.x<right.x && Math.abs(left.y-right.y)<1 && Math.abs(left.height-right.height)<1,JSON.stringify([left,right]));
        for(const name of ['抖音封面01','抖音横封面01','PPT01','PPT01 第2页']){
          await p.getByRole('button',{name:'放大'+name,exact:true}).click();
          await p.getByText('关闭',{exact:true}).click();
        }
        console.log('PASS paired covers and two PPT pages',width,left.height,right.height);
      }
      await p.close();
    }
  } finally {
    await b.close();
  }
};
