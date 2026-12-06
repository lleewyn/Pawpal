'use strict';

const { createInterface } = require('node:readline');

async function main() {
    const counts={turns:0,replayed:0,rejected:0,serverErrors:0,clarifications:0,handoffRequested:0,safety:0,modelCalls:0,modelErrors:0};
    const latency=[];
    for await (const line of createInterface({input:process.stdin,crlfDelay:Infinity})) {
        let row;
        try { row=JSON.parse(line); } catch { continue; }
        if(row?.type!=='pawpal_public_chat_turn'||!Number.isInteger(row.status)||!Number.isFinite(row.durationMs))continue;
        counts.turns++;
        counts.replayed+=Number(row.replayed===true);
        counts.rejected+=Number(row.status>=400&&row.status<500);
        counts.serverErrors+=Number(row.status>=500);
        counts.clarifications+=Number(row.status===200&&row.understood===false);
        counts.handoffRequested+=Number(row.handoffRequested===true);
        counts.safety+=Number(row.safety===true);
        counts.modelCalls+=Number.isSafeInteger(row.modelCalls)?row.modelCalls:0;
        counts.modelErrors+=Number.isSafeInteger(row.modelErrors)?row.modelErrors:0;
        latency.push(row.durationMs);
    }
    latency.sort((a,b)=>a-b);
    const percentile=p=>latency.length?latency[Math.ceil(latency.length*p)-1]:null;
    console.log(JSON.stringify({...counts,latencyMs:{p50:percentile(0.5),p95:percentile(0.95)}},null,2));
}

main().catch(error=>{console.error(error.message);process.exitCode=1;});
