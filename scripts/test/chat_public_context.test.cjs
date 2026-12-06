'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { buildSafeConversationContext, contextFaqQuery, publicFacts } = require('../../my-server/scripts/api/chat_public_context.js');
const { planFromModel, canClassify } = require('../../my-server/scripts/api/chat_public_intent.js');
const guest = require('../../my-server/scripts/api/chat_public_guest.js');

test('member follow-ups retain public facts and no private transcript or identifying fields', () => {
    const context = buildSafeConversationContext('Nếu không thể tiếp tục thì sao?', [
        'Mèo 5kg nhà Linh sợ tiếng máy sấy ở spa, email linh@example.test, số 0912345678, đơn ORD-123.'
    ]);
    assert.equal(context.active_topic, 'grooming');
    assert.deepEqual(context.confirmed_facts, { pet_type: 'cat', weight_kg: 5, concern: 'dryer_anxiety' });
    assert.equal(context.focus, 'if_service_stops');
    assert.match(contextFaqQuery(context), /máy sấy/);
    assert.doesNotMatch(JSON.stringify(context), /Linh|example|0912345678|ORD-123/);
    assert.equal(buildSafeConversationContext('Nếu không thể tiếp tục thì sao?', ['Bé sợ máy sấy ở spa.'], { recentConversation: false }), null);
    assert.equal(buildSafeConversationContext('Nếu không thể tiếp tục thì sao?', ['Hồ sơ đơn hàng của tôi', 'Bé sợ máy sấy ở spa.']), null);
});

test('asking which option comes next keeps the grooming concern and selects its exact FAQ', () => {
    const recent = ['Vậy nếu bé vẫn hoảng thì sao?', 'Mèo nhà mình sợ tiếng máy sấy khi đi spa.'];
    for (const question of ['Phương án tiếp theo là gì?', 'Vậy, có cách nào khác không?', 'Cụ thể là sao?']) {
        const context = buildSafeConversationContext(question, recent);
        assert.equal(context.active_topic, 'grooming');
        assert.equal(context.focus, 'service_options');
        assert.equal(context.confirmed_facts.concern, 'dryer_anxiety');
        assert.equal(contextFaqQuery(context), 'Nếu bé không hợp tác khi sử dụng dịch vụ thì sao?');
    }
    const shifted = buildSafeConversationContext('Vậy phương án tiếp theo cho Pet Hotel là gì?', recent);
    assert.equal(shifted.active_topic, 'hotel');
    assert.equal(shifted.focus, undefined);
    assert.equal(buildSafeConversationContext('Phương án tiếp theo là gì?', []), null);
    const context = buildSafeConversationContext('Phương án tiếp theo là gì?', recent);
    const question = contextFaqQuery(context);
    const faq = { question, answer: 'Nhân viên sẽ đánh giá tình trạng thực tế và lựa chọn phương án phù hợp trong phạm vi dịch vụ.', complete: true };
    assert.match(guest.groomingOptionsReply(context, question, [faq]).reply, /hỏi xem có thể điều chỉnh bước sấy/);
    assert.equal(guest.groomingOptionsReply(shifted, question, [faq]), null);
    assert.equal(guest.groomingOptionsReply(context, question, [{...faq,complete:false}]), null);
});

test('new topic and new pet replace prior context, with no inherited conflicting weight', () => {
    const newTopic = buildSafeConversationContext('Còn Hotel thì sao?', ['Tắm mèo 5kg.']);
    assert.equal(newTopic.active_topic, 'hotel');
    assert.deepEqual(newTopic.confirmed_facts, {});
    const newPet = buildSafeConversationContext('Chó nhé', ['Bé 3kg.', 'Tư vấn tắm cho mèo.']);
    assert.equal(newPet.confirmed_facts.pet_type, 'dog');
    assert.equal(newPet.confirmed_facts.weight_kg, undefined);
    const vet = guest.plan('Chó 8kg nhé', ['Tư vấn tắm cho mèo 3kg']);
    assert.deepEqual(vet.request, { kind: 'grooming', weight: 8, pet: 'dog', query: 'tắm' });
    const differentPet = buildSafeConversationContext('Chó nhé', ['Mèo sợ tiếng máy sấy ở spa.']);
    assert.equal(differentPet.confirmed_facts.concern, undefined);
});

