function prepareMono(markdown, signature = '') {
  markdown = markdown.trim();
  signature = signature.trim();
  if (
    !markdown ||
    markdown.length > 16000 ||
    signature.length > 32 ||
    /[\r\n]/.test(signature) ||
    /〔配图 \d+〕|^\s*!media:/m.test(markdown + '\n' + signature)
  )
    throw Error('请检查正文、署名或保留标记（最多 16000 字）');
  const lines = markdown.split(/\r\n?|\n/);
  const title = lines[0].match(/^#\s+(.+)$/)?.[1] || '';
  if (title) lines.shift();
  if (!lines.some((line) => line.trim()) || lines.length > 500) {
    throw new Error(
      '请输入正文，最多 500 行'
    );
  }
  const images = [];
  let fenced = false;
  const body = lines.map((line) => {
    if (line.trim().startsWith('```')) fenced = !fenced;
    if (fenced) return line;
    const match = line.trim().match(/^!\[([^\]]*)\]\((.+)\)$/);
    if (!match) return line;
    images.push({ marker: `〔配图 ${images.length + 1}〕`, alt: match[1] });
    return /\.gif>?(?:[?#].*)?$/i.test(match[2])
      ? '!media:slot.gif'
      : '!media:slot';
  });
  const html = renderWorkerMono(body, { signature });

  if (images.length > 60) throw Error('配图最多 60 张');
  return { title, html, images };
}
