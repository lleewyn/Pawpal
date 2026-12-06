'use strict';

const {evaluateToxicAndSentiment}=require('./chat_moderation.js');
const {needsSupportRequest}=require('./chat_support_boundary.js');
const {publicFacts}=require('./chat_public_context.js');
const fold=text=>text.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/gi,'d').toLowerCase().replace(/\s+/g,' ').trim();
const clock='(?:[01]?\\d|2[0-3])(?:\\s*(?:giờ|h)(?:\\s*[0-5]\\d(?:\\s*phút)?)?|:[0-5]\\d)(?:\\s+(?:sáng|trưa|chiều|tối))?';
const statedTime=new RegExp('(?:^|\\s)(?:lúc|vào(?: lúc)?|khoảng|tầm)\\s+('+clock+')(?![\\p{L}\\p{N}])','iu');
const standaloneTime=new RegExp('^(?:(?:lúc|vào(?: lúc)?|khoảng|tầm)\\s+)?('+clock+')(?:\\s+(?:nay|hôm nay|hôm qua))?(?:,?\\s+cùng một đơn)?[.!?\\s]*$','iu');
const paymentTime=question=>(question.trim().match(statedTime)||question.trim().match(standaloneTime))?.[1];
const sameOrder=question=>/\bcung mot don\b/.test(fold(question));
const differentTransaction=q=>/\b(?:don(?: hang)?|giao dich|khoan (?:tien|thanh toan)) khac\b/.test(q);
const timingQuestion=/\b(?:bao lau (?:(?:moi|thi) )?(?:co ket qua|duoc xu ly|duoc ho tro)|khi nao (?:co ket qua|duoc xu ly))/;
const billingReference=/\b(?:khoan bi tru|bi tru tien|thanh toan hai lan|giao dich vua noi|vu tru tien)\b/;
const vomitingPattern=/^(?:be|cun|meo|cho)(?: nha (?:minh|toi|em))? (?:(?:co|vua|da|bi|van) )?non\b(?! (?:khong|chua)\b)(?: (mot|hai|ba|[1-9]\d?) lan\b)?/;
const notEatingPattern=/\b(?:chua chiu an|chua an|van bo an|van bieng an|van chua chiu an)\b/;

function isNextStepFollowup(question){
 const q=fold(question);
 return q.length<=60&&/^(?:(?:h|gio|bay gio|roi|vay|the|thi|nhu vay|nhu the)\s+)?(?:lam )?sao(?: (?:day|nua|duoc|bay gio|gio|ban|ha|vay|the|chu|ki vay|ky vay))?[?!.\s]*$/.test(q);
}
function followupKind(question,evaluation){
 const q=fold(question);
 if(q.length>220)return null;
 if(/\b(?:da|vua) (?:gui|tao) (?:yeu cau|phieu)\b/.test(q)||/^(?:minh |toi |em )?da gui roi[.?!\s]*$/.test(q))return 'request_sent';
 if(/\b(?:da|vua) co (?:anh giao dich|anh minh chung|bien lai)|\b(?:gui|them) minh chung (?:o dau|the nao)/.test(q))return 'evidence';
 if(timingQuestion.exec(q)?.index===0||/^(?:vay|the) /.test(q)&&timingQuestion.exec(q)?.index===4||
    billingReference.test(q)&&timingQuestion.test(q))return 'timing';
 if(/^(?:be|cun|meo|cho) .*\b(?:non|chua chiu an|chua an|van met|van bo an|van bieng an)\b/.test(q))return 'health_update';
 if(/^(?:(?:minh|toi|em) )?(?:(?:van|dang) )?(?:(?:rat|qua) )?(?:buc xuc|buc minh|buc|tuc gian|tuc)(?: (?:lam|qua))?[.?!\s]*$/.test(q))return 'frustration';
 if(/^(?:(?:vay|the) )?(?:(?:minh|toi|em) (?:van (?:rat )?lo|lo qua|lo qua di|so qua)|(?:minh |toi |em )?nen lam gi (?:bay gio|tiep theo)|(?:minh |toi |em )?nen noi gi voi bac si)[.?!\s]*$/.test(q))return 'concern';
 if(isNextStepFollowup(question))return 'next_step';
 if(standaloneTime.test(question.trim())||evaluation?.riskType==='billing_dispute'&&(paymentTime(question)||sameOrder(question)))return 'billing_detail';
 if(evaluation?.isImplicitlyUpset&&!topicFor(question,evaluation)&&!/\b(?:don(?: hang)?|lich hen|khoan tien|su viec) khac\b/.test(q))return 'unresolved';
 return null;
}

function topicFor(question,evaluation){
 if(evaluation.riskType==='medical_emergency')return 'urgent_health';
 if(evaluation.riskType==='special_care')return 'health';
 if(evaluation.riskType==='billing_dispute')return 'billing';
 if(evaluation.riskType==='service_complaint')return 'service';
 if(needsSupportRequest(question,evaluation))return 'support';
 return null;
}

