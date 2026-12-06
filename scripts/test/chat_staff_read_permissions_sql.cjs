'use strict';

const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { readFile } = require('node:fs/promises');
const { PGlite } = require(process.env.PAWPAL_PGLITE_MODULE || '@electric-sql/pglite');

const directory = 'my-server/scripts/database/v1/';
const migration = directory + '305_chat_staff_read_permissions';
const benchmarkMigration = directory + '307_chat_benchmark_scenario_expectations';
const extract = (sql, first, last) => sql.slice(sql.indexOf(first), sql.indexOf(last));
async function main() {
    const db = new PGlite();
    const [roles, auxiliary, rules, benchmark] = await Promise.all([
        readFile(directory + '165_admin_fixed_roles.sql', 'utf8'),
        readFile(directory + '142_chat_aux_reads.sql', 'utf8'),
        readFile(directory + '051_admin_chat_rules.sql', 'utf8'),
        readFile(directory + '052_admin_chat_benchmark.sql', 'utf8')
    ]);
    const worker = randomUUID(), admin = randomUUID(), restricted = randomUUID(), blocked = randomUUID();
    const chat = randomUUID(), another = randomUUID(), message = randomUUID(), scenario = randomUUID();
    try {
        await db.exec(`
            CREATE SCHEMA auth; CREATE SCHEMA pawpal_private;
            CREATE ROLE authenticated; CREATE ROLE anon; CREATE ROLE service_role;
            CREATE TABLE auth.users(id uuid PRIMARY KEY,banned_until timestamptz);
            CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS
                $$ SELECT nullif(current_setting('test.actor',true),'')::uuid $$;
            CREATE TABLE staff(id uuid PRIMARY KEY,auth_user_id uuid,employment_status text,must_change_password boolean);
            CREATE TABLE staff_role(staff_id uuid,role_code text);
            CREATE TABLE role_permission(role_code text,permission_code text);
            CREATE TABLE chat_conversation(id uuid PRIMARY KEY,assigned_staff_id uuid,status text,created_at timestamptz,is_urgent boolean,sla_deadline timestamptz);
            CREATE TABLE chat_message(id uuid PRIMARY KEY,conversation_id uuid,sender_type text,content text,raw_content text,created_at timestamptz);
            CREATE TABLE audit_log(staff_id uuid,action text,entity_name text,entity_id uuid,description text,created_at timestamptz DEFAULT now());
            CREATE TABLE chatbot_scenario_matrix(id uuid PRIMARY KEY,expected_sentiment integer,expected_handover boolean,benchmark_status text);
            CREATE TABLE chatbot_knowledge_faq(id uuid PRIMARY KEY,category text,question text,answer text,keywords jsonb,priority integer,is_active boolean,created_at timestamptz,updated_at timestamptz);
        `);
        await db.exec(extract(roles, 'CREATE OR REPLACE FUNCTION pawpal_private.work_actor()', '-- All direct access by staff identities'));
        await db.exec(extract(roles, 'CREATE OR REPLACE FUNCTION public.get_staff_workspace(', 'CREATE OR REPLACE FUNCTION public.perform_staff_service_item('));
        await db.exec(extract(auxiliary, 'CREATE OR REPLACE FUNCTION pawpal_private.admit_chat_aux_read(', 'CREATE OR REPLACE FUNCTION public.read_admin_chat_raw_bounded('));
        await db.exec(extract(rules,'CREATE OR REPLACE FUNCTION public.save_admin_chat_rule(', 'REVOKE INSERT,UPDATE,DELETE'));
        await db.exec(benchmark);
        for (const [id, role, enabled] of [[worker,'STAFF',true],[admin,'ADMIN',true],[restricted,'MANAGER',true],[blocked,'ADMIN',false]]) {
            await db.query('INSERT INTO auth.users VALUES($1,NULL)',[id]);
            await db.query('INSERT INTO staff VALUES($1,$1,$2,false)',[id,enabled?'active':'inactive']);
            await db.query('INSERT INTO staff_role VALUES($1,$2)',[id,role]);
        }
        await db.exec("INSERT INTO role_permission VALUES ('STAFF','work.chat.handle'),('STAFF','chat_message.read'),('STAFF','audit_log.write'),('STAFF','chatbot_scenario_matrix.read'),('STAFF','chatbot_scenario_matrix.write'),('ADMIN','chat_message.read'),('ADMIN','audit_log.write'),('ADMIN','chatbot_scenario_matrix.read'),('ADMIN','chatbot_scenario_matrix.write')");
        await db.exec("INSERT INTO role_permission VALUES ('STAFF','chatbot_knowledge_faq.read'),('STAFF','chatbot_knowledge_faq.write'),('ADMIN','chatbot_knowledge_faq.read'),('ADMIN','chatbot_knowledge_faq.write')");
        await db.exec('GRANT SELECT ON chatbot_knowledge_faq TO authenticated');
        await db.query('INSERT INTO chat_conversation(id,assigned_staff_id) VALUES($1,$2),($3,$4)',[chat,worker,another,admin]);
        const waiting=randomUUID(), urgent=randomUUID();
        await db.query("INSERT INTO chat_conversation(id,status,created_at,is_urgent) VALUES($1,'waiting_agent',now()-interval '2 minutes',false),($2,'waiting_agent',now(),true)",[waiting,urgent]);
        await db.query("INSERT INTO chat_message VALUES($1,$2,'customer','Đã che','Nội dung nguyên văn tổng hợp',now())",[message,chat]);
        await db.query("INSERT INTO chatbot_scenario_matrix VALUES($1,2,false,'passed')",[scenario]);
        const initial=(await db.query('SELECT to_jsonb(s) AS snapshot FROM chatbot_scenario_matrix s')).rows[0].snapshot;
        await db.exec(await readFile(migration + '.sql', 'utf8'));
        await db.exec(await readFile(benchmarkMigration + '.sql', 'utf8'));
        const actor = async id => {
            await db.exec('RESET ROLE');
            await db.query("SELECT set_config('test.actor',$1,false)",[id]);
            await db.exec('SET ROLE authenticated');
        };
        const workspace = (kind,id=chat) => db.query('SELECT public.get_staff_workspace($1,\'\',$2,1) AS payload',[kind,id]);
        const raw = name => db.query('SELECT public.' + name + '($1) AS content',[message]);
        const revise=(sentiment=4)=>db.query('SELECT public.save_chat_benchmark_expectation($1,$2,$3,true)',
            [scenario,JSON.stringify(initial),sentiment]);
        const faqId=randomUUID();
        const faq=(expected,changes,remove=false)=>db.query("SELECT public.save_admin_chat_rule('chatbot_knowledge_faq',$1,$2,$3,$4)",
            [faqId,expected?JSON.stringify(expected):null,JSON.stringify(changes),remove]);
        const readFaq=async()=>(await db.query('SELECT to_jsonb(r) AS snapshot FROM chatbot_knowledge_faq r WHERE id=$1',[faqId])).rows[0]?.snapshot;
        await actor(worker);
        assert.equal((await workspace('messages')).rows[0].payload.items[0].content,'Đã che');
        assert.deepEqual((await workspace('chat_queue',null)).rows[0].payload.items.map(item=>item.id),[urgent,waiting]);
        await assert.rejects(workspace('messages',another),{code:'42501'});
        await assert.rejects(workspace('customers'),{code:'42501'});
        await assert.rejects(workspace('unsupported_kind'),{code:'22023'});
        await assert.rejects(raw('read_admin_chat_raw'),{code:'42501'});
        await assert.rejects(raw('read_admin_chat_raw_bounded'),{code:'42501'});
        await assert.rejects(revise(),{code:'42501'});
        await assert.rejects(faq(null,{question:'Câu thử',answer:'Trả lời thử'}),{code:'42501'});
        await assert.rejects(db.query("SELECT public.save_admin_chat_benchmark('[]')"),{code:'42501'});
        await actor(blocked);
        await assert.rejects(raw('read_admin_chat_raw_bounded'),{code:'42501'});
        await actor(restricted);
        await assert.rejects(raw('read_admin_chat_raw_bounded'),{code:'42501'});
        await actor(admin);
        assert.equal((await raw('read_admin_chat_raw_bounded')).rows[0].content,'Nội dung nguyên văn tổng hợp');
        assert.equal((await raw('read_admin_chat_raw')).rows[0].content,'Nội dung nguyên văn tổng hợp');
        await assert.rejects(revise(7),{code:'22023'});
        await revise();
        await assert.rejects(revise(),{code:'PT409'});
        await assert.rejects(faq(null,{question:'Câu thử',answer:''}),{code:'22023'});
        const newFaq={question:'Quy định đổi giờ',answer:'Khách liên hệ để được hướng dẫn.',category:'booking'};
        await faq(null,newFaq);
        await faq(null,newFaq);
        const firstFaq=await readFaq();
        await faq(firstFaq,{is_active:false});
        await assert.rejects(faq(firstFaq,{answer:'Nội dung cũ'}),{code:'PT409'});
        assert.equal((await readFaq()).is_active,false);
        await faq(await readFaq(),{},true);
        assert.equal(await readFaq(),undefined);
        await db.exec('RESET ROLE');
        const audits=(await db.query("SELECT staff_id,action,entity_id,description::jsonb AS source FROM audit_log WHERE action='CHAT_RAW_READ'")).rows;
        assert.deepEqual(audits,[1,2].map(()=>({staff_id:admin,action:'CHAT_RAW_READ',entity_id:message,source:{conversation_id:chat,message_id:message}})));
        const changed=(await db.query('SELECT * FROM chatbot_scenario_matrix')).rows[0];
        assert.equal(changed.expected_sentiment,4);
        assert.equal(changed.expected_handover,true);
        assert.equal(changed.benchmark_status,'pending');
        assert.equal((await db.query("SELECT count(*)::int AS count FROM audit_log WHERE action='CHAT_BENCHMARK_EXPECTATION'")).rows[0].count,1);
        assert.equal((await db.query("SELECT count(*)::int AS count FROM audit_log WHERE entity_id=$1",[faqId])).rows[0].count,3);
        await db.exec("DELETE FROM role_permission WHERE role_code='STAFF' AND permission_code='work.chat.handle'");
        await actor(worker);
        await assert.rejects(workspace('messages'),{code:'42501'});
        await db.exec('RESET ROLE');
        await db.exec(await readFile(benchmarkMigration + '.rollback.sql', 'utf8'));
        await db.exec(await readFile(migration + '.rollback.sql', 'utf8'));
        await actor(worker);
        assert.equal((await workspace('messages')).rows[0].payload.items.length,1);
        console.log('PASS PostgreSQL shared workspace, assignment, revoked permission, raw and benchmark audit, rollback.');
    } finally {
        await db.close();
    }
}
main().catch(error=>{console.error(error);process.exitCode=1;});