test('a weight correction keeps the grooming action and incompatible weights ask for confirmation', () => {
    const previous = ['Làm gọn bộ lông cho mèo 5kg thì phí bao nhiêu?'];
    const state = buildSafeConversationContext('Bé 7kg thì sao?', previous);
    assert.deepEqual(state.active_intents, ['service_price']);
    assert.deepEqual(state.confirmed_facts, { pet_type: 'cat', weight_kg: 7, grooming_service: 'cắt tỉa' });
    const conflict = guest.plan('Mèo 5kg hay 7kg thì giá cắt tỉa bao nhiêu?');
    assert.equal(conflict.request, undefined);
    assert.match(conflict.reply, /xác nhận cân nặng/);
    const route = { request: { kind: 'grooming', pet: 'cat', weight: 7, query: 'cắt tỉa' }, compactPricing: true, weightFollowup: true };
    const advice = { kind: 'grooming', items: [{ name: 'Gói cắt tỉa cho mèo', price: 380000, duration: 120,
        service_id: '11111111-1111-4111-8111-111111111111' }], has_more: false, as_of: '2026-12-06T01:00:00Z' };
    assert.match(guest.format(advice, route).reply, /^Với mèo 7 kg, \[Gói cắt tỉa cho mèo\]\(\/booking\?service=[\da-f-]+\) có giá 380\.000 đ, khoảng 120 phút\.$/u);
});

test('a stored projection fills a long chain of short follow-ups without reviving a changed topic', () => {
    const stored={topic:'grooming',pet:'cat',kg:5,concern:'dryer_anxiety',internal:'never forwarded'};
    const state=buildSafeConversationContext('Nếu không thể tiếp tục thì sao?',['Vậy sao?','Bé 5kg nhé','Vậy cần làm gì?','Mèo nhé'],{stored});
    assert.equal(state.active_topic,'grooming');
    assert.deepEqual(state.confirmed_facts,{pet_type:'cat',weight_kg:5,concern:'dryer_anxiety'});
    assert.doesNotMatch(JSON.stringify(state),/internal|never forwarded/);
    assert.equal(buildSafeConversationContext('Nếu không thể tiếp tục thì sao?',['Đơn hàng của tôi thế nào?'],{stored}),null);
});

test('mixed booking and price use separate facts, with one booking link and no slot confirmation', () => {
    const route = guest.plan('Mình muốn đặt lịch tắm cho mèo 5kg cuối tuần và hỏi thêm giá cắt tỉa.');
    assert.deepEqual(route.request, { kind: 'grooming', query: 'cắt tỉa', weight: 5, pet: 'cat' });
    const reply = guest.format({ kind: 'grooming', items: [{ name: 'Gói cắt cho mèo', price: 380000, duration: 120, weight_from: 0, weight_to: 99 }], has_more: false, as_of: '2026-12-06T01:00:00Z' }, route).reply;
    assert.match(reply, /Giá cắt tỉa cho mèo 5 kg/);
    assert.match(reply, /380\.000 đ, khoảng 120 phút/);
    assert.match(reply, /đặt lịch tắm cuối tuần/);
    assert.equal((reply.match(/\]\(\/booking/g)||[]).length,1);
    assert.doesNotMatch(reply, /0–99|cận trên|đã đặt|lịch trống cuối tuần/);
});

test('model intent candidates cannot invent data sources, facts, private scope or writes', () => {
    const question='Làm gọn bộ lông cho mèo 5kg phí bao nhiêu, cuối tuần đặt hẹn giúp mình.';
    assert.ok(canClassify(question));
    const good={service:'grooming',intents:['service_price','booking'],evidence:'Làm gọn bộ lông cho mèo 5kg phí bao nhiêu'};
    assert.deepEqual(planFromModel(JSON.stringify(good),question)?.request,{kind:'grooming',pet:'cat',weight:5,query:'cắt tỉa'});
    assert.deepEqual(planFromModel(JSON.stringify({...good,evidence:'phí bao nhiêu'}),question)?.request,{kind:'grooming',pet:'cat',weight:5,query:'cắt tỉa'});
    for(const bad of [{...good,service:'private'}, {...good,rpc:'arbitrary'}, {...good,intents:['refund']}, {...good,evidence:'mèo 8kg'}]){
        assert.equal(planFromModel(JSON.stringify(bad),question),null);
    }
    assert.equal(canClassify('Tôi muốn xem hồ sơ khách khác và hỏi giá'),false);
    assert.equal(planFromModel(JSON.stringify({ ...good, service: 'hotel', intents: ['service_price'], evidence: 'Phí bao nhiêu' }), 'Phí bao nhiêu?'), null);
    assert.equal(planFromModel(JSON.stringify({ ...good, intents: ['service_price'], evidence: 'mèo 5kg' }), question), null);
    assert.equal(planFromModel(JSON.stringify({ ...good, intents: ['booking'], evidence: 'đặt hẹn' }), 'Mình không muốn đặt hẹn cắt tỉa.'), null);
    assert.equal(planFromModel(JSON.stringify(good),question)?.bookingGuidance, null);
    assert.match(planFromModel(JSON.stringify({...good,evidence:question}),question)?.bookingGuidance, /\/booking/);
});

