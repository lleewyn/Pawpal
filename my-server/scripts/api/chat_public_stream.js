'use strict';
function createPublicStream(req,res){
 let started=false,bytes=0;const enabled=req.body?.stream===true&&req.body?.action==='public_send'&&typeof res.write==='function';
 function event(type,data){
  if(!enabled||res.destroyed||res.writableEnded)return;
  if(!started){res.setHeader('Content-Type','text/event-stream; charset=utf-8');res.setHeader('Cache-Control','no-store, no-transform');res.setHeader('X-Accel-Buffering','no');res.flushHeaders?.();started=true;}
  res.write('event: '+type+'\ndata: '+JSON.stringify(data)+'\n\n');
 }
 return {enabled,get started(){return started;},answering(){event('status',{phase:'answering'});},reset(){event('reset',{});},delta(text){if(typeof text!=='string'||!text)return;const size=Buffer.byteLength(text);if(bytes+size>32768)return;bytes+=size;event('delta',{text});},done(data={}){event('done',{ok:true,...data});res.end();},fail(status,error,extra={}){event('error',{ok:false,status,error,...extra});res.end();}};
}
module.exports={createPublicStream};
