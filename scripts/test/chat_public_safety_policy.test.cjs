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
