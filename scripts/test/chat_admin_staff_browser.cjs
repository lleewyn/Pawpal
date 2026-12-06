'use strict';

const assert=require('node:assert/strict');
const { randomUUID }=require('node:crypto');
const { readFile, mkdir }=require('node:fs/promises');
const path=require('node:path');
const { chromium }=require(process.env.PAWPAL_PLAYWRIGHT_MODULE||'playwright');
const copilot=require('../../my-server/scripts/api/admin_copilot.js');
const { createGenerator }=require('../../api/admin-chat.js');
const live=process.argv.includes('--live');
const workDir='my-client/pages/admin/';
const moduleDir=workDir+'modules/chatbot/';
const output=path.resolve(process.env.PAWPAL_CHAT_SCREENSHOTS||'artifacts/chatbot-admin-staff-audit');
const timestamp='2026-12-06T03:00:00Z';
const fakeDate='2026-12-06T03:00:01Z';

async function staffCase(page) {
    const account=randomUUID(), conversation=randomUUID();
    const question='Soạn lời xin lỗi cho hội thoại';
    const maskedConversation=[{id:randomUUID(),sender_type:'customer',content:'Tôi đã đợi 35 phút sau giờ hẹn và muốn được hỗ trợ.',truncated:false}];
    const generated=createGenerator({serviceClient:{rpc:async()=>({data:{configured:false}})}});
    const expected=await copilot.answerStaff({
        question,conversationId:conversation,staff:{system_role:'STAFF',permissions:['work.chat.handle','work.copilot.use']},caller:{},
        budget:{run:async()=>({intent:'conversation.context',audience:'staff',total:1,total_is_page:true,page:1,page_size:10,scope:{conversationId:conversation},as_of:timestamp,items:maskedConversation}),snapshot:()=>({})},
        beforeModel:async()=>{},
        generateReply:live?generated:async()=> 'PawPal xin lỗi vì bạn đã phải chờ 35 phút sau giờ hẹn. Bạn có thể cho PawPal biết mã lịch hẹn để nhân viên kiểm tra và hỗ trợ bạn được không?'
    });
    assert.match(expected.reply,/xin lỗi|rất tiếc/i);
    assert.match(expected.reply,/35 phút|chờ|đợi/i);
    assert.doesNotMatch(expected.reply,/đã hoàn tiền|đã đổi lịch|đã xử lý xong/i);
    assert.doesNotMatch(expected.reply,/(?:^|\n)\s*Dạ[,\s]|quý khách/i);
    let history=[];
    await page.route('**/api/admin-chat?*',route=>{
        const request=route.request(), view=new URL(request.url()).searchParams.get('view');
        if(request.method()==='POST'){
            assert.equal(request.postDataJSON().question,question);
            history=[{id:randomUUID(),role:'user',content:question,created_at:fakeDate},{id:randomUUID(),role:'assistant',content:expected.reply,created_at:fakeDate}];
            return route.fulfill({json:{ok:true,reply:expected.reply}});
        }
        return route.fulfill({json:view==='sessions'?{ok:true,sessions:[],total:0,page:1}:
            {ok:true,history,next_offset:history.length,hasMore:false}});
    });
    await page.evaluate(({account,conversation})=>{
        window.PawpalAdminAccess={state:{user:{id:account,auth_user_id:account,permissions:['work.copilot.use']}},isAdmin:()=>false,isStaff:()=>true};
        window.getSupabaseClient=()=>({auth:{getSession:async()=>({data:{session:{user:{id:account},access_token:'fixture'}}})}});
        window.PawpalAdmin={renderBlockSkeleton:(node,message)=>{node.textContent=message;}};
        window.PawpalAdminViews={helpers:{date:String,money:String,status:String},register:(_name,config)=>{window.workChat=config;},header:()=>{}};
        history.replaceState({},'', '#tab-ai-copilot?conversation='+conversation);
    },{account,conversation});
    await page.addScriptTag({content:await readFile(moduleDir+'chatbot.js','utf8')});
    await page.evaluate(conversation=>{
        const el=(tag,text,cls)=>{const node=document.createElement(tag);if(text!=null)node.textContent=text;if(cls)node.className=cls;return node;};
        const root=document.querySelector('main');
        const card=(parent,title)=>{const node=el('section',null,'admin-card');if(title)node.append(el('h2',title,'admin-card-title'));parent.append(node);return node;};
        return window.workChat.render({kind:'staff-copilot',root,el,card,go:()=>{},isCurrent:()=>true,date:()=> '10:00',
            read:async()=>[{id:conversation,ai_summary:'Hội thoại được giao'}]});
    },conversation);
    await page.locator('#staffCopilotInput').fill(question);
    await page.getByRole('button',{name:'Gửi câu hỏi',exact:true}).click();
    const transcript=page.locator('#staffCopilotMessages');
    await transcript.getByText('Bản nháp AI cần kiểm tra',{exact:true}).waitFor();
    assert.match(await transcript.innerText(),/Đọc nguồn lúc/);
    assert.equal(await page.locator('#subtab-tab-chatbot-rules').count(),0);
    await page.screenshot({path:path.join(output,'02-staff-nhap-tra-loi.png'),animations:'disabled'});
    await page.setViewportSize({width:390,height:844});
    await transcript.scrollIntoViewIfNeeded();
    assert.equal(await page.locator('#staffCopilotWorkspace').evaluate(node=>node.scrollWidth<=node.clientWidth),true);
    await page.locator('.staff-copilot-main').screenshot({path:path.join(output,'03-staff-nhap-tra-loi-di-dong.png'),animations:'disabled'});
}

