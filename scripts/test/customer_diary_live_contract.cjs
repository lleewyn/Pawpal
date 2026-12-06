const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync('my-client/pages/user/modules/diary/diary.js','utf8');
function fixture({error=null,appointments=[],logs=[],execution={}}={}){
 const calls=[];
 const db={from(table){const q={select(){return q;},eq(k,v){calls.push([table,k,v]);return q;},in(){return q;},order(){return q;},then(resolve){return Promise.resolve({data:table==='appointment'?appointments:logs,error}).then(resolve);}};return q;},
  async rpc(name,args){calls.push([name,args.p_booking]);return {data:execution};}};
 const stepper={innerHTML:'',classList:{add(){},remove(){}}};
 const document={getElementById:()=>stepper,createElement:()=>({get innerHTML(){return String(this.textContent).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');}})};
 const context={console,window:{SupabaseClient:db},document,
  createCareMediaReader:()=>({read:async rows=>rows.map(row=>({...row,resolved_url:'blob:'+row.id}))}),
  localStorage:{getItem(){throw Error('Business cache must not be read');}}};
 vm.createContext(context);vm.runInContext(source.replace(/^import .*$/gm,'').replace(/^export /gm,''),context);return {context,calls,stepper};
}
test('diary without Cloud appointments is empty and never reads local/JSON data',async()=>{
 const f=fixture();const result=await vm.runInContext("syncPetDiaryFromSupabase({_supabaseId:'11111111-1111-4111-8111-111111111111',userId:'owner'})",f.context);
 assert.equal(result.currentSession,null);assert.equal(result.history.length,0);
 assert.ok(f.calls.some(([t,k,v])=>t==='appointment'&&k==='customer_id'&&v==='owner'));
});
test('diary DB errors reject instead of presenting a fake diary',async()=>{
 const f=fixture({error:new Error('Cloud denied')});await assert.rejects(vm.runInContext("syncPetDiaryFromSupabase({_supabaseId:'11111111-1111-4111-8111-111111111111',userId:'owner'})",f.context),/Cloud denied/);
});
test('diary source has no JSON mock fetching or persistent business-cache reads',()=>{
 const reader=source.slice(source.indexOf('async function syncPetDiaryFromSupabase('),source.indexOf('function mapAppointmentStatus('));
 assert.doesNotMatch(reader,/localStorage|sessionStorage|fetchJsonSafely|seedDemoLogs|DEMO_STAFF/);
 assert.ok(source.includes('if (!activeSession && !targetSessionId)'));
});
test('log without media renders without a broken document URL as an image',()=>{
 const f=fixture();
 const html=vm.runInContext("buildTimelineItemHtml({id:'entry',status:'Bàn giao bé',imageUrls:[],hasAttachments:false},1)",f.context);
 assert.doesNotMatch(html,/<img/);
});
test('completed legacy appointment loads confirmed handover evidence and completes the last step',async()=>{
 const f=fixture({appointments:[{id:'appointment',scheduled_start_at:'2026-12-06T03:00:00Z',appointment_status:'da_hoan_tat'}],
  execution:{records:[{id:'handover',record_type:'handover',customer_confirmation_status:'confirmed',recorded_at:'2026-12-06T04:00:00Z',media:[{id:'photo1'},{id:'photo2'}]}]}});
 const result=await vm.runInContext("syncPetDiaryFromSupabase({_supabaseId:'11111111-1111-4111-8111-111111111111',userId:'owner'})",f.context);
 assert.ok(f.calls.some(([name,id])=>name==='own_service_booking_execution'&&id==='appointment'));
 const [session]=result.history;
 const [handover]=session.timeline;
 assert.deepEqual(Array.from(handover.imageUrls),['blob:photo1','blob:photo2']);
 assert.equal((f.context.buildTimelineItemHtml(handover,1).match(/class="story-photo-wrap/g)||[]).length,2);
 f.context.renderServiceStepper(session);
 assert.match(f.stepper.innerHTML,/stepper-step done[^]*Bàn giao bé/);
 handover.confirmationStatus='pending';
 f.context.renderServiceStepper(session);
 assert.doesNotMatch(f.stepper.innerHTML,/stepper-step done/);
});
test('default pet lookup prioritizes an active booking without reading care logs or images',async()=>{
 const f=fixture({appointments:[{pet_id:'pet-b'}]});
 f.context.getPets=async()=>[{id:'pet-a',userId:'owner'},{id:'pet-b',userId:'owner'}];
 assert.equal(await f.context.getDefaultPetIdToLoad(),'pet-b');
 assert.deepEqual(f.calls,[['appointment','customer_id','owner']]);
});
