'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { buildSafeConversationContext } = require('../../my-server/scripts/api/chat_public_context.js');
const { evaluateToxicAndSentiment } = require('../../my-server/scripts/api/chat_moderation.js');
const { readState, priorTopic, updateState, openBillingContinuation, offeredServiceReply, needsBillingIssueChoice, beforeNumberedIssues } = require('../../my-server/scripts/api/chat_public_state.js');
const { planFromModel, splitPublicRequests } = require('../../my-server/scripts/api/chat_public_intent.js');
const guest = require('../../my-server/scripts/api/chat_public_guest.js');
const member = require('../../my-server/scripts/api/chat_member.js');
const memberIntent = require('../../my-server/scripts/api/chat_member_intent.js');

test('durable state restores two explicitly referenced pets and keeps origins apart', () => {
    let now = Date.now(), state = readState(null, now);
    function send(question) {
        now += 100;
        state = readState(JSON.parse(JSON.stringify(state)), now);
        const context = buildSafeConversationContext(question, [], { stored: priorTopic(question, state) });
        updateState(state, { question, context, now, evaluation: evaluateToxicAndSentiment(question), requestId: randomUUID() });
        return context;
    }
    send('Giá tắm cho bé thứ nhất là mèo 5kg?');
    send('Giá tắm cho bé thứ hai là chó 9kg?');
    send('Khách sạn thú cưng ở đâu?');
    const first = send('Quay lại giá tắm cho bé thứ nhất nhé.');
    assert.deepEqual(first.confirmed_facts, { pet_type: 'cat', weight_kg: 5, grooming_service: 'tắm' });
    const corrected = send('Bé thứ nhất không phải 5kg, bé 6kg.');
    assert.deepEqual(corrected.confirmed_facts, { pet_type: 'cat', weight_kg: 6, grooming_service: 'tắm' });
    assert.equal(send('Còn bé thứ hai thì giá bao nhiêu?').confirmed_facts.weight_kg, 9);
    assert.equal(readState(state, now + 1800001).active, null);
});

test('issues keep independent evidence references and a customer statement does not verify refunds', () => {
    const now = Date.now(), state = readState(null, now);
    const record = (question, requestId = randomUUID()) => updateState(state, {
        question, now, requestId, evaluation: evaluateToxicAndSentiment(question)
    });
    const billingSource = randomUUID();
    record('Tôi bị trừ tiền hai lần.', billingSource);
    record('Bé bị trầy da sau buổi tắm.');
    assert.equal(state.issues.billing_dispute.source, billingSource);
    assert.equal(state.issues.service_complaint.status, 'open');
    assert.equal(openBillingContinuation('Về khoản bị trừ, bao lâu có kết quả?', 'timing', state).topic, 'billing');
    record('Tôi đã nhận được tiền hoàn nhưng vẫn muốn phản ánh việc giao sai.');
    assert.equal(state.issues.billing_dispute.status, 'customer_reported_resolved');
    assert.equal(state.issues.service_complaint.status, 'open');
    assert.doesNotMatch(JSON.stringify(state), /giao sai|hai lần|trầy da/);
});

test('two explicitly numbered disputes stay separate and ambiguous confirmation closes neither',()=>{
    const now=Date.now(),state=readState(null,now);
    const record=(question,requestId=randomUUID())=>updateState(state,{question,now,evaluation:evaluateToxicAndSentiment(question),requestId});
    const first=randomUUID(), second=randomUUID();
    record('Đơn thứ nhất bị trừ tiền hai lần.',first);
    record('Đơn thứ hai cũng bị trừ tiền hai lần.',second);
    record('Tôi đã nhận được tiền hoàn.');
    assert.equal(state.issues['billing_dispute:1'].status,'open');
    assert.equal(state.issues['billing_dispute:2'].status,'open');
    assert.equal(needsBillingIssueChoice('Về khoản bị trừ, bao lâu có kết quả?','timing',state),true);
    assert.equal(needsBillingIssueChoice('Khoản bị trừ của đơn thứ hai bao lâu có kết quả?','timing',state),false);
    record('Tôi đã nhận được tiền hoàn cho đơn thứ hai.');
    assert.equal(state.issues['billing_dispute:1'].source,first);
    assert.equal(state.issues['billing_dispute:1'].status,'open');
    assert.equal(state.issues['billing_dispute:2'].source,second);
    assert.equal(state.issues['billing_dispute:2'].status,'customer_reported_resolved');
    assert.deepEqual(readState(state,now),state);
});

test('ordinal follow-up resolves only the last sourced options and forgets them on topic change',()=>{
    const now=Date.now(),state=readState(null,now),services=[randomUUID(),randomUUID()];
    const record=(question,offeredServices)=>updateState(state,{question,now,evaluation:evaluateToxicAndSentiment(question),
        requestId:randomUUID(),offeredServices});
    record('Có những gói nào?',services);
    assert.match(offeredServiceReply('Cái thứ hai thì sao?',readState(state,now)).reply,new RegExp(services[1]));
    assert.equal(offeredServiceReply('Gói thứ ba?',state).understood,false);
    assert.equal(offeredServiceReply('Cái thứ hai thì sao?',readState(state,now+1800001)).understood,false);
    assert.deepEqual(beforeNumberedIssues(state),{version:2,active:null,topics:{},issues:{}});
    record('PawPal mở cửa mấy giờ?');
    assert.equal(offeredServiceReply('Cái thứ hai thì sao?',state).understood,false);
});

