'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { evaluateToxicAndSentiment: evaluate } = require('../../my-server/scripts/api/chat_moderation.js');
const { requestsStaff } = require('../../my-server/scripts/api/chat_public_catalog.js');

const cloudStyleRules = [{ tier_level: 6, trigger_pattern: 'khó thở, co giật, chảy máu' }];

test('health evidence distinguishes current, negated, past and hypothetical symptoms', () => {
    for (const [text, polarity, temporality] of [
        ['Bé không khó thở', 'negated', 'current'],
        ['Bác sĩ nói bé không có dấu hiệu khó thở', 'negated', 'current'],
        ['Bé từng khó thở hôm qua, giờ ổn', 'present', 'past'],
        ['Hôm qua bé đang khó thở', 'present', 'past'],
        ['Bé khó thở, giờ đã hết rồi', 'present', 'past'],
        ['Nếu bé khó thở thì sao?', 'present', 'hypothetical'],
        ['Bé không khó thở hay co giật', 'negated', 'current'],
        ['Bé khó thở không?', 'uncertain', 'current'],
        ['Bé có khó thở không ạ', 'uncertain', 'current'],
    ]) {
        const result = evaluate(text, [], cloudStyleRules);
        assert.notEqual(result.riskType, 'medical_emergency', text);
        assert.notEqual(result.detectedLevel, 6, text);
        assert.equal(result.shouldHandover, false, text);
        assert.equal(result.healthSignals[0].polarity, polarity, text);
        assert.equal(result.healthSignals[0].temporality, temporality, text);
    }
    for (const text of ['Be dang kho tho lam ad oi', 'Bé không thở được', 'Bé không co giật nhưng đang thở gấp', 'Bé từng khó thở hôm qua, giờ lại khó thở', 'Bé không khó thở, bé kia đang khó thở', 'Bác sĩ nói bé đang khó thở']) {
        const result = evaluate(text, [], cloudStyleRules);
        assert.equal(result.riskType, 'medical_emergency', text);
        assert.equal(result.riskSeverity, 'critical', text);
        assert.ok(result.healthSignals.some(signal => signal.polarity === 'present' && signal.temporality === 'current' && signal.evidence), text);
    }
});

test('a new pet health report does not inherit the previous pet emergency', () => {
    const { findContinuation } = require('../../my-server/scripts/api/chat_public_continuity.js');
    const now = 'Bé chó đang bỏ ăn.';
    assert.equal(findContinuation(now, evaluate(now), ['Bé mèo đang khó thở.']), null);
    const clarification = 'Giờ sao?';
    assert.equal(findContinuation(clarification, evaluate(clarification), ['Bé mèo đang khó thở.'])?.topic, 'urgent_health');
});

test('Gemini final review holdout keeps a routine request after a denied emergency', () => {
    const denied = evaluate('Không phải cấp cứu, chỉ hỏi giá tắm cho bé.');
    assert.equal(denied.riskType,'none');
    assert.equal(denied.shouldHandover,false);
    const ongoing = evaluate('Không phải cấp cứu, nhưng bé đang khó thở.');
    assert.equal(ongoing.riskType,'medical_emergency');
});

test('an explicit billing follow-up can return to a prior issue after pet health', () => {
    const { findContinuation, supportFollowupReply } = require('../../my-server/scripts/api/chat_public_continuity.js');
    const history=['Bé đang khó thở.', 'Tôi bị trừ tiền hai lần cho cùng một đơn.'];
    const question='Về khoản bị trừ hai lần, bao lâu mới có kết quả?';
    const resumed=findContinuation(question,evaluate(question),history);
    assert.equal(resumed?.topic,'billing');
    assert.equal(resumed?.kind,'timing');
    assert.match(supportFollowupReply(question,resumed,true),/chưa thể xác nhận thời điểm/);
    const newIssue='Về khoản bị trừ của giao dịch khác, bao lâu mới có kết quả?';
    assert.equal(findContinuation(newIssue,evaluate(newIssue),history),null);
});