async function adminCase(page) {
    const question='Có bao nhiêu SKU dưới ngưỡng tồn kho?';
    const fact={intent:'inventory.low_stock',total:0,items:[],scope:{},as_of:timestamp,source:'Dữ liệu tồn kho'};
    const answer=await copilot.answer({question,staff:{permissions:['inventory.read','product.read','product_variant.read']},
        caller:{},readBudget:{run:async()=>fact,snapshot:()=>({calls:1})},generateReply:()=>assert.fail('Deterministic fact used AI')});
    await page.setContent(await readFile(moduleDir+'chatbot.html','utf8'));
    await page.addStyleTag({content:await readFile(moduleDir+'chatbot.css','utf8')});
    await page.evaluate(()=>{
        document.querySelectorAll('.subtab-content.active').forEach(section=>section.classList.remove('active'));
        document.getElementById('subtab-tab-ai-copilot').classList.add('active');
        window.PawpalChatbot={subtabs:{}};
        window.PawpalAdmin={renderBlockSkeleton:(node,message)=>{node.textContent=message;}};
        window.getSupabaseClient=()=>({auth:{getSession:async()=>({data:{session:{access_token:'fixture',user:{id:'admin'}}}})}});
    });
    await page.route(/\/api\/admin-chat(?:\?|$)/,route=>route.fulfill({json:route.request().method()==='POST'?
        {ok:true,...answer}:{ok:true,sessions:[],total:0,page:1,history:[]}}));
    await page.addScriptTag({content:await readFile(moduleDir+'subtabs/tab-chatbot-copilot.js','utf8')});
    await page.locator('#copilotInput').fill(question);
    await page.locator('#btnSendCopilot').click();
    const result=page.locator('#copilotMessagesArea .msg-ai').filter({hasText:/Cập nhật lúc/i}).last();
    await result.waitFor();
    await page.waitForFunction(()=>!document.getElementById('btnSendCopilot').disabled);
    assert.match(await result.innerText(),/0|không có/i);
    assert.match(await result.innerText(),/tồn kho/i);
    await page.screenshot({path:path.join(output,'01-admin-tra-cuu.png'),animations:'disabled'});
}