test('separate public questions route to bounded sources while ungrounded suggestions are discarded', () => {
    const value = (intents, evidence) => JSON.stringify({ service: 'unknown', intents, evidence });
    const question = 'Cửa hàng mở cửa mấy giờ và phí giao hàng tính thế nào?';
    const candidate = planFromModel(value(['opening_hours', 'delivery_policy'], question), question);
    assert.equal(candidate.routes[0].request.kind, 'store');
    assert.equal(candidate.routes[1].topic, 'delivery');
    const perIntent=(openingEvidence,deliveryEvidence)=>planFromModel(JSON.stringify({service:'unknown',intents:[
        {name:'opening_hours',evidence:openingEvidence},{name:'delivery_policy',evidence:deliveryEvidence}
    ]}),question);
    assert.equal(perIntent('mở cửa mấy giờ','phí giao hàng').routes.length,2);
    assert.equal(perIntent('mở cửa mấy giờ','mở cửa mấy giờ').routes.length,1);
    assert.equal(planFromModel(value(['delivery_policy'], 'mở cửa'), question), null);
    assert.equal(planFromModel(value(['voucher_help'], 'mã giảm giá'), 'Tôi không hỏi mã giảm giá.'), null);
    assert.equal(planFromModel(value(['voucher_help'], 'dùng mã giảm giá'), 'Điều kiện dùng mã giảm giá là gì?').routes[0].topic,'offers');
    assert.equal(planFromModel(value(['booking_cancel_guidance'], 'hủy lịch'), 'Hãy hủy lịch của tôi và xem đơn hàng.'), null);
    for (const combined of [question, 'Tiệm đóng cửa lúc nào, rồi phí giao hàng tính thế nào vậy?']) {
        const routes = splitPublicRequests(combined, guest.plan);
        assert.equal(routes?.[0]?.request.kind, 'store', combined);
        assert.equal(routes?.[1]?.topic, 'delivery', combined);
    }
});

test('returns policy evidence distinguishes applying terms from declining the topic', () => {
    const plan = (question, evidence = question) =>
        planFromModel(JSON.stringify({ service: 'unknown', intents: ['returns_policy'], evidence }), question);
    for (const question of [
        'Điều kiện áp dụng cho đổi trả đồ chơi là gì vậy shop?',
        'Dieu kien ap dung cho doi tra do choi la gi vay shop?',
        'Điều kiện không áp dụng cho đổi trả là gì?'
    ]) {
        assert.equal(plan(question)?.routes[0].topic, 'returns', question);
    }
    for (const question of [
        'Đừng cho mình hỏi đổi trả.',
        'Dung cho minh hoi doi tra.',
        'Tôi không muốn hỏi đổi trả, chỉ muốn biết giờ mở cửa.'
    ]) {
        assert.equal(plan(question, 'đổi trả'), null, question);
    }
    assert.equal(plan('Không hỏi đổi trả đồ chơi. Mình hỏi đổi trả vòng cổ.', 'đổi trả đồ chơi'), null);
    assert.equal(plan('Không hỏi đổi trả đồ chơi. Mình hỏi đổi trả vòng cổ.', 'đổi trả vòng cổ')?.routes[0].topic, 'returns');
});

test('returns evidence recognizes gửi trả without matching a reply or payment',()=>{
    const plan=(question,evidence)=>planFromModel(JSON.stringify({
        service:'unknown',intents:[{name:'returns_policy',evidence}]
    }),question);
    assert.equal(plan('Hàng còn nguyên tem thì mình gửi trả có được không?','gửi trả có được không')?.routes[0].topic,'returns');
    assert.equal(plan('PawPal gửi trả lời qua đâu?','gửi trả lời qua đâu'),null);
    assert.equal(plan('PawPal gửi trả tiền qua đâu?','gửi trả tiền qua đâu'),null);
    assert.equal(plan('Mình không muốn gửi trả hàng nữa.','gửi trả hàng'),null);
});

test('only two independent read-only member requests are combined', () => {
    const routes=member.splitReads('Xem đơn hàng của tôi và lịch hẹn ngày mai');
    assert.deepEqual(routes.map(route=>route.request.kind),['orders','appointments']);
    assert.equal(routes[1].request.mode,'tomorrow');
    assert.equal(member.splitReads('Xem đơn hàng của người khác và lịch hẹn ngày mai'),null);
    assert.equal(member.splitReads('Hủy đơn hàng của tôi và lịch hẹn ngày mai'),null);
});

test('the account classifier can only request a verified read route from the current question', () => {
    const question='Món mình mua đã đi tới đâu rồi?';
    const response=(name,evidence)=>JSON.stringify({name,evidence});
    assert.deepEqual(memberIntent.planFromModel(response('orders','Món mình mua'),question),{request:{kind:'orders',page:0}});
    assert.equal(memberIntent.planFromModel(response('wallet','Món mình mua'),question),null);
    assert.equal(memberIntent.planFromModel(response('orders','Món mình mua'),'Món bạn mua đã đi tới đâu?'),null);
    assert.equal(memberIntent.planFromModel(response('orders','Món mình mua'),'Hủy món mình mua đi'),null);
    assert.equal(memberIntent.planFromModel(JSON.stringify({name:'orders',evidence:'Món mình mua',id:randomUUID()}),question),null);
});
