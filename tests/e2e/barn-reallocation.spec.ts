import { test, expect, type Page } from '@playwright/test'

// Entire API is intercepted; these tests cannot write to Supabase.
async function setup(page: Page, role = 'admin', conflict = false, loseResponse = false) {
  let saved = false
  let debt = 3000
  const posts: Record<string, any>[] = []
  const barn = (id = 1) => ({ id, client_id:1, name:id === 1 ? 'العنبر الأصلي' : 'عنبر موجود', initial_debt:0, total_invoices:2, total_profit:200,
    total_account:id === 1 ? debt : 250, total_paid:0, balance:id === 1 ? (saved ? 0 : debt) : (saved ? 1250 : 250), reallocated_out:saved && id === 1 ? debt : 0, reallocated_in:saved && id === 2 ? 1000 : 0 })
  await page.addInitScript(role => {
    localStorage.setItem('vet-pharmacy-auth', JSON.stringify({ state:{token:'test-only', user:{id:'test-user', role, email:'test@example.com',display_name:'اختبار'}, rememberMe:true}, version:0 }))
  }, role)
  await page.route('**/*', async route => {
    const url = new URL(route.request().url())
    if (!url.pathname.includes('/api/v1/')) {
      if (['127.0.0.1','localhost'].includes(url.hostname)) return route.continue()
      return route.abort()
    }
    const path = url.pathname.split('/api/v1')[1]
    let body: unknown = { data:[] }
    let status = 200
    if (path === '/barns/1/debt-reallocations') {
      if (route.request().method() === 'POST') {
        posts.push(route.request().postDataJSON())
        if (conflict && posts.length === 1) { debt=3100; status=409; body={message:'تغير رصيد العنبر؛ أعد تحميل الرصيد وراجع التوزيع'} }
        else {
          saved=true
          if (loseResponse && posts.length === 1) return route.abort()
          body={id:71,total_amount:debt,replayed:posts.length > 1}
        }
      } else body=saved ? [{ id:71,source_barn_id:1,source_name:'العنبر الأصلي',total_amount:debt,created_at:new Date().toISOString(),created_by:'test-user',notes:'',targets:[] }] : []
    } else if (path === '/barns/1' || path === '/barns/1/balance') body=barn()
    else if (path === '/barns' || path === '/clients/1/barns') body=[barn(),barn(2)]
    else if (path === '/barns/1/billing-cycles') body={data:[],open_cycle_id:null}
    else if (path === '/warehouses') body=[]
    else if (path === '/auth/me') body={id:'test-user',role,email:'test@example.com',display_name:'اختبار'}
    else if (path === '/reports/dashboard') body={}
    else if (path === '/notifications/alerts') body={expiring:[],low_stock:[],debt_clients:[]}
    await route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)})
  })
  await page.goto('/barns/1')
  return posts
}

test('Arabic desktop flow distributes to existing and new barns and refreshes balances', async ({ page }, testInfo) => {
  const posts = await setup(page)
  await page.getByRole('button',{name:'إحلال العنبر',exact:true}).click()
  await page.getByLabel('العنبر المستلم 1', {exact:true}).click()
  await page.getByLabel('بحث في العنابر المستلمة 1', {exact:true}).fill('عنبر موجود')
  await page.getByRole('option', {name:/عنبر موجود/}).click()
  await page.getByLabel('المبلغ المنقول 1', {exact:true}).fill('1000')
  await expect(page.getByRole('button',{name:'مراجعة الإحلال'})).toBeDisabled()
  await page.getByRole('button',{name:'+ إضافة عنبر آخر'}).click()
  await page.getByLabel('العنبر المستلم 2', {exact:true}).click()
  await page.getByRole('option', {name:'+ إضافة عنبر جديد', exact:true}).click()
  await page.getByLabel('اسم العنبر الجديد 2', {exact:true}).fill('عنبر جديد')
  await page.getByRole('button',{name:'ضع المتبقي'}).nth(1).click()
  await expect(page.getByLabel('المبلغ المنقول 2', {exact:true})).toHaveValue('2000.0000')
  expect(posts).toHaveLength(0)
  await page.getByRole('button',{name:'مراجعة الإحلال'}).click()
  await expect(page.getByText('راجع التوزيع قبل التأكيد')).toBeVisible()
  await page.screenshot({path:testInfo.outputPath('desktop-review.png')})
  await page.getByRole('button',{name:'تأكيد إحلال العنبر',exact:true}).click()
  await expect(page.getByRole('status')).toContainText('تم إحلال مديونية العنبر بنجاح')
  expect(posts).toHaveLength(1)
  expect(posts[0].expected_balance).toBe('3000.0000')
  expect(posts[0].targets).toEqual([{barn_id:2,amount:'1000.0000'},{new_barn:{name:'عنبر جديد'},amount:'2000.0000'}])
  await expect(page.getByRole('heading',{name:'سجل إحلال العنبر'})).toHaveCount(0)
  await page.getByRole('link',{name:'كشف حساب العنبر'}).click()
  await expect(page.getByRole('heading',{name:'سجل إحلال العنبر'})).toBeVisible()
  await expect(page.getByText('إحلال #71 — صادر', {exact:false})).toBeVisible()
})

