'use strict';

const { fold } = require('./chat_public_signals.js');
const { publicFacts } = require('./chat_public_context.js');

const services=['grooming','hotel','taxi','unknown'];
const publicRoutes={
    opening_hours:{cue:/\b(?:mo cua|dong cua|gio (?:lam viec|phuc vu)|may gio (?:mo|dong))\b/,request:{kind:'store'}},
    location:{cue:/\b(?:dia chi cua hang|cua hang (?:nam )?o dau|chi nhanh|dia chi tiem)\b/,request:{kind:'store'}},
    voucher_help:{cue:/\b(?:voucher|uu dai|ma giam gia|khuyen mai)\b/,faq:'PawPal có khuyến mãi dịch vụ không?',topic:'offers'},
    delivery_policy:{cue:/\b(?:giao hang|giao nhan|phi ship|van chuyen)\b/,faq:'Phí giao hàng và phạm vi giao nhận được xác nhận ở đâu?',topic:'delivery'},
    returns_policy:{cue:/\b(?:doi tra|tra hang|hang loi|gui tra(?! (?:lai )?(?:loi|tin nhan|email|tien|khoan tien)\b))\b/,faq:'Tôi muốn đổi trả hàng thì làm thế nào?',topic:'returns'},
    booking_cancel_guidance:{cue:/\b(?:huy (?:lich|hen|buoi hen))\b/,faq:'Tôi có thể hủy lịch không?',topic:'cancel'},
    booking_change_guidance:{cue:/\b(?:(?:doi|dich) (?:lich|buoi hen|(?:ngay|gio) hen)|hen lai)\b/,reply:'Bạn mở [Tra cứu đơn và lịch hẹn](/return-guest) để xem lịch đã đặt, hoặc liên hệ PawPal qua mục [Liên hệ](/contact) để hỏi cách đổi lịch.'}
};
const intents=['booking','service_price','service_preparation',...Object.keys(publicRoutes),'unknown','ambiguous','out_of_scope'];
const cues={
    booking:/\b(?:dat (?:lich|hen|phong)|book|giu (?:cho|lich|suat))\b/,
    service_price:/\b(?:(?<!danh )(?<!chuyen )gia|phi|bao tien|bao nhieu)\b/,
    service_preparation:/\b(?:chuan bi|mang theo|can (?:dem|mang|co) gi|thu tuc)\b/,
    ...Object.fromEntries(Object.entries(publicRoutes).map(([intent,route])=>[intent,route.cue]))
};
const schema={type:'object',properties:{service:{type:'string',enum:services},intents:{type:'array',items:{
    type:'object',properties:{name:{type:'string',enum:intents},evidence:{type:'string'}},required:['name','evidence']
},maxItems:2}},required:['service','intents']};
const instruction='Phân loại nhu cầu công khai về dịch vụ thú cưng, giờ mở cửa, địa chỉ, ưu đãi, giao hàng, đổi trả và hướng dẫn đặt hoặc đổi/hủy lịch. Chỉ trả JSON theo schema. Không thực hiện thao tác. Giữ tối đa hai ý định có căn cứ. Trích nguyên văn một đoạn riêng cho từng ý định. Dùng service unknown khi khách chưa nói dịch vụ hoặc chỉ hỏi thông tin chung. Câu chỉ hỏi giá mà không nêu đối tượng thuộc intent ambiguous. Dùng unknown khi chưa hiểu và out_of_scope khi không liên quan đến PawPal hay chăm sóc thú cưng. Không lấy yêu cầu đã bị phủ định làm ý định.';

function needsPriceScope(question) {
    return /^(?:(?:gia|phi) (?:la )?bao nhieu|bao nhieu tien|het bao nhieu)(?: (?:vay|a|ha|nhi|ta|shop|ad))*[.!?]*$/.test(fold(question));
}

function canClassify(question){
    const q=fold(question);
    return q.length<=500&&!/\b(?:ho so|mat khau|otp|tai khoan|hoan tien|don hang|so du|doanh thu|xem ma)\b/.test(q)&&
        (Object.values(cues).some(pattern=>pattern.test(q))||/\b(?:pawpal|thu cung|dich vu)\b/.test(q));
}

function hasIntentCue(question){
    const q=fold(question);
    return Object.values(cues).some(pattern=>pattern.test(q));
}

function foldIntentEvidence(text){
    // Preserve the distinction between "dùng" and "đừng" before folding accents.
    return fold(text.normalize('NFC').replace(/(?<!\p{L})dùng(?!\p{L})/giu,'sudung'));
}

