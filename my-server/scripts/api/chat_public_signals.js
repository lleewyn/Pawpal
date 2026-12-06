'use strict';

const fold = text => String(text || '').normalize('NFD').toLowerCase()
    .replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/\s+/g, ' ').trim();

const criticalSymptoms = 'khong (?:the )?tho(?: duoc| noi|(?=$))|ngung tho|kho tho|tho (?:doc|gap|khong duoc|khong ra hoi)|tim tai|co giat|bat tinh|hap hoi|chay mau|ngo doc|kho danh thuc|lay mai khong tinh|khong (?:the )?(?:dung(?: day)?|day) (?:duoc|noi)|khong the dung day|tai nan|gay chan|nuot di vat|so cuu|cap cuu';
const careSymptoms = 'mang thai|co bau|chua de|sinh con|met moi|bieng an|bo an|chua chiu an|ue oai|nam li bi|ngu nhieu|so hai|run ray|bi dau|non|tieu chay';
const indirectBreathing = 'gang suc (?:de |moi )?(?:tho|hit(?: vao)?)|hit (?:vao|tho) rat kho|ha mieng de tho';
const ambiguousSymptoms = new RegExp('\\b(?:' + indirectBreathing + ')\\b', 'g');
const symptoms = new RegExp(`\\b(?:(?<critical>${criticalSymptoms})|(?<care>${careSymptoms}))\\b`, 'g');
const condition = /\b(?:neu|gia su|vi du|phong khi|lo lang rang|so rang|lo (?:mai mot|mai nay|sau nay))\b/;
const present = /\b(?:dang|hien tai|bay gio|luc nay|gio lai|vua moi)\b/;
const presentAnchor = /\b(?:hien tai|bay gio|luc nay|gio lai|vua moi|hom nay)\b/g;
const pastTime = 'hom qua|hom kia|toi qua|bua truoc|truoc day|luc truoc|tuan truoc|thang truoc';
const pastAnchor = new RegExp(`\\b(?:tung|${pastTime})\\b`, 'g');
const pastAfter = new RegExp(`^\\s+(?:duoc )?(?:vao )?(?:${pastTime})\\b`);
const negated = /\b(?:(?:khong|ko|chua|dung|khoi)(?:\s+(?:he|bi|con|co|phai|thay|nhan thay|dau hieu|bieu hien|trieu chung|hien tuong|noi|bao|shop|muon|can|de|be)){0,7}|het)\s*$/;

function clauses(text) {
    const parts = text.split(/([,;.!?\n]+|\b(?:nhung|tuy nhien|the nhung|con bay gio)\b)/);
    let hypothetical = false;
    const result = [];
    for (let index = 0; index < parts.length; index += 2) {
        const clause = parts[index].trim();
        if (clause) {
            hypothetical ||= condition.test(clause);
            result.push({ clause, hypothetical });
        }
        if (parts[index + 1] && parts[index + 1] !== ',') hypothetical = false;
    }
    return result;
}