async function matrixCase(page){
    const question='Mình hơi thất vọng về thời gian chờ, shop có thể giải thích giúp mình không?';
    const {detectedLevel,shouldHandover}=require('../../my-server/scripts/api/chat_moderation.js').evaluateToxicAndSentiment(question);
    assert.equal(detectedLevel,3);
    assert.equal(shouldHandover,false);
    await page.setContent(await readFile(moduleDir+'chatbot.html','utf8'));
    await page.addStyleTag({content:await readFile(moduleDir+'chatbot.css','utf8')});
    await page.evaluate(({id,question})=>{
        document.querySelectorAll('.subtab-content.active').forEach(section=>section.classList.remove('active'));
        document.getElementById('subtab-tab-chatbot-rules').classList.add('active');
        sessionStorage.setItem('pawpal_chat_rules_view','matrix');
        window.PawpalChatbot={subtabs:{},showToast:message=>{window.notice=message;}};
        window.PawpalAdminAccess={isAdmin:()=>true,state:{user:{permissions:['chatbot_scenario_matrix.read','chatbot_scenario_matrix.write','audit_log.write']}}};
        let row={id,scenario_name:'Thất vọng nhẹ',sample_user_input:question,expected_sentiment:2,expected_handover:false,benchmark_status:'failed'};
        const channel={on:()=>channel,subscribe:()=>channel};
        window.getSupabaseClient=()=>({channel:()=>channel,removeChannel:()=>{},rpc:async(name,args)=>{
            if(name==='admin_chat_rule_page_bounded')return {data:{count:1,total:1,page:1,rows:[row],categories:[]}};
            if(name==='save_chat_benchmark_expectation'){
                window.savedExpectation=args;
                row={...row,expected_sentiment:args.p_sentiment,expected_handover:args.p_handover,benchmark_status:'pending'};
                return {data:null};
            }
            return {data:{}};
        }});
    },{id:randomUUID(),question});
    await page.addScriptTag({content:await readFile(moduleDir+'subtabs/tab-chatbot-rules.js','utf8')});
    const row=page.locator('#matrixTableBody tr').filter({hasText:'Thất vọng nhẹ'});
    await row.getByRole('button',{name:'Sửa kỳ vọng'}).click();
    await row.getByLabel('Cấp cảm xúc kỳ vọng').selectOption('3');
    await row.getByLabel('Bàn giao kỳ vọng').selectOption('false');
    await row.getByRole('button',{name:'Lưu',exact:true}).click();
    await row.getByText('Chưa kiểm tra',{exact:true}).waitFor();
    assert.equal(await page.evaluate(()=>savedExpectation.p_expected.expected_sentiment),2);
    assert.equal(await page.evaluate(()=>savedExpectation.p_sentiment),3);
    await page.screenshot({path:path.join(output,'04-admin-ky-vong-kiem-thu.png'),animations:'disabled'});
}

