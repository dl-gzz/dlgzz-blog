import { Button } from '@/components/ui/button';
import { websiteConfig } from '@/config/website';
import { LocaleLink } from '@/i18n/navigation';
import { PlanIntervals, type Price } from '@/payment/types';
import {
  ArrowRight,
  Brain,
  Check,
  CircleCheck,
  MessageSquareText,
} from 'lucide-react';

const memberPrices: Price[] = websiteConfig.price.plans.pro.prices;
const formatMembershipPrice = (interval: PlanIntervals) => {
  const price = memberPrices.find(
    (entry) => entry.interval === interval && !entry.disabled
  );
  if (!price) return null;
  return new Intl.NumberFormat('zh-CN', {
    style: 'currency',
    currency: price.currency,
    maximumFractionDigits: 2,
    minimumFractionDigits: 0,
  }).format(price.amount / 100);
};

function SectionEyebrow({ children }: { children: React.ReactNode }) {
  return (
    <div className="inline-flex items-center gap-2 rounded-full border border-blue-100 bg-blue-50 px-3 py-1.5 text-xs font-semibold tracking-[0.16em] text-blue-700 uppercase">
      <span className="size-1.5 rounded-full bg-blue-500" />
      {children}
    </div>
  );
}

export default function OneWorkOSHome() {
  return (
    <div className="overflow-hidden bg-white text-slate-950">
      <section className="relative isolate overflow-hidden border-b border-slate-200 bg-white px-4 pb-20 pt-14 sm:pt-20 lg:pb-28">
        <div
          aria-hidden
          className="absolute inset-0 -z-10 bg-[radial-gradient(circle_at_50%_0%,rgba(37,99,235,.16),transparent_36%),radial-gradient(circle_at_8%_18%,rgba(96,165,250,.12),transparent_26%)]"
        />
        <div
          aria-hidden
          className="absolute inset-0 -z-10 opacity-50 [background-image:linear-gradient(rgba(148,163,184,.16)_1px,transparent_1px),linear-gradient(90deg,rgba(148,163,184,.16)_1px,transparent_1px)] [background-size:52px_52px]"
        />

        <div className="mx-auto max-w-7xl">
          <div className="mx-auto max-w-4xl text-center">
            <h1 className="text-balance text-4xl font-semibold tracking-tight text-slate-950 sm:text-6xl lg:text-7xl">
              独立工作者的 <span className="text-blue-600">AI 系统</span>
            </h1>
            <p className="mx-auto mt-7 max-w-3xl text-pretty text-base leading-8 text-slate-600 sm:text-lg">
              OneWorkerOS，呈现了“文章即服务”的理念。
            </p>
            <div className="mt-9 flex flex-col justify-center gap-3 sm:flex-row">
              <Button
                asChild
                size="lg"
                className="h-12 rounded-xl bg-blue-600 px-6 text-base shadow-lg shadow-blue-200 hover:bg-blue-700"
              >
                <LocaleLink href="/onework">
                  连接 OneWorkOS <ArrowRight className="size-4" />
                </LocaleLink>
              </Button>
              <Button
                asChild
                size="lg"
                variant="outline"
                className="h-12 rounded-xl border-slate-300 bg-white px-6 text-base text-slate-800 hover:bg-slate-50 hover:text-slate-950"
              >
                <a href="#workflow">查看它如何工作</a>
              </Button>
            </div>
          </div>

          <div
            id="workflow"
            className="relative mx-auto mt-14 max-w-5xl scroll-mt-24 rounded-[2rem] border border-slate-200 bg-white p-3 shadow-[0_30px_90px_-42px_rgba(30,64,175,.45)] sm:p-5"
          >
            <div
              id="features"
              className="scroll-mt-28 rounded-[1.5rem] border border-slate-200 bg-slate-50 p-5 sm:p-7"
            >
              <div className="flex items-center justify-between border-b border-slate-200 pb-4 text-sm text-slate-500">
                <div className="flex items-center gap-2">
                  <span className="size-2 rounded-full bg-blue-500 shadow-[0_0_14px_3px_rgba(59,130,246,.35)]" />
                  OneWorkOS · 工作控制台
                </div>
                <span className="hidden rounded-full bg-white px-3 py-1 text-xs text-slate-500 shadow-sm sm:block">
                  在线 · 知识与能力已连接
                </span>
              </div>
              <div className="mt-6 grid gap-4 lg:grid-cols-[1.05fr_.95fr]">
                <div className="rounded-2xl border border-slate-200 bg-white p-5">
                  <div className="flex items-center gap-3 text-sm text-slate-500">
                    <MessageSquareText className="size-4 text-blue-600" />
                    用户目标
                  </div>
                  <p className="mt-4 text-lg font-medium text-slate-950">
                    我想连接 WorkBuddy 的 QQ 邮箱
                  </p>
                  <div className="mt-5 flex items-center gap-2 text-xs text-blue-600">
                    <span className="size-2 animate-pulse rounded-full bg-blue-500" />
                    正在理解你的当前阶段
                  </div>
                </div>
                <div className="rounded-2xl border border-blue-200 bg-blue-50 p-5">
                  <div className="flex items-center gap-3 text-sm text-blue-700">
                    <Brain className="size-4 text-blue-600" />
                    OneWorkOS 正在工作
                  </div>
                  <div className="mt-4 space-y-3 text-sm text-slate-700">
                    <p className="flex items-center gap-2">
                      <CircleCheck className="size-4 text-blue-600" />
                      匹配 WorkBuddy 知识包
                    </p>
                    <p className="flex items-center gap-2">
                      <CircleCheck className="size-4 text-blue-600" />
                      找到官方图文教程与配置步骤
                    </p>
                    <p className="flex items-center gap-2">
                      <CircleCheck className="size-4 text-blue-600" />
                      准备打开连接器完成配置
                    </p>
                  </div>
                </div>
              </div>
              <div className="mt-4 grid grid-cols-3 gap-2 text-center text-[11px] text-slate-600 sm:gap-4 sm:text-sm">
                {['目标', '知识检索', '能力调度'].map((label, index) => (
                  <div
                    key={label}
                    className="relative rounded-xl border border-slate-200 bg-white px-2 py-3"
                  >
                    <span className="mr-1 text-blue-600">0{index + 1}</span>
                    {label}
                    {index < 2 && (
                      <span
                        aria-hidden
                        className="absolute -right-4 top-1/2 hidden h-px w-4 bg-blue-300 lg:block"
                      />
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      <section id="membership" className="px-4 py-20 sm:py-28">
        <div className="mx-auto max-w-6xl rounded-[2rem] border border-blue-200 bg-blue-600 p-1 shadow-[0_24px_70px_-34px_rgba(37,99,235,.7)]">
          <div className="rounded-[1.8rem] bg-white px-6 py-12 sm:px-12 sm:py-14">
            <div className="grid items-center gap-10 lg:grid-cols-[1fr_.8fr]">
              <div>
                <SectionEyebrow>OneWorkOS 会员</SectionEyebrow>
                <h2 className="mt-5 text-3xl font-semibold tracking-tight sm:text-5xl">
                  连接你的 AI 客户端，使用会员知识库
                </h2>
                <ul className="mt-7 grid gap-3 text-slate-700 sm:grid-cols-2">
                  {[
                    '使用全部 OneWorkOS 知识库',
                    '每月 1000 次知识检索',
                    'WorkBuddy 与独立工作者知识能力',
                    '官方图片、资料出处和视频入口',
                    '云端知识持续更新',
                    '新增知识包自动开放',
                  ].map((item) => (
                    <li key={item} className="flex gap-2 text-sm">
                      <Check className="mt-0.5 size-4 shrink-0 text-blue-600" />
                      {item}
                    </li>
                  ))}
                </ul>
              </div>
              <div className="rounded-3xl bg-blue-600 p-7 text-white shadow-lg shadow-blue-200">
                <p className="text-sm text-blue-100">OneWorkOS 会员</p>
                <div className="mt-3 flex items-end gap-2">
                  <span className="text-5xl font-semibold">
                    {formatMembershipPrice(PlanIntervals.YEAR)}
                  </span>
                  <span className="pb-1 text-lg text-blue-100">/ 年</span>
                </div>
                <Button
                  asChild
                  size="lg"
                  className="mt-7 h-12 w-full rounded-xl bg-white text-blue-700 hover:bg-slate-100"
                >
                  <LocaleLink href="/pricing?interval=year">
                    立即购买 <ArrowRight className="size-4" />
                  </LocaleLink>
                </Button>
                <p className="mt-4 text-xs leading-5 text-blue-100">
                  权益属于账号。不同客户端可以同时连接；同一客户端重新授权，只更新它自己的连接。
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
