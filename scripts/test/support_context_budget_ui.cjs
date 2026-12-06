const fs=require('node:fs'),assert=require('node:assert/strict');const{chromium}=require('D:/Aboutme/Pawpal-infra/browser-check/node_modules/playwright');
(async()=>{const b=await chromium.launch({channel:'chrome',headless:true});try{
 const p=await b.newPage({timezoneId:'America/Los_Angeles'});await p.route('**/*',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><body></body>'}));await p.goto('http://localhost:3008/');
 await p.setContent(fs.readFileSync('my-client/pages/user/modules/support/support-create.html','utf8'));
 await p.addStyleTag({content:'.d-none { display: none !important; }'});
 await p.addStyleTag({path:'my-client/pages/user/modules/support/support.css'});
 await p.evaluate(()=>{
  window.calls=[];window.getCurrentUser=()=>({id:'owner'});window.getSupabaseClient=()=>({auth:{getUser:async()=>({data:{user:{id:'auth'}}})}});
  window.createEvidenceMediaEditor=()=>({reset:async()=>{},close(){}});
  window.API={getContextChoices:async(user,kind,filter)=>{
   calls.push({kind,filter});
   if(kind==='orders')return [{id:'OLD-23',_supabaseId:'old-id',products:[{name:'Hạt cho bé'}]}];
   return [
    {id:'BKG-23',_supabaseId:'booking-23',petName:'Miu',serviceName:'Tắm',date:'2026-01-01T18:30:00+00:00',status:'confirmed'},
    {id:'BKG-22',_supabaseId:'booking-22',petName:'Miu',serviceName:'Tắm',date:'2026-01-01T03:15:00+00:00',status:'completed'}
   ];
  }};
 });
 let code=fs.readFileSync('my-client/pages/user/modules/support/support-create.js','utf8').replace(/^import .*;\r?$/gm,'').replaceAll('export ','');
 await p.addScriptTag({content:code});await p.evaluate(()=>initSupportCreate());assert.equal(await p.evaluate(()=>calls.length),0);
 await p.selectOption('#ticketType','order');
 await p.focus('#orderSearch');await p.fill('#orderSearch','OLD-23');await p.waitForFunction(()=>document.querySelectorAll('#orderOptions button').length===1);
 await p.locator('#orderOptions button').click();assert.equal(await p.locator('#orderSelect').inputValue(),'old-id');
 assert.deepEqual(await p.evaluate(()=>calls.map(c=>c.filter.query)),['OLD-23']);
 await p.selectOption('#ticketType','service');
 await p.focus('#serviceBookingSearch');
 const times=p.locator('#serviceBookingOptions [role="option"] time');
 await times.nth(1).waitFor();
 assert.deepEqual(await times.allTextContents(),['02/01/2026 lúc 01:30','01/01/2026 lúc 10:15']);
 assert.equal(await times.first().getAttribute('datetime'),'2026-01-01T18:30:00+00:00');
 const option=p.locator('#serviceBookingOptions [role="option"]').nth(1);
 const pet=option.locator('.support-context-option-pet');
 const time=times.nth(1);
 const petBox=await pet.boundingBox();
 const timeBox=await time.boundingBox();
 assert.match(await option.locator('.support-context-option-title').textContent(),/Miu — 01\/01\/2026 lúc 10:15$/);
 assert.ok(Math.abs(timeBox.y-petBox.y)<3 && timeBox.x>petBox.x+petBox.width);
 await p.setViewportSize({width:375,height:812});
 const mobileTimeBox=await time.boundingBox();
 assert.ok(mobileTimeBox.x+mobileTimeBox.width<=375);
 await option.click();
 assert.equal(await p.locator('#serviceBookingSelect').inputValue(),'booking-22');
 assert.match(await p.locator('#serviceBookingSearch').inputValue(),/Miu — 01\/01\/2026 lúc 10:15$/);
 assert.match(await p.locator('#serviceSummaryBox').innerText(),/01\/01\/2026 lúc 10:15/);
 await p.evaluate(()=>dispose());await p.focus('#serviceBookingSearch');await p.waitForTimeout(350);
 assert.deepEqual(await p.evaluate(()=>calls.map(c=>c.filter.query)),['OLD-23','']);
 console.log('PASS Support create: order search, Vietnam appointment times on desktop and mobile, selection, and read budget.');
 }finally{await b.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
