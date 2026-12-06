'use strict';

const { fold } = require('./chat_public_signals.js');

const topics={grooming:/\b(?:spa|grooming|tam(?: ve sinh)?|cat tia|may say)\b/,hotel:/\b(?:hotel|khach san|luu tru|qua dem)\b/,taxi:/\b(?:taxi|dua don|dua ruoc)\b/,products:/\b(?:san pham|sku|pate|hat cho|hat meo)\b/};
const suggestions={grooming:'Tắm cắt tỉa, chuẩn bị trước khi đưa bé đến',hotel:'Lưu trú khách sạn thú cưng',taxi:'Dịch vụ đưa đón thú cưng',products:'Sản phẩm PawPal'};
const privateTopic=/\b(?:so du|ho so|mat khau|ma otp|so tai khoan|doanh thu|don hang cua|diem cua)\b/;
const asksForOptions=/^(?:(?:vay|the)[, ]+)?(?:phuong an (?:tiep theo|nao|khac)|co (?:cach|lua chon) nao khac|cu the (?:la sao|la gi|lam the nao))\b/;
const priceQuestion=/\b(?:gia|phi|bao nhieu|chi phi)\b/;
const trimQuestion=/\b(?:cat tia|tia long|lam gon (?:bo )?long)\b/;
const newPet=/\b(?:be (?:khac|thu (?:hai|ba|tu))|(?:gio|bay gio|con) (?:minh |toi |em )?(?:muon )?(?:dat |hoi |tu van )?[^,.!?;]{0,35}\bcho be)\b/;

function isPublicFollowup(question){
    const q=fold(question);
    return q.length<=150&&!privateTopic.test(q)&&(
        asksForOptions.test(q)||/^(?:(?:vay|the|neu|quay lai|ve lai|tro lai|con ve)(?:\s|$)|(?:be |cho )?(?:meo|cun|cho|\d+(?:[.,]\d+)?\s*kg)\b|(?:khong phai )?\d+(?:[.,]\d+)?\s*kg\b|(?:con )?be thu (?:nhat|hai)\b|gia bao nhieu|bao nhieu|con bao nhieu|gio sao)/.test(q)
    );
}

function publicFacts(question){
    const q=fold(question);
    const handover=newPet.exec(q);
    const petDetails=handover?q.slice(handover.index):q;
    const weightDetails=petDetails.replace(/\b(?:khong phai|khong con|khong den) \d{1,3}(?:[.,]\d{1,2})?\s*kg\b/g,'');
    const weights=[...new Set(Array.from(weightDetails.matchAll(/\b(\d{1,3}(?:[.,]\d{1,2})?)\s*kg\b/g),m=>Number(m[1].replace(',','.'))).filter(kg=>kg>0&&kg<=200))];
    const serviceText=q.replace(/\b(?:tam su|tam trang|an tam|yen tam|quan tam)\b/g,'');
    const trim=trimQuestion.test(serviceText), bath=/\btam\b/.test(serviceText);
    const matchedTopics=Object.keys(topics).filter(name=>topics[name].test(serviceText)||(name==='grooming'&&trim));
    const topic=matchedTopics[0];
    const isCat=/\b(?:meo|cat)\b/.test(petDetails.replace(/\bcat tia\b/g,''));
    const isDog=/\b(?:cun|dog|cho con|cho lon|cho nho)\b/.test(petDetails)||!handover&&/chó|cún/iu.test(question);
    const concern=/\b(?:so tieng may say|so may say|so tieng on)\b/.test(q)?'dryer_anxiety':/\b(?:nhut nhat|so stress|khong hop tac|lan dau di spa)\b/.test(q)?'handling_anxiety':undefined;
    return {topic:concern&&!topic?'grooming':topic,topicConflict:matchedTopics.length>1,petConflict:isCat&&isDog,newPet:Boolean(handover),pet:isCat!==isDog?(isCat?'cat':'dog'):undefined,
        kg:weights.length===1?weights[0]:undefined,weightConflict:weights.length>1,concern,asksPrice:priceQuestion.test(q),
        groomingService:topic==='grooming'&&trim!==bath?(trim?'cắt tỉa':'tắm'):undefined};
}

