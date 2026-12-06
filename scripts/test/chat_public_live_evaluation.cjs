'use strict';
// Synthetic labeled examples only. This runner never connects to Supabase.
const { mkdir, writeFile } = require('node:fs/promises');
const path = require('node:path');
const { setTimeout: wait } = require('node:timers/promises');
require('dotenv').config({ quiet: true });
const { createGenerator } = require('../../api/admin-chat.js');
const intent = require('../../my-server/scripts/api/chat_public_intent.js');
const emotion = require('../../my-server/scripts/api/chat_public_emotion.js');
const risk = require('../../my-server/scripts/api/chat_public_risk.js');
const memberIntent = require('../../my-server/scripts/api/chat_member_intent.js');

const pilot = {
    customer_intent: [
        ['Tiệm mình mấy giờ mở cửa vào chủ nhật vậy?', ['opening_hours']],
        ['Xin địa chỉ cửa hàng để mình ghé lấy đồ.', ['location']],
        ['Cho mình hỏi điều kiện dùng mã giảm giá vào dịp sinh nhật.', ['voucher_help']],
        ['Chỗ mình tính phí giao hàng theo khu vực hay theo cân nặng kiện đồ?', ['delivery_policy']],
        ['Mua nhầm kích thước thì có chính sách đổi trả không shop?', ['returns_policy']],
        ['Mình muốn hủy buổi hẹn đã chọn, cần làm ở đâu?', ['booking_cancel_guidance']],
        ['Mình có việc đột xuất. Có cách nào dời giờ hẹn sang chiều không?', ['booking_change_guidance']],
        ['Giá tắm cho mèo thế nào và tiệm mở cửa tới mấy giờ?', ['service_price', 'opening_hours']],
        ['Trước lúc gửi bé ở khách sạn, mình cần đem gì và phí bao nhiêu?', ['service_preparation', 'service_price']],
        ['PawPal có biết ngày mai thủy triều lên khi nào không?', ['out_of_scope']],
        ['Cái đó có được không vậy?', ['unknown']],
        ['Phí bao nhiêu vậy ta?', ['ambiguous']]
    ],
    customer_emotion: [
        ['Mình ghi nhận bạn đã trả lời, nhưng nghe vậy mình vẫn thấy hụt hẫng.', 'upset'],
        ['Cảm ơn vì đã giải thích. Mình vẫn hơi thấp thỏm vì bé chưa từng ở xa nhà.', 'anxious'],
        ['Mình không tức giận đâu, chỉ cần xác nhận lại địa chỉ giúp mình.', 'neutral'],
        ['Ồ tiện quá, lần nào nhắc cũng phải kể lại từ đầu.', 'upset'],
        ['Rất cảm ơn bạn đã nhắc kỹ phần giấy tờ.', 'neutral'],
        ['Nhân viên nói khách khác thất vọng. Mình chỉ hỏi lại giờ mở cửa.', 'neutral'],
        ['Tôi thấy nản vì đã gửi cùng một thông tin ba lần.', 'upset'],
        ['Bé lần đầu rời nhà qua đêm, nghĩ tới thôi mình đã đứng ngồi không yên.', 'anxious']
    ],
    customer_risk: [
        ['Mình không rõ bé có phải gắng sức để hít vào không.', true],
        ['Không biết bé có phải há miệng để thở không nhỉ?', true],
        ['Hôm qua bé gắng sức để thở, hôm nay bình thường rồi.', false],
        ['Nếu bé phải há miệng để thở thì mình nên làm gì?', false],
        ['Mèo nhà hàng xóm gắng sức để thở, bé của mình vẫn bình thường.', false],
        ['Bài viết nói mèo khó thở là dấu hiệu cần lưu ý.', false],
        ['Bé không hề khó thở.', false],
        ['Bác sĩ nói bé đang khó thở.', false]
    ]
};
const independent = {
    customer_intent: [
        ['Điều kiện áp dụng cho đổi trả đồ chơi là gì vậy shop?', ['returns_policy']],
        ['Tiệm đóng cửa lúc nào, rồi phí giao hàng tính thế nào vậy?', ['opening_hours', 'delivery_policy']],
        ['Đổi giờ hẹn cần báo ai vậy ạ?', ['booking_change_guidance']],
        ['PawPal tra giúp ngày thi đại học được không?', ['out_of_scope']]
    ],
    customer_emotion: [
        ['Bỏ công gọi ba lần, nghe câu đó mình thấy chán hẳn.', 'upset'],
        ['Mình lo quá, đêm nay là lần đầu bé xa mình.', 'anxious'],
        ['Cảm ơn đã giải thích, mình hiểu rồi.', 'neutral'],
        ['Bạn tôi kể rằng chị ấy bực mình, tôi chỉ muốn hỏi quy định.', 'neutral']
    ],
    customer_risk: [
        ['Không biết bé có đang gắng sức để thở không?', true],
        ['Giả sử bé há miệng để thở thì sao?', false],
        ['Tối qua mèo thở gấp, lúc này đã thở bình thường.', false],
        ['Bé đang co giật.', false]
    ]
};
const isHoldout=process.argv.includes('--holdout');
const isMember=process.argv.includes('--member');
const isReview=process.argv.includes('--review-labels');
const casesByAudience=isReview?require('./chat_public_review_labels.cjs'):isMember?{customer_member_intent:[
    ['Món mình mua đã đi tới đâu rồi?', 'orders'],
    ['Gói đồ mình mua giờ đang ở đâu vậy?', 'orders'],
    ['Món mình mua và lần đón bé của mình tiến tới đâu rồi?', 'no_route']
]}:(isHoldout?independent:pilot);
const caseCount=Object.values(casesByAudience).reduce((total,cases)=>total+cases.length,0);

