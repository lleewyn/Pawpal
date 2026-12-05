'use strict';

const { fold } = require('./chat_public_signals.js');

const topics={grooming:/\b(?:spa|grooming|tam(?: ve sinh)?|cat tia|may say)\b/,hotel:/\b(?:hotel|khach san|luu tru|qua dem)\b/,taxi:/\b(?:taxi|dua don|dua ruoc)\b/,products:/\b(?:san pham|sku|pate|hat cho|hat meo)\b/};
const suggestions={grooming:'Tắm cắt tỉa, chuẩn bị trước khi đưa bé đến',hotel:'Lưu trú khách sạn thú cưng',taxi:'Dịch vụ đưa đón thú cưng',products:'Sản phẩm PawPal'};
const privateTopic=/\b(?:so du|ho so|mat khau|ma otp|so tai khoan|doanh thu|don hang cua|diem cua)\b/;
const asksForOptions=/^(?:(?:vay|the)[, ]+)?(?:phuong an (?:tiep theo|nao|khac)|co (?:cach|lua chon) nao khac|cu the (?:la sao|la gi|lam the nao))\b/;
const priceQuestion=/\b(?:gia|phi|bao nhieu|chi phi)\b/;
const trimQuestion=/\b(?:cat tia|tia long|lam gon (?:bo )?long)\b/;

function isPublicFollowup(question){
    const q=fold(question);
    return q.length<=150&&!privateTopic.test(q)&&(
        asksForOptions.test(q)||/^(?:(?:vay|the|neu)(?:\s|$)|(?:be |cho )?(?:meo|cun|cho|\d+(?:[.,]\d+)?\s*kg)\b|gia bao nhieu|bao nhieu|con bao nhieu|gio sao)/.test(q)
    );
}

function publicFacts(question){
    const q=fold(question);
    const weights=[...new Set(Array.from(q.matchAll(/\b(\d{1,3}(?:[.,]\d{1,2})?)\s*kg\b/g),m=>Number(m[1].replace(',','.'))).filter(kg=>kg>0&&kg<=200))];
    const serviceText=q.replace(/\b(?:tam su|tam trang|an tam|yen tam|quan tam)\b/g,'');
    const trim=trimQuestion.test(serviceText), bath=/\btam\b/.test(serviceText);
    const topic=Object.keys(topics).find(name=>topics[name].test(serviceText))||(trim?'grooming':undefined);
    const isCat=/\b(?:meo|cat)\b/.test(q.replace(/\bcat tia\b/g,'')),isDog=/chó|cún/iu.test(question)||/\b(?:cun|dog|cho con|cho lon|cho nho)\b/.test(q);
    const concern=/\b(?:so tieng may say|so may say|so tieng on)\b/.test(q)?'dryer_anxiety':/\b(?:nhut nhat|so stress|khong hop tac|lan dau di spa)\b/.test(q)?'handling_anxiety':undefined;
    return {topic:concern&&!topic?'grooming':topic,pet:isCat!==isDog?(isCat?'cat':'dog'):undefined,
        kg:weights.length===1?weights[0]:undefined,weightConflict:weights.length>1,concern,asksPrice:priceQuestion.test(q),
        groomingService:topic==='grooming'&&trim!==bath?(trim?'cắt tỉa':'tắm'):undefined};
}

function buildSafeConversationContext(question,recent=[],{recentConversation=true,emotion=[],status,stored}={}){
    const q=fold(question),current=publicFacts(question),previous=[];
    let oldestIsFollowup=true;
    if(recentConversation&&isPublicFollowup(question))for(const text of recent.slice(0,4)){
        if(typeof text!=='string'||privateTopic.test(fold(text))){oldestIsFollowup=false;break;}
        const facts=publicFacts(text);
        if(current.topic&&facts.topic&&current.topic!==facts.topic){oldestIsFollowup=false;break;}
        previous.push(facts);
        if(facts.topic||!isPublicFollowup(text)){oldestIsFollowup=false;break;}
    }
    if(recentConversation&&isPublicFollowup(question)&&oldestIsFollowup&&!current.topic&&stored&&Object.hasOwn(topics,stored.topic))previous.push({
        topic:stored.topic,pet:['cat','dog'].includes(stored.pet)?stored.pet:undefined,
        kg:Number.isFinite(stored.kg)&&stored.kg>0&&stored.kg<=200?stored.kg:undefined,
        concern:['dryer_anxiety','handling_anxiety'].includes(stored.concern)?stored.concern:undefined
    });
    const sources=[current,...previous];
    const activeTopic=sources.find(facts=>facts.topic)?.topic;
    if(!activeTopic)return null;
    const pet=sources.find(facts=>facts.pet)?.pet;
    // On a species change the previous pet's weight must not be carried over.
    const petChanged=current.pet&&previous.some(facts=>facts.pet&&facts.pet!==current.pet);
    const kg=current.kg||(!petChanged&&!current.weightConflict?previous.find(facts=>facts.kg&&(!pet||!facts.pet||facts.pet===pet))?.kg:undefined);
    const concern=petChanged?current.concern:sources.find(facts=>facts.concern)?.concern;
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
