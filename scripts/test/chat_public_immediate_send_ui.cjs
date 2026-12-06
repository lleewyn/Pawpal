// Browser regression with controlled transport, including auth change and acknowledgement/read failures.
const fs=require('node:fs'),assert=require('node:assert/strict');
const path=require('node:path');
const {chromium}=require(process.env.PAWPAL_PLAYWRIGHT_MODULE||'playwright');
async function capture(page,filename){
 const directory=process.env.PAWPAL_CHAT_SCREENSHOTS;
 if(!directory)return;
 fs.mkdirSync(directory,{recursive:true});
 await page.locator('#fabChatPanel').screenshot({path:path.join(directory,filename),animations:'disabled'});
}
(async()=>{
 const browser=await chromium.launch({channel:process.env.PAWPAL_BROWSER_CHANNEL||'chrome',headless:true});
 try{
  const p=await browser.newPage();await p.route('**/*',r=>r.fulfill({contentType:'text/html',body:'<body></body>'}));await p.goto('http://localhost:4000/');await p.setContent(fs.readFileSync('my-client/components/fab/fab.html','utf8'));
  await p.addStyleTag({content:fs.readFileSync('my-client/components/fab/fab.css','utf8')});
  await p.evaluate(()=>{
   window.calls=[];window.saved=[];window.hold=true;window.failSend=false;window.dropAcknowledgement=false;window.failRead=false;window.release=null;window.session=null;window.mode='bot_handling';
   window.setInterval=()=>1;
   window.getSupabaseClient=()=>({auth:{getSession:async()=>({data:{session}}),onAuthStateChange(fn){window.authChanged=fn;}}});
   window.fetch=async(_url,init)=>{
    const b=JSON.parse(init.body);calls.push(b);
    if(b.action==='public_send'){
     if(hold)await new Promise(r=>release=r);
     if(failSend){failSend=false;throw Error('Mất mạng kiểm thử');}
     if(!saved.some(m=>m.id===b.requestId)){
      saved.push({id:b.requestId,content:b.question,sender_type:'guest',created_at:new Date().toISOString()});
      if(mode==='bot_handling')saved.push({id:crypto.randomUUID(),content:'Câu trả lời kiểm thử',sender_type:'bot',created_at:new Date(Date.now()+1).toISOString()});
     }
     if(dropAcknowledgement){dropAcknowledgement=false;throw Error('Mất xác nhận sau khi lưu');}
    }
    if(b.action==='public_read'&&failRead){failRead=false;throw Error('Chưa tải được phản hồi kiểm thử');}
    return {ok:true,status:200,json:async()=>({ok:true,status:mode,messages:saved.slice().reverse(),hasMore:false,updatedAt:String(calls.length)})};
   };
  });
  await p.addScriptTag({content:fs.readFileSync('my-client/components/fab/fab.js','utf8')});await p.click('#fabAiBtn');
  await p.fill('#fabChatInput','Câu hỏi đầu');await p.click('#fabChatSend');await p.waitForFunction(()=>!!release);
  assert.equal(await p.locator('.fab-chat-bubble--user').innerText().then(t=>t.includes('Câu hỏi đầu')),true);
  assert.equal(await p.inputValue('#fabChatInput'),'');assert.match(await p.locator('.fab-send-state').innerText(),/Đang gửi tin nhắn/);
  assert.equal(await p.locator('#fabChatSend').isDisabled(),true);assert.equal(await p.locator('#fabChatMessages').getAttribute('aria-busy'),'true');
  await p.fill('#fabChatInput','Nháp tiếp theo');await p.evaluate(()=>{hold=false;release();});await p.waitForFunction(()=>!document.querySelector('#fabChatSend').disabled);
  assert.equal(await p.locator('.fab-chat-bubble--user').count(),1);assert.equal(await p.locator('.fab-send-state').count(),0);assert.equal(await p.inputValue('#fabChatInput'),'Nháp tiếp theo');
  await p.evaluate(()=>{failSend=true;});await p.fill('#fabChatInput','Câu hỏi lỗi');await p.click('#fabChatSend');await p.getByRole('button',{name:'Gửi lại',exact:true}).waitFor();
  assert.equal(await p.inputValue('#fabChatInput'),'');assert.equal(await p.locator('#fabChatMessages').getAttribute('aria-busy'),'false');
  assert.match(await p.locator('[data-pending-request]').innerText(),/Câu hỏi lỗi/);
  await p.fill('#fabChatInput','Giữ nháp khác');assert.equal(await p.getByRole('button',{name:'Chỉnh sửa',exact:true}).isDisabled(),true);
  await p.getByRole('button',{name:'Gửi lại',exact:true}).click();await p.waitForFunction(()=>!document.querySelector('#fabChatSend').disabled);
  assert.equal(await p.inputValue('#fabChatInput'),'Giữ nháp khác');assert.equal(await p.locator('.fab-chat-bubble--user').count(),2);
  assert.equal(await p.evaluate(()=>{const r=calls.filter(x=>x.action==='public_send'&&x.question==='Câu hỏi lỗi');return r.length===2&&r[0].requestId===r[1].requestId;}),true);
  await p.evaluate(()=>{failRead=true;});await p.fill('#fabChatInput','Đã gửi nhưng đọc lỗi');await p.click('#fabChatSend');await p.waitForFunction(()=>!document.querySelector('#fabChatSend').disabled);
  assert.match(await p.locator('.fab-send-state').innerText(),/Đã gửi/);assert.equal(await p.getByRole('button',{name:'Gửi lại',exact:true}).count(),0);
  await p.click('#fabChatClose');await p.click('#fabAiBtn');await p.waitForFunction(()=>!document.querySelector('.fab-send-state'));assert.equal(await p.locator('.fab-chat-bubble--user').count(),3);
  await p.evaluate(()=>{dropAcknowledgement=true;});await p.fill('#fabChatInput','Đã lưu nhưng mất xác nhận');await p.click('#fabChatSend');
  await p.getByRole('button',{name:'Gửi lại',exact:true}).waitFor();
  await p.click('#fabChatClose');await p.click('#fabAiBtn');await p.waitForFunction(()=>!document.querySelector('.fab-send-state'));
  assert.equal(await p.locator('.fab-chat-bubble--user').count(),4);
  assert.equal(await p.evaluate(()=>calls.filter(x=>x.action==='public_send'&&x.question==='Đã lưu nhưng mất xác nhận').length),1);
  await p.click('#fabChatNewBtn');
  await p.evaluate(()=>{saved=[];mode='waiting_agent';failRead=true;});
  await p.fill('#fabChatInput','Tin đến nhân viên');await p.click('#fabChatSend');
  await p.waitForFunction(()=>!document.querySelector('#fabChatSend').disabled);
  assert.match(await p.locator('.fab-send-state').innerText(),/Đã gửi tin nhắn.*chờ nhân viên.*chưa tải lại được lịch sử/i);
  assert.doesNotMatch(await p.locator('.fab-send-state').innerText(),/đang trả lời|soạn tin/i);
  assert.equal(await p.getByRole('button',{name:'Gửi lại',exact:true}).count(),0);
  await p.evaluate(()=>{failRead=true;});
  await p.fill('#fabChatInput','Tin đến nhân viên');await p.click('#fabChatSend');
  await p.waitForFunction(()=>!document.querySelector('#fabChatSend').disabled);
  assert.equal(await p.locator('.fab-chat-bubble--user').filter({hasText:'Tin đến nhân viên'}).count(),2);
  assert.equal(await p.evaluate(()=>new Set(calls.filter(x=>x.action==='public_send'&&x.question==='Tin đến nhân viên').map(x=>x.requestId)).size),2);
  await capture(p,'06-da-gui-khi-loi-tai-lich-su.png');
  await p.getByRole('button',{name:'Tải lại lịch sử',exact:true}).click();
  await p.waitForFunction(()=>!document.querySelector('[data-acknowledged-request]'));
  assert.equal(await p.locator('.fab-chat-bubble--user').filter({hasText:'Tin đến nhân viên'}).count(),2);
  await p.evaluate(()=>{mode='agent_handling';});
  await p.fill('#fabChatInput','Mình bổ sung mã lịch hẹn PP123.');await p.click('#fabChatSend');
  await p.waitForFunction(()=>!document.querySelector('#fabChatSend').disabled);
  assert.match(await p.locator('.fab-send-state').innerText(),/Tin nhắn đã được gửi.*Nhân viên đang hỗ trợ bạn/);
  assert.equal(await p.locator('#fabHandoverBtn').isVisible(),false);
  await capture(p,'07-nhan-vien-dang-ho-tro.png');
  await p.evaluate(()=>{hold=true;release=null;});await p.fill('#fabChatInput','Không được lộ sang tài khoản khác');await p.click('#fabChatSend');await p.waitForFunction(()=>!!release);
  await p.evaluate(()=>{session={user:{id:'other-user'}};authChanged('SIGNED_IN',session);release();});await p.waitForFunction(()=>!document.querySelector('.fab-send-state'));
  assert.equal(await p.locator('#fabChatMessages').innerText().then(t=>t.includes('Không được lộ')),false);
  console.log('PASS Chrome: immediate question/waiting, no duplicate on reconciliation, preserves next draft, safe same-ID retry, acknowledged read failure recovery and identity isolation. Controlled transport only.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
