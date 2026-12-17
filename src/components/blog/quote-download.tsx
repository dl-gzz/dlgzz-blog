import { quoteArchive } from '@/lib/quote-local/package';
import { version } from '@/lib/quote-local/spec';

export function QuoteDownload() {
  return (
    <section className="my-6">
      <a
        href="/api/quote-local?download"
        className="font-semibold underline underline-offset-4"
      >
        会员下载原版工程 ZIP · v{version}
      </a>
      <p className="text-sm text-muted-foreground">
        约 1 MB，支持 macOS 和 Windows。解压后用浏览器打开 preview.html
        即可试用。
      </p>
      <details className="text-xs text-muted-foreground">
        <summary className="cursor-pointer">查看 ZIP 校验值</summary>
        <code className="break-all">SHA-256 {quoteArchive().sha256}</code>
      </details>
    </section>
  );
}
