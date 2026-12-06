'use strict';

const { fold } = require('./chat_public_signals.js');
const { publicFacts } = require('./chat_public_context.js');

const services=['grooming','hotel','taxi','unknown'];
const intents=['booking','service_price','service_preparation','unknown','ambiguous','out_of_scope'];
const cues={
    booking:/\b(?:dat (?:lich|hen|phong)|book|giu (?:cho|lich|suat))\b/,
    service_price:/\b(?:(?<!danh )(?<!chuyen )gia|phi|bao tien|bao nhieu)\b/,
    service_preparation:/\b(?:chuan bi|mang theo|can (?:dem|mang|co) gi|thu tuc)\b/
};
const schema={type:'object',properties:{service:{type:'string',enum:services},intents:{type:'array',items:{type:'string',enum:intents},maxItems:2},evidence:{type:'string'}},required:['service','intents','evidence']};
const instruction='Phân loại nhu cầu công khai về dịch vụ thú cưng. Chỉ trả JSON theo schema. Không thực hiện thao tác. Giữ tối đa hai ý định có căn cứ và trích một đoạn nguyên văn thể hiện các ý đó. Dùng service unknown khi khách chưa nói dịch vụ. Dùng intent unknown khi chưa hiểu, ambiguous khi có nhiều cách hiểu và out_of_scope khi câu hỏi không liên quan đến PawPal hay chăm sóc thú cưng. Không lấy yêu cầu đã bị phủ định làm ý định.';

function needsPriceScope(question) {
    return /^(?:(?:gia|phi) (?:la )?bao nhieu|bao nhieu tien|het bao nhieu)(?: (?:vay|a|ha|nhi|shop|ad))*[.!?]*$/.test(fold(question));
}

function canClassify(question){
    const q=fold(question);
    return q.length<=500&&!/\b(?:ho so|mat khau|otp|tai khoan|hoan tien|don hang|so du|doanh thu|xem ma)\b/.test(q)&&
        (Object.values(cues).some(pattern=>pattern.test(q))||/\b(?:pawpal|thu cung|dich vu)\b/.test(q));
}

function groundedIntent(pattern,evidence){
    return evidence.split(/[,.!?;]+|\b(?:nhung|tuy nhien)\b/).some(clause=>{
        const hit=pattern.exec(clause);
        if(!hit)return false;
        return !/\b(?:khong|chua|dung|khoi|thoi)(?: (?:he|muon|can|dinh|hoi|xem|biet|cho|minh|toi|em)){0,6}\s*$/.test(clause.slice(0,hit.index));
    });
}

function planFromModel(value,question){
    if(!canClassify(question))return null;
    if(typeof value!=='string'||value.length>1200)return null;
    let data;try{data=JSON.parse(value);}catch{return null;}
    if(!data||!services.includes(data.service)||!Array.isArray(data.intents)||!data.intents.length||data.intents.length>2||
       data.intents.some(intent=>!intents.includes(intent))||typeof data.evidence!=='string'||data.evidence.length>160||
       new Set(data.intents).size!==data.intents.length||
       Object.keys(data).some(key=>!['service','intents','evidence'].includes(key)))return null;
    const q=fold(question), evidence=fold(data.evidence);
    if(evidence.length<5||!q.includes(evidence))return null;
    if(data.service==='unknown'&&data.intents.length===1&&!Object.hasOwn(cues,data.intents[0]))return { disposition:data.intents[0] };
    const {pet,kg,topic,weightConflict,topicConflict,petConflict,groomingService}=publicFacts(question);
    if(weightConflict||topicConflict||petConflict||topic!==data.service||!services.includes(topic))return null;
    const grounded=intent=>data.intents.includes(intent)&&groundedIntent(cues[intent],evidence)&&groundedIntent(cues[intent],q);
    const booking=grounded('booking'),price=grounded('service_price'),preparation=grounded('service_preparation');
    if(!booking&&!price&&!preparation)return null;
    const bookingGuidance=booking?'Bạn chọn dịch vụ và khung giờ ở [trang đặt lịch](/booking). PawPal chưa xác nhận lịch trống qua chat.':null;
    return {bookingGuidance,request:price?{kind:data.service, ...(pet?{pet}:{}), ...(kg?{weight:kg}:{}), ...(groomingService?{query:groomingService}:{})}:null,
        ...(preparation?{faq:'Tôi cần chuẩn bị gì trước khi đưa bé đến?'}:{})};
}

module.exports={schema,instruction,canClassify,planFromModel,needsPriceScope};
