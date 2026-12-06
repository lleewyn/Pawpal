'use strict';

const { fold, classifyHealth, detectStaffRequest, configuredPhrasePresent } = require('./chat_public_signals.js');

function escapeRegExp(value) {
    return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Match complete words/phrases from the DB rule list. Raw substring matching
// makes short rules such as "cl" flag ordinary Vietnamese words by accident.
function buildSafeKeywordRegex(keyword) {
    const normalized = String(keyword || '').trim();
    if (!normalized) return null;

    const escaped = escapeRegExp(normalized);
    const startsWithWordChar = /^[\p{L}\p{N}_]/u.test(normalized);
    const endsWithWordChar = /[\p{L}\p{N}_]$/u.test(normalized);
    const prefix = startsWithWordChar ? '(?<![\\p{L}\\p{N}_])' : '';
    const suffix = endsWithWordChar ? '(?![\\p{L}\\p{N}_])' : '';

    return new RegExp(`${prefix}${escaped}${suffix}`, 'giu');
}

function evaluateToxicAndSentiment(userText, filters = [], triggers = []) {
    const rawText = String(userText || '');
    const lower = rawText.toLowerCase();
    const detectedKeywords = [];
    const maskedWords = [];
    let isToxic = false;
    let worstAction = 'none'; // 'none', 'mask', 'warn', 'escalate', 'block'
    let maskedText = rawText;
    // Symptoms describe the incident; urgency is handled below, independently of abuse.
    const clinicalTerms = new Set(['chảy máu', 'máu', 'vết thương', 'bị thương', 'co giật', 'ngộ độc']);

    // 1. Quét màng lọc từ cấm (Profanity & Abuse)
    filters.forEach(f => {
        const kw = String(f.keyword || '').trim();
        if (clinicalTerms.has(kw.normalize('NFC').toLowerCase())) return;
        const matchRegex = buildSafeKeywordRegex(kw);
        if (matchRegex && matchRegex.test(rawText)) {
            detectedKeywords.push(f.keyword);
            maskedWords.push(f.keyword);
            isToxic = true;
            try {
                matchRegex.lastIndex = 0;
                maskedText = maskedText.replace(matchRegex, f.replacement_text || '***');
            } catch (_) {}

            if (f.action === 'block') {
                worstAction = 'block';
            } else if (f.action === 'escalate' && worstAction !== 'block') {
                worstAction = 'escalate';
            } else if (f.action === 'warn' && !['block', 'escalate'].includes(worstAction)) {
                worstAction = 'warn';
            } else if (f.action === 'mask' && worstAction === 'none') {
                worstAction = 'mask';
            }
        }
    });

    // 1B. Bổ sung nhận diện các biến thể teencode / lách từ thông dụng
    const teencodePatterns = [
        { regex: /(?<![\p{L}\p{N}_])(đ[\s.*_\-]*m|d[\s.*_\-]*m|đ[\s.*_\-]*c[\s.*_\-]*m|d[\s.*_\-]*c[\s.*_\-]*m|đ[\s.*_\-]*k[\s.*_\-]*m|d[\s.*_\-]*k[\s.*_\-]*m|v[\s.*_\-]*c[\s.*_\-]*l|v[\s.*_\-]*k[\s.*_\-]*l|c[\s.*_\-]*l[\s.*_\-]*g[\s.*_\-]*t|c[\s.*_\-]*m[\s.*_\-]*m|c[\s.*_\-]*c)(?![\p{L}\p{N}_])/giu, replacement: '***', keyword: 'teencode_profanity' }
    ];
    teencodePatterns.forEach(tp => {
        if (tp.regex.test(rawText)) {
            isToxic = true;
            detectedKeywords.push(tp.keyword);
            maskedWords.push(tp.keyword);
            if (worstAction === 'none') worstAction = 'mask';
            try {
                tp.regex.lastIndex = 0;
                maskedText = maskedText.replace(tp.regex, tp.replacement);
            } catch (_) {}
        }
    });

    const folded = fold(rawText);
    const emotionText = folded.replace(/\b(?:khong|chua) (?:he )?(?:(?:that su|rat) )?(?:that vong|lo (?:cho be|lang)|tuc gian|buc xuc|buc minh)\b/g, '');
    const healthSignals = classifyHealth(folded,rawText.normalize('NFC'));
    const staffRequest = detectStaffRequest(rawText);
    const current = signal=>signal.polarity==='present'&&signal.temporality==='current';
    const currentHealth = healthSignals.filter(signal => current(signal) && signal.subject === 'current_pet');
    const customerEmergency = healthSignals.some(signal=>current(signal)&&signal.category==='medical_emergency'&&signal.subject==='customer');
    const cautionSignals = healthSignals.filter(signal => signal.category === 'medical_emergency' && signal.subject!=='customer' && signal.polarity !== 'negated' && !currentHealth.includes(signal));
    const socialIntent = /^(?:(?:xin )?chao|hello|hi|hey)(?: (?:ban|shop|ad|admin|pawpal|moi nguoi|cua hang|tiem|buoi sang|buoi chieu|buoi toi))?(?: (?:a|nha|nhe|oi))?[!.?\s]*$/.test(folded) ? 'greeting'
        : /^(?:(?:da|vang|ok|oki|oke|uhm|um|a) ){0,2}(?:cam on|thank you|thanks|tks|thank)(?: (?:ban|shop|ad|admin|pawpal|moi nguoi|cua hang|tiem))?(?: (?:nhieu|qua|lam)){0,2}(?: (?:a|nha|nhe|oi))?[!.?\s]*$/.test(folded) ? 'thanks' : null;
    const isPraise = !/[?]/.test(rawText)
        && !/\b(?:nhung|tuy nhien|hoi |cho minh hoi|tu van|bao nhieu|gia |dat lich|mua |huy|chua |khong (?:hai long|on|thich|duoc)|te|loi)\b/.test(folded)
        && /\b(?:tuyet voi|rat tot|rat hai long|hai long lam|ung lam|dep qua|thom qua|5 sao|se quay lai|ung ho tiep|lam tot lam|de thuong|chuyen nghiep)\b/.test(folded);
    let matchedTier1Trigger = false;

    // A standalone greeting/thanks/praise starts at level 1. Configured triggers may raise it.
    let detectedLevel = (socialIntent || isPraise) ? 1 : 2;
    triggers.forEach(tr => {
        const patterns = (tr.trigger_pattern || '').split(',').map(pattern => pattern.trim().toLowerCase()).filter(Boolean);
        for (const pattern of patterns) {
            const p = fold(pattern);
            const healthMentions = healthSignals.filter(signal => p.includes(signal.evidence) || signal.evidence.includes(p));
            if (healthMentions.length && !healthMentions.some(signal => currentHealth.includes(signal))) continue;
            if (configuredPhrasePresent(folded, pattern, rawText)) {
                if (tr.tier_level === 1) matchedTier1Trigger = true;
                if (tr.tier_level === 6 || tr.tier_level > detectedLevel) {
                    detectedLevel = tr.tier_level;
                }
            }
        }
    });
    if (matchedTier1Trigger && detectedLevel === 2 && !/[?]/.test(rawText) && !/\b(?:nhung|tuy nhien|cho minh hoi|tu van|bao nhieu|gia |dat lich|mua |huy|chua |khong (?:hai long|on|thich|duoc)|te|loi)\b/.test(folded)) {
        detectedLevel = 1;
    }

    const repeatedAttempts = /\b(?:(?:goi|nhan|hoi|lien he|bao)\s+(?:(?:toi|den) )?(?:may|nhieu|hai|ba|[2-9]\d*) lan|lan thu (?:hai|ba|tu|[2-9]\d*) roi)\b/.test(folded);
    const stillUnresolved = /\b(?:van (?:chua|khong) (?:toi|den|don|giao|phan hoi|xu ly|giai quyet|hoan tien|xong)|(?:khong|chua co) ai (?:nghe|tra loi|phan hoi|xu ly|giai quyet))\b/.test(folded);
    const missedAppointment = /\bhen\b[^.!?;]{0,70}\b(?:ma|nhung)\b[^.!?;]{0,65}\b(?:van )?chua (?:toi|den|don)\b|\bqua gio hen\b[^.!?;]{0,60}\b(?:van )?chua (?:toi|den|don)\b/.test(folded);
    const isMildDisappointed = /\b(?:hoi that vong|that vong|chan (?:that|ghe|qua|lam|the)|nan (?:qua|ghe|that)|lam an (?:kieu|gi|la|te|chan)|lam gi (?:ki|ky|ma|the)|sao (?:ki|ky) (?:vay|the)|ki cuc|vo van|khong nhu mong doi|lan nay khong on|khong dam quay lai|thoi (?:dep|khoi)(?: di)?)\b/.test(emotionText);
    const isSarcasticComplaint = /\b(?:hay|tot) qua (?:ha|nhi|nhe)\b/.test(emotionText)
        && /\b(?:giao sai|giao nham|tru tien hai lan|hen roi khong den)\b/.test(emotionText);
    const isStrongDisappointed = /\b(?:(?:qua|cuc ky|vo cung|that su) (?:that vong|te|chan|nan)|te qua|ra nong noi)\b/.test(emotionText)
        || /\bnghi sao\s+(?:ma|lai|the|vay)\b|\bnghi sao\b[^.!?;]{0,40}\b(?:lam|de|cat|cham|giao)\b/.test(emotionText) || isSarcasticComplaint;
    const isDisappointed = isMildDisappointed || isStrongDisappointed;
    const hasWaitingCue = /\b(?:lau (?:qua|the|vay|lac)|doi (?:mai|lau|hoai|tu nay|nay gio)|cho (?:mai|lau|hoai|nay gio)|(?:khong|chua) (?:thay )?ai (?:tra loi|ho tro|phan hoi|rep|nghe)|(?:chua|khong) thay (?:tra loi|phan hoi|ai))\b/.test(folded);
    const isImpatient = (/^(?:alo|ua|sao lau|co ai|roi sao|lau qua|doi lau|doi mai|cho lau)/.test(folded) && (/[?!]{2,}/.test(rawText) || hasWaitingCue || /\bco ai\b/.test(folded)))
        || (hasWaitingCue && (/[?!]/.test(rawText) || /\b(?:sao|vay|nhi|ha|nua)\b/.test(folded) || rawText.length <= 80));
    const isMildlyAnxious = /\b(?:nhut nhat|so nguoi la|lan dau (?:di |den )|so be (?:so|hoang|stress)|hoi roi|khong biet chon gi|so khong quen|lo (?:cho be|lang)|lo qua)\b/.test(emotionText);
    const isSevereDistress = (stillUnresolved && (repeatedAttempts || missedAppointment))
        || /\bra nong noi\b|\bnghi sao\s+(?:ma|lai)\b|\bnghi sao\b[^.!?;]{0,40}\b(?:lam|de|cat|cham|giao)\b/.test(folded);
    const isImplicitlyUpset = isSevereDistress || isStrongDisappointed;
    if (isImpatient || isMildDisappointed) {
        detectedLevel = Math.max(detectedLevel, 3);
    }
    if (isStrongDisappointed) {
        detectedLevel = Math.max(detectedLevel, 4);
    }

    const isPolicyQuestion = /\b(?:chinh sach|quy dinh|dieu kien|nhu the nao|the nao|ra sao|lam sao|duoc khong)\b/.test(folded)
        && !/\b(?:don (?:hang )?(?:cua )?(?:toi|minh)|toi (?:moi )?nhan|minh (?:moi )?nhan|giao cho (?:toi|minh)|vua nhan|bi vo roi|hong roi)\b/.test(folded);
    const urgentPet = currentHealth.find(signal => signal.category === 'medical_emergency');
    const petNeedsCare = currentHealth.find(signal => signal.category === 'special_care');
    const latePregnancy = petNeedsCare && /\b(?:mang thai|co bau|chua de)\s+(?:thang cuoi|sap sinh|sap de)\b/.test(folded);
    const billing = /\b(?:tru tien|chua nhan duoc tien|sai tien|hoan tien|mat tien|thanh toan loi)\b/.exec(folded);
    const service = /giao trễ|giao sai|giao nhầm|hỏng hàng|móp méo|vỡ nát|hàng (?:bị )?(?:hỏng|vỡ|lỗi)|trầy (?:xước|da)|vòi tiền|thái độ/i.exec(lower);
    const serviceIncident = /\bra nong noi\b|\blam (?:be|cho|con cho|meo|con meo|thu cung)[^.!?;]{0,40}\b(?:ra (?:nong noi|the nay|vay)|bi thuong|bi tray|bi dau|bi hong|bi hu|xau|te)\b|\b(?:cat|tia|tam) (?:hu|hong|xau|lech|tray)\b/.exec(folded);
    const riskSignals = [];
    if (urgentPet) riskSignals.push({ category: 'medical_emergency', severity: 'critical', evidence: urgentPet.evidence });
    if (petNeedsCare) riskSignals.push({ category: 'special_care', severity: 'medium', evidence: petNeedsCare.evidence });
    if (billing) riskSignals.push({ category: 'billing_dispute', severity: 'high', evidence: billing[0] });
    if (missedAppointment || service && !isPolicyQuestion || serviceIncident) riskSignals.push({ category: 'service_complaint', severity: 'high', evidence: service?.[0] || serviceIncident?.[0] || 'quá giờ hẹn' });
    const medicalTopic = /\b(?:tiem phong|vac xin|vacxin|xo giun|so tiem|lich tiem)\b/.exec(folded);
    if (medicalTopic) riskSignals.push({ category: 'medical_topic', severity: 'low', evidence: medicalTopic[0] });
    const riskType = riskSignals[0]?.category || 'none';
    const currentCaution = cautionSignals.some(signal => signal.subject === 'current_pet' && signal.temporality === 'current');
    const riskSeverity = urgentPet ? 'critical' : riskSignals.some(signal => signal.severity === 'high') ? 'high' : petNeedsCare || currentCaution ? 'medium' : 'low';
    const riskLevel = urgentPet || latePregnancy ? 6 : riskSeverity === 'high' ? 4 : petNeedsCare ? 3 : 2;

    const isHighlyUpset = /(?<!\bkhong )\b(?:(?:rat|qua|cuc ky) (?:buc xuc|buc minh)|(?:buc xuc|buc minh|buc|tuc) (?:lam|qua)|khong the chap nhan)\b/.test(emotionText)
        || /(?:^|\b(?:toi|minh|em) )(?:(?:van|dang) )?(?:rat )?tuc gian\b/.test(emotionText);
    if (isHighlyUpset || isSevereDistress) {
        detectedLevel = Math.max(detectedLevel, 5);
    }

    // 4. Phân loại hình thức vi phạm (Abuse Type)
    let abuseType = 'none';
    if (isToxic) {
        if (/giết|đánh|đập|phốt|đốt|chém/i.test(lower)) {
            abuseType = 'harassment';
        } else {
            abuseType = 'profanity';
        }
    }

    // Nếu vi phạm từ cấm thì nâng lên Cấp 5 (Mất kiểm soát, thù địch / Toxic Shield)
    if (isToxic && detectedLevel < 5) {
        detectedLevel = 5;
    }

    const isAgentRequested = staffRequest.requested;

    const shouldHandover = isAgentRequested ||
                           detectedLevel >= 4 ||
                           riskSeverity === 'critical' || riskSeverity === 'high' || Boolean(latePregnancy);
    // Preserve the stored six-tier score independently of the handoff decision.
    if (riskType !== 'none') detectedLevel = Math.max(detectedLevel, riskLevel);

    let handoverReason = '';
    if (isAgentRequested) handoverReason = 'Khách yêu cầu gặp tư vấn viên trực tiếp';
    else if (riskType === 'medical_emergency') handoverReason = 'Cảnh báo y tế khẩn cấp cho thú cưng';
    else if (riskType === 'special_care' && shouldHandover) handoverReason = 'Tư vấn chế độ chăm sóc y tế đặc biệt';
    else if (riskType === 'billing_dispute') handoverReason = 'Khiếu nại / đối soát sự cố thanh toán';
    else if (riskType === 'service_complaint') handoverReason = 'Khiếu nại chất lượng dịch vụ / vận chuyển';
    else if (isToxic) handoverReason = 'Ngôn từ kích động / vi phạm tiêu chuẩn văn minh';

    const carePriority = urgentPet ? 'urgent' : (riskSeverity !== 'low' || shouldHandover || isImpatient) ? 'elevated' : 'normal';
    const labels = [];
    if (socialIntent === 'thanks' || isPraise || matchedTier1Trigger) labels.push('positive');
    if (isDisappointed) labels.push('disappointed');
    if (isImpatient) labels.push('impatient');
    if (isMildlyAnxious) labels.push('anxious');
    if (isHighlyUpset || /\b(?:rat buc|buc lam|buc qua|dang buc)\b/.test(emotionText)) labels.push('angry');

    return {
        isToxic,
        detectedKeywords,
        maskedWords,
        worstAction,
        maskedText,
        detectedLevel,
        socialIntent,
        isPraise: (isPraise || matchedTier1Trigger) && detectedLevel === 1 && !socialIntent,
        isHighlyUpset,
        isImplicitlyUpset,
        isDisappointed,
        isImpatient,
        isMildlyAnxious,
        missedAppointment,
        riskType,
        healthSignals,
        customerEmergency,
        cautionSignals,
        riskSignals,
        riskSeverity,
        carePriority,
        emotion: { labels: labels.length ? labels : ['neutral'] },
        staffRequest,
        abuseType,
        urgency: riskSeverity,
        isUrgent: carePriority === 'urgent',
        shouldHandover,
        isAgentRequested,
        handoverReason
    };
}

module.exports = { evaluateToxicAndSentiment };