const isSupportTopic=topic=>['support','billing','service'].includes(topic);
const isHealthTopic=topic=>topic==='health'||topic==='urgent_health';

function continuesTopic(kind,topic){
 if(['concern','frustration','next_step'].includes(kind))return true;
 if(kind==='billing_detail')return topic==='billing';
 if(isSupportTopic(topic))return ['request_sent','evidence','timing','unresolved'].includes(kind);
 return kind==='health_update';
}

function findContinuation(question,evaluation,recent){
 const currentTopic=topicFor(question,evaluation), kind=followupKind(question,evaluation);
 const q=fold(question);
 if(!currentTopic&&!kind||differentTransaction(q))return null;
 // A customer can return to billing after discussing the pet, provided they name that issue.
 if(kind==='timing'&&billingReference.test(q)&&(!currentTopic||currentTopic==='billing'||currentTopic==='support')){
  const priorBilling=recent.find(text=>evaluateToxicAndSentiment(text).riskSignals.some(signal=>signal.category==='billing_dispute'));
  if(priorBilling)return {topic:'billing',kind,questions:[priorBilling],requestSent:false};
 }
 const pet=isHealthTopic(currentTopic)?publicFacts(question):null;
 if(pet?.newPet||pet?.petConflict)return null;
 const pending=[];
 for(const [index,text] of recent.entries()){
  const previousEvaluation=evaluateToxicAndSentiment(text);
  const previousTopic=topicFor(text,previousEvaluation);
  if(previousTopic){
   if(pending.some(item=>!continuesTopic(item,previousTopic)))return null;
   const sameTopic=currentTopic===previousTopic&&(!isSupportTopic(currentTopic)||kind||fold(question)===fold(text));
   const sameHealthThread=isHealthTopic(currentTopic)&&isHealthTopic(previousTopic);
   if(sameHealthThread){
    const previousPet=publicFacts(text);
    if(previousPet.petConflict||pet.pet&&previousPet.pet&&pet.pet!==previousPet.pet)return null;
   }
   const genericSupportFollowup=currentTopic==='support'&&isSupportTopic(previousTopic)&&continuesTopic(kind,previousTopic);
   if(sameTopic||sameHealthThread||genericSupportFollowup||!currentTopic&&continuesTopic(kind,previousTopic)){
    const questions=recent.slice(0,index+1);
    let requestSent=pending.includes('request_sent');
    const health=isHealthTopic(previousTopic);
    if(health||followupKind(text,previousEvaluation)==='billing_detail'){
     for(const earlier of recent.slice(index+1)){
      const evaluation=evaluateToxicAndSentiment(earlier),topic=topicFor(earlier,evaluation);
      const earlierKind=followupKind(earlier,evaluation);
      if(!(health&&isHealthTopic(topic))&&(topic||!continuesTopic(earlierKind,previousTopic)))break;
      if(health)questions.push(earlier);
      requestSent||=earlierKind==='request_sent';
     }
    }
    return {topic:previousTopic,kind,questions,requestSent};
   }
   return null;
  }
  const previousKind=followupKind(text,previousEvaluation);
  if(!previousKind)return null;
  pending.push(previousKind);
 }
 return null;
}

function vomitingDetail(text){
 const match=fold(text).match(vomitingPattern);
 if(!match)return null;
 const count=({mot:'một',hai:'hai',ba:'ba',1:'một'})[match[1]]||match[1];
 return 'nôn'+(count?' '+count+' lần':'');
}

function summarizeHealthSymptoms(questions){
 const vomiting=questions.map(vomitingDetail).find(Boolean);
 const notEating=questions.some(text=>notEatingPattern.test(fold(text)));
 return [vomiting?'đã '+vomiting:null,notEating?'vẫn chưa ăn':null].filter(Boolean).join(' và ');
}

function healthFollowupReply(question,continuation){
 const q=fold(question);
 if(['next_step','concern','frustration'].includes(continuation.kind)){
  const symptoms=summarizeHealthSymptoms(continuation.questions);
  const opening=symptoms?'Bạn vừa nói bé '+symptoms+'. ':'PawPal hiểu bạn đang lo cho bé. ';
  return opening+'Bạn nên liên hệ bác sĩ thú y ngay để được hướng dẫn. Khi gọi, bạn nói rõ các dấu hiệu của bé và thời điểm bắt đầu nhé.';
 }
 let detail='Khi gọi bác sĩ thú y, bạn nói rõ tình trạng của bé hiện tại và những gì đã thay đổi từ lúc bắt đầu.';
 const vomiting=vomitingDetail(question);
 if(vomiting){
  detail='Bạn báo thêm cho bác sĩ là bé đã '+vomiting+'. Nếu nhớ, hãy nói thời điểm bé nôn.';
 }else if(notEatingPattern.test(q)){
  detail='Bạn báo cho bác sĩ biết bé vẫn chưa ăn được như bình thường. Nếu nhớ, hãy nói lần cuối bé ăn hoặc uống là khi nào.';
 }
 return detail+' Nếu chưa liên hệ, bạn gọi bác sĩ thú y để được hướng dẫn cho tình trạng hiện tại của bé nhé.';
}

