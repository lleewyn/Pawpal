'use strict';

const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { readFile } = require('node:fs/promises');
const { PGlite } = require(process.env.PAWPAL_PGLITE_MODULE || '@electric-sql/pglite');

async function main() {
    const db = new PGlite();
    const migration = 'my-server/scripts/database/v1/303_public_chat_state_v2';
    const waitingMigration = 'my-server/scripts/database/v1/304_public_chat_waiting_reply';
    const issuesMigration = 'my-server/scripts/database/v1/306_public_chat_numbered_issues';
    try {
        await db.exec([
            'CREATE SCHEMA pawpal_private; CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;',
            "CREATE TABLE public.chat_conversation(id uuid PRIMARY KEY,customer_id uuid,guest_session_id uuid,status text DEFAULT 'bot_handling',updated_at timestamptz DEFAULT clock_timestamp(),sla_deadline timestamptz DEFAULT clock_timestamp()+interval '5 minutes');",
            'CREATE TABLE public.chat_message(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),conversation_id uuid REFERENCES chat_conversation(id),sender_type text,content text,is_toxic boolean,sentiment_score integer,metadata jsonb,created_at timestamptz);',
            'CREATE FUNCTION pawpal_private.chat_media_access(uuid,text,uuid,boolean) RETURNS boolean LANGUAGE sql AS $$ SELECT EXISTS(SELECT 1 FROM public.chat_conversation WHERE id=$3 AND ((customer_id IS NOT NULL AND customer_id=$1) OR (customer_id IS NULL AND guest_session_id::text=$2))); $$;',
            "CREATE FUNCTION public.read_public_chat_seed_with_context(uuid,uuid,text) RETURNS jsonb LANGUAGE sql AS $$ SELECT '{\"recent_questions\":[]}'::jsonb; $$;",
            'CREATE FUNCTION public.post_public_chat_message_media(uuid,uuid,timestamptz,uuid,text,text,text,boolean,integer,text,boolean,boolean,uuid[]) RETURNS uuid LANGUAGE plpgsql AS $$ BEGIN',
            "IF NOT pawpal_private.chat_media_access($4,$5,$2,false) THEN RAISE EXCEPTION 'denied' USING ERRCODE='42501'; END IF;",
            "INSERT INTO public.chat_message(id,conversation_id,sender_type,content,created_at) VALUES($1,$2,'customer',$7,clock_timestamp()) ON CONFLICT DO NOTHING;",
            "IF FOUND THEN IF NOT EXISTS(SELECT 1 FROM chat_conversation WHERE id=$2 AND updated_at=$3) THEN RAISE EXCEPTION 'stale' USING ERRCODE='PT409'; END IF;",
            "UPDATE chat_conversation SET updated_at=clock_timestamp(),status=CASE WHEN $11 THEN 'waiting_agent' ELSE status END WHERE id=$2;",
            'END IF; RETURN $1; END $$;',
            'CREATE FUNCTION public.set_public_chat_mode(uuid,text) RETURNS void LANGUAGE sql AS $$ UPDATE public.chat_conversation SET status=$2,updated_at=clock_timestamp() WHERE id=$1 AND status<>$2; $$;'
        ].join('\n'));
        await db.exec(await readFile(migration + '.sql', 'utf8'));
        await db.exec(await readFile(waitingMigration + '.sql', 'utf8'));
        await db.exec(await readFile(issuesMigration + '.sql', 'utf8'));
        await db.exec([
            'ALTER TABLE public.chat_message ADD COLUMN sender_account_id uuid;',
            'CREATE TABLE public.staff(full_name text,auth_user_id uuid);',
            'CREATE TABLE public.chat_feedback(conversation_id uuid);',
            "CREATE FUNCTION pawpal_private.has_permission(text) RETURNS boolean LANGUAGE sql AS $$ SELECT current_setting('pawpal.test_staff',true)='yes'; $$;",
            'CREATE FUNCTION pawpal_private.admit_chat_server_read() RETURNS void LANGUAGE plpgsql AS $$ BEGIN RETURN; END $$;',
            'CREATE FUNCTION pawpal_private.admit_chat_history_read() RETURNS void LANGUAGE plpgsql AS $$ BEGIN RETURN; END $$;'
        ].join('\n'));
        const dir='my-server/scripts/database/v1/';
        const publicRead=await readFile(dir+'144_public_chat_history_budget.sql','utf8');
        const adminRead=await readFile(dir+'053_admin_chat_history.sql','utf8');
        const boundedRead=await readFile(dir+'139_chat_large_message_parts.sql','utf8');
        await db.exec(publicRead.slice(publicRead.indexOf('CREATE OR REPLACE'),publicRead.indexOf('CREATE OR REPLACE FUNCTION public.read_public_chat_part')));
        await db.exec(adminRead.slice(adminRead.indexOf('CREATE OR REPLACE'),adminRead.indexOf('REVOKE ALL')));
        await db.exec(boundedRead.slice(boundedRead.indexOf('CREATE OR REPLACE FUNCTION public.get_admin_chat_messages_bounded'),
            boundedRead.indexOf('CREATE OR REPLACE FUNCTION public.read_admin_chat_message_part')));
        const owner=randomUUID(), other=randomUUID(), chat=randomUUID(), guestChat=randomUUID(), guest=randomUUID();
        await db.query("INSERT INTO chat_conversation(id,customer_id,status) VALUES($1,$2,'waiting_agent')",[chat,owner]);
        await db.query('INSERT INTO chat_conversation(id,guest_session_id) VALUES($1,$2)',[guestChat,guest]);
        const request=randomUUID(), state={version:2,active:'grooming:1',topics:{'grooming:1':{at:Date.now(),pet:'cat',kg:5}},
            issues:{medical_emergency:{at:Date.now(),status:'open',source:request},billing_dispute:{at:Date.now(),status:'open',source:request}}};
        const at=(await db.query('SELECT updated_at::text AS at FROM chat_conversation WHERE id=$1',[chat])).rows[0].at;
        const send=(id,value,actor=owner)=>db.query("SELECT public.post_public_chat_message_v2($1,$2,$3,$4,null,'synthetic','synthetic',false,6,null,false,true,'{}',$5,'pet')",
            [id,chat,at,actor,JSON.stringify(value)]);
        await assert.rejects(send(randomUUID(),state,other),{code:'42501'});
        await assert.rejects(send(randomUUID(),{...state,topics:{grooming:{at:Date.now(),phone:'not allowed'}}}),{code:'22023'});
        assert.equal((await db.query('SELECT count(*)::int AS count FROM chat_message')).rows[0].count,0);
        await send(request,state);
        await send(request,{...state,topics:{}});
        await assert.rejects(send(randomUUID(),state),{code:'PT409'});
        const events=(await db.query("SELECT sender_type,content,metadata FROM chat_message WHERE metadata->>'type'='public_safety_notice'")).rows;
        assert.equal(events.length,1);
        assert.equal(events[0].sender_type,'system');
        assert.equal(events[0].metadata.request_id,request);
        assert.match(events[0].content,/Cảnh báo an toàn từ PawPal/);
        const customerPage=(await db.query('SELECT read_public_chat_page($1) AS result',[chat])).rows[0].result.messages;
        assert.equal(customerPage.find(row=>row.sender_type==='system').content,events[0].content);
        assert.deepEqual(customerPage.find(row=>row.sender_type==='system').metadata,{});
        await db.exec("SET pawpal.test_staff='no'");
        await assert.rejects(db.query('SELECT get_admin_chat_messages_bounded($1)',[chat]),{code:'42501'});
        await db.exec("SET pawpal.test_staff='yes'");
        const adminPage=(await db.query('SELECT get_admin_chat_messages_bounded($1) AS result',[chat])).rows[0].result.messages;
        assert.equal(adminPage.find(row=>row.sender_type==='system').content,events[0].content);
        const seed=async(actor,id=chat,hash=null)=>(await db.query('SELECT read_public_chat_seed_v2($1,$2,$3) AS data',[id,actor,hash])).rows[0].data;
        assert.deepEqual((await seed(owner)).state_v2,state);
        await assert.rejects(seed(other),{code:'42501'});
        await assert.rejects(seed(null,guestChat,'wrong'),{code:'42501'});
        assert.equal((await seed(null,guestChat,guest)).state_v2,null);
        await db.query("SELECT set_public_chat_mode_v2($1,$2,null,'bot_handling')",[chat,owner]);
        await db.query("SELECT set_public_chat_mode_v2($1,$2,null,'waiting_agent')",[chat,owner]);
        await db.query("SELECT set_public_chat_mode_v2($1,$2,null,'waiting_agent')",[chat,owner]);
        const summaries=(await db.query("SELECT content FROM chat_message WHERE metadata->>'type'='public_issue_summary'")).rows;
        assert.equal(summaries.length,1);
        assert.match(summaries[0].content,/sức khỏe khẩn cấp, thanh toán/);
        const twoIssues={...state,issues:{'billing_dispute:1':state.issues.billing_dispute,'billing_dispute:2':state.issues.billing_dispute}};
        await db.query('SELECT pawpal_private.validate_public_chat_state_v2($1)',[JSON.stringify(twoIssues)]);
        assert.equal((await db.query('SELECT pawpal_private.public_chat_issue_labels($1) AS summary',[JSON.stringify(twoIssues)])).rows[0].summary,'thanh toán (2)');
        const offered={...state,offers:{at:Date.now(),serviceIds:[randomUUID(),randomUUID()]}};
        await db.query('SELECT pawpal_private.validate_public_chat_state_v2($1)',[JSON.stringify(offered)]);
        await assert.rejects(db.query('SELECT pawpal_private.validate_public_chat_state_v2($1)',
            [JSON.stringify({...offered,offers:{...offered.offers,serviceIds:[randomUUID(),'not a public service ID']}})]),{code:'22023'});
        const queuedRequest=randomUUID();
        const beforeReply=(await db.query('SELECT updated_at::text AS at,sla_deadline::text AS deadline FROM chat_conversation WHERE id=$1',[chat])).rows[0];
        const queuedSend=(id,actor=owner,version=2,at=beforeReply.at)=>db.query(
            "SELECT post_public_chat_waiting_reply($1,$2,$3,$4,null,'Phản ánh','Phản ánh',false,2,'Hướng dẫn gửi phản ánh.',false,true,'{}',$5,$6)",
            [id,chat,at,actor,JSON.stringify(state),version]);
        await assert.rejects(queuedSend(randomUUID(),other),{code:'42501'});
        await queuedSend(queuedRequest);
        await queuedSend(queuedRequest);
        const afterReply=(await db.query('SELECT updated_at::text AS at,status,sla_deadline::text AS deadline FROM chat_conversation WHERE id=$1',[chat])).rows[0];
        assert.equal(afterReply.status,'waiting_agent');
        assert.equal(afterReply.deadline,beforeReply.deadline);
        await queuedSend(randomUUID(),owner,0,afterReply.at);
        assert.equal((await db.query("SELECT count(*)::int AS count FROM chat_message WHERE metadata->>'request_id'=$1",[queuedRequest])).rows[0].count,1);
        assert.equal((await db.query("SELECT count(*)::int AS count FROM chat_message WHERE metadata->>'type'='public_issue_summary'")).rows[0].count,1);
        const claimed=(await db.query("UPDATE chat_conversation SET status='agent_handling',updated_at=clock_timestamp() WHERE id=$1 RETURNING updated_at::text AS at",[chat])).rows[0];
        await assert.rejects(queuedSend(randomUUID(),owner,2,claimed.at),{code:'PT409'});
        await queuedSend(queuedRequest);
        await db.query("UPDATE pawpal_private.public_chat_state_v2 SET expires_at=now()-interval '1 second' WHERE conversation_id=$1",[chat]);
        assert.equal((await seed(owner)).state_v2,null);
        await db.exec('SET ROLE authenticated');
        await assert.rejects(seed(owner),{code:'42501'});
        await assert.rejects(queuedSend(randomUUID()),{code:'42501'});
        await db.exec('RESET ROLE');
        await db.exec(await readFile(issuesMigration + '.rollback.sql','utf8'));
        await assert.rejects(db.query('SELECT pawpal_private.validate_public_chat_state_v2($1)',[JSON.stringify(twoIssues)]),{code:'22023'});
        await db.exec(await readFile(waitingMigration + '.rollback.sql','utf8'));
        await assert.rejects(queuedSend(randomUUID()),{code:'42883'});
        await db.exec(await readFile(migration + '.rollback.sql','utf8'));
        assert.equal((await db.query("SELECT count(*)::int AS count FROM chat_message WHERE metadata->>'type'='public_safety_notice'")).rows[0].count,1);
        console.log('PASS PostgreSQL state v2 and waiting replies: ownership, replay, staff takeover, retained queue, expiry and migration rollback.');
    } finally {
        await db.close();
    }
}

main().catch(error => { console.error(error); process.exitCode=1; });