function classifyHealth(text, rawText = text) {
    const signals = [];
    let priorClauseSignals = [];
    for (const { clause, hypothetical } of clauses(text)) {
        if (/^(?:(?:bay gio|hien tai|gio) (?:be )?)?(?:da het(?: roi)?|be on roi|da tho binh thuong|tho lai binh thuong)$/.test(clause)) {
            const resolved = /\btho\b/.test(clause) ? priorClauseSignals.filter(signal => /\btho\b/.test(signal.evidence)) :
                priorClauseSignals.length === 1 ? priorClauseSignals : [];
            for (const signal of resolved) signal.temporality = 'past';
        }
        priorClauseSignals = [];
        let previous;
        const matches = [...clause.matchAll(symptoms), ...clause.matchAll(ambiguousSymptoms)].sort((a, b) => a.index - b.index);
        for (const hit of matches) {
            const before = clause.slice(0, hit.index);
            const after = clause.slice(hit.index + hit[0].length);
            if (hit[0] === 'non' && !/\b(?:be|cun|meo|con cho|vua|bi|da|van)\b/.test(before) && !/^\s+(?:\d+|mot|hai|ba) lan\b/.test(after)) continue;
            const negative = negated.test(before) ||
                /^\s+(?:da )?(?:het han|khoi han|het roi)\b/.test(after) ||
                previous?.polarity === 'negated' && /^\s*(?:va|hay|hoac)\s*$/.test(clause.slice(previous.end, hit.index));
            const uncertain = !present.test(before) && (/\b(?:co the|khong chac|lieu|co phai)\b/.test(before) ||
                /^\s*(?:phai )?khong(?: (?:a|nhi|ha|vay|ad|shop))?\s*$/.test(after));
            const lastPast = [...before.matchAll(pastAnchor)].at(-1)?.index ?? -1;
            const lastPresent = [...before.matchAll(presentAnchor)].at(-1)?.index ?? -1;
            const past = lastPast > lastPresent || lastPresent < 0 &&
                pastAfter.test(after);
            const customerSpeaking=/^(?:(?:hien tai|bay gio|luc nay) )?(?:toi|minh|em)(?: (?:dang|bi|vua|rat|van|tung|cam thay|khong|ko|chua))*\s*$/.test(before);
            const subject = customerSpeaking ? 'customer' : /\b(?:nha hang xom|thu cung cua nguoi khac|nha ban (?:minh|toi|em|ay))\b/.test(before) ? 'other_pet' :
                /\b(?:bai viet|vi du|tai lieu|tren mang)\b/.test(before) ? 'quoted_other' : 'current_pet';
            const signal = { category: hit.groups?.care ? 'special_care' : 'medical_emergency',
                polarity: negative ? 'negated' : uncertain || !hit.groups ? 'uncertain' : 'present',
                temporality: hypothetical ? 'hypothetical' : past ? 'past' : 'current', subject, evidence: hit[0] };
            signals.push(signal);
            priorClauseSignals.push(signal);
            previous = { polarity: signal.polarity, end: hit.index + hit[0].length };
        }
    }
    const rabbitNotEating=signals.find(signal=>/^(?:bo an|chua chiu an)$/.test(signal.evidence)&&
        signal.polarity==='present'&&signal.temporality==='current'&&signal.subject==='current_pet');
    const mentionsRabbit=/bé thỏ|con thỏ|thỏ nhà/iu.test(rawText)||/\b(?:con tho|tho nha)\b/.test(text);
    if(rabbitNotEating&&mentionsRabbit&&
       !/\b(?:be (?:cho|meo|cun)|con (?:cho|meo)|tho nha hang xom)\b/.test(text)){
        for(const {clause,hypothetical} of clauses(text)){
            if(hypothetical)continue;
            const sign=/\b(?:bung (?:cang cung|chuong)|khong (?:di ve sinh|di phan|co phan))\b/.exec(clause);
            if(!sign||negated.test(clause.slice(0,sign.index)))continue;
            signals.push({category:'medical_emergency',polarity:'present',temporality:'current',subject:'current_pet',evidence:sign[0]});
            break;
        }
    }
    return signals;
}

const staffRole = '(?:nhan vien|chuyen vien|tu van vien|quan ly|truong ca|cskh|cham soc khach hang|nguoi that|nguoi co trach nhiem)';
const staffAction = new RegExp(`\\b(?:gap|noi chuyen (?:truc tiep )?voi|ket noi(?: voi)?|chuyen(?: (?:toi|minh|em))? (?:cho|sang|toi|qua)|can|muon|nho|goi) ${staffRole}\\b|\\bho tro truc tiep\\b`, 'g');
const declinesStaff = /\b(?:khong|ko|chua|dung|khoi|thoi)\s+(?:(?:can|muon|nen|cho|giup|toi|minh|em|chuyen|noi chuyen|truc tiep|voi)\s+)*$/;

function detectStaffRequest(text) {
    let declined;
    for (const { clause, hypothetical } of clauses(fold(text))) {
        for (const hit of clause.matchAll(staffAction)) {
            const before = clause.slice(0, hit.index);
            const polarity = declinesStaff.test(before) ? 'negated' : hypothetical ? 'conditional' :
                /\b(?:da|vua|luc truoc|hom qua)\s*$/.test(before) ? 'historical' : 'present';
            const result = { requested: polarity === 'present', polarity, evidence: hit[0] };
            if (result.requested) return result;
            declined = result;
        }
    }
    return declined || { requested: false, polarity: 'none', evidence: '' };
}

function configuredPhrasePresent(text, phrase, rawText = text) {
    const value = fold(phrase);
    if (!value) return false;
    const literal = value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const pattern = new RegExp(`(?<![\\p{L}\\p{N}_])${literal}(?![\\p{L}\\p{N}_])`, 'gu');
    // Folding short terms conflates distinct words such as "ngu" and "ngủ".
    if (/^[a-z]{1,3}$/.test(phrase) && !pattern.test(rawText.normalize('NFC').toLowerCase())) return false;
    pattern.lastIndex = 0;
    return clauses(text).some(({ clause, hypothetical }) => !hypothetical && [...clause.matchAll(pattern)].some(hit => !negated.test(clause.slice(0, hit.index))));
}

module.exports = { fold, classifyHealth, detectStaffRequest, configuredPhrasePresent, indirectBreathing };
