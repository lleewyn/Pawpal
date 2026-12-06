const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('D:/Aboutme/Pawpal-infra/browser-check/node_modules/playwright');
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true});
 try{
  const page=await browser.newPage({timezoneId:'UTC'}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',route=>{
   const url=new URL(route.request().url());if(url.origin!=='http://pawpal.test')return route.abort();
   if(url.pathname==='/')return route.fulfill({contentType:'text/html; charset=utf-8',body:fs.readFileSync('my-client/pages/user/modules/orders/return-detail.html','utf8')});
   if(url.pathname==='/scripts/api/api.js')return route.fulfill({contentType:'text/javascript',body:'export const API={initData:async()=>{}};'});
   const file=path.join(process.cwd(),'my-client',url.pathname);if(!fs.existsSync(file))return route.abort();
   return route.fulfill({contentType:'text/javascript',body:fs.readFileSync(file,'utf8')});
  });
  async function setup(returnId = ''){
   await page.goto('http://pawpal.test/?orderId=11111111-1111-4111-8111-111111111111');
   if(returnId) await page.evaluate(id => history.replaceState(null, '', '#return-detail?returnId='+id), returnId);
   await page.evaluate(async()=>{
    localStorage.setItem('pawpal_current_user',JSON.stringify({id:'A'}));window.channels=0;window.removed=0;
    window.row={id:'return-A',sales_order_id:'order-A',request_status:'rejected',reason:'Customer reason',resolution_type:'Admin <img src=x onerror="window.hacked=true"> reason',created_at:'2026-10-26T03:00:00Z',return_type:'refund',return_request_detail:[]};
    window.otherRows=[];
    window.getSupabaseClient=()=>({from(){let id;const query={select(){return this;},eq(field,value){if(field==='id')id=value;return this;},order(){return this;},then(resolve){resolve({data:[window.row,...window.otherRows]});},async maybeSingle(){if(window.hold)await new Promise(r=>window.release=r);return {data:[window.row,...window.otherRows].find(row=>row.id===id)};}};return query;},channel(){window.channels++;return {on(type,filter,callback){window.lastRealtime=callback;return this;},subscribe(){return this;}};},removeChannel(){window.removed++;}});
    window.module=await import('/pages/user/modules/orders/return-detail.js');
   });
  }
  await setup();await page.evaluate(()=>window.module.init());await page.waitForFunction(()=>!document.querySelector('.return-detail-loading'));
  assert.match(await page.locator('#rma-timeline').innerText(),/Admin <img/);assert.equal(await page.locator('#rma-timeline img').count(),0);assert.equal(await page.evaluate(()=>window.hacked),undefined);
  assert.match(await page.locator('#rma-date').innerText(),/10:00/);assert.equal(await page.evaluate(()=>window.channels),1);
  await page.evaluate(()=>{localStorage.setItem('pawpal_current_user',JSON.stringify({id:'B'}));document.dispatchEvent(new CustomEvent('auth_state_changed'));});
  assert.equal(await page.locator('#rma-timeline').count(),0);assert.match(await page.locator('.return-detail-module-container').innerText(),/Phiên tài khoản/);assert.equal(await page.evaluate(()=>window.removed),1);
  await setup();await page.evaluate(()=>{window.hold=true;window.loading=window.module.init();});await page.waitForFunction(()=>typeof window.release==='function');
  await page.evaluate(async()=>{window.module.dispose();window.release();await window.loading;});assert.equal(await page.evaluate(()=>window.channels),0);
  await setup();await page.evaluate(()=>{window.hold=true;window.loading=window.module.init();});await page.waitForFunction(()=>typeof window.release==='function');
  await page.evaluate(async()=>{localStorage.setItem('pawpal_current_user',JSON.stringify({id:'B'}));document.dispatchEvent(new CustomEvent('auth_state_changed'));window.release();await window.loading;});
  assert.equal(await page.evaluate(()=>window.channels),0);assert.equal(await page.locator('#rma-timeline').count(),0);
  await setup();await page.evaluate(async()=>{
   window.PAWPAL_SALES_REPLACEMENTS_ENABLED=true;row.return_type='resend';row.request_status='approved';row.replacement={order_id:'replacement',kind:'resend',order:{id:'replacement',order_code:'RP-E2E',order_status:'shipped',tracking_code:'TRACK <img src=x>'}};await window.module.init();
  });
  assert.match(await page.locator('#rma-timeline').innerText(),/Đơn gửi bù/);assert.match(await page.locator('#rma-timeline').innerText(),/Đang giao/);assert.match(await page.locator('#rma-timeline').innerText(),/Không thu thêm tiền/);assert.equal(await page.locator('#rma-timeline img').count(),0);assert.ok(!(await page.locator('#rma-timeline').innerText()).includes('Vui lòng gửi hàng về shop'));
  assert.equal(await page.locator('#rma-timeline a').getAttribute('href'),'#order-detail?id=replacement');
  await page.waitForFunction(()=>!document.querySelector('.return-detail-skeleton'));
  for(const file of ['my-client/pages/user/modules/orders/order-detail.css','my-client/pages/user/modules/orders/return-detail.css'])await page.addStyleTag({content:fs.readFileSync(file,'utf8').replace(/^@import[^;]+;/gm,'')});
  await page.locator('#rma-timeline').screenshot({path:'docs/verification/sync/sales-replacement-customer-offline.png'});
  await page.evaluate(()=>{row.request_status='completed';row.replacement.order.order_status='completed';window.lastRealtime();});await page.waitForFunction(()=>document.getElementById('rma-status-badge').textContent==='Hoàn tất');
  assert.match(await page.locator('#rma-timeline').innerText(),/Đã giao/);assert.equal(await page.evaluate(()=>window.channels),1,'Existing channel is reused for replacement status');
  await page.evaluate(()=>{localStorage.setItem('pawpal_current_user',JSON.stringify({id:'B'}));document.dispatchEvent(new CustomEvent('auth_state_changed'));});assert.equal(await page.locator('#rma-timeline').count(),0);assert.deepEqual(errors,[]);
  async function loadTwoRequests(){
   await page.evaluate(async()=>{
    const line=name=>({quantity:1,sales_order_detail:{product_name_snapshot:name,unit_price:100}});
    row.return_request_detail=[line('Máy cho ăn')];
    otherRows.push({...row,id:'return-B',created_at:'2026-10-26T04:00:00Z',request_status:'received',return_request_detail:[line('Bát ăn'),line('Đồ chơi'),line('Máy cho ăn')]});
    await window.module.init();
   });
   await page.waitForFunction(()=>!document.querySelector('.return-detail-loading'));
  }
  await setup();
  await loadTwoRequests();
  assert.deepEqual(await page.locator('.rma-product-name').allTextContents(),['Máy cho ăn']);
  assert.equal(await page.locator('#rma-request-picker select').inputValue(),'return-A');
  await page.locator('#rma-request-picker select').selectOption('return-B');
  assert.match(new URL(page.url()).hash,/returnId=return-B/);
  await setup('return-B');
  await loadTwoRequests();
  assert.deepEqual(await page.locator('.rma-product-name').allTextContents(),['Bát ăn','Đồ chơi','Máy cho ăn']);
  assert.equal(await page.locator('#rma-request-picker select').inputValue(),'return-B');
  console.log('PASS Chrome offline: real return detail HTML/module, escaped rejection/tracking, replacement link/status/completion, one existing channel, VN time and actor cleanup. No Cloud calls.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
