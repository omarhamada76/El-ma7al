import { expect, test, type Page } from '@playwright/test'

async function openSalesReturn(page: Page) {
  const submitted: unknown[] = []
  await page.addInitScript(() => {
    localStorage.setItem('vet-pharmacy-auth', JSON.stringify({
      state: { token: 'test-only', user: { id: '1', role: 'admin' }, rememberMe: true }, version: 0,
    }))
  })
  const invoice = {
    id: '353', client_id: '48', barn_id: '84', created_at: '2026-06-20T15:15:00Z', total_amount: '2000.0000',
    items: [{ id: '981', product_id: '10', product_name: 'منتج اختبار', quantity: '1.0000', unit_price: '2000.0000' }],
  }
  await page.route('**/*', async route => {
    const url = new URL(route.request().url())
    if (!url.pathname.includes('/api/v1/')) {
      if (['localhost', '127.0.0.1'].includes(url.hostname)) return route.continue()
      return route.abort()
    }
    const path = url.pathname.split('/api/v1')[1]
    let body: unknown = { data: [] }
    if (path === '/clients') body = { data: [{ id: '48', name: 'اختبار' }] }
    if (path === '/clients/48/barns' || path === '/warehouses') body = []
    if (path === '/invoices' && (url.searchParams.get('client_id') === '48' || url.searchParams.get('id') === '353')) {
      body = { data: [invoice] }
    }
    if (path === '/invoices/353/items/981/return' && route.request().method() === 'POST') {
      submitted.push(route.request().postDataJSON())
      body = { ...invoice, total_amount: 0 }
    }
    return route.fulfill({ json: body })
  })
  await page.goto('/returns/new')
  await expect(page.getByRole('heading', { name: 'تسجيل مرتجع مبيعات' })).toBeVisible()
  return submitted
}

test('submits a full return selected through the client with string IDs', async ({ page }) => {
  const submitted = await openSalesReturn(page)
  await page.getByPlaceholder('ابحث عن اسم العميل أو رقم الهاتف...').fill('اختبار')
  await page.getByRole('button', { name: 'اختبار', exact: true }).click()
  await page.getByRole('spinbutton').fill('1')
  await page.getByRole('button', { name: 'تأكيد وإتمام المرتجع' }).click()
  await expect(page.getByText('تم تسجيل المرتجع بنجاح', { exact: true })).toBeVisible()
  expect(submitted).toEqual([{ returned_quantity: 1, notes: null }])
})

test('keeps search available after a miss and accepts Arabic invoice digits', async ({ page }) => {
  const submitted = await openSalesReturn(page)
  const search = page.getByPlaceholder('أدخل رقم الفاتورة...')
  await search.fill('999')
  await expect(page.getByText('لم يتم العثور على الفاتورة #999')).toBeVisible()
  await search.fill('٣٥٣')
  await page.getByRole('spinbutton').fill('1')
  await page.getByRole('button', { name: 'تأكيد وإتمام المرتجع' }).click()
  await expect.poll(() => submitted.length).toBe(1)
})