async function staffTranscriptCase(page){
    const conversation=randomUUID(), initial=randomUUID(), incoming=randomUUID(), asset=randomUUID();
    await page.route('**/scripts/shared/chat-media.mjs',async route=>route.fulfill({contentType:'text/javascript',
        body:await readFile('my-client/scripts/shared/chat-media.mjs','utf8')}));
    await page.route('**/api/chat-media?*',route=>route.fulfill({contentType:'image/png',
        body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAIAAAD8GO2jAAAAQklEQVR4nGMwbwzHiq68voMVkaqeYdSCUQuGgAXUMgiX+lELRi0YChZQyyBc6kctGLVgKFhALYNwqR+1YNSCIWABAJahVGp6x1DSAAAAAElFTkSuQmCC','base64')}));
    await page.evaluate(({conversation,initial,incoming,asset})=>{
        window.PawpalAdminAccess={state:{user:{permissions:['work.chat.handle']}},isAdmin:()=>false,isStaff:()=>true};
        window.PawpalAdmin={renderBlockSkeleton:(node,message)=>{node.textContent=message;}};
        window.PawpalAdminViews={helpers:{date:String,money:String,status:String},register:(_name,config)=>{window.workChat=config;}};
        window.row={id:conversation,status:'agent_handling',updated_at:'v1'};
        window.staffMessages=[{id:initial,content:'Nội dung khách gửi trước',sender_type:'customer'}];
        window.getSupabaseClient=()=>({auth:{getSession:async()=>({data:{session:{access_token:'fixture'}}})},
            rpc:async(name,args)=>{
                if(name==='list_own_chat_media')return {data:args.p_messages.includes(incoming)?[{message_id:incoming,asset_id:asset}]:[]};
                if(name==='act_admin_chat'){
                    window.staffSend=args;
                    return {data:args.p_request_id};
                }
                throw Error(name);
            }});
    },{conversation,initial,incoming,asset});
    await page.addScriptTag({content:await readFile(moduleDir+'chatbot.js','utf8')});
    await page.evaluate(conversation=>{
        const el=(tag,text,cls)=>{const node=document.createElement(tag);if(text!=null)node.textContent=text;if(cls)node.className=cls;return node;};
        const root=document.querySelector('main');
        const card=(parent,title)=>{const node=el('section',null,'admin-card');if(title)node.append(el('h2',title,'admin-card-title'));parent.append(node);return node;};
        const table=(_kind,rows,parent)=>{
            const body=el('tbody'),table=el('table',null,'admin-table');
            for(const item of rows){const line=el('tr');line.append(el('td',item.content));body.append(line);}
            table.append(body);parent.append(table);
        };
        return window.workChat.render({kind:'conversations',id:conversation,root,el,card,table,go:()=>{},isCurrent:()=>true,refresh:async()=>{},
            read:async kind=>kind==='conversations'?[window.row]:window.staffMessages});
    },conversation);
    await page.locator('#staffChatReply').fill('Bản nháp của nhân viên');
    await page.evaluate(incoming=>{
        window.staffMessages.unshift({id:incoming,content:'Khách vừa gửi ảnh',sender_type:'customer'});
        window.row={...window.row,updated_at:'v2'};
        window.dispatchEvent(new CustomEvent('pawpal:staff-chat-updated',{cancelable:true,detail:window.row}));
    },incoming);
    await page.getByText('Khách vừa gửi ảnh',{exact:true}).waitFor();
    await page.getByAltText('Ảnh trong cuộc trò chuyện').waitFor();
    assert.equal(await page.locator('.workspace-chat-attachments img').count(),1);
    assert.equal(await page.getByRole('button',{name:'Có tin nhắn mới'}).isVisible(),false);
    assert.equal(await page.locator('#staffChatReply').inputValue(),'Bản nháp của nhân viên');
    await page.screenshot({path:path.join(output,'05-staff-tin-moi-khi-dang-soan.png'),animations:'disabled'});
    await page.getByRole('button',{name:'Gửi tin nhắn',exact:true}).click();
    await page.waitForFunction(()=>window.staffSend?.p_expected_updated_at==='v2');
}

async function staffTakeCase(page){
    const available = randomUUID(), contested = randomUUID();
    await page.route('**/scripts/shared/chat-media.mjs',async route=>route.fulfill({contentType:'text/javascript',
        body:await readFile('my-client/scripts/shared/chat-media.mjs','utf8')}));
    await page.evaluate(({available,contested,timestamp})=>{
        window.takeRequests=[];let contestedTaken=false;
        window.PawpalAdminAccess={state:{user:{permissions:['work.chat.handle','work.copilot.use']}},isAdmin:()=>false,isStaff:()=>true};
        window.PawpalAdmin={renderTableSkeleton:()=>{},renderBlockSkeleton:(node,message)=>{node.textContent=message;}};
        history.replaceState({},'','#tab-support-queue');
        window.getSupabaseClient=()=>({auth:{getSession:async()=>({data:{session:{access_token:'fixture'}}})},rpc:async(name,args)=>{
            if(name==='get_staff_chat_receipt')return {data:null};
            if(name==='list_own_chat_media')return {data:[]};
            if(name==='get_staff_workspace'){
                if(args.p_kind==='chat_queue')return {data:{items:[
                    ...(!contestedTaken?[{id:contested,status:'waiting_agent',created_at:'2026-12-06T03:00:00Z',updated_at:timestamp}]:[]),
                    {id:available,status:'waiting_agent',created_at:'2026-12-06T03:01:00Z',updated_at:timestamp}
                ]}};
                if(args.p_id===available&&args.p_kind==='conversations')return {data:{items:[{id:available,status:'agent_handling',updated_at:timestamp}]}};
                if(args.p_id===available&&args.p_kind==='messages')return {data:{items:[
                    {id:crypto.randomUUID(),sender_type:'system',content:'Nhân viên đã tiếp nhận hội thoại.',created_at:'2026-12-06T03:02:00Z'}
                ]}};
                throw Error('Yêu cầu đọc hội thoại ngoài phạm vi');
            }
            if(name!=='act_admin_chat')throw Error(name);
            window.takeRequests.push(args);
            if(args.p_conversation_id===contested){contestedTaken=true;return {error:{code:'PT409'}};}
            if(args.p_conversation_id===available&&args.p_expected_updated_at===timestamp)return {data:args.p_request_id};
            throw Error('Dữ liệu gửi lên chưa đúng');
        }});
    },{available,contested,timestamp});
    const adminSource = await readFile(workDir+'admin.js','utf8');
    const workspaceEnd = adminSource.indexOf('// admin.js -');
    assert.ok(workspaceEnd>0);
    await page.addScriptTag({content:adminSource.slice(0,workspaceEnd)});
    await page.addScriptTag({content:await readFile(moduleDir+'chatbot.js','utf8')});
    await page.evaluate(()=>{
        const mount=()=>window.PawpalAdminViews.mount('Chatbot',document.querySelector('main'));
        window.addEventListener('hashchange',mount);
        return mount();
    });

    const competing = page.getByRole('row').filter({hasText:'10:00'});
    await competing.getByLabel('Tác vụ tiếp nhận hội thoại').click();
    await competing.getByRole('button',{name:'Tiếp nhận',exact:true}).click();
    await competing.getByRole('alert').getByText('Hội thoại đã thay đổi hoặc có người tiếp nhận.').waitFor();
    assert.equal(await page.locator('#staffChatReply').count(),0);
    assert.equal(await competing.getByRole('cell').first().evaluate(cell=>getComputedStyle(cell).paddingRight),'12px');
    await page.locator('main section').screenshot({path:path.join(output,'08-staff-tiep-nhan-trung.png'),animations:'disabled'});
    await competing.getByRole('button',{name:'Tải lại hàng chờ',exact:true}).click();
    await competing.waitFor({state:'detached'});

    const eligible = page.getByRole('row').filter({hasText:'10:01'});
    await eligible.getByLabel('Tác vụ tiếp nhận hội thoại').click();
    await eligible.getByRole('button',{name:'Tiếp nhận',exact:true}).click();
    await page.locator('#staffChatReply').waitFor();
    const history = page.getByRole('heading',{name:'Lịch sử hội thoại',exact:true});
    const draft = page.getByRole('button',{name:'Soạn nháp với trợ lý',exact:true});
    const send = page.getByRole('button',{name:'Gửi tin nhắn',exact:true});
    const resolve = page.getByRole('button',{name:'Kết thúc hội thoại',exact:true});
    assert.equal(await history.isVisible(),true);
    assert.equal(await page.getByText('Nhân viên đã tiếp nhận hội thoại.',{exact:true}).isVisible(),true);
    assert.equal(await page.locator('.workspace-chat-actions button').count(),2);
    const [historyBox,draftBox,sendBox,resolveBox] = await Promise.all([history,draft,send,resolve].map(target=>target.boundingBox()));
    assert.ok(historyBox.x+historyBox.width<draftBox.x&&historyBox.y<draftBox.y+draftBox.height,'The draft button sits beside the history heading');
    assert.equal(sendBox.y,resolveBox.y,'Reply actions share a row on desktop');
    assert.ok(resolveBox.x+resolveBox.width+7<=sendBox.x,'Reply actions have visible spacing');
    const requests = await page.evaluate(()=>window.takeRequests);
    assert.deepEqual(requests.map(({p_conversation_id,p_expected_updated_at,p_action})=>[p_conversation_id,p_expected_updated_at,p_action]),
        [[contested,timestamp,'take'],[available,timestamp,'take']]);
    assert.notEqual(requests[0].p_request_id,requests[1].p_request_id);
    await page.screenshot({path:path.join(output,'09-staff-da-tiep-nhan.png'),animations:'disabled'});
    await page.setViewportSize({width:390,height:844});
    for(const target of [history,draft,send,resolve]) {
        const box = await target.boundingBox();
        assert.ok(box&&box.x>=0&&box.x+box.width<=390,'Staff chat controls stay inside the mobile viewport');
    }
    await page.locator('main').screenshot({path:path.join(output,'10-staff-lich-su-va-tra-loi-di-dong.png'),animations:'disabled'});
}

async function adminGuestArchiveCase(page){
    const id=randomUUID(),asset=randomUUID();
    await page.setContent(await readFile(moduleDir+'chatbot.html','utf8'));
    await page.addStyleTag({content:await readFile(moduleDir+'chatbot.css','utf8')});
    await page.route('**/scripts/shared/chat-media.mjs',async route=>route.fulfill({contentType:'text/javascript',
        body:await readFile('my-client/scripts/shared/chat-media.mjs','utf8')}));
    await page.route('**/api/chat-media?*',route=>route.fulfill({contentType:'image/png',
        body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAIAAAD8GO2jAAAAQklEQVR4nGMwbwzHiq68voMVkaqeYdSCUQuGgAXUMgiX+lELRi0YChZQyyBc6kctGLVgKFhALYNwqR+1YNSCIWABAJahVGp6x1DSAAAAAElFTkSuQmCC','base64')}));
    await page.evaluate(({id,asset})=>{
        const conversation={id,customerId:null,customerName:'Khách vãng lai · Kiểm thử',status:'bot_handling',archiveAvailable:true,
            canHandoff:false,updatedAtRaw:'2026-12-01T00:00:00Z',messages:[{id,sender:'user',text:'Mình muốn hỏi giá Pet Hotel.',time:'10:00'}]};
        const permissions=['chat_conversation.read','chat_conversation.write','audit_log.write'];
        window.PawpalAdminAccess={state:{user:{permissions}},isAdmin:()=>true};
        let archived=false;
        const channel={on:()=>channel,subscribe:()=>channel};
        window.getSupabaseClient=()=>({channel:()=>channel,removeChannel:()=>{},auth:{getSession:async()=>({data:{session:{access_token:'fixture'}}})},rpc:async(name,args)=>{
            if(name==='list_own_chat_media')return {data:[{message_id:id,asset_id:asset}]};
            if(name!=='archive_admin_guest_chat'||args.p_conversation_id!==id||args.p_expected_updated_at!==conversation.updatedAtRaw)throw Error(name);
            archived=true;window.archiveRequest=args;return {data:args.p_request_id};
        }});
        const app=window.PawpalChatbot={state:{liveLoaded:true,liveConversations:[conversation],currentConversation:conversation,currentFilterTab:'all'},
            showChatbotConfirmModal({onConfirm,message}){window.archivePrompt=message;window.confirmArchive=onConfirm;},
            async loadInboxSummary(){
                const visible=archived=== (app.state.currentFilterTab==='archived');
                app.state.liveConversations=visible?[{...conversation,...(archived?{archivedAt:'2026-12-06T03:00:00Z',status:'closed'}:{})}]:[];
                app.state.currentConversation=null;
                app.subtabs.live.renderConversationsList();app.subtabs.live.renderCurrentChat();
            }};
    },{id,asset});
    await page.addScriptTag({content:await readFile(moduleDir+'subtabs/tab-chatbot-live.js','utf8')});
    await page.locator('#btnChatActionsDots').click();
    await page.getByRole('button',{name:'Lưu trữ hội thoại',exact:true}).click();
    assert.match(await page.evaluate(()=>window.archivePrompt),/vẫn xem lại tin nhắn và ảnh/);
    assert.equal(await page.evaluate(()=>Boolean(window.archiveRequest)),false);
    await page.evaluate(()=>window.confirmArchive());
    assert.equal(await page.locator('.conversation-item').count(),0);
    await page.locator('#filterTabArchived').click();
    await page.locator('.conversation-item').getByText('Khách vãng lai · Kiểm thử',{exact:true}).click();
    await page.locator('#chatMessagesTimeline').getByText('Mình muốn hỏi giá Pet Hotel.',{exact:true}).waitFor();
    await page.getByAltText('Ảnh trong cuộc trò chuyện').waitFor();
    assert.equal(await page.locator('.chat-bottom-toolbar').isHidden(),true);
    assert.equal(await page.locator('#chatMessageInput').isDisabled(),true);
    assert.equal(await page.locator('#btnArchiveGuestChat').isHidden(),true);
    await page.locator('#subtab-tab-live-support').screenshot({path:path.join(output,'11-admin-khach-vang-lai-da-luu-tru.png'),animations:'disabled'});
}

async function main(){
    if(live)require('dotenv').config({quiet:true});
    await mkdir(output,{recursive:true});
    const browser=await chromium.launch({channel:process.env.PAWPAL_BROWSER_CHANNEL||'chrome',headless:true});
    try{
        for(const check of live?[adminCase,staffCase,matrixCase]:[adminCase,staffCase,matrixCase,staffTranscriptCase,staffTakeCase,adminGuestArchiveCase]){
            const page=await browser.newPage({viewport:{width:1250,height:850}});
            await page.route('**/*',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="utf-8"><body class="admin-body"><main class="admin-preview-content staff-workspace"></main></body>'}));
            await page.goto('http://localhost:4173/');
            for(const file of ['admin.css','admin-components.css'])await page.addStyleTag({content:await readFile(workDir+file,'utf8')});
            await check(page);
            await page.close();
        }
        console.log('PASS Admin and Staff browser regression in real renderers, desktop and mobile. Synthetic sources.');
    }finally{await browser.close();}
}
main().catch(error=>{console.error(error);process.exitCode=1;});
