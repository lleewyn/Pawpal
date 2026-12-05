// Active public API: replay uses an idempotent transaction with the same request ID.
const {test}=require('node:test'),assert=require('node:assert/strict');
const {createHandler}=require('../../api/admin-chat.js');
const chat='10000000-0000-4000-8000-000000000001',requestId='20000000-0000-4000-8000-000000000002';
async function replay({owner='A',priorOwner='auth-A',priorChat=chat,priorText='pending question'}={}){
 const reads=[],writes=[];let models=0;
 const service={auth:{getUser:async()=>({data:{user:{id:'auth-'+owner}}})},rpc:async(...args)=>{writes.push(args);return {data:{replayed:true}};},from(table){
  reads.push(table);const value=table==='customer'?{id:owner}:table==='chat_conversation'?{id:chat,customer_id:'A',status:'resolved',updated_at:'2026-10-28T01:00:00Z'}:table==='chat_message'?{conversation_id:priorChat,raw_content:priorText,sender_account_id:priorOwner,sender_guest_session_id:null}:null;
  const q={select:()=>q,eq:()=>q,maybeSingle:async()=>({data:value})};return q;
 }};
 const handler=createHandler({serviceClient:service,enableSharedPublicRate:true,generateReply:async()=>{models++;throw Error('unexpected_ai');}}),res={statusCode:200,setHeader(){},status(n){this.statusCode=n;return this;},json(body){this.body=body;return this;}};
 await handler({method:'POST',headers:{authorization:'Bearer offline'},socket:{remoteAddress:'replay-'+Math.random()},body:{action:'public_send',conversationId:chat,requestId,question:'pending question'}},res);
 return {res,reads,writes,models};
}
test('acknowledged send replays after conversation closes with the same ID and no new answer',async()=>{const r=await replay();assert.equal(r.res.statusCode,200);assert.equal(r.res.body.replayed,true);assert.equal(r.models,0);assert.equal(r.writes.length,1);assert.equal(r.writes[0][0],'post_public_chat_message_media');assert.equal(r.writes[0][1].p_id,requestId);assert.equal(r.writes[0][1].p_reply,null);assert.deepEqual(r.reads,['customer','chat_conversation','chat_message']);});
test('reused request ID with different content/conversation/actor conflicts without write',async()=>{for(const options of [{priorText:'other'},{priorChat:'30000000-0000-4000-8000-000000000003'},{priorOwner:'auth-B'}]){const r=await replay(options);assert.equal(r.res.statusCode,409);assert.equal(r.models,0);assert.equal(r.writes.length,0);}});
test('different owner is denied before probing request history',async()=>{const r=await replay({owner:'B'});assert.equal(r.res.statusCode,403);assert.ok(!r.reads.includes('chat_message'));assert.equal(r.writes.length,0);assert.equal(r.models,0);});
test('shared admission precedes expensive work and is released for an unsuccessful save',async()=>{
 const calls=[],lease='30000000-0000-4000-8000-000000000003';
 const service={auth:{getUser:async()=>({data:{user:{id:'auth-A'}}})},from(table){const q={select:()=>q,eq:()=>q,maybeSingle:async()=>({data:table==='customer'?{id:'A'}:table==='chat_conversation'?{id:chat,customer_id:'A',status:'bot_handling',updated_at:'now'}:null})};return q;},async rpc(name,args){
  calls.push([name,args]);
  if(name==='admit_public_chat_turn')return {data:{status:'admitted',lease}};
  if(name==='read_public_chat_rules')return {data:{profanity:[],sentiment:[]}};
  if(name==='post_public_chat_message_media')return {error:{code:'PT409'}};
  if(name==='release_public_chat_turn')return {data:null};
  assert.fail(name);
 }};
 const handler=createHandler({serviceClient:service,enableSharedPublicRate:true});
 const res={statusCode:200,setHeader(){},status(n){this.statusCode=n;return this;},json(body){this.body=body;return this;}};
 await handler({method:'POST',headers:{authorization:'Bearer offline'},socket:{remoteAddress:'192.0.2.101'},body:{action:'public_send',conversationId:chat,requestId,question:'Xin chào PawPal'}},res);
 assert.equal(res.statusCode,409);
 assert.deepEqual(calls.map(([name])=>name),['admit_public_chat_turn','read_public_chat_rules','post_public_chat_message_media','release_public_chat_turn']);
 assert.match(calls[0][1].p_ip_hash,/^[a-f0-9]{64}$/);
 assert.match(calls[0][1].p_fingerprint,/^[a-f0-9]{64}$/);
 assert.deepEqual(calls.at(-1)[1],{p_request:requestId,p_lease:lease});
});