test('mobile stale balance is refreshed and requires revising the distribution', async ({ page }, testInfo) => {
  await page.setViewportSize({width:390,height:844})
  const posts = await setup(page,'admin',true)
  await page.getByRole('button',{name:'إحلال العنبر',exact:true}).click()
  await page.getByLabel('العنبر المستلم 1', {exact:true}).click()
  await page.getByRole('option', {name:/عنبر موجود/}).click()
  await page.getByRole('button',{name:'ضع المتبقي'}).click()
  await page.getByRole('button',{name:'مراجعة الإحلال'}).click()
  await page.getByRole('button',{name:'تأكيد إحلال العنبر',exact:true}).click()
  await expect(page.getByRole('alert')).toContainText('تغير رصيد العنبر')
  await expect(page.getByRole('button',{name:'مراجعة الإحلال'})).toBeDisabled()
  await page.getByRole('button',{name:'ضع المتبقي'}).click()
  await expect(page.getByLabel('المبلغ المنقول 1', {exact:true})).toHaveValue('3100.0000')
  await page.getByRole('button',{name:'مراجعة الإحلال'}).click()
  await page.screenshot({path:testInfo.outputPath('mobile-review.png')})
  await page.getByRole('button',{name:'تأكيد إحلال العنبر',exact:true}).click()
  await expect(page.getByRole('status')).toContainText('تم إحلال')
  expect(posts).toHaveLength(2)
  expect(posts[1].request_id).not.toBe(posts[0].request_id)
})

test('retry after a lost response sends exactly the same operation', async ({ page }) => {
  const posts=await setup(page,'admin',false,true)
  await page.getByRole('button',{name:'إحلال العنبر',exact:true}).click()
  await page.getByLabel('العنبر المستلم 1', {exact:true}).click()
  await page.getByRole('option', {name:/عنبر موجود/}).click()
  await page.getByRole('button',{name:'ضع المتبقي'}).click()
  await page.getByRole('button',{name:'مراجعة الإحلال'}).click()
  await page.getByRole('button',{name:'تأكيد إحلال العنبر',exact:true}).click()
  await expect(page.getByRole('alert')).toBeVisible()
  await page.getByRole('button',{name:'تأكيد / استرجاع نتيجة المحاولة'}).click()
  await expect(page.getByRole('status')).toContainText('تم إحلال')
  expect(posts).toHaveLength(2)
  expect(posts[1]).toEqual(posts[0])
})

test('staff cannot see the reallocation action or history', async ({ page }) => {
  await setup(page,'staff')
  await expect(page.getByRole('heading',{name:'العنبر الأصلي'})).toBeVisible()
  await expect(page.getByRole('button',{name:'إحلال العنبر',exact:true})).toHaveCount(0)
  await expect(page.getByRole('heading',{name:'سجل إحلال العنبر'})).toHaveCount(0)
})

test('reload recovers an uncertain request even after the source balance becomes zero', async ({ page }) => {
  const posts=await setup(page,'admin',false,true)
  await page.getByRole('button',{name:'إحلال العنبر',exact:true}).click()
  await page.getByLabel('العنبر المستلم 1', {exact:true}).click()
  await page.getByRole('option', {name:/عنبر موجود/}).click()
  await page.getByRole('button',{name:'ضع المتبقي'}).click()
  await page.getByRole('button',{name:'مراجعة الإحلال'}).click()
  await page.getByRole('button',{name:'تأكيد إحلال العنبر',exact:true}).click()
  await expect(page.getByRole('alert')).toBeVisible()
  await page.reload()
  await page.getByRole('button',{name:'إحلال العنبر',exact:true}).click()
  await page.getByRole('button',{name:'تأكيد / استرجاع نتيجة المحاولة'}).click()
  await expect(page.getByRole('status')).toContainText('تم إحلال')
  expect(posts).toHaveLength(2)
  expect(posts[1]).toEqual(posts[0])
})
