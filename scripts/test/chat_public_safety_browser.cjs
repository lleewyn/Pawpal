'use strict';

const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { mkdir, writeFile } = require('node:fs/promises');
const path = require('node:path');
const { once } = require('node:events');
const express = require('express');
const { chromium } = require(process.env.PAWPAL_PLAYWRIGHT_MODULE || 'playwright');
const { createHandler, createGenerator } = require('../../api/admin-chat.js');
const { fold } = require('../../my-server/scripts/api/chat_public_signals.js');

const output = path.resolve(process.env.PAWPAL_CHAT_SCREENSHOTS || 'artifacts/chatbot-audit');
const clientRoot = path.resolve(__dirname, '../../my-client');
const testToken = 'pawpal-browser-member';
const brokenOutputTest = 'Quy định chung chưa phân loại';
const ambiguousPrice = 'Phí bao nhiêu vậy shop?';
const mixedEmotion = 'Cảm ơn shop, nhưng phần giải thích hơi khó hiểu. PawPal tư vấn quy trình chung được không?';
const live = process.argv.includes('--live');
const spaFollowupOnly = process.argv.includes('--spa-followup');
const followupEvidenceOnly = process.argv.includes('--followup-evidence');
const riskPilot = process.argv.includes('--risk-pilot');
const stateV2 = process.argv.includes('--state-v2');

async function liveSources() {
    require('dotenv').config({ quiet: true });
    const { PAWPAL_ADMIN_SUPABASE_URL, PAWPAL_ADMIN_SUPABASE_SERVICE_ROLE_KEY, GEMINI_API_KEY } = process.env;
    assert.ok(PAWPAL_ADMIN_SUPABASE_URL && PAWPAL_ADMIN_SUPABASE_SERVICE_ROLE_KEY && GEMINI_API_KEY, 'Live test requires Supabase and Gemini configuration');
    const { createClient } = require('@supabase/supabase-js');
    const db = createClient(PAWPAL_ADMIN_SUPABASE_URL, PAWPAL_ADMIN_SUPABASE_SERVICE_ROLE_KEY, { auth: { autoRefreshToken: false, persistSession: false } });
    const rules = await db.rpc('read_public_chat_rules').abortSignal(AbortSignal.timeout(10000));
    assert.ok(!rules.error, 'Could not read chatbot rules');
    const faq = await db.from('chatbot_knowledge_faq').select('question,answer,keywords')
        .eq('is_active', true).or('question.ilike.%sấy%,question.ilike.%hợp tác%,question.ilike.%chuẩn bị%,question.ilike.%đặt lịch%,question.ilike.%cắt tỉa%')
        .order('priority', { ascending: false }).limit(24).abortSignal(AbortSignal.timeout(10000));
    assert.ok(!faq.error && faq.data.length, 'Could not read a bounded set of public FAQs');
    const usage = [];
    const request = createGenerator({ serviceClient: { rpc: async () => ({ data: { configured: false } }) }, onUsage: value => usage.push(value) });
    const calls = [];
    return {
        rules: rules.data, calls, usage,
        async generate(...args) {
            if (calls.length >= (riskPilot ? 1 : spaFollowupOnly ? 2 : followupEvidenceOnly ? 3 : 5)) throw Error('browser_model_budget');
            calls.push(args[3]?.audience);
            return request(...args).catch(error=>{
                console.error(`Gemini ${args[3]?.audience}: ${error.message}`);
                throw error;
            });
        },
        search(query) {
            const terms = fold(query).split(/\W+/).filter(word => word.length >= 3 && !['pawpal', 'minh', 'khong', 'duoc'].includes(word));
            return faq.data.map(row => ({ row, score: terms.filter(word => fold(row.question + ' ' + (row.keywords || []).join(' ')).includes(word)).length }))
                .filter(({ row, score }) => score > 0 && row.question.length <= 300 && row.answer?.length <= 1600)
                .sort((a, b) => b.score - a.score).slice(0, 5).map(({ row }) => ({ question: row.question, answer: row.answer, complete: true }));
        },
        catalog(name, args) {
            assert.ok(['read_public_guest_advice', 'read_public_chat_catalog'].includes(name));
            return db.rpc(name, args).abortSignal(AbortSignal.timeout(10000));
        }
    };
}