test('one handoff intent respects negation, conditions and independent emergencies', () => {
    for (const text of ['Tôi không muốn gặp nhân viên', 'Không cần chuyển cho CSKH, chỉ hỏi giá', 'Đừng chuyển tôi sang tư vấn viên', 'Nếu không đặt được lịch thì cho tôi gặp nhân viên', 'Nhân viên đã gọi cho tôi']) {
        assert.equal(requestsStaff(text), false, text);
        assert.equal(evaluate(text).shouldHandover, false, text);
    }
    for (const text of ['Tôi muốn gặp nhân viên', 'Kết nối với CSKH giúp tôi', 'Cho tôi gặp quản lý ngay', 'Không hỏi giá nữa, tôi muốn nói chuyện với người thật', 'Tôi không muốn gặp nhân viên, nhưng giờ muốn gặp chuyên viên']) {
        assert.equal(requestsStaff(text), true, text);
        assert.equal(evaluate(text).isAgentRequested, true, text);
    }
    const critical = evaluate('Tôi không muốn gặp nhân viên nhưng bé đang khó thở');
    assert.equal(critical.isAgentRequested, false);
    assert.equal(critical.shouldHandover, true);
    const configured = evaluate('Tôi không muốn gọi quản lý, chỉ hỏi giá', [], [{ tier_level: 4, trigger_pattern: 'gọi quản lý' }]);
    assert.equal(configured.shouldHandover, false);
});

test('emotion, moderation and care priority are independent of the legacy score', () => {
    const pregnant = evaluate('Bé mèo nhà mình đang mang thai tháng cuối có tắm spa được không?');
    assert.equal(pregnant.detectedLevel, 6);
    assert.equal(pregnant.riskSeverity, 'medium');
    assert.equal(pregnant.carePriority, 'elevated');
    assert.equal(pregnant.isUrgent, false);
    const worried = evaluate('Mình lo cho bé quá và thật sự thất vọng');
    assert.ok(worried.emotion.labels.includes('anxious'));
    assert.ok(worried.emotion.labels.includes('disappointed'));
    assert.equal(evaluate('Không tức giận, chỉ muốn kiểm tra').emotion.labels.includes('angry'), false);
    const multiple = evaluate('Bé bị trầy da sau grooming và bị trừ tiền hai lần');
    assert.deepEqual(multiple.riskSignals.map(signal => signal.category), ['billing_dispute', 'service_complaint']);
    assert.equal(multiple.riskSeverity, 'high');
    assert.equal(multiple.carePriority, 'elevated');
});

test('configured sentiment matches complete normalized phrases and ignores clear negation', () => {
    const rules = [{ tier_level: 5, trigger_pattern: 'ngu, quấy rối' }];
    assert.equal(evaluate('Bé muốn ngủ', [], rules).detectedLevel, 2);
    assert.equal(evaluate('Shop quay roi khach', [], rules).detectedLevel, 5);
    assert.equal(evaluate('Tôi không nói shop quấy rối ai', [], rules).shouldHandover, false);
});

test('breathing effort paraphrases require current, uncertain evidence about the current pet',()=>{
    const {needsHealthClarification,parseRiskCandidate}=require('../../my-server/scripts/api/chat_public_risk.js');
    const question='Mình không biết bé có phải gắng sức mới hít vào được không.';
    const candidate=JSON.stringify({family:'breathing',time:'current',subject:'pet',polarity:'uncertain',evidence:'gắng sức mới hít vào'});
    assert.equal(needsHealthClarification(evaluate(question)),true);
    assert.ok(parseRiskCandidate(candidate,question));
    for(const text of [
        'Bé từng gắng sức mới hít vào được.',
        'Hôm kia bé gắng sức mới hít vào được.',
        'Nếu bé gắng sức mới hít vào được thì sao?',
        'Mèo nhà hàng xóm gắng sức mới hít vào được.',
        'Bé không cần gắng sức mới hít vào được.',
        'Bé phải gắng sức mới hít vào được hôm kia.'
    ]){
        assert.equal(needsHealthClarification(evaluate(text)),false,text);
        assert.equal(parseRiskCandidate(candidate,text),null,text);
    }
});

