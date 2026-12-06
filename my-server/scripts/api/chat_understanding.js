'use strict';
const { redact } = require('./chat_model_privacy.js');
const { fold } = require('./chat_public_signals.js');
const clarification='PawPal chưa hiểu rõ câu hỏi. Bạn vui lòng mô tả thêm vấn đề hoặc dịch vụ cần hỗ trợ.';
function parseCustomerReply(value){
    const invalid={reply:clarification,understood:false,invalid:true};
    if(typeof value!=='string'||Buffer.byteLength(value,'utf8')>16000)return invalid;
    let parsed;try{parsed=JSON.parse(value);}catch{return invalid;}
    if(!parsed||Array.isArray(parsed)||typeof parsed.reply!=='string'||typeof parsed.understood!=='boolean'||
        parsed.schema_version!==undefined&&parsed.schema_version!==1||
        Object.keys(parsed).some(key=>!['reply','understood','schema_version'].includes(key)))return invalid;
    const reply=parsed.reply.trim();
    if(!reply||reply.length>2400||redact(reply)!==reply||/<\/?(?:[a-z]|!)[^>]*>/i.test(reply)||/https?:\/\/|javascript:|data:text/i.test(reply))return invalid;
    // Amounts, live availability and completed operations are rendered by trusted business rules.
    const normalized=fold(reply);
    if(/\d[\d.,]*\s*(?:đồng|đ|vnd|₫|k\b|nghìn|ngàn|triệu)/iu.test(reply)||
        /\b(?:da (?:dat lich|tao don|xac nhan lich|hoan tien|cong diem|tao yeu cau|chuyen hoi thoai)|(?:lich|phong|khung gio) (?:dang )?con trong|(?:san pham|mat hang) (?:dang )?con hang)\b/.test(normalized.replace(/\b(?:chua|khong) xac nhan (?:duoc )?(?:(?:lich|phong|khung gio) (?:dang )?con trong|(?:san pham|mat hang) (?:dang )?con hang)\b/g,'')))return invalid;
    return {reply,understood:parsed.understood};
}
function isUnclearInput(question){return !/[\p{L}\p{N}]/u.test(String(question||''));}
module.exports={parseCustomerReply,isUnclearInput,clarification};