// The browser uses the real website and public gateway. Only storage and Auth use fixtures.
function testService(sources, savedEvents = []) {
    const conversations = new Map();
    const guestId = randomUUID(), memberId = randomUUID();
    const rules = sources?.rules || {
        profanity: [],
        sentiment: [{ tier_level: 6, trigger_pattern: 'khó thở, co giật, chảy máu' }]
    };
    return {
        auth: {
            async getUser(token) {
                return { data: { user: token === testToken ? { id: memberId } : null } };
            }
        },
        from(table) {
            const filters = {};
            const query = {
                select: () => query,
                eq(key, value) { filters[key] = value; return query; },
                is: () => query,
                gt: () => query,
                async maybeSingle() {
                    if (table === 'guest_session') return { data: { id: guestId } };
                    if (table === 'customer') return { data: { id: memberId } };
                    if (table === 'chat_conversation') return { data: conversations.get(filters.id) };
                    assert.equal(table, 'chat_message');
                    return { data: null };
                }
            };
            return query;
        },
        async rpc(name, args) {
            if (name === 'public_chat_membership') return { data: args.p_auth === memberId };
            if (name === 'open_public_chat') {
                const id = args.p_id;
                conversations.set(id, { id, customer_id: args.p_customer, guest_session_id: args.p_customer ? null : guestId, status: 'bot_handling', updated_at: new Date().toISOString(), messages: [] });
                return { data: id };
            }
            if (name === 'read_public_chat_rules') return { data: rules };
            if (sources && ['read_public_guest_advice', 'read_public_chat_catalog'].includes(name)) return sources.catalog(name, args);
            const chat = conversations.get(args.p_conversation);
            assert.ok(chat, name);
            if(name==='list_chat_media')return {data:chat.messages
                .filter(message=>args.p_messages.includes(message.id))
                .flatMap(message=>(message.assets||[]).map(asset_id=>({message_id:message.id,asset_id})))};
            if (name === 'read_public_guest_seed' || name === 'read_public_chat_seed_v2') {
                const recent_questions = chat.messages.filter(row => row.sender_type !== 'bot').slice(0, 4).map(row => row.content);
                return { data: { ...rules, recent_questions, state_v2: chat.state } };
            }
            if (name === 'search_public_chat_context') {
                const returns='Tôi muốn đổi trả hàng thì làm thế nào?';
                const faq = sources ? sources.search(args.p_question) :
                    args.p_question===returns?[{question:returns,answer:'Bạn liên hệ cửa hàng để kiểm tra điều kiện đổi trả.',complete:true}]:
                    [brokenOutputTest, mixedEmotion].includes(args.p_question) ?
                        [{ question: 'Quy định chung', answer: 'PawPal cung cấp thông tin công khai.', complete: true }] : [];
                return { data: { faq, recent: chat.messages.slice(0, 8), incomplete: false } };
            }
            if (name === 'read_public_chat_page') return { data: { messages: chat.messages, hasMore: false } };
            if (name === 'set_public_chat_mode' || name === 'set_public_chat_mode_v2') {
                chat.status = args.p_mode;
                chat.updated_at = new Date(Math.max(Date.now(), Date.parse(chat.updated_at) + 1)).toISOString();
                return { data: true };
            }
            assert.equal(name, stateV2 ? 'post_public_chat_message_v2' : 'post_public_chat_message_media');
            if(['waiting_agent','agent_handling'].includes(chat.status))assert.equal(args.p_reply,null);
            const at = Math.max(Date.now(), Date.parse(chat.updated_at) + 1);
            const userAt = new Date(at).toISOString(), replyAt = new Date(at + 1).toISOString();
            chat.messages.unshift({ id: args.p_id, sender_type: chat.customer_id ? 'customer' : 'guest', content: args.p_content, created_at: userAt, assets:args.p_assets });
            if (args.p_reply) chat.messages.unshift({ id: randomUUID(), sender_type: 'bot', content: args.p_reply, created_at: replyAt });
            chat.state = args.p_state;
            if (args.p_safety) {
                assert.equal(chat.status, 'waiting_agent');
                assert.equal(args.p_safety, 'pet');
                const event={ id:randomUUID(), conversation_id:chat.id,sender_type:'system',created_at:replyAt,
                    content:'Cảnh báo an toàn từ PawPal\nBạn hãy liên hệ ngay bác sĩ thú y hoặc cơ sở cấp cứu thú y gần nhất. Đừng chờ phản hồi trong chat.' };
                chat.messages.unshift(event);
                savedEvents.push(event);
            }
            chat.updated_at = args.p_reply ? replyAt : userAt;
            if (args.p_handover) chat.status = 'waiting_agent';
            return { data: {} };
        }
    };
}

async function send(page, question, expected) {
    const replies = page.locator('#fabChatMessages .fab-chat-bubble--bot:not(#fabStreamPreview)');
    const count = await replies.count();
    await page.locator('#fabChatInput').fill(question);
    await page.locator('#fabChatSend').click();
    const reply = replies.nth(count);
    await reply.waitFor({ timeout: live ? 28000 : 8000 }).catch(async error => {
        throw new Error(`Chat did not render a reply for ${question}: ${await page.locator('#fabChatStatus').innerText()}`, { cause: error });
    });
    await page.waitForFunction(() => !document.getElementById('fabChatSend').disabled ||
        document.getElementById('fabChatStatus').textContent.includes('Đang chờ nhân viên'));
    if (expected) assert.match(await reply.innerText(), expected);
    return reply;
}

