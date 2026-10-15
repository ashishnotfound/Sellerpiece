import { test, expect } from "@playwright/test";
test('platform administration denies a normal fixture seller without disclosing data',async({page})=>{
  await page.goto('/admin');
  await expect(page.getByRole('heading',{name:'Owner sign-in required'})).toBeVisible();
  await expect(page.getByText('User Management',{exact:true})).toHaveCount(0);
});
test('owner must complete authenticator verification before any platform metrics load',async({page})=>{
  const reads:string[]=[];
  page.on('request',r=>{if(r.url().includes('/api/admin/overview')||r.url().includes('/api/admin/data/'))reads.push(r.url());});
  await page.route('**/api/admin/session',r=>r.fulfill({json:{userId:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',aal:'aal1',mfaRequired:true,deployment:'browser-test'}}));
  await page.route('**/api/admin/mfa',r=>r.fulfill({json:{factors:[]}}));
  await page.goto('/admin');
  await expect(page.getByRole('heading',{name:'Protect platform administration'})).toBeVisible();
  expect(reads).toEqual([]);
  await page.setViewportSize({width:390,height:844});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
