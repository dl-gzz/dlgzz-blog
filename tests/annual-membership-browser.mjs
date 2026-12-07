// PRICING_BASE_URL=... PLAYWRIGHT_CORE_PATH=... CHROMIUM_PATH=... node --test tests/annual-membership-browser.mjs
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const base = process.env.PRICING_BASE_URL;

test(
  'homepage leads to annual checkout selection; monthly is still offered',
  { skip: !base, timeout: 45000 },
  async () => {
    const { chromium } = createRequire(import.meta.url)(
      process.env.PLAYWRIGHT_CORE_PATH || 'playwright-core'
    );
    const browser = await chromium.launch({
      executablePath: process.env.CHROMIUM_PATH,
    });
    try {
      // Local Next smoke server uses its explicit locale route without nginx.
      const english = new URL(base).hostname === '127.0.0.1';
      const page = await browser.newPage({
        viewport: { width: 1440, height: 900 },
      });
      assert.ok((await page.goto(english ? `${base}/en` : base)).ok());
      if (!english) {
        assert.equal(
          await page.getByRole('link', { name: '博客', exact: true }).count(),
          1
        );
        assert.equal(
          await page.getByRole('link', { name: '独博', exact: true }).count(),
          0
        );
      }
    await page.getByRole('link', { name: '立即购买' }).click();
      await page.waitForURL('**/pricing?interval=year');
      const annual = page
        .getByRole('radio', { name: /年付|Yearly/i })
        .or(page.getByRole('button', { name: /年付|Yearly/i }));
      const monthly = page
        .getByRole('radio', { name: /月付|Monthly/i })
        .or(page.getByRole('button', { name: /月付|Monthly/i }));
      await annual.waitFor();
      assert.equal(await annual.getAttribute('data-state'), 'on');
      await page
        .getByText(/¥365(?:\.00)?$/, { exact: false })
        .first()
        .waitFor();
      await monthly.click();
      assert.equal(await monthly.getAttribute('data-state'), 'on');
      await page
        .getByText(/¥19\.9(?:0)?$/, { exact: false })
        .first()
        .waitFor();
      await annual.click();
      await page
        .getByText(/¥365(?:\.00)?$/, { exact: false })
        .first()
        .waitFor();
      // Only open the anonymous sign-in dialog; never submit credentials or create an order.
      await page
        .getByRole('button', { name: /立即购买|Buy now/i })
        .first()
        .click();
      await page.getByRole('dialog').waitFor();

      const member = await browser.newPage();
      // Keep all fixture identity and billing data inside the browser. This
      // test never creates a live order, even when the base URL is production.
      await member.route('**/api/auth/get-session**', (route) =>
        route.fulfill({
          json: { user: { id: 'browser-fixture-monthly' }, session: {} },
        })
      );
      await member.route('**/api/onework/entitlements?billing=1', (route) =>
        route.fulfill({
          json: {
            success: true,
            entitlements: [
              {
                status: 'active',
                expiresAt: new Date(Date.now() + 86400000).toISOString(),
              },
            ],
            membershipBilling: {
              hasActiveSubscription: true,
              canRenewAnnual: true,
            },
          },
        })
      );
      const pricing = `${base}${english ? '/en' : ''}/pricing`;
      assert.ok((await member.goto(pricing)).ok());
      const current = member.getByRole('button', {
        name: /您的当前方案|Your Current Plan/i,
      });
      await current.waitFor();
      assert.ok(await current.isDisabled());
      await member
        .getByText(english ? 'Yearly' : '年付', { exact: true })
        .click();
      const renewal = member.getByRole('button', {
        name: /续费一年|Renew for one year/i,
      });
      await renewal.waitFor();
      assert.ok(await renewal.isEnabled());
      await member
        .getByText(/剩余时间不会扣除|Your remaining time is kept/)
        .waitFor();
    } finally {
      await browser.close();
    }
  }
);