function supportFollowupReply(question,{kind,requestSent},signedIn){
 const openSupport=signedIn?'mở mục [Hỗ trợ](/user#support)':'[đăng nhập](/login) rồi mở mục Hỗ trợ';
 if(kind==='billing_detail'){
  const time=paymentTime(question),order=sameOrder(question);
  const charge=/\btru tien (?:hai|2) lan\b/.test(fold(question))?'hai khoản trừ':'các giao dịch';
  const detail=order?'Bạn nói '+charge+' thuộc cùng một đơn'+(time?', vào '+time:'')+'. ':time?'Bạn vừa cung cấp mốc '+time+' để đối soát khoản thanh toán. ':'';
  if(requestSent)return detail+'Bạn có thể bổ sung thông tin này vào yêu cầu đã gửi. Để cập nhật, bạn '+openSupport+' nhé.';
  if(!signedIn)return detail+'Bạn có thể gửi sự việc qua mục [Liên hệ](/contact) để nhân viên có thông tin đối soát.';
  return detail+'Bạn chọn đơn liên quan trong mục [Hỗ trợ](/user#support-create) và đính kèm minh chứng nếu có để nhân viên đối soát nhé.';
 }
 if(kind==='request_sent'){
  return 'Bạn có thể '+openSupport+' để xem tình trạng của yêu cầu vừa gửi. Nếu cần gửi thêm thông tin, bạn có thể bổ sung trong cùng yêu cầu khi còn mở nhé. Nhân viên bên mình sẽ kiểm tra và phản hồi sớm nhất cho bạn.';
 }
 if(kind==='evidence'){
  return 'Để gửi minh chứng, bạn '+openSupport+'. Nếu đã có yêu cầu đang mở, bạn bổ sung vào yêu cầu đó để nhân viên xem cùng nội dung trước nhé. Tụi mình sẽ đối soát ngay khi nhận đủ ảnh và chứng từ.';
 }
 if(kind==='timing'){
  return 'PawPal chưa thể xác nhận thời điểm có kết quả cho yêu cầu này. Bạn có thể '+openSupport+' để xem cập nhật nhé. Đội ngũ hỗ trợ sẽ xử lý nhanh nhất có thể theo đúng quy trình.';
 }
 if(kind==='unresolved'){
  return 'Bạn đã báo vấn đề này nhiều lần. Nếu yêu cầu vẫn đang mở, bạn có thể '+openSupport+' để bổ sung lần liên hệ gần nhất vào yêu cầu đó. Bạn đã gửi yêu cầu ở đó chưa?';
 }
 if(requestSent)return 'Bạn có thể '+openSupport+' để theo dõi phản hồi của nhân viên. Nếu cần bổ sung chi tiết, bạn dùng chính yêu cầu đã gửi nhé.';
 return 'Bạn đã gửi yêu cầu trong mục Hỗ trợ chưa? Bạn có thể '+openSupport+' để kiểm tra. Nếu chưa gửi, bạn chọn đơn hàng hoặc lịch hẹn liên quan để gửi thông tin cho nhân viên.';
}

const guestContactReplies=[
 'PawPal hiểu bạn muốn có bước xử lý ngay. Bạn có thể gửi sự việc qua [Liên hệ](/contact) để nhân viên xem trực tiếp, kể cả khi chưa đăng nhập.',
 'Trong mục [Liên hệ](/contact), bạn chỉ cần nêu việc vừa xảy ra và điều bạn muốn PawPal kiểm tra. Có mã đơn hoặc mã lịch thì bạn có thể ghi kèm.',
 'Nếu bạn đã gửi thông tin qua [Liên hệ](/contact), bạn có thể đăng nhập để theo dõi phản hồi trong mục Hỗ trợ. Bạn dùng cùng yêu cầu để bổ sung chi tiết nhé.',
 'Nếu gửi thành công từ mục [Liên hệ](/contact), bạn sẽ thấy mã yêu cầu. Bạn giữ mã đó để tiện theo dõi nhé.',
 'Khi gửi qua [Liên hệ](/contact), bạn điền số điện thoại có thể dùng để nhận phản hồi từ PawPal nhé.'
];
function guestContactReply(recent){
 const replies=recent.filter(message=>message.sender_type==='bot').slice(0,4).map(message=>message.content);
 return guestContactReplies.find(reply=>!replies.includes(reply));
}

module.exports={followupKind,topicFor,isSupportTopic,findContinuation,healthFollowupReply,summarizeHealthSymptoms,supportFollowupReply,guestContactReply};
