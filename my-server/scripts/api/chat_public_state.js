'use strict';

const { fold } = require('./chat_public_signals.js');
const { publicFacts, isPublicFollowup, storageProjection } = require('./chat_public_context.js');

const ttl = 30 * 60 * 1000;
const topics = ['grooming', 'hotel', 'taxi', 'products'];
const topicKeys = topics.flatMap(topic => [topic, topic + ':1', topic + ':2']);
const categories = ['medical_emergency', 'special_care', 'billing_dispute', 'service_complaint'];
const issueKeys = [...categories, 'billing_dispute:1','billing_dispute:2','service_complaint:1','service_complaint:2'];
const issueReference = /\b(?:don(?: hang)?|giao dich|khoan (?:tien|thanh toan)|lich(?: hen)?|phieu) (?:thu (nhat|hai)|([12]))\b/g;
const issueSlots = text => [...new Set([...text.matchAll(issueReference)].map(match=>match[2]||({nhat:'1',hai:'2'})[match[1]]))];
const returnsToTopic = question => /^(?:quay lai|ve lai|tro lai|con ve)\b/.test(fold(question));
const fresh = (at, now) => Number.isSafeInteger(at) && at <= now && now - at < ttl;
const petSlot = question => ({nhat:'1',hai:'2'})[fold(question).match(/\bbe thu (nhat|hai)\b/)?.[1]];
const serviceIdPattern=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const safeServiceList=ids=>Array.isArray(ids)&&ids.length>=2&&ids.length<=5&&
    ids.every(id=>typeof id==='string'&&serviceIdPattern.test(id))&&new Set(ids).size===ids.length;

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
    for (const key of issueKeys) {
        const issue = value.issues?.[key];
        if (!fresh(issue?.at, now) || !['open', 'customer_reported_resolved'].includes(issue.status) ||
            !/^[a-f0-9-]{36}$/i.test(issue.source)) continue;
        state.issues[key] = { at: issue.at, status: issue.status, source: issue.source };
    }
    if (Object.hasOwn(state.topics, value.active)) state.active = value.active;
    if(fresh(value.offers?.at,now)&&safeServiceList(value.offers.serviceIds)){
        state.offers={at:value.offers.at,serviceIds:[...value.offers.serviceIds]};
    }
    return state;
}

function offeredServiceReply(question,state){
    const selection=fold(question).match(/^(?:(?:the|vay|con) )?(?:(?:chon|xem|hoi) )?(?:cai|goi|lua chon|phuong an) (?:thu (nhat|hai|ba|tu|nam)|([1-5]))(?: (?:thi sao|nhe|a|vay|the nao))?[.!?]*$/);
    if(!selection)return null;
    const slot=Number(selection[2]||({nhat:1,hai:2,ba:3,tu:4,nam:5})[selection[1]]);
    const id=state?.offers?.serviceIds[slot-1];
    return id?{reply:'Bạn có thể mở [gói vừa chọn](/booking?service='+id+') để xem thông tin và điều kiện đặt lịch.',understood:true}:
        {reply:'Bạn cho PawPal tên gói hoặc nhắc lại các lựa chọn đang xem để mình xác định đúng nhé.',understood:false};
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

function updateState(state, { question, context, evaluation, now, requestId, refundLookup, offeredServices }) {
    const facts = publicFacts(question);
    const projection = storageProjection(context);
    const previouslyActive = state.active;
    if(safeServiceList(offeredServices))state.offers={at:now,serviceIds:offeredServices};
    else delete state.offers;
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
    const q = fold(question), references=issueSlots(q), reference=references.length===1?references[0]:null;
    const separateIssue=/\b(?:don|giao dich|khoan tien|lich hen) khac\b/.test(q);
    const keyFor=category=>reference&&['billing_dispute','service_complaint'].includes(category)?category+':'+reference:category;
    const mark = (key, status) => {
        const previous=state.issues[key];
        state.issues[key] = { at: now, status, source: previous?.status==='open'?previous.source:requestId };
    };
    for (const signal of evaluation.riskSignals) {
        if (categories.includes(signal.category) && !(refundLookup && signal.category === 'billing_dispute')) {
            if(['billing_dispute','service_complaint'].includes(signal.category)&&
                (references.length>1||!reference&&separateIssue&&issueKeys.some(key=>key.split(':')[0]===signal.category&&state.issues[key])))continue;
            mark(keyFor(signal.category), 'open');
        }
    }
    const openBilling=issueKeys.filter(key=>key.split(':')[0]==='billing_dispute'&&state.issues[key]?.status==='open');
    const billing=reference?'billing_dispute:'+reference:openBilling.length===1?openBilling[0]:null;
    if (billing&&state.issues[billing]?.status==='open'&&!separateIssue&&references.length<=1&&
        /^(?:(?:minh|toi|em) )?da nhan (?:duoc )?(?:tien hoan|khoan hoan)\b/.test(q)) mark(billing, 'customer_reported_resolved');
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
    const references=issueSlots(q), reference=references[0];
    const open=issueKeys.filter(key=>key.split(':')[0]==='billing_dispute'&&state.issues[key]?.status==='open');
    if (!['timing', 'evidence', 'billing_detail'].includes(followupKind) ||
        !/\b(?:khoan (?:bi tru|thanh toan)|giao dich vua noi|vu tru tien)\b/.test(q) ||
        /\b(?:don|giao dich|khoan tien) khac\b/.test(q) ||
        references.length>1||(reference?!open.includes('billing_dispute:'+reference):open.length!==1)) return null;
    return { topic: 'billing', kind: followupKind, questions: [], requestSent: false };
}

function needsBillingIssueChoice(question,followupKind,state){
    if(!state||!['timing','evidence','billing_detail'].includes(followupKind))return false;
    const q=fold(question);
    return /\b(?:khoan (?:bi tru|thanh toan)|giao dich|vu tru tien)\b/.test(q)&&issueSlots(q).length!==1&&
        issueKeys.filter(key=>key.split(':')[0]==='billing_dispute'&&state.issues[key]?.status==='open').length>1;
}

function beforeNumberedIssues(state){
    const {offers,issues,...other}=state;
    const oldIssues=Object.fromEntries(Object.entries(issues).filter(([key])=>categories.includes(key)));
    if(!offers&&Object.keys(oldIssues).length===Object.keys(issues).length)return null;
    return {...other,issues:oldIssues};
}

module.exports = { readState, priorTopic, updateState, openBillingContinuation, offeredServiceReply, needsBillingIssueChoice, beforeNumberedIssues };
