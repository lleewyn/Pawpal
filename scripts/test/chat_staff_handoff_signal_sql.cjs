'use strict';
const assert=require('node:assert/strict');
const { randomUUID }=require('node:crypto');
const { readFile }=require('node:fs/promises');
const { PGlite }=require(process.env.PAWPAL_PGLITE_MODULE||'@electric-sql/pglite');

async function main(){
    const db=new PGlite(), dir='my-server/scripts/database/v1/';
    const origin=await readFile(dir+'183_safe_realtime_signals.sql','utf8');
    const start=origin.indexOf('CREATE FUNCTION pawpal_private.emit_workspace_signal(');
    const stop=origin.indexOf('DO $$ DECLARE t record;',start);
    const staff=randomUUID(), recipient=randomUUID(), locked=randomUUID(), admin=randomUUID(), customer=randomUUID(), chat=randomUUID();
    try{
        await db.exec(`
            CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
            CREATE SCHEMA auth; CREATE SCHEMA extensions; CREATE SCHEMA pawpal_private;
            CREATE FUNCTION extensions.gen_random_uuid() RETURNS uuid LANGUAGE sql AS $$ SELECT pg_catalog.gen_random_uuid() $$;
            CREATE TABLE auth.users(id uuid PRIMARY KEY,banned_until timestamptz);
            CREATE TABLE staff(id uuid PRIMARY KEY,auth_user_id uuid,employment_status text,must_change_password boolean);
            CREATE TABLE staff_role(staff_id uuid,role_code text);
            CREATE TABLE role_permission(role_code text,permission_code text);
            CREATE TABLE customer(id uuid,auth_user_id uuid);
            CREATE TABLE appointment(id uuid,staff_id uuid,customer_id uuid);
            CREATE TABLE appointment_item(appointment_id uuid,staff_id uuid);
            CREATE TABLE taxi_trip(appointment_id uuid,driver_staff_id uuid);
            CREATE TABLE chat_conversation(id uuid PRIMARY KEY,customer_id uuid,assigned_staff_id uuid,status text,updated_at timestamptz);
            CREATE TABLE chat_message(id uuid PRIMARY KEY,conversation_id uuid,content text);
            CREATE TABLE workspace_signal(auth_user_id uuid PRIMARY KEY,domain text,updated_at timestamptz,revision uuid DEFAULT gen_random_uuid());
        `);
        await db.exec(origin.slice(start,stop));
        await db.exec(`
            CREATE TRIGGER v183_workspace_signal AFTER INSERT OR UPDATE OR DELETE ON chat_conversation FOR EACH ROW EXECUTE FUNCTION pawpal_private.signal_workspace_change();
            CREATE TRIGGER v183_workspace_signal AFTER INSERT OR UPDATE OR DELETE ON chat_message FOR EACH ROW EXECUTE FUNCTION pawpal_private.signal_workspace_change();
            INSERT INTO role_permission VALUES('STAFF','work.chat.handle');
        `);
        for(const [id,role,banned] of [[staff,'STAFF',false],[recipient,'STAFF',false],[locked,'STAFF',true],[admin,'ADMIN',false],[customer,null,false]]){
            await db.query("INSERT INTO auth.users VALUES($1,CASE WHEN $2 THEN now()+interval '1 year' END)",[id,banned]);
            if(role){
                await db.query("INSERT INTO staff VALUES($1,$1,'active',false)",[id]);
                await db.query('INSERT INTO staff_role VALUES($1,$2)',[id,role]);
            }else await db.query('INSERT INTO customer VALUES($1,$1)',[customer]);
        }
        await db.exec(await readFile(dir+'308_chat_waiting_queue_signals.sql','utf8'));
        const checkRecipients=async expected=>{
            const rows=(await db.query('SELECT auth_user_id,domain FROM workspace_signal')).rows;
            assert.deepEqual(rows.map(row=>row.auth_user_id).sort(),[...expected].sort());
            assert.ok(rows.every(row=>row.domain==='chat'));
            await db.exec('TRUNCATE workspace_signal');
        };
        await db.query("INSERT INTO chat_conversation VALUES($1,$2,NULL,'waiting_agent',clock_timestamp())",[chat,customer]);
        await checkRecipients([staff,recipient,customer]);
        await db.query('UPDATE chat_conversation SET updated_at=clock_timestamp() WHERE id=$1',[chat]);
        await checkRecipients([staff,recipient,customer]);
        await db.query("UPDATE chat_conversation SET assigned_staff_id=$2,status='agent_handling' WHERE id=$1",[chat,staff]);
        await checkRecipients([staff,recipient,customer]);
        await db.query("INSERT INTO chat_message VALUES($1,$2,'Nội dung mới')",[randomUUID(),chat]);
        await checkRecipients([staff,customer]);
        await db.exec(await readFile(dir+'308_chat_waiting_queue_signals.rollback.sql','utf8'));
        await db.query("UPDATE chat_conversation SET assigned_staff_id=NULL,status='waiting_agent' WHERE id=$1",[chat]);
        await checkRecipients([staff,customer]);
        console.log('PASS PostgreSQL WAIT-01/03/05/06: opaque queue activity, claimed conversation routing, excluded locked staff, rollback.');
    }finally{await db.close();}
}
main().catch(error=>{console.error(error);process.exitCode=1;});
