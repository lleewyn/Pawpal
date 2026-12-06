'use strict';

const { fold } = require('./chat_public_signals.js');
const { publicFacts, isPublicFollowup, storageProjection } = require('./chat_public_context.js');

const ttl = 30 * 60 * 1000;
const topics = ['grooming', 'hotel', 'taxi', 'products'];
const topicKeys = topics.flatMap(topic => [topic, topic + ':1', topic + ':2']);
const categories = ['medical_emergency', 'special_care', 'billing_dispute', 'service_complaint'];
const returnsToTopic = question => /^(?:quay lai|ve lai|tro lai|con ve)\b/.test(fold(question));
const fresh = (at, now) => Number.isSafeInteger(at) && at <= now && now - at < ttl;
const petSlot = question => ({nhat:'1',hai:'2'})[fold(question).match(/\bbe thu (nhat|hai)\b/)?.[1]];

function readState(value, now) {
    const state = { version: 2, active: null, topics: {}, issues: {} };
    if (value?.version !== 2) return state;
    for (const topic of topicKeys) {
        const row = value.topics?.[topic];
        if (!fresh(row?.at, now)) continue;
        state.topics[topic] = {
            at: row.at,
            ...( ['cat', 'dog'].includes(row.pet) && { pet: row.pet }),
            ...( Number.isFinite(row.kg) && row.kg > 0 && row.kg <= 200 && { kg: row.kg }),
            ...( ['dryer_anxiety', 'handling_anxiety'].includes(row.concern) && { concern: row.concern }),
            ...( ['bath', 'trim'].includes(row.grooming) && topic.split(':')[0] === 'grooming' && { grooming: row.grooming }),
            ...( row.price === true && { price: true })
        };
    }
    for (const category of categories) {
        const issue = value.issues?.[category];
        if (!fresh(issue?.at, now) || !['open', 'customer_reported_resolved'].includes(issue.status) ||
            !/^[a-f0-9-]{36}$/i.test(issue.source)) continue;
        state.issues[category] = { at: issue.at, status: issue.status, source: issue.source };
    }
    if (Object.hasOwn(state.topics, value.active)) state.active = value.active;
    return state;
}

function priorTopic(question, state) {
    if (!state) return null;
    const facts = publicFacts(question);
    const slot = petSlot(question);
    if (facts.topicConflict || facts.petConflict || facts.newPet&&!slot) return null;
    const back = returnsToTopic(question);
    if (!(slot || back || isPublicFollowup(question))) return null;
    const activeTopic=state.active?.split(':')[0];
    const topic = slot || back ? facts.topic || activeTopic : activeTopic;
    if (!topic || facts.topic && facts.topic !== topic) return null;
    const key=slot?topic+':'+slot:back?topic:state.active;
    if (slot) return { topic, explicitPet:true, ...state.topics[key] };
    return state.topics[key]?{ topic, ...state.topics[key] }:null;
}

function updateState(state, { question, context, evaluation, now, requestId, refundLookup }) {
    const facts = publicFacts(question);
    const projection = storageProjection(context);
    const previouslyActive = state.active;
    const slot=petSlot(question);
    state.active = projection ? slot ? projection.topic+':'+slot :
        !facts.newPet&&previouslyActive?.startsWith(projection.topic+':')&&isPublicFollowup(question)?previouslyActive:projection.topic : null;
    if (projection) {
        const { topic, pet, kg, concern } = projection;
        const grooming = context.confirmed_facts.grooming_service;
        state.topics[state.active] = { at: now, ...(pet && { pet }), ...(kg && { kg }), ...(concern && { concern }),
            ...(grooming && { grooming: grooming === 'tắm' ? 'bath' : 'trim' }),
            ...(context.active_intents.includes('service_price') && { price: true }) };
    } else if (facts.newPet || facts.petConflict || facts.weightConflict) {
        const topic = facts.topic || previouslyActive;
        if (topic) delete state.topics[topic];
    }
    const mark = (category, status) => { state.issues[category] = { at: now, status, source: requestId }; };
    for (const signal of evaluation.riskSignals) {
        if (categories.includes(signal.category) && !(refundLookup && signal.category === 'billing_dispute')) {
            mark(signal.category, 'open');
        }
    }
    const q = fold(question);
    if (state.issues.billing_dispute && /^(?:(?:minh|toi|em) )?da nhan (?:duoc )?(?:tien hoan|khoan hoan)\b/.test(q) &&
        !/\b(?:don|giao dich|khoan tien) khac\b/.test(q)) mark('billing_dispute', 'customer_reported_resolved');
    if (!facts.newPet && !facts.petConflict && /\b(?:da het(?: han| roi)?|tho lai binh thuong)\b/.test(q)) {
        for (const category of ['medical_emergency', 'special_care']) {
            const own=evaluation.healthSignals.filter(signal=>signal.subject==='current_pet'&&signal.category===category&&signal.polarity!=='negated');
            if (state.issues[category]?.status === 'open' && own.some(signal=>signal.temporality==='past') &&
                !own.some(signal=>signal.temporality==='current')) mark(category, 'customer_reported_resolved');
        }
    }
    return state;
}

function openBillingContinuation(question, followupKind, state) {
    const q = fold(question);
    if (!['timing', 'evidence', 'billing_detail'].includes(followupKind) ||
        !/\b(?:khoan (?:bi tru|thanh toan)|giao dich vua noi|vu tru tien)\b/.test(q) ||
        /\b(?:don|giao dich|khoan tien) khac\b/.test(q) ||
        state.issues.billing_dispute?.status !== 'open') return null;
    return { topic: 'billing', kind: followupKind, questions: [], requestSent: false };
}

module.exports = { readState, priorTopic, updateState, openBillingContinuation };