function groundedIntent(pattern,evidence,question){
    for(const hit of question.matchAll(new RegExp(pattern.source,'g'))){
        const start=question.lastIndexOf(evidence,hit.index);
        if(start<0||start+evidence.length<hit.index+hit[0].length)continue;
        const prefix=question.slice(0,hit.index).split(/[,.!?;]+|\b(?:nhung|tuy nhien)\b/).at(-1);
        // Accentless "dung" can still mean "đừng", except in the phrase "áp dụng".
        if(!/\b(?:khong|chua|(?<!\bap )dung|khoi|thoi)(?: (?:he|muon|can|dinh|hoi|xem|biet|cho|minh|toi|em)){0,6}\s*$/.test(prefix))return true;
    }
    return false;
}

function publicPolicyRoute(intent,question){
    const {cue,...route}=publicRoutes[intent];
    const normalized=foldIntentEvidence(question);
    return groundedIntent(cue,normalized,normalized)?route:null;
}

function planFromModel(value,question){
    if(!canClassify(question))return null;
    if(typeof value!=='string'||value.length>1200)return null;
    let data;try{data=JSON.parse(value);}catch{return null;}
    if(!data||!services.includes(data.service)||!Array.isArray(data.intents)||!data.intents.length||data.intents.length>2||
       Object.keys(data).some(key=>!['service','intents','evidence'].includes(key)))return null;
    const q=foldIntentEvidence(question), evidenceByIntent=new Map();
    for(const item of data.intents){
        // Accept previously recorded classifier output during a rolling upgrade.
        const entry=typeof item==='string'?{name:item,evidence:data.evidence}:item;
        if(!entry||Object.keys(entry).length!==2||!intents.includes(entry.name)||evidenceByIntent.has(entry.name)||
            typeof entry.evidence!=='string'||entry.evidence.length>160)return null;
        const evidence=foldIntentEvidence(entry.evidence);
        if(evidence.length<5||!q.includes(evidence))return null;
        evidenceByIntent.set(entry.name,evidence);
    }
    const names=[...evidenceByIntent.keys()];
    if(data.service==='unknown'&&names.length===1&&!Object.hasOwn(cues,names[0]))return { disposition:names[0] };
    const grounded=intent=>evidenceByIntent.has(intent)&&groundedIntent(cues[intent],evidenceByIntent.get(intent),q);
    const {pet,kg,topic,weightConflict,topicConflict,petConflict,groomingService}=publicFacts(question);
    const validService=!weightConflict&&!topicConflict&&!petConflict&&topic===data.service&&services.includes(topic);
    const booking=validService&&grounded('booking'),price=validService&&grounded('service_price'),preparation=validService&&grounded('service_preparation');
    const routes=names.filter(intent=>Object.hasOwn(publicRoutes,intent)&&grounded(intent)).map(intent=>{
        const {cue,...route}=publicRoutes[intent];
        return route;
    }).filter((route,index,all)=>!route.request||!all.slice(0,index).some(prior=>prior.request?.kind===route.request.kind));
    if(!booking&&!price&&!preparation&&!routes.length)return null;
    const bookingGuidance=booking?'Bạn chọn dịch vụ và khung giờ ở [trang đặt lịch](/booking). PawPal chưa xác nhận lịch trống qua chat.':null;
    return {bookingGuidance,request:price?{kind:data.service, ...(pet?{pet}:{}), ...(kg?{weight:kg}:{}), ...(groomingService?{query:groomingService}:{})}:null,
        ...(preparation?{faq:'Tôi cần chuẩn bị gì trước khi đưa bé đến?'}:{}),...(routes.length?{routes}:{})};
}

function splitPublicRequests(question, plan) {
    const parts=question.trim().split(/\s*(?:;|\?(?=\s+\p{L})|(?:,\s+rồi|\bvà)\s+(?=(?:cửa hàng|tiệm|chi nhánh|phí giao|mã giảm giá|chính sách|đổi lịch|hủy lịch)\b))\s*/iu);
    if(parts.length!==2||parts.some(part=>part.length<8))return null;
    const routes=parts.map(plan);
    if(routes.some(route=>!route||route.relatedFaq||route.bookingGuidance||['private','clarify','safety'].includes(route.topic)||!(route.faq||route.request)))return null;
    if(routes[0].faq&&routes[0].faq===routes[1].faq||routes[0].request?.kind&&routes[0].request.kind===routes[1].request?.kind)return null;
    return routes;
}

module.exports={schema,instruction,canClassify,hasIntentCue,planFromModel,needsPriceScope,splitPublicRequests,publicPolicyRoute};