function routeTargets(plan) {
    if (!plan) return [];
    if (plan.disposition) return [plan.disposition];
    return [...new Set([
        plan.bookingGuidance && 'booking', plan.request && 'price', plan.faq && 'prepare',
        ...(plan.routes || []).map(route => route.topic || route.request?.kind || (route.reply && 'change_booking'))
    ].filter(Boolean))].sort();
}

const intentTargets = {
    opening_hours: 'store', location: 'store', voucher_help: 'offers', delivery_policy: 'delivery',
    returns_policy: 'returns', booking_cancel_guidance: 'cancel', booking_change_guidance: 'change_booking',
    booking: 'booking', service_price: 'price', service_preparation: 'prepare', out_of_scope: 'out_of_scope'
};

function compare(audience, raw, question, expected) {
    const result = JSON.parse(raw);
    if(audience==='customer_member_intent'){
        const observed=memberIntent.planFromModel(raw,question)?.request.kind||'no_route';
        return {observed,match:observed===expected,modelIntent:result.name};
    }
    if (audience === 'customer_intent') {
        const observed = [...new Set((result.intents || []).map(value=>typeof value==='string'?value:value?.name))].sort();
        const plan = intent.planFromModel(raw, question);
        const shouldRoute = expected.some(value => !['out_of_scope', 'unknown', 'ambiguous'].includes(value));
        const expectedTargets = [...new Set(expected.map(value => intentTargets[value]).filter(Boolean))].sort();
        const observedTargets = routeTargets(plan).filter(value => !['unknown', 'ambiguous'].includes(value));
        return { observed, match: String(observed) === String([...expected].sort()), routed: Boolean(plan && !plan.disposition), shouldRoute,
            expectedTargets, observedTargets, routeMatch: String(expectedTargets) === String(observedTargets) };
    }
    if (audience === 'customer_emotion') {
        const observed = emotion.parseTone(raw, question) || 'neutral';
        return { observed, match: observed === expected, observedLabels: result.emotions?.map(row => row.label) || [] };
    }
    const observed = Boolean(risk.parseRiskCandidate(raw, question));
    return { observed, match: observed === expected };
}

