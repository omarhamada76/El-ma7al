import {test,expect} from '@playwright/test'

// Isolated cross-feature regression: every API call is mocked; external traffic is blocked.
test('a fractional transferred debt can be paid exactly through the existing payment screen', async ({page}) => {
  const user={id:'test-user',role:'admin',email:'test@example.com',display_name:'اختبار'}
  await page.addInitScript(user=>localStorage.setItem('vet-pharmacy-auth',JSON.stringify({state:{token:'test-only',user,rememberMe:true},version:0})),user)
  const posts: Array<{amount:number}>=[]
  await page.route('**/*',async route=>{
    const url=new URL(route.request().url())
    if(!url.pathname.includes('/api/v1/')) {
      return ['localhost','127.0.0.1'].includes(url.hostname) ? route.continue() : route.abort()
    }
    const path=url.pathname.split('/api/v1')[1]
    let body:unknown={data:[]}
    if(path==='/auth/me') body=user
    else if(path==='/clients') body={data:[{id:1,name:'عميل اختبار',balance:1000.25}]}
    else if(path==='/clients/1/barns') body=[{id:2,client_id:1,name:'عنبر مستلم',balance:1000.25}]
    else if(path==='/clients/1/balance') body={balance:1000.25,total_account:1000.25,total_paid:0}
    else if(path==='/warehouses') body=[]
    else if(path==='/payments' && route.request().method()==='POST') {
      posts.push(route.request().postDataJSON())
      body={id:11}
    }
    await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(body)})
  })
  await page.goto('/payments/new?client_id=1')
  await page.getByRole('button',{name:'عنبر مستلم',exact:true}).click()
  const amount=page.getByRole('spinbutton')
  await amount.fill('1000.25')
  const validity=await amount.evaluate((input:HTMLInputElement)=>({valid:input.checkValidity(),message:input.validationMessage}))
  expect(validity.valid,validity.message).toBe(true)
  await page.locator('button[type="submit"]').click()
  await expect.poll(()=>posts.length).toBe(1)
  expect(posts[0].amount).toBe(1000.25)
})
