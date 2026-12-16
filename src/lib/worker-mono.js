// Pure formatter shared by the authenticated MCP, JavaScriptCore and the draft service.
// The caller owns image resolution. Only the private app uses !media: records.
function renderWorkerMono(lines, options = {}) {
  const {
    size,
    spacing,
    accent,
    preset,
    widths = {},
    signature = '',
  } = options;
  const [base, leading] = {
    original: [14, 19],
    reading: [15, 19],
    business: [15, 17],
    editorial: [16, 20],
    data: [14, 17],
  }[preset] || [15, 19];
  const px = size || base;
  const lh = (spacing || leading) / 10;
  const ink = accent || '#161616';
  const font =
    '-apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif';
  const body = `font-size:${px}px;line-height:${lh};letter-spacing:.5px;color:#353535;`;
  const esc = (s) =>
    s
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  const num = (i) => String(i).padStart(2, '0');
  const small = 'font:600 11px/1.5 Menlo,monospace;letter-spacing:1px;';
  const out = [];
  let section = 0;
  let image = 0;
  let code = null;
  let first = true;
  const emphasis = (s) =>
    esc(s).replace(
      /\*\*([^*\n]+)\*\*/g,
      (_, v) =>
        `<strong style="color:${ink};border-bottom:1px solid #bbb">${v}</strong>`
    );
  function inline(s) {
    const re =
      /`([^`\n]+)`|\[([^\]\n]{1,256})\]\((https?:\/\/[^\s<>"()]{1,2048})\)/gi;
    let result = '';
    let start = 0;
    for (const m of s.matchAll(re)) {
      result += emphasis(s.slice(start, m.index));
      result += m[1]
        ? `<code style="background:#f4f4f4">${esc(m[1])}</code>`
        : `<a style="color:${ink};text-decoration:underline" href="${esc(m[3])}">${esc(m[2])}</a>`;
      start = m.index + m[0].length;
    }
    return result + emphasis(s.slice(start));
  }
  if (signature) {
    out.push(
      `<section style="margin:4px 0 26px;border-bottom:1px solid #222;padding-bottom:10px;color:#171717"><span style="display:inline-block;vertical-align:middle;margin-right:9px;background:#151515;color:white;padding:2px 7px;font:700 14px/1.4 Menlo,monospace">1/</span><strong style="font-size:15px;letter-spacing:2px">${esc(signature)}</strong></section>`
    );
  }
  const flushCode = () => {
    out.push(
      `<pre style="font-size:13px;white-space:pre-wrap;background:#f5f5f5;padding:12px">${esc(code.join('\n'))}</pre>`
    );
    code = null;
  };
  for (const raw of lines) {
    const s = raw.trim();
    if (/^```/.test(s)) {
      if (code) flushCode();
      else code = [];
      continue;
    }
    if (code && s.startsWith('!media:')) flushCode();
    if (code) {
      code.push(raw);
      continue;
    }
    if (!s) continue;
    const lead = first;
    first = false;
    const heading = s.match(/^(#{1,6})\s+(.+)$/);
    const step = s.match(
      /^(?:\*\*)?(第[一二三四五六七八九十百零\d]+步)[，：、.。\s]+(.+?)(?:\*\*)?$/
    );
    const example = s.match(/^(.{1,44}?[：:])\s*(“.+”)$/);
    if (s.startsWith('!media:')) {
      const n = ++image;
      const frame = /\.gif$/i.test(s)
        ? 'border:3px solid #171717;border-radius:10px;overflow:hidden;'
        : '';
      out.push(
        `<p style="box-sizing:border-box;margin:20px auto 26px;width:${widths[n] || 100}%;text-align:center;${frame}">〔配图 ${n}〕</p>`
      );
    } else if (heading && heading[1].length <= 2) {
      out.push(
        `<section style="margin:36px 0 19px;border-top:1px solid #ccc;padding-top:10px"><p style="margin:0 0 6px;${small}color:${ink}">${num(++section)}　/</p><p style="margin:0;font-weight:700;text-wrap:balance;font-size:${px + 5}px;line-height:1.5;color:${ink}">${inline(heading[2])}</p></section>`
      );
    } else if (heading || step) {
      const prefix = step
        ? `<span style="font-size:12px;color:white;background:${ink};padding:3px 6px;margin-right:8px">${step[1]}</span>`
        : '';
      out.push(
        `<p style="margin:26px 0 12px;font-size:${px + 1}px;line-height:1.8;font-weight:650;color:${ink}">${prefix}${inline((heading || step)[2])}</p>`
      );
    } else if (/^(-{3,}|\*{3,})$/.test(s)) {
      out.push(
        '<section style="margin:28px auto;width:30px;border-top:2px solid #333"></section>'
      );
    } else if (s.startsWith('>') || example) {
      if (example)
        out.push(
          `<p style="${body}margin:20px 0 8px">${inline(example[1])}</p>`
        );
      out.push(
        `<p style="${body}margin:0 0 18px;border-left:2px solid ${ink};padding:6px 0 6px 14px;color:${ink}">${inline(example ? example[2] : s.slice(1).trim())}</p>`
      );
    } else {
      const special =
        lead && /^“.+”$/.test(s)
          ? `text-wrap:balance;font-size:${px + 3}px;font-weight:600;color:${ink};`
          : '';
      out.push(
        `<p style="${body}margin:0 0 16px;${special}">${inline(s.replace(/^[-*+]\s+/, '• '))}</p>`
      );
    }
  }
  if (code) flushCode();
  return `<section style="background:#fff;font-family:${esc(font)};overflow-wrap:anywhere">${out.join('')}<section style="margin:32px auto 16px;width:18px;border-top:3px solid #222"></section></section>`;
}
export { renderWorkerMono };