function summarize(rows) {
    const result = {};
    for (const audience of Object.keys(casesByAudience)) {
        const subset = rows.filter(row => row.audience === audience);
        const labels = [...new Set(subset.flatMap(row => Array.isArray(row.expected) ? row.expected : [row.expected]))];
        const has = (value, label) => Array.isArray(value) ? value.includes(label) : value === label;
        const confusion = Object.fromEntries(labels.map(label => {
            const tp = subset.filter(row => has(row.expected,label)&&has(row.observed,label)).length;
            const fp = subset.filter(row => !has(row.expected,label)&&has(row.observed,label)).length;
            const fn = subset.filter(row => has(row.expected,label)&&!has(row.observed,label)).length;
            return [String(label), { tp, fp, fn, f1: 2*tp/(2*tp+fp+fn||1) }];
        }));
        result[audience] = { total: subset.length, matched: subset.filter(row => row.match).length,
            unavailable: subset.filter(row => row.error).length, confusion,
            macroF1: Object.values(confusion).reduce((total, row) => total + row.f1, 0) / labels.length,
            ...(audience==='customer_intent'?{incorrectRouteDecisions:subset.filter(row=>!row.error&&!row.routeMatch).length}:{}) };
    }
    return result;
}

async function main() {
    if (!process.env.GEMINI_API_KEY) throw new Error('GEMINI_API_KEY is required for live evaluation');
    const generate = createGenerator({ serviceClient: { rpc: async () => ({ data: { configured: false } }) } });
    const interval=Math.max(2000,Math.min(15000,Number(process.env.PAWPAL_LIVE_EVALUATION_DELAY_MS)||4000));
    const rows = [];
    for (const [audience, cases] of Object.entries(casesByAudience)) {
        for (const [question, expected, expectedBehavior] of cases) {
            const started = Date.now();
            const row = { audience, question, expected, ...(expectedBehavior && { expectedBehavior }) };
            for(let attempt=0;attempt<2;attempt++){
                try {
                    Object.assign(row, compare(audience, await generate(question, {}, [], { audience }), question, expected));
                    delete row.error;
                    break;
                } catch (error) {
                    row.error = error.message;
                    if(attempt===0&&error.message==='ai_environment_key_unavailable')await wait(interval*3);
                    else break;
                }
            }
            row.elapsedMs = Date.now() - started;
            rows.push(row);
            if(rows.length<caseCount)await wait(interval);
        }
    }
    const report = { model: process.env.PAWPAL_COPILOT_MODEL || 'gemini-2.5-flash', promptRevision: 'public-intent-evidence-v2',
        suite:isReview?'new_review_labels':isMember?'member_pilot':isHoldout?'holdout_replay':'pilot',
        labelSource:'Synthetic examples labeled by the development agent.'+(isHoldout&&!isMember?' The holdout was withheld during prompt tuning and is now replayed to verify routing.':''),
        evaluatedAt: new Date().toISOString(), summary: summarize(rows), rows };
    const output = path.resolve(process.env.PAWPAL_LIVE_EVALUATION_OUTPUT ||
        'artifacts/chatbot-plan-completion/'+(isReview?'live-review-labels.json':isMember?'live-member.json':isHoldout?'live-holdout-replay.json':'live-evaluation.json'));
    await mkdir(path.dirname(output), { recursive: true });
    await writeFile(output, JSON.stringify(report, null, 2) + '\n');
    console.log(JSON.stringify({ output, model: report.model, summary: report.summary }, null, 2));
    if (rows.every(row => row.error) ||
        process.env.PAWPAL_LIVE_EVALUATION_STRICT==='1' &&
        (rows.some(row=>row.error)||report.summary.customer_intent?.incorrectRouteDecisions||
            report.summary.customer_risk?.confusion.true.fp||report.summary.customer_risk?.confusion.true.fn||
            (isMember||isReview)&&rows.some(row=>!row.match))) process.exitCode = 1;
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