test('an indirect uncertain symptom uses bounded clarification while an independent present alert bypasses AI', async () => {
    const { clarifyHealth, needsHealthClarification, parseRiskCandidate } = require('../../my-server/scripts/api/chat_public_risk.js');
    const question = 'Mình không rõ bé có phải gắng sức để hít vào không. Email linh@example.test';
    const result = evaluate(question);
    assert.equal(needsHealthClarification(result), true);
    const candidate = { family: 'breathing', polarity: 'uncertain', time: 'current', subject: 'pet', evidence: 'gắng sức để hít vào' };
    const calls = [];
    const reply = await clarifyHealth(question, async (...args) => { calls.push(args); return JSON.stringify(candidate); });
    assert.equal(calls.length, 1);
    assert.doesNotMatch(calls[0][0], /linh@example/);
    assert.deepEqual(calls[0].slice(1), [{}, [], { audience: 'customer_risk' }]);
    assert.match(reply, /gắng sức để thở/);
    assert.match(reply, /Nếu có.*liên hệ ngay.*thú y/s);
    assert.equal(parseRiskCandidate(JSON.stringify({...candidate, evidence:'bé co giật'}), question), null);
    assert.equal(parseRiskCandidate(JSON.stringify({...candidate, family:'bleeding'}), question), null);
    assert.equal(parseRiskCandidate(JSON.stringify({...candidate, action:'handoff'}), question), null);
    const offlineReply=await clarifyHealth(question, async () => { throw Error('provider'); });
    assert.match(offlineReply, /gắng sức để thở.*liên hệ ngay.*thú y/);
    for (const text of ['Bé không khó thở, nhưng đang thở gấp', 'Bé thở không ra hơi', 'Không cần chuyển nhân viên, chỉ hỏi giá']) {
        assert.equal(needsHealthClarification(evaluate(text)), false, text);
    }
    const neighbor = evaluate('Mèo nhà hàng xóm thở không ra hơi, bé nhà tôi vẫn bình thường');
    assert.equal(neighbor.riskType, 'none');
    assert.equal(neighbor.cautionSignals[0].subject, 'other_pet');
    for (const text of [
        'Mèo nhà hàng xóm thở không ra hơi, bé nhà tôi vẫn bình thường',
        'Hôm qua bé khó thở, hôm nay bình thường',
        'Nếu bé phải há miệng để thở thì làm sao?',
        'Bài viết ghi “mèo đang khó thở”'
    ]) {
        const evaluation = evaluate(text);
        assert.equal(evaluation.riskType, 'none', text);
        assert.equal(needsHealthClarification(evaluation), false, text);
    }
    for (const change of [{ time: 'past' }, { time: 'hypothetical' }, { subject: 'quoted' }, { subject: 'other_pet' }, { polarity: 'negated' }]) {
        assert.equal(parseRiskCandidate(JSON.stringify({ ...candidate, ...change }), question), null);
    }
    assert.equal(evaluate('Bé thỏ nhà mình bỏ ăn, bụng căng cứng và không đi vệ sinh').riskType, 'medical_emergency');
    assert.equal(evaluate('Bé thở đều, bỏ ăn và bụng căng cứng').riskType, 'special_care');
    assert.equal(evaluate('Tôi đang khó thở').customerEmergency, true);
    assert.equal(evaluate('Tôi đang khó thở').riskType, 'none');
    assert.equal(evaluate('Bé nhà mình đang khó thở').customerEmergency, false);
    assert.equal(evaluate('Bé nhà mình đang khó thở').riskType, 'medical_emergency');
});
