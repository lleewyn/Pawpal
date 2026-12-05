'use strict';

const { fold } = require('./chat_public_signals.js');
const { publicFacts } = require('./chat_public_context.js');

const services=['grooming','hotel','taxi','unknown'];
const intents=['booking','service_price'];
const schema={type:'object',properties:{service:{type:'string',enum:services},intents:{type:'array',items:{type:'string',enum:intents},maxItems:2},evidence:{type:'string'}},required:['service','intents','evidence']};
const instruction='Phân loại yêu cầu công khai về dịch vụ thú cưng. Chỉ trả về JSON theo schema. Không gọi công cụ, không trả giá, không đặt lịch. Giữ hai ý định nếu khách hỏi cả giá lẫn đặt lịch. Bằng chứng là một đoạn nguyên văn ngắn từ câu hỏi. Dùng unknown và mảng rỗng khi thiếu căn cứ hoặc chủ đề ngoài phạm vi.';

function canClassify(question){
    const q=fold(question);
    return q.length<=500&&!/\b(?:ho so|mat khau|otp|tai khoan|hoan tien|don hang|so du|doanh thu|xem ma)\b/.test(q)&&/\b(?:phi|gia|bao tien|het bao nhieu|dat hen|book|cuoi tuan|dat lich)\b/.test(q);
}

function planFromModel(value,question){
    if(typeof value!=='string'||value.length>1200)return null;
    let data;try{data=JSON.parse(value);}catch{return null;}
    if(!data||!services.includes(data.service)||data.service==='unknown'||!Array.isArray(data.intents)||!data.intents.length||data.intents.length>2||
       data.intents.some(intent=>!intents.includes(intent))||typeof data.evidence!=='string'||data.evidence.length>160||
       Object.keys(data).some(key=>!['service','intents','evidence'].includes(key)))return null;
    const q=fold(question), evidence=fold(data.evidence);
    if(evidence.length<5||!q.includes(evidence))return null;
    const booking=data.intents.includes('booking')&&/\b(?:dat|hen|book)\b/.test(q);
    const price=data.intents.includes('service_price')&&/\b(?:gia|phi|bao tien|bao nhieu)\b/.test(q);
    if(!booking&&!price)return null;
    const {pet,kg,topic,weightConflict}=publicFacts(question);
    if(weightConflict||(services.includes(topic)&&topic!==data.service))return null;
    const bookingGuidance=booking?'Bạn chọn dịch vụ và khung giờ ở [trang đặt lịch](/booking). PawPal chưa xác nhận lịch trống qua chat.':null;
    const asksForTrim=/\b(?:cat tia|tia long|lam gon (?:bo )?long)\b/.test(q);
    const asksForBath=/\btam\b/.test(q);
    const query=data.service==='grooming'&&asksForTrim!==asksForBath?(asksForTrim?'cắt tỉa':'tắm'):null;
    return {bookingGuidance,request:price?{kind:data.service, ...(pet?{pet}:{}), ...(kg?{weight:kg}:{}), ...(query?{query}:{})}:null};
}

module.exports={schema,instruction,canClassify,planFromModel};
