import { Button } from '@/components/ui/button';
import { LocaleLink } from '@/i18n/navigation';
import { Routes } from '@/routes';

export function SubscriptionStatusCard() {
  return (
    <div className="theme-blue mx-auto max-w-4xl space-y-6 py-6">
      <h1 className="text-2xl font-semibold">我的工作台</h1>
      <div className="rounded-2xl border bg-card p-6">
        <h2 className="text-xl font-semibold">在你的智能体里使用 OneWorkOS</h2>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          选择 WorkBuddy、豆包、OpenClaw 或其他智能体，添加或管理连接。
        </p>
        <Button className="mt-5" asChild>
          <LocaleLink href={Routes.OneWork}>连接智能体</LocaleLink>
        </Button>
      </div>
      <div className="flex flex-wrap gap-3">
        <Button variant="outline" asChild>
          <LocaleLink href={Routes.SettingsOneWork}>我的会员</LocaleLink>
        </Button>
        <Button variant="outline" asChild>
          <LocaleLink href={Routes.Blog}>开始阅读</LocaleLink>
        </Button>
        <Button variant="outline" asChild>
          <LocaleLink href={Routes.SettingsBilling}>查看支付记录</LocaleLink>
        </Button>
      </div>
    </div>
  );
}