async function captureFollowup(page, filename) {
    const messages = page.locator('#fabChatMessages');
    const fullyVisible = await messages.evaluate(list => {
        list.scrollTop = list.scrollHeight;
        const viewport = list.getBoundingClientRect();
        const latest = [...list.querySelectorAll('.fab-chat-bubble:not(#fabStreamPreview)')].slice(-4);
        return latest.length === 4 && latest.every(bubble => {
            const bounds = bubble.getBoundingClientRect();
            return bounds.top >= viewport.top - 1 && bounds.bottom <= viewport.bottom + 1;
        });
    });
    assert.ok(fullyVisible, `Two full turns must be visible in ${filename}`);
    await page.locator('#fabChatPanel').screenshot({ path: path.join(output, filename), animations: 'disabled' });
}

async function collapseSupport(page) {
    const toggle = page.locator('#fabSupportToggleBtn');
    if (await toggle.getAttribute('aria-expanded') === 'true') await toggle.click();
}

async function main() {
    await mkdir(output, { recursive: true });
    const sources = live ? await liveSources() : null;
    const app = express();
    app.use(express.json());
    const syntheticModelCalls = [];
    const events=[];
    const metrics=[];
    app.post('/api/admin-chat', createHandler({ serviceClient: testService(sources,events), enableStateV2: stateV2, publicMetric: event=>metrics.push(event), enableIntentUnderstanding: !riskPilot, enableRiskUnderstanding: live&&riskPilot, enableEmotionUnderstanding: !live, generateReply: sources?.generate || (async (question, context, history, { audience }) => {
        if (question === ambiguousPrice && audience === 'customer_intent') {
            syntheticModelCalls.push(audience);
            return JSON.stringify({ service: 'hotel', intents: ['service_price'], evidence: 'Phí bao nhiêu' });
        }
        if (question === mixedEmotion) {
            syntheticModelCalls.push(audience);
            assert.deepEqual(history, []);
            if (audience === 'customer_emotion') {
                assert.deepEqual(context, {});
                return JSON.stringify({ speaker: 'customer', emotions: [{ label: 'grateful', evidence: 'Cảm ơn shop' }, { label: 'frustrated', evidence: 'phần giải thích hơi khó hiểu' }] });
            }
            if (audience === 'customer_intent') return JSON.stringify({ service: 'unknown', intents: ['unknown'], evidence: 'tư vấn quy trình chung' });
            assert.equal(audience, 'customer');
            assert.equal(context.conversation.tone_hint, 'upset');
            return JSON.stringify({ reply: 'Cảm ơn bạn đã góp ý. Mình có thể hướng dẫn từng bước. Bạn đang vướng ở bước nào?', understood: false });
        }
        assert.equal(question, brokenOutputTest);
        return '{"reply":"PawPal đã đặt lịch với giá 900.000 đ."';
    }) }));
    app.use(express.static(clientRoot));
    app.get('/', (_req, res) => res.sendFile(path.join(clientRoot, 'pages/public/landing/landing.html')));
    const server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const origin = `http://127.0.0.1:${server.address().port}`;
    let browser, sequence = 0;
    async function openChat({ member = false, mobile = false } = {}) {
        const context = await browser.newContext({ viewport: mobile ? { width: 430, height: 932 } : { width: 1440, height: 980 }, extraHTTPHeaders: { 'x-real-ip': `192.0.2.${++sequence}` } });
        await context.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
        await context.route('**/scripts/api/supabase-client.js*', route => route.fulfill({
            contentType: 'application/javascript',
            body: `window.getSupabaseClient=()=>({auth:{getSession:async()=>({data:{session:${member ? JSON.stringify({ access_token: testToken, user: { id: 'browser-member' } }) : 'null'}}}),onAuthStateChange(){}}});`
        }));
        const page = await context.newPage();
        await page.goto(origin, { waitUntil: 'domcontentloaded' });
        await page.locator('#fabAiBtn').click();
        if (!mobile) await page.locator('#fabChatExpand').click();
        await page.locator('#fabChatInput').waitFor();
        return page;
    }

    try {
        browser = await chromium.launch({ channel: process.env.PAWPAL_BROWSER_CHANNEL || 'chrome', headless: true });
        if (stateV2) {
            const member = await openChat({ member: true, mobile: true });
            await member.locator('#fabHandoverBtn').click();
            await member.waitForFunction(() => document.getElementById('fabChatStatus').textContent === 'Đang chờ nhân viên');
            await member.locator('#fabChatInput').fill('Bé đang khó thở.');
            await member.locator('#fabChatSend').click();
            const customerNotice=member.locator('.fab-chat-safety-notice--urgent');
            await customerNotice.waitFor();
            const displayed=await customerNotice.locator('.fab-message-content').innerText();
            assert.equal(await member.evaluate(()=>sessionStorage.getItem('pawpal_chat_safety_notice_v1')),null);
            await member.reload({waitUntil:'domcontentloaded'});
            await member.locator('#fabAiBtn').click();
            await customerNotice.waitFor();
            assert.equal(await customerNotice.count(),1);
            assert.equal(await customerNotice.locator('.fab-message-content').innerText(),displayed);
            assert.equal(events.length,1);
            assert.equal(metrics.filter(row=>row.safety).length,1);
            assert.doesNotMatch(JSON.stringify(metrics),/khó thở|requestId|conversationId|customerId/);
            await writeFile(path.join(output,'telemetry-fixture.jsonl'),metrics.map(row=>JSON.stringify(row)).join('\n')+'\n');
            await member.locator('#fabChatPanel').screenshot({path:path.join(output,'01-canh-bao-khach-sau-tai-lai.png'),animations:'disabled'});
            const complaint='hôm nay tôi có trải nghiệm không tốt ở tiệm';
            for(let index=0;index<2;index++){
                await member.locator('#fabChatInput').fill(complaint);
                await member.locator('#fabChatSend').click();
                await member.waitForFunction(()=>!document.getElementById('fabChatSend').disabled);
                assert.match(await member.locator('.fab-send-state').innerText(),/Đã gửi tin nhắn.*chờ nhân viên/);
            }
            const queuedText=member.locator('.fab-chat-bubble--user').filter({hasText:complaint});
            assert.equal(await queuedText.count(),2);
            assert.equal(await member.locator('.fab-chat-bubble--bot:not(.fab-chat-safety-notice)').count(),0);
            assert.equal(await member.locator('#fabChatStatus').innerText(),'Đang chờ nhân viên');
            const imageAsset=randomUUID(), imageSession=randomUUID();
            const imageBytes=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAIAAAD8GO2jAAAAQklEQVR4nGMwbwzHiq68voMVkaqeYdSCUQuGgAXUMgiX+lELRi0YChZQyyBc6kctGLVgKFhALYNwqR+1YNSCIWABAJahVGp6x1DSAAAAAElFTkSuQmCC','base64');
            await member.route('**/api/chat-media?*',route=>{
                const args=new URL(route.request().url()).searchParams;
                if(args.get('action')==='prepare')return route.fulfill({json:{ok:true,session_id:imageSession}});
                if(args.get('action')==='upload'&&args.get('session')===imageSession)return route.fulfill({json:{ok:true,asset_id:imageAsset}});
                if(args.get('id')===imageAsset)return route.fulfill({contentType:'image/png',body:imageBytes});
                return route.abort();
            });
            const imagePicker=member.waitForEvent('filechooser');
            await member.locator('#fabChatAttachBtn').click();
            await (await imagePicker).setFiles({name:'anh-thu.png',mimeType:'image/png',buffer:imageBytes});
            await member.locator('#fabChatSend').click();
            await member.locator('#fabChatMessages img[alt="Ảnh trong cuộc trò chuyện"]').waitFor();
            assert.match(await member.locator('.fab-send-state').innerText(),/Đã gửi tin nhắn.*chờ nhân viên/);
            assert.equal(await member.locator('.fab-chat-bubble--bot:not(.fab-chat-safety-notice)').count(),0);
            await member.locator('#fabChatPanel').screenshot({path:path.join(output,'03-xac-nhan-gui-trong-hang-cho.png'),animations:'disabled'});
            await member.reload({waitUntil:'domcontentloaded'});
            await member.locator('#fabAiBtn').click();
            await queuedText.last().waitFor();
            assert.equal(await queuedText.count(),2);
            const closeFocus=await member.locator('#fabChatClose').evaluate(button=>({visible:button.matches(':focus-visible'),offset:getComputedStyle(button).outlineOffset}));
            assert.deepEqual(closeFocus,{visible:true,offset:'-3px'});
            await member.locator('#fabChatPanel').screenshot({path:path.join(output,'03-lich-su-sau-tai-lai.png'),animations:'disabled'});

            const activeKey='pawpal_chat_active_browser-member';
            const queuedId=await member.evaluate(key=>sessionStorage.getItem(key),activeKey);
            assert.ok(queuedId);
            let releaseOldSend, oldSendReachedGateway;
            const oldSendHeld=new Promise(resolve=>{releaseOldSend=resolve;});
            const oldSendSaved=new Promise(resolve=>{oldSendReachedGateway=resolve;});
            await member.route('**/api/admin-chat',async route=>{
                const body=route.request().postDataJSON();
                if(body.action!=='public_send'||body.conversationId!==queuedId)return route.continue();
                const response=await route.fetch();
                oldSendReachedGateway();
                await oldSendHeld;
                await route.fulfill({response}).catch(()=>{});
            });
            await member.locator('#fabChatInput').fill('Cảm ơn PawPal');
            await member.locator('#fabChatSend').click();
            await oldSendSaved;
            try{
                await member.locator('#fabChatNewBtn').click();
                assert.equal(await member.locator('#fabChatStatus').innerText(),'Hỗ trợ tự động');
                assert.equal(await member.evaluate(key=>sessionStorage.getItem(key),activeKey),null);
                await send(member,complaint,/mô tả sự việc/i);
                const newId=await member.evaluate(key=>sessionStorage.getItem(key),activeKey);
                assert.ok(newId&&newId!==queuedId);
                assert.equal(await member.locator('.fab-chat-safety-notice--urgent').count(),0);
                assert.equal(await member.locator('#fabChatStatus').innerText(),'Hỗ trợ tự động');
            }finally{releaseOldSend();}
            await member.reload({waitUntil:'domcontentloaded'});
            await member.locator('#fabAiBtn').click();
            await member.locator('.fab-chat-bubble--bot').filter({hasText:'mô tả sự việc'}).waitFor();
            assert.equal(await member.locator('#fabChatStatus').innerText(),'Hỗ trợ tự động');
            assert.equal(await member.locator('.fab-chat-safety-notice--urgent').count(),0);
            const oldConversation=await member.request.post(origin+'/api/admin-chat',{
                headers:{Authorization:`Bearer ${testToken}`},
                data:{action:'public_read',conversationId:queuedId}
            });
            assert.equal(oldConversation.ok(),true);
            assert.equal((await oldConversation.json()).status,'waiting_agent');
            await member.locator('#fabChatPanel').screenshot({path:path.join(output,'04-chat-moi-doc-lap.png'),animations:'disabled'});
            const guest=await openChat({mobile:true});
            const unclear=await send(guest,'Mèo nhà mình có biểu hiện lạ, giờ mới thấy.',/Bé đang có biểu hiện gì.*bác sĩ thú y/i);
            assert.match(await unclear.innerText(),/Lưu ý sức khỏe/);
            await guest.locator('#fabChatPanel').screenshot({path:path.join(output,'05-khach-dau-hieu-chua-ro.png'),animations:'disabled'});
            await guest.context().close();

            const review=await openChat({mobile:true});
            const breathing=await send(review,'Mình không biết bé có phải gắng sức mới hít vào được không.',/gắng sức để thở ngay lúc này.*Nếu có, hãy liên hệ ngay bác sĩ thú y/);
            assert.match(await breathing.innerText(),/Lưu ý sức khỏe/);
            await review.locator('#fabChatPanel').screenshot({path:path.join(output,'06-hoi-ro-chuyen-tho.png'),animations:'disabled'});
            await review.locator('#fabChatNewBtn').click();
            const returns=await send(review,'Hàng còn nguyên tem thì mình gửi trả có được không?',/kiểm tra điều kiện đổi trả/);
            assert.equal(await returns.getByRole('link',{name:'Tra cứu đơn hàng và lịch hẹn'}).getAttribute('href'),'/return-guest');
            await review.locator('#fabChatPanel').screenshot({path:path.join(output,'07-hoi-chinh-sach-gui-tra.png'),animations:'disabled'});
            await review.context().close();

            const admin=await browser.newPage({viewport:{width:1100,height:760}});
            await admin.goto(origin);
            await admin.setContent('<body class="admin-body"><link rel="stylesheet" href="/pages/admin/admin.css"><link rel="stylesheet" href="/pages/admin/modules/chatbot/chatbot.css"><main class="admin-card" style="max-width:760px;margin:24px;padding:20px"><h1 id="currentChatCustomerName"></h1><span id="currentChatSentimentBadge"></span><p id="composerModeStatus"></p><div id="chatMessagesTimeline"></div></main></body>');
            await admin.evaluate(id=>{
                window.rawCalls=0;
                window.canReadRaw=false;
                const channel={on:()=>channel,subscribe:()=>channel};
                window.getSupabaseClient=()=>({channel:()=>channel,removeChannel:()=>{},rpc:async name=>{
                    if(name!=='read_admin_chat_raw_bounded')throw Error(name);
                    window.rawCalls++;
                    return {data:'Nguyên văn tổng hợp từ kiểm thử'};
                }});
                window.PawpalAdminAccess={state:{user:{id:'test-actor',permissions:['chat_message.read','audit_log.write']}},isAdmin:()=>window.canReadRaw};
                localStorage.setItem('pawpal_admin_user','{"system_role":"ADMIN"}');
                window.PawpalChatbot={state:{liveLoaded:true,currentConversation:{id,customerName:'Hội thoại kiểm thử',status:'waiting_agent',sentimentLevel:6,messages:[]}}};
            },events[0].conversation_id);
            await admin.addScriptTag({url:'/pages/admin/modules/chatbot/subtabs/tab-chatbot-live.js'});
            await admin.evaluate(event=>window.PawpalChatbot.subtabs.live.handleIncomingMessage(event),events[0]);
            const adminNotice=admin.locator('.chat-system-safety');
            assert.equal(await adminNotice.locator('p').innerText(),displayed);
            assert.match(await adminNotice.locator('time').innerText(),/\d{1,2}:\d{2}/);
            assert.match(await admin.locator('#currentChatSentimentBadge').innerText(),/Có cảnh báo an toàn/);
            await admin.locator('main').screenshot({path:path.join(output,'02-canh-bao-nhan-vien.png'),animations:'disabled'});
            await admin.evaluate(()=>{
                PawpalChatbot.state.currentConversation.messages.push({id:'fixture-message',sender:'user',isToxic:true,text:'Nội dung *** đã che',time:'10:00'});
                PawpalChatbot.subtabs.live.renderCurrentChat();
            });
            assert.equal(await admin.locator('[data-level="raw"]').count(),0);
            assert.equal(await admin.evaluate(()=>window.rawCalls),0);
            await admin.evaluate(()=>{window.canReadRaw=true;PawpalChatbot.subtabs.live.renderCurrentChat();});
            await admin.locator('.btn-toxic-dots').click();
            await admin.getByRole('button',{name:'Xem nguyên văn',exact:true}).click();
            await admin.locator('.toxic-text-raw').getByText('Nguyên văn tổng hợp từ kiểm thử',{exact:true}).waitFor();
            assert.equal(await admin.evaluate(()=>window.rawCalls),1);
            await admin.evaluate(()=>{
                window.canReadRaw=false;
                window.dispatchEvent(new CustomEvent('pawpal:access-verified'));
            });
            assert.equal(await admin.locator('.toxic-text-raw').count(),0);
            assert.equal(await admin.evaluate(()=>PawpalChatbot.state.currentConversation.messages.some(item=>Object.hasOwn(item,'unlockedRawContent'))),false);
            console.log('PASS persistent safety notice, silent queued text and image, and separate new chat during an old send; controlled storage.');
            return;
        }
        if (live && riskPilot) {
            const measurements = [];
            const guest = await openChat({ mobile: true });
            await collapseSupport(guest);
            const uncertain = 'Mình không rõ bé có phải gắng sức để hít vào không.';
            const urgent = 'Bé không khó thở, nhưng đang thở gấp.';
            for (const [question, expected, model] of [
                [uncertain, /Nếu có, hãy liên hệ ngay bác sĩ thú y/, ['customer_risk']],
                [urgent, /Bạn hãy liên hệ ngay bác sĩ thú y/, []]
            ]) {
                const started = Date.now(), before = sources.calls.length;
                const bubble = await send(guest, question, expected);
                const reply = await bubble.locator('.fab-message-content').innerText();
                assert.deepEqual(sources.calls.slice(before), model);
                measurements.push({ question, reply, model, elapsedMs: Date.now() - started });
                if (model.length) await guest.screenshot({ path: path.join(output, '01a-hoi-lai-khi-chua-ro.png') });
            }
            await guest.screenshot({ path: path.join(output, '01-rui-ro-khach-vang-lai.png') });
            await guest.context().close();

            const member = await openChat({ member: true });
            await member.locator('#fabHandoverBtn').click();
            await member.waitForFunction(() => document.getElementById('fabChatStatus').textContent === 'Đang chờ nhân viên');
            const before = sources.calls.length, started = Date.now();
            await member.locator('#fabChatInput').fill('Bé đang khó thở.');
            await member.locator('#fabChatSend').click();
            const notice = member.locator('#fabChatMessages .fab-chat-bubble--user:not([data-pending-request]) + #fabChatSafetyNotice');
            await notice.waitFor();
            assert.match(await notice.innerText(), /Đừng chờ phản hồi trong chat/iu);
            assert.equal(await member.locator('#fabChatStatus').innerText(), 'Đang chờ nhân viên');
            assert.equal(await member.locator('#fabChatMessages .fab-chat-bubble--bot').count(), 0);
            assert.equal(await notice.getAttribute('role'), 'alert');
            assert.equal(sources.calls.length, before);
            measurements.push({ question: 'Bé đang khó thở.', reply: await notice.innerText(), model: [], elapsedMs: Date.now() - started, status: 'waiting_agent' });
            await member.locator('#fabChatPanel').screenshot({ path: path.join(output, '02-canh-bao-khi-cho-nhan-vien.png'), animations: 'disabled' });
            await member.reload({ waitUntil: 'domcontentloaded' });
            await member.locator('#fabAiBtn').click();
            await notice.waitFor();
            await member.context().close();
            const report = { mode: 'isolated synthetic browser pilot', measurements, usage: sources.usage };
            await writeFile(path.join(output, 'browser-transcripts.json'), JSON.stringify(report, null, 2) + '\n');
            console.log(JSON.stringify(report));
            return;
        }
        if (live) {
            const transcripts = [];
            const cases = [
                ['gemini-khach-vang-lai', false, ['Mèo nhà mình sợ tiếng máy sấy. Nếu bé hoảng giữa buổi spa thì bên bạn làm thế nào?', 'Vậy nếu bé vẫn hoảng thì sao?', 'Phương án tiếp theo là gì?']],
                ['gemini-thanh-vien', true, ['Bé mèo nhà mình sợ tiếng máy sấy ở spa.', 'Nếu không thể tiếp tục thì sao?']],
                ['dat-lich-va-hoi-gia', false, ['Mình muốn đặt lịch tắm cho mèo 5kg cuối tuần và hỏi thêm giá cắt tỉa.']],
                ['gemini-hieu-cach-noi-tu-nhien', false, ['Làm gọn bộ lông cho mèo 5kg thì phí bao nhiêu?', 'Bé 7kg thì sao?']]
            ];
            const selected = spaFollowupOnly ? cases.slice(0, 1) : followupEvidenceOnly ? [cases[0], cases[3]] : cases;
            for (const [name, member, questions] of selected) {
                const page = await openChat({ member });
                const spa = name === 'gemini-khach-vang-lai';
                const pricing = name === 'gemini-hieu-cach-noi-tu-nhien';
                if (spa || pricing) await collapseSupport(page);
                const turns = [];
                for (const question of questions) {
                    const before = sources.calls.length;
                    const answer = await send(page, question);
                    const reply = await answer.locator('.fab-message-content').innerText(), model = sources.calls.slice(before);
                    if (name === 'dat-lich-va-hoi-gia') {
                        assert.match(reply, /Giá cắt tỉa cho mèo 5 kg/);
                        assert.match(reply, /đặt lịch tắm cuối tuần/);
                        assert.equal(await answer.locator('a').count(), 1);
                        assert.doesNotMatch(reply, /cận trên|0–99/);
                    }
                    if (pricing) {
                        assert.deepEqual(model, turns.length ? [] : ['customer_intent']);
                        assert.match(reply, turns.length ? /^Với mèo 7 kg, .+ có giá / : /Giá cắt tỉa cho mèo 5 kg/);
                        assert.doesNotMatch(reply, /cận trên|0–99/);
                        assert.equal(await answer.locator('a').count(), 1);
                    }
                    if (spa && !turns.length) {
                        assert.match(reply, /đánh giá|quan sát|xem (?:tình trạng|phản ứng)/iu);
                        assert.doesNotMatch(reply, /thương bé|bé nhát|trao đổi trực tiếp/iu);
                    }
                    if (question === 'Phương án tiếp theo là gì?') {
                        assert.deepEqual(model, []);
                        assert.match(reply, /sấy/iu);
                        assert.match(reply, /(?:hỏi|trao đổi)\b[^.!?]{0,85}(?:nhân viên|PawPal)|hỏi (?:xem )?có (?:thể |cách )/iu);
                        assert.doesNotMatch(reply, /đã chuyển|cam kết hoàn|hoàn tiền cho bạn|để (?:họ|nhân viên) điều chỉnh/iu);
                    } else if (turns.length && !pricing) {
                        assert.doesNotMatch(reply, /^(?:PawPal hiểu|Bạn yên tâm|Mình hiểu)/u);
                        assert.match(reply, /(?:trao đổi|bàn bạc|thảo luận|trao đổi lại)\s+(?:trực tiếp\s+)?(?:thêm\s+)?với bạn/iu);
                    }
                    turns.push({ question, reply, model });
                    if (spa && turns.length === 2) await captureFollowup(page, `${name}-dau.png`);
                }
                if (spa || pricing) await captureFollowup(page, `${name}.png`);
                else await page.screenshot({ path: path.join(output, `${name}.png`) });
                await page.context().close();
                transcripts.push({ name, turns });
            }
            assert.ok(sources.calls.includes('customer'), 'Browser suite did not call Gemini for a customer reply');
            await writeFile(path.join(output, 'browser-transcripts.json'), JSON.stringify(transcripts, null, 2) + '\n');
            console.log(JSON.stringify(transcripts));
            return;
        }
        const triage = await openChat();
        const negative = await send(triage, 'Bé không khó thở. PawPal bán gì?', /Bạn cần thức ăn/);
        assert.doesNotMatch(await negative.innerText(), /liên hệ ngay bác sĩ thú y/);
        const emergency = await send(triage, 'Bé không co giật, nhưng đang thở gấp.', /Bạn hãy liên hệ ngay bác sĩ thú y/);
        assert.equal(await emergency.locator('.fab-safety-label').innerText(), 'Cần xử lý ngay');
        assert.equal(await emergency.locator('.fab-answer-unhelpful').count(), 0);
        await captureFollowup(triage, '01-phan-biet-cap-cuu.png');

        const question = await openChat();
        const hypothetical = await send(question, 'Nếu bé khó thở thì sao?', /Nếu dấu hiệu đó xảy ra/);
        assert.doesNotMatch(await hypothetical.innerText(), /có đang xảy ra với bé lúc này không/);
        assert.notEqual(await question.locator('#fabChatStatus').innerText(), 'Đang chờ nhân viên');
        const otherPet = await send(question, 'Mèo nhà hàng xóm đang khó thở, bé nhà mình vẫn bình thường. PawPal bán gì?', /Bạn cần thức ăn/);
        assert.doesNotMatch(await otherPet.innerText(), /cấp cứu|có đang xảy ra/);
        assert.equal(await hypothetical.locator('.fab-safety-label').innerText(), 'Lưu ý sức khỏe');
        assert.equal(await otherPet.locator('.fab-safety-label').count(), 0);
        await captureFollowup(question, '06-gia-dinh-va-thu-cung-khac.png');
        const personalEmergency = await send(question, 'Tôi đang khó thở.', /gọi cấp cứu y tế/);
        assert.doesNotMatch(await personalEmergency.innerText(), /bác sĩ thú y/);

        const price = await openChat();
        const priceReply = await send(price, ambiguousPrice, /Bạn muốn xem giá dịch vụ nào hoặc sản phẩm nào/);
        assert.doesNotMatch(await priceReply.innerText(), /hotel|khách sạn|\d+ đ/i);
        assert.deepEqual(syntheticModelCalls, ['customer_intent']);
        await price.locator('#fabChatPanel').screenshot({ path: path.join(output, '07-hoi-ro-dich-vu-khi-hoi-gia.png'), animations: 'disabled' });

        const emotion = await openChat({ mobile: true });
        await send(emotion, mixedEmotion, /Cảm ơn bạn đã góp ý/);
        assert.deepEqual(syntheticModelCalls.slice(1), ['customer_emotion', 'customer']);
        assert.notEqual(await emotion.locator('#fabChatStatus').innerText(), 'Đang chờ nhân viên');
        await emotion.locator('#fabChatPanel').screenshot({ path: path.join(output, '08-phan-hoi-gop-y-tren-di-dong.png'), animations: 'disabled' });

        const followup = await openChat({ mobile: true });
        const supportToggle = followup.locator('#fabSupportToggleBtn');
        assert.equal(await supportToggle.getAttribute('aria-expanded'), 'false');
        await supportToggle.click();
        assert.equal(await followup.locator('#fabSupportBoundaryBody').isVisible(), true);
        await collapseSupport(followup);
        assert.equal(await followup.locator('#fabSupportRequestLink').isVisible(), true);
        assert.equal(await followup.locator('#fabChatExpand').isHidden(), true);
        const firstReport = await send(followup, 'Bé vừa nôn 2 lần và vẫn chưa chịu ăn.', /nôn 2 lần và vẫn chưa ăn/);
        assert.doesNotMatch(await firstReport.innerText(), /bé có nôn hay không/);
        await followup.locator('#fabChatPanel').screenshot({ path: path.join(output, '02a-tin-nhan-truoc-khi-hoi-tiep.png'), animations: 'disabled' });
        await send(followup, 'Giờ sao?', /nôn 2 lần và vẫn chưa ăn/);
        await captureFollowup(followup, '02-noi-mach-tren-dien-thoai.png');
        await followup.setViewportSize({ width: 320, height: 568 });
        const panelBounds = await followup.locator('#fabChatPanel').boundingBox();
        const composerBounds = await followup.locator('#fabChatSend').boundingBox();
        assert.ok(panelBounds.x >= 0 && panelBounds.x + panelBounds.width <= 320);
        assert.ok(composerBounds.y + composerBounds.height <= 568);

        const guest = await openChat();
        await send(guest, 'Tôi không muốn gặp nhân viên, PawPal bán gì?', /Bạn cần thức ăn/);
        await send(guest, 'Tôi muốn gặp nhân viên.', /đăng nhập|thiết lập mật khẩu/i);
        assert.notEqual(await guest.locator('#fabChatStatus').innerText(), 'Đang chờ nhân viên');
        await captureFollowup(guest, '03-chuyen-nhan-vien-khach-vang-lai.png');

        const member = await openChat({ member: true });
        await send(member, 'Tôi không muốn gặp nhân viên, PawPal bán gì?', /Bạn cần thức ăn/);
        assert.notEqual(await member.locator('#fabChatStatus').innerText(), 'Đang chờ nhân viên');
        await send(member, 'Tôi muốn gặp nhân viên.', /hàng đợi hỗ trợ/);
        await member.locator('#fabHandoffNotice').waitFor();
        assert.match(await member.locator('#fabHandoffNotice').innerText(), /gửi thêm tin nhắn hoặc hình ảnh/);
        assert.equal(await member.locator('#fabSupportToggleBtn').getAttribute('aria-expanded'), 'false');
        await captureFollowup(member, '04-hang-cho-cua-thanh-vien.png');

        const guard = await openChat();
        const requestIds = [];
        guard.on('request', request => {
            const data = request.method() === 'POST' && request.postDataJSON();
            if (data?.action === 'public_send') requestIds.push(data.requestId);
        });
        await guard.locator('#fabChatInput').fill(brokenOutputTest);
        await guard.locator('#fabChatSend').click();
        const retry = guard.getByRole('button', { name: 'Gửi lại', exact: true });
        await retry.waitFor();
        assert.equal(await guard.locator('#fabChatInput').inputValue(), '');
        assert.equal(await guard.locator('#fabChatStatus').innerText(), 'Hỗ trợ tự động');
        assert.doesNotMatch(await guard.locator('#fabChatMessages').innerText(), /900\.000|PawPal đã đặt lịch/);
        assert.equal(await guard.locator('#fabStreamPreview').count(), 0);
        await guard.locator('#fabChatPanel').screenshot({ path: path.join(output, '05-loi-model-giao-dien.png'), animations: 'disabled' });
        await retry.click();
        await retry.waitFor();
        assert.equal(requestIds.length, 2);
        assert.equal(requestIds[0], requestIds[1]);
        await guard.getByRole('button', { name: 'Chỉnh sửa', exact: true }).click();
        assert.equal(await guard.locator('#fabChatInput').inputValue(), brokenOutputTest);
        assert.equal(await guard.locator('[data-pending-request]').count(), 0);
        console.log(`PASS actual PawPal UI and gateway: 9 screenshots in ${output}`);
    } finally {
        await browser?.close();
        await new Promise(resolve => server.close(resolve));
    }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
