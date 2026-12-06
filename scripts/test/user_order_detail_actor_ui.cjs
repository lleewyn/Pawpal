const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('D:/Aboutme/Pawpal-infra/browser-check/node_modules/playwright');
(async()=>{const browser=await chromium.launch({channel:'chrome',headless:true});try{
 const page=await browser.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',route=>{
  const url=new URL(route.request().url());if(url.origin!=='http://pawpal.test')return route.abort();
  if(url.pathname==='/')return route.fulfill({contentType:'text/html; charset=utf-8',body:fs.readFileSync('my-client/pages/user/modules/orders/order-detail.html','utf8')});
  if(url.pathname==='/scripts/api/api.js')return route.fulfill({contentType:'text/javascript',body:'export const API={getUserOrders:async user=>{const owner=user.id;window.reads++;if(window.hold)await new Promise(r=>window.release=r);const total=window.noPaymentDue?0:100000;return [{id:"PRIVATE-"+owner,status:"completed",paymentStatus:"paid",paymentMethodName:window.noPaymentDue?"Chưa xác định":"COD",createdAt:"2026-10-26T03:00:00Z",pricing:{grandTotal:total},total,products:[]}];}};'});
  if(/\/(return-handler|review-handler)\.js$/.test(url.pathname))return route.fulfill({contentType:'text/javascript',body:''});
  const file=path.join(process.cwd(),'my-client',url.pathname);if(!fs.existsSync(file))return route.abort();return route.fulfill({contentType:'text/javascript',body:fs.readFileSync(file,'utf8')});
 });
 async function setup(){await page.goto('http://pawpal.test/?id=PRIVATE-A');await page.evaluate(async()=>{
  localStorage.setItem('pawpal_current_user',JSON.stringify({id:'A'}));window.reads=0;window.channels=0;window.removed=0;
  window.SupabaseClient={channel(){window.channels++;return {on(){return this;},subscribe(){return this;}};},removeChannel(){window.removed++;}};
  window.mod=await import('/pages/user/modules/orders/order-detail.js');
 });}
 await setup();await page.evaluate(()=>window.mod.init());assert.match(await page.locator('.order-detail-module-container').innerText(),/PRIVATE-A/);
 assert.equal(await page.locator('#payment-method').innerText(),'COD');
 assert.equal(await page.locator('#payment-status').innerText(),'Đã thanh toán');
 await page.evaluate(()=>{localStorage.setItem('pawpal_current_user',JSON.stringify({id:'B'}));document.dispatchEvent(new CustomEvent('auth_state_changed'));});
 assert.ok(!(await page.locator('.order-detail-module-container').innerText()).includes('PRIVATE-A'));assert.equal(await page.evaluate(()=>window.removed),1);
 await setup();await page.evaluate(()=>{window.hold=true;window.loading=window.mod.init();});await page.waitForFunction(()=>typeof window.release==='function');
 await page.evaluate(async()=>{localStorage.setItem('pawpal_current_user',JSON.stringify({id:'B'}));document.dispatchEvent(new CustomEvent('auth_state_changed'));window.release();await window.loading;});
 assert.ok(!(await page.locator('.order-detail-module-container').innerText()).includes('PRIVATE-A'));assert.equal(await page.evaluate(()=>window.channels),0);
 await setup();await page.evaluate(()=>{window.hold=true;window.loading=window.mod.init();});await page.waitForFunction(()=>typeof window.release==='function');await page.evaluate(async()=>{window.mod.dispose();window.release();await window.loading;});assert.ok(!(await page.locator('.order-detail-module-container').innerText()).includes('PRIVATE-A'));assert.equal(await page.evaluate(()=>window.channels),0);
 await setup();await page.evaluate(()=>{window.noPaymentDue=true;return window.mod.init();});
 assert.equal(await page.locator('#payment-method').innerText(),'Không áp dụng');
 assert.equal(await page.locator('#payment-status').innerText(),'Không thu thêm tiền');
 assert.deepEqual(errors,[]);console.log('PASS Chrome order detail: account isolation and payment display for COD and zero-total orders.');
 }finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
