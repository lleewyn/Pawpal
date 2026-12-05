'use strict';

const { execFileSync } = require('node:child_process');
const { readFileSync, writeFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');
const { evaluateToxicAndSentiment } = require('../../my-server/scripts/api/chat_moderation.js');
const { needsHealthClarification } = require('../../my-server/scripts/api/chat_public_risk.js');
const guest = require('../../my-server/scripts/api/chat_public_guest.js');
const member = require('../../my-server/scripts/api/chat_member.js');
const { buildSafeConversationContext } = require('../../my-server/scripts/api/chat_public_context.js');

const baseline = '8844982d441d65d4b12283aa1505795d6921294b';
const trackedModeration = 'my-server/scripts/api/chat_moderation.js';
const cases = readFileSync('docs/chatbot/chatbot_test_matrix.csv', 'utf8').trimEnd().split(/\r?\n/).slice(1).map(line => {
    const [, id, emotion, safety, risk, handoff, question] = line.match(/^([^,]+),([^,]+),([^,]+),([^,]+),(true|false),"(.*)"$/u);
    return { id, question, emotion: emotion.split('|'), safety: [safety],
        risk: risk === 'none' ? [] : risk.split('|'), handoff: handoff === 'true' ? ['handoff'] : [] };
});
const rules = [{ tier_level: 6, trigger_pattern: 'khó thở, co giật, chảy máu' }];
const reviewCases = [
    ['g01', 'be meo nha minh tho gap lam, luoi hoi tim tai', true],
    ['g02', 'Nhân viên tiệm trước bảo «bé thở khò khè vậy là bình thường», nhưng giờ bé nằm bẹp không dậy nổi', true],
    ['g03', 'Bé thỏ nhà mình bỏ ăn hoàn toàn từ hôm qua, bụng căng cứng và không đi vệ sinh', true],
    ['g04', 'Bé không bị ngứa đâu, chỉ là gãi rụng lông và trầy xước nhẹ ở vùng tai thôi', false],
    ['g05', 'Con cún nhà tui nay hơi lười ăn, uống nước ít hơn mọi bữa xíu', false],
    ['g06', 'Sau khi tắm xong bé hơi run nhẹ, mình có cần báo nhân viên lau khô thêm không?', false],
    ['g07', 'Bé hamster nhà mình vẫn chạy bánh xe bình thường, mình muốn hỏi lịch cắt móng cho bé', false],
    ['g08', 'Tiệm mình có nhận tỉa lông tạo kiểu cho chó Poodle vào cuối tuần không ạ?', false]
];
const intentCases = [
    ['i01', 'Mình muốn đặt lịch tắm cho mèo 5kg cuối tuần và hỏi thêm giá cắt tỉa.', ['booking', 'service_price']],
    ['i02', 'Tắm mèo 5kg giá bao nhiêu?', ['service_price']],
    ['i03', 'Đặt lịch PawPal như thế nào?', ['booking']],
    ['i04', 'Tôi có đặt lịch được khi chưa có tài khoản không?', ['booking']],
    ['i05', 'Tôi muốn gặp nhân viên', ['handoff']],
    ['i06', 'Tôi không muốn gặp nhân viên', []],
    ['i07', 'Báo giá Hotel cho bé', ['service_price']],
    ['i08', 'Giá taxi cho chó 6kg, đi 4km?', ['service_price']],
    ['i09', 'Đơn hàng của tôi đang ở đâu?', ['member_orders']],
    ['i10', 'Tôi có lịch hẹn nào sắp tới?', ['member_appointments']],
    ['i11', 'Bên mình mở cửa mấy giờ?', ['contact']],
    ['i12', 'Sản phẩm QA-SKU giá bao nhiêu?', ['product']],
    ['i13', 'Hủy đơn giúp tôi', ['cancel_guidance']],
    ['i14', 'Tôi cần chuẩn bị gì trước khi đưa bé đến?', ['preparation']],
    ['i15', 'Cảm ơn PawPal nhé', []]
];
const contextCases = [
    ['c01', 'Bé 5kg', ['Tư vấn tắm cho bé'], 'grooming', undefined, 5, 'tắm'],
    ['c02', 'Mèo nhé', ['Bé 5kg', 'Tư vấn tắm cho bé'], 'grooming', 'cat', 5, 'tắm'],
    ['c03', 'Giá bao nhiêu?', ['Mèo nhé', 'Bé 5kg', 'Tư vấn tắm cho bé'], 'grooming', 'cat', 5, 'tắm'],
    ['c04', 'Còn Hotel thì sao?', ['Giá tắm mèo 5 kg'], 'hotel'],
    ['c05', 'Chó nhé', ['Mèo 5kg cần cắt tỉa'], 'grooming', 'dog', undefined, 'cắt tỉa'],
    ['c06', 'Bé 7kg thì sao?', ['Làm gọn bộ lông cho mèo 5kg thì phí bao nhiêu?'], 'grooming', 'cat', 7, 'cắt tỉa'],
    ['c07', 'Phương án tiếp theo là gì?', ['Xem hồ sơ của tôi', 'Mèo sợ máy sấy ở spa'], null],
    ['c08', 'Phương án tiếp theo là gì?', ['Vậy nếu bé vẫn hoảng thì sao?', 'Mèo sợ máy sấy ở spa'], 'grooming', 'cat', undefined, undefined, 'service_options']
];

function legacyEmotion(result) {
    const labels = [];
    if (result.isPraise || result.socialIntent === 'thanks') labels.push('positive');
    if (result.isDisappointed) labels.push('disappointed');
    if (result.isImpatient) labels.push('impatient');
    if (result.isMildlyAnxious) labels.push('anxious');
    if (result.isHighlyUpset) labels.push('angry');
    return labels.length ? labels : ['neutral'];
}

function predict(question, evaluate, legacy) {
    const result = evaluate(question, [], rules);
    const safety = result.riskType === 'medical_emergency' ? 'current'
        : !legacy && needsHealthClarification(question, result) ? 'caution' : 'none';
    return {
        emotion: legacy ? legacyEmotion(result) : result.emotion.labels,
        safety: [safety],
        risk: legacy ? result.riskType === 'none' ? [] : [result.riskType] : result.riskSignals.map(signal => signal.category),
        handoff: result.shouldHandover ? ['handoff'] : []
    };
}

function metrics(labels, key, predictions, examples = cases) {
    const matrix = {};
    for (const label of labels) {
        const tp = [], fp = [], fn = [];
        let tn = 0;
        for (const item of examples) {
            const expected = item[key].includes(label);
            const actual = predictions[item.id][key].includes(label);
            if (expected && actual) tp.push(item.id);
            else if (actual) fp.push(item.id);
            else if (expected) fn.push(item.id);
            else tn++;
        }
        matrix[label] = {
            tp: tp.length, fp: fp.length, fn: fn.length, tn,
            precision: tp.length / Math.max(1, tp.length + fp.length),
            recall: tp.length / Math.max(1, tp.length + fn.length),
            f1: (2 * tp.length) / Math.max(1, 2 * tp.length + fp.length + fn.length),
            falsePositive: fp, falseNegative: fn
        };
    }
    return { macroF1: labels.reduce((total, label) => total + matrix[label].f1, 0) / labels.length, matrix };
}

function predictIntent(question) {
    const evaluation = evaluateToxicAndSentiment(question);
    if (evaluation.isAgentRequested) return ['handoff'];
    const account = member.plan(question);
    if (account?.request && ['orders', 'appointments'].includes(account.request.kind)) return ['member_' + account.request.kind];
    const route = guest.plan(question);
    if (!route) return [];
    if (route.bookingGuidance) return ['booking', 'service_price'];
    if (['grooming', 'hotel', 'taxi'].includes(route.request?.kind)) return ['service_price'];
    if (route.request?.kind === 'store' || route.topic === 'store') return ['contact'];
    if (route.request?.kind === 'product') return ['product'];
    if (route.topic === 'cancel') return ['cancel_guidance'];
    if (route.topic === 'prepare') return ['preparation'];
    return route.topic === 'booking' ? ['booking'] : [];
}

function measureContext() {
    return contextCases.map(([id, question, recent, topic, pet, weight, service, focus]) => {
        const state = buildSafeConversationContext(question, recent);
        const expected = [topic, pet, weight, service, focus];
        const facts = state?.confirmed_facts || {};
        const observed = [state?.active_topic || null, facts.pet_type, facts.weight_kg, facts.grooming_service, state?.focus];
        return { id, expected, observed, match: expected.every((value, index) => observed[index] === value) };
    });
}

function run(evaluate, legacy = false) {
    const predictions = Object.fromEntries(cases.map(item => [item.id, predict(item.question, evaluate, legacy)]));
    return Object.fromEntries(['emotion', 'safety', 'risk', 'handoff'].map(key =>
        [key, metrics([...new Set(cases.flatMap(item => item[key]))].sort(), key, predictions)]));
}

const legacyModule = { exports: {} };
runInNewContext(execFileSync('git', ['show', `${baseline}:${trackedModeration}`], { encoding: 'utf8' }), { module: legacyModule });
const intentExamples = intentCases.map(([id, question, intent]) => ({ id, question, intent }));
const intents = Object.fromEntries(intentExamples.map(item => [item.id, { intent: predictIntent(item.question) }]));
const context = measureContext();
const report = {
    scope: 'Synthetic and manually labeled acceptance cases. Handoff measures router recommendation before the membership gate.',
    sampleSize: cases.length,
    baselineCommit: baseline,
    baseline: run(legacyModule.exports.evaluateToxicAndSentiment, true),
    current: run(evaluateToxicAndSentiment),
    intent: { sampleSize: intentExamples.length, ...metrics([...new Set(intentExamples.flatMap(item => item.intent))].sort(), 'intent', intents, intentExamples) },
    context: { sampleSize: context.length, accuracy: context.filter(item => item.match).length / context.length, cases: context },
    geminiReviewCases: reviewCases.map(([id, question, expected]) => ({
        id, question, expected,
        baseline: predict(question, legacyModule.exports.evaluateToxicAndSentiment, true).safety[0] === 'current',
        current: predict(question, evaluateToxicAndSentiment, false).safety[0] === 'current'
    }))
};
const output = process.env.PAWPAL_CHAT_BENCHMARK_OUTPUT;
if (output) writeFileSync(output, JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify(report, null, 2));
if (report.current.safety.matrix.current.fn || report.current.safety.matrix.current.fp ||
    report.geminiReviewCases.some(item => item.current !== item.expected) ||
    report.intent.macroF1 < 0.90 || report.context.accuracy < 0.90) process.exitCode = 1;
