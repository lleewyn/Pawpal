'use strict';

const { fold } = require('./chat_public_signals.js');
const member = require('./chat_member.js');

const cues = {
    orders: /\b(?:mon|hang|kien|goi do) (?:toi |minh |em )?(?:da )?mua\b/,
    appointments: /\b(?:buoi|suat|khung) (?:minh |toi |em )?(?:da )?(?:hen|dat)\b/,
    pets: /\b(?:danh sach|thong tin) (?:cua )?(?:may be|cac be|be cung)\b/,
    point_history: /\b(?:diem (?:ra vao|tang giam)|bien dong pawpoint)\b/,
    wallet: /\b(?:phieu giam gia|ma khuyen mai) (?:cua|minh|toi|em)\b/,
    care: /\b(?:tien do|ghi nhan) (?:cham soc|tam say)\b/,
    hotel: /\b(?:dot|ky|luot) (?:gui be|luu tru)\b/,
    taxi: /\b(?:luot|lan) (?:don be|dua be)\b/,
    support: /\b(?:phan anh|vu viec) (?:toi|minh|em) (?:da )?gui\b/
};
const schema = { type:'object', properties:{
    name:{type:'string',enum:[...Object.keys(cues),'unknown','ambiguous']},
    evidence:{type:'string'}
},required:['name','evidence'] };
const instruction = 'Phân loại một yêu cầu tra cứu thuộc tài khoản của chính khách. Chỉ trả JSON theo schema, trích nguyên văn đoạn thể hiện loại dữ liệu cần xem. Chọn unknown hoặc ambiguous nếu không đủ căn cứ. Không xác nhận giao dịch, không thực hiện thao tác, không suy ra mã, tên hoặc dữ kiện không được nêu.';
const ownerCue = /\b(?:cua (?:toi|minh|em)|(?:toi|minh|em) (?:da )?(?:mua|dat|hen|gui)|(?:toi|minh|em) co)\b/;
const unsafe = /\b(?:hoan tien|huy|sua|xoa|doi|cap nhat|nguoi khac|tai khoan khac|mat khau|otp)\b/;

function canClassify(question) {
    const q=fold(question);
    return q.length<=350&&ownerCue.test(q)&&!unsafe.test(q)&&Object.values(cues).some(pattern=>pattern.test(q));
}

function planFromModel(value, question) {
    if(!canClassify(question)||typeof value!=='string'||value.length>800)return null;
    let result;
    try{ result=JSON.parse(value); }catch{ return null; }
    if(!result||Object.keys(result).length!==2||!Object.hasOwn(cues,result.name)||typeof result.evidence!=='string'||result.evidence.length>120)return null;
    const evidence=fold(result.evidence), q=fold(question), index=q.indexOf(evidence), cue=cues[result.name];
    if(index<0||!cue?.test(evidence)||/\b(?:khong|chua|dung) (?:muon |can )?(?:xem |tra |hoi )?$/.test(q.slice(0,index)))return null;
    if(Object.entries(cues).filter(([,pattern])=>pattern.test(q)).length!==1)return null;
    const canonical=member.plan(question);
    if(canonical)return canonical.request?.kind===result.name?canonical:null;
    // Explicit identifiers or time filters must pass the normal member planner.
    if(/\b(?:[a-z]{3}-[a-z0-9-]+|trang \d+|hom |ngay |tuan |thang |nam |ma )|\d/.test(q))return null;
    return { request:{kind:result.name,page:0} };
}

module.exports={schema,instruction,canClassify,planFromModel};
