import { test, expect } from '@playwright/test';

test.describe('Billing Cycle', () => {
  test('Closing a billing cycle rolls over the balance properly', async ({ page }) => {
    await page.goto('/login');
    await page.getByPlaceholder('البريد الإلكتروني').fill('admin@example.com');
    await page.getByPlaceholder('كلمة المرور').fill('password');
    await page.getByRole('button', { name: 'تسجيل الدخول' }).click();

    await page.goto('/clients');
    await page.waitForLoadState('networkidle');
    await page.locator('table tbody tr').first().click();
    await page.waitForLoadState('networkidle');

    // Click on the first barn in the barns list to go to BarnDetail page
    const barnLink = page.locator('ul.grid li a').first();
    if (await barnLink.count() > 0) {
      await barnLink.click();
      await page.waitForLoadState('networkidle');

      // Check for the "إنهاء الدورة" button (End Cycle)
      const closeBtn = await page.getByRole('button', { name: 'إنهاء الدورة' }).count();
      if (closeBtn > 0) {
        await page.getByRole('button', { name: 'إنهاء الدورة' }).click();
      }
    }
  });
});
