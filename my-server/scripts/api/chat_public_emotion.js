'use strict';

const { fold } = require('./chat_public_signals.js');
const { redact } = require('./chat_model_privacy.js');

const labels = ['grateful', 'anxious', 'disappointed', 'frustrated', 'neutral', 'unknown'];
const schema = {
    type: 'object',
    properties: {
        speaker: { type: 'string', enum: ['customer', 'quoted', 'unknown'] },
        emotions: {
            type: 'array',
            maxItems: 3,
            items: {
                type: 'object',
                properties: { label: { type: 'string', enum: labels }, evidence: { type: 'string' } },
                required: ['label', 'evidence']
            }
        }
    },
    required: ['speaker', 'emotions']
};
const instruction = 'Phân loại sắc thái của chính khách đang nói bằng JSON theo schema. Có thể có nhiều cảm xúc. Trích nguyên văn bằng chứng cho từng nhãn. Không suy ra cảm xúc của khách từ lời nói của người khác, câu phủ định hoặc giả định. Nếu lời khen trái với trải nghiệm bất tiện lặp lại mà khách mô tả, xét frustrated và trích phần mô tả sự việc. Nếu thiếu căn cứ, chọn unknown. Không trả lời khách và không quyết định chuyển nhân viên, quyền hạn hay mức rủi ro.';

function canClassify(question, ruleLabels) {
    const q = fold(question);
    if (q.length < 15 || q.length > 500) return false;
    return ruleLabels.length > 1 ||
        /\b(?:cam on|hay qua|tot qua|tuyet voi)\b.{0,90}\b(?:nhung|tuy nhien|ma|roi)\b/.test(q) ||
        /\b(?:khong|chua) (?:he )?(?:tuc gian|that vong|lo lang)\b/.test(q);
}

function parseTone(value, question) {
    if (typeof value !== 'string' || value.length > 1600) return null;
    let candidate;
    try { candidate = JSON.parse(value); } catch { return null; }
    if (!candidate || Object.keys(candidate).length !== 2 || candidate.speaker !== 'customer' ||
        !Array.isArray(candidate.emotions) || !candidate.emotions.length || candidate.emotions.length > 3) return null;
    const text = fold(question);
    const seen = new Set();
    for (const emotion of candidate.emotions) {
        if (!emotion || Object.keys(emotion).length !== 2 || !labels.includes(emotion.label) || seen.has(emotion.label) ||
            typeof emotion.evidence !== 'string' || emotion.evidence.length > 120) return null;
        const evidence = fold(emotion.evidence);
        const index = text.indexOf(evidence);
        const negative = /\b(?:khong|chua)(?: he)?(?: rat)? (?:lo lang|tuc gian|that vong|buc xuc)\b/;
        const before = text.slice(0, index);
        if (evidence.length < 5 || index < 0 ||
            !['neutral', 'unknown'].includes(emotion.label) &&
            (negative.test(evidence) || /\b(?:khong|chua)(?: he)?(?: rat)?\s+$/.test(before) ||
              /\b(?:nguoi khac|khach khac|nhan vien|chu nuoi) (?:noi|bao|ke)\b[^.!?;]*$/.test(before))) return null;
        seen.add(emotion.label);
    }
    if (seen.has('unknown')) return null;
    if (seen.has('disappointed') || seen.has('frustrated')) return 'upset';
    return seen.has('anxious') ? 'anxious' : 'neutral';
}

async function inferTone(question, generateReply) {
    let timer;
    const safeQuestion = redact(question);
    try {
        const output = await Promise.race([
            generateReply(safeQuestion, {}, [], { audience: 'customer_emotion' }),
            new Promise(resolve => { timer = setTimeout(resolve, 2200); })
        ]);
        return parseTone(output, safeQuestion);
    } catch {
        return null;
    } finally {
        clearTimeout(timer);
    }
}

module.exports = { schema, instruction, canClassify, parseTone, inferTone };