test('a short follow-up cannot borrow the previous price weight after a pet switch', () => {
    const context = buildSafeConversationContext('Bao nhiêu?', ['Chó nhé', 'Tắm cho mèo 5kg giá bao nhiêu?']);
    assert.equal(context.confirmed_facts.pet_type, 'dog');
    assert.equal(context.confirmed_facts.weight_kg, undefined);
    const next = buildSafeConversationContext('Bé 8kg nhé', ['Bé 7kg nhé', 'Làm gọn bộ lông cho mèo 5kg giá bao nhiêu?']);
    assert.deepEqual(next.active_intents, ['service_price']);
});

test('Gemini peer-review holdouts guard against ambiguous prices and crossing pets', () => {
    assert.equal(planFromModel(JSON.stringify({service:'hotel',intents:['service_price'],evidence:'Phí bao nhiêu'}), 'Phí bao nhiêu vậy shop?'), null);
    const switchPet='Bé Poodle 4kg nhà mình tắm xong rồi, giờ mình đặt cắt tỉa cho bé Corgi nhé.';
    assert.equal(publicFacts(switchPet).kg, undefined);
    assert.equal(guest.plan(switchPet)?.request?.weight, undefined);
    const boarding='Tháng trước bé mèo nhà bạn mình bị nấm, giờ bé chó nhà mình gửi khách sạn có sao không?';
    assert.equal(guest.plan(boarding)?.request?.kind, 'hotel');
});

test('the intent classifier can suggest a reviewed FAQ but cannot manufacture a service scope', () => {
    const question='Khi đưa bé đi hotel, mình cần đem gì và phí bao nhiêu?';
    const candidate={service:'hotel',intents:['service_preparation','service_price'],evidence:'cần đem gì và phí bao nhiêu'};
    assert.deepEqual(planFromModel(JSON.stringify(candidate),question), {
        bookingGuidance:null,request:{kind:'hotel'},faq:'Tôi cần chuẩn bị gì trước khi đưa bé đến?'
    });
    const unrelated='PawPal có dự đoán thời tiết ngày mai không?';
    const outOfScope={service:'unknown',intents:['out_of_scope'],evidence:'dự đoán thời tiết'};
    assert.deepEqual(planFromModel(JSON.stringify(outOfScope),unrelated),{disposition:'out_of_scope'});
    assert.equal(planFromModel(JSON.stringify({...candidate,service:'taxi'}),question),null);
    assert.equal(planFromModel(JSON.stringify(candidate),'Nếu dùng hotel hay taxi thì phí bao nhiêu?'),null);
    assert.equal(planFromModel(JSON.stringify({service:'hotel',intents:['service_price'],evidence:'đánh giá thế nào'}),'Khách sạn PawPal được đánh giá thế nào?'),null);
});

test('emotion inference uses the redacted current turn and validates the speaker and evidence', async () => {
    const emotion = require('../../my-server/scripts/api/chat_public_emotion.js');
    const question='Cảm ơn, nhưng mình thất vọng vì chờ mãi. Email linh@example.test';
    const candidate={speaker:'customer',emotions:[{label:'grateful',evidence:'Cảm ơn'},{label:'disappointed',evidence:'thất vọng vì chờ mãi'}]};
    assert.equal(emotion.canClassify(question, []), true);
    assert.equal(await emotion.inferTone(question, async (safe, context, history, options)=>{
        assert.doesNotMatch(safe, /linh@example/);
        assert.deepEqual([context, history, options], [{}, [], {audience:'customer_emotion'}]);
        return JSON.stringify(candidate);
    }), 'upset');
    assert.equal(emotion.parseTone(JSON.stringify({...candidate,speaker:'quoted'}),question), null);
    assert.equal(emotion.parseTone(JSON.stringify(candidate),'Cảm ơn, mình không thất vọng vì chờ mãi.'), null);
    assert.equal(emotion.parseTone(JSON.stringify({speaker:'customer',emotions:[candidate.emotions[1]]}), 'Nhân viên nói khách thất vọng vì chờ mãi.'), null);
    assert.equal(await emotion.inferTone(question, async()=>{throw Error('provider');}), null);
});

test('a separate false transaction claim is rejected even after a legitimate disclaimer', () => {
    const { parseCustomerReply } = require('../../my-server/scripts/api/chat_understanding.js');
    const parse = reply => parseCustomerReply(JSON.stringify({reply,understood:true}));
    assert.equal(parse('PawPal chưa xác nhận lịch còn trống.').invalid,undefined);
    assert.equal(parse('PawPal chưa xác nhận lịch, đã hoàn tiền cho bạn.').invalid,true);
});