function buildSafeConversationContext(question,recent=[],{recentConversation=true,emotion=[],status,stored}={}){
    const q=fold(question),current=publicFacts(question),previous=[];
    if(current.topicConflict||current.petConflict)return null;
    let oldestIsFollowup=true;
    if(recentConversation&&isPublicFollowup(question))for(const text of recent.slice(0,4)){
        if(typeof text!=='string'||privateTopic.test(fold(text))){oldestIsFollowup=false;break;}
        const facts=publicFacts(text);
        if(facts.topicConflict||facts.petConflict||current.topic&&facts.topic&&current.topic!==facts.topic){oldestIsFollowup=false;break;}
        previous.push(facts);
        if(facts.topic||!isPublicFollowup(text)){oldestIsFollowup=false;break;}
    }
    const explicitReturn=Boolean(stored?.explicitPet)||/^(?:quay lai|ve lai|tro lai|con ve)\b/.test(q)&&current.topic===stored?.topic;
    if(explicitReturn)previous.length=0;
    if(recentConversation&&isPublicFollowup(question)&&(explicitReturn||oldestIsFollowup&&!current.topic)&&stored&&Object.hasOwn(topics,stored.topic))previous.push({
        topic:stored.topic,pet:['cat','dog'].includes(stored.pet)?stored.pet:undefined,
        kg:Number.isFinite(stored.kg)&&stored.kg>0&&stored.kg<=200?stored.kg:undefined,
        concern:['dryer_anxiety','handling_anxiety'].includes(stored.concern)?stored.concern:undefined,
        groomingService:stored.grooming==='bath'?'tắm':stored.grooming==='trim'?'cắt tỉa':undefined,
        asksPrice:stored.price===true
    });
    const sources=[current,...previous];
    const activeTopic=sources.find(facts=>facts.topic)?.topic;
    if(!activeTopic)return null;
    // On a species change the previous pet's weight must not be carried over.
    const reset=stored?.explicitPet&&explicitReturn?-1:sources.findIndex(facts=>facts.newPet);
    const petRun=reset<0?sources:sources.slice(0,reset+1);
    const pet=petRun.find(facts=>facts.pet)?.pet;
    const petBoundary=petRun.findIndex(facts=>facts.pet&&facts.pet!==pet);
    const petSources=petBoundary<0?petRun:petRun.slice(0,petBoundary).filter(facts=>facts===current||facts.pet===pet);
    const weightSource=petSources.find(facts=>facts.kg||facts.weightConflict);
    const kg=weightSource?.kg;
    const concern=petSources.find(facts=>facts.concern)?.concern;
    const intents=[];
    if(/\b(?:dat lich|dat phong)\b/.test(q))intents.push('booking');
    if(current.asksPrice||(current.kg||current.pet)&&!current.concern&&previous.some(facts=>facts.asksPrice))intents.push('service_price');
    if(!intents.length)intents.push('consultation');
    const tone=concern||emotion.includes('anxious')?'anxious':emotion.includes('disappointed')||emotion.includes('angry')?'upset':'neutral';
    let focus;
    if(activeTopic==='grooming'&&concern&&asksForOptions.test(q))focus='service_options';
    else if(concern&&/\b(?:khong the tiep tuc|khong tiep tuc|van hoang|van so|van khong hop tac)\b/.test(q))focus='if_service_stops';
    const groomingService=activeTopic==='grooming'?sources.find(facts=>facts.groomingService)?.groomingService:undefined;
    return {schema_version:1,active_topic:activeTopic,active_intents:intents,confirmed_facts:{...(pet?{pet_type:pet}:{}),...(kg?{weight_kg:kg}:{}),...(concern?{concern}:{}),...(groomingService?{grooming_service:groomingService}:{})},
        pending_slots:intents.includes('service_price')&&!kg?['weight_kg']:[],tone_hint:tone,...(focus?{focus}:{}),handoff_state:['waiting_agent','agent_handling'].includes(status)?'staff':'bot'};
}

function contextFaqQuery(state){
    if(!state)return null;
    if(state.focus==='service_options')return 'Nếu bé không hợp tác khi sử dụng dịch vụ thì sao?';
    if(state.confirmed_facts.concern)return 'Khi bé không hợp tác lúc tắm sấy hoặc sợ tiếng máy sấy thì xử lý thế nào?';
    return suggestions[state.active_topic];
}

function storageProjection(state){
    if(!state)return null;
    const {pet_type:pet,weight_kg:kg,concern}=state.confirmed_facts;
    return {topic:state.active_topic,pet,kg,concern};
}

module.exports={isPublicFollowup,publicFacts,buildSafeConversationContext,contextFaqQuery,storageProjection};
