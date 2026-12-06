'use strict';
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {readFile}=require('node:fs/promises');
const {PGlite}=require(process.env.PAWPAL_PGLITE_MODULE||'@electric-sql/pglite');
const root='my-server/scripts/database/v1/';

async function main(){
 const db=new PGlite();
 try{
  await db.exec(`CREATE SCHEMA auth; CREATE SCHEMA pawpal_private;
   CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
   CREATE TABLE auth.users(id uuid PRIMARY KEY,banned_until timestamptz);
   CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('test.actor',true),'')::uuid$$;
   CREATE TABLE staff(id uuid PRIMARY KEY,auth_user_id uuid,employment_status text,must_change_password boolean);
   CREATE TABLE staff_role(staff_id uuid,role_code text); CREATE TABLE role_permission(role_code text,permission_code text);
   CREATE TABLE customer(id uuid PRIMARY KEY,contact_email text);
   CREATE TABLE customer_profile(customer_id uuid,full_name text); CREATE TABLE customer_phone(id uuid,customer_id uuid,phone_number text,is_primary boolean);
   CREATE TABLE chat_conversation(id uuid PRIMARY KEY,customer_id uuid,guest_session_id uuid,status text,assigned_staff_id uuid,created_at timestamptz DEFAULT now(),updated_at timestamptz,
    is_urgent boolean DEFAULT false,sentiment_level integer DEFAULT 2,sentiment_trend text,ai_summary text,internal_note text,sla_deadline timestamptz);
   CREATE TABLE chat_message(id uuid PRIMARY KEY,conversation_id uuid,sender_type text,content text,created_at timestamptz DEFAULT now(),is_toxic boolean DEFAULT false);
   CREATE TABLE chat_asset(id uuid PRIMARY KEY,message_id uuid REFERENCES chat_message(id));
   CREATE TABLE audit_log(id uuid PRIMARY KEY,staff_id uuid,action text,entity_name text,entity_id uuid,description text);
   CREATE FUNCTION pawpal_private.admit_chat_panel_read() RETURNS void LANGUAGE plpgsql AS $$BEGIN END$$;
   CREATE FUNCTION pawpal_private.chat_customer_can_handoff(uuid) RETURNS boolean LANGUAGE sql AS $$SELECT $1 IS NOT NULL$$;
  `);
  const roles=await readFile(root+'165_admin_fixed_roles.sql','utf8');
  await db.exec(roles.slice(roles.indexOf('CREATE OR REPLACE FUNCTION pawpal_private.work_actor()'),roles.indexOf('-- All direct access by staff identities')));
  const inbox=await readFile(root+'229_chat_member_handoff.sql','utf8');
  await db.exec(inbox.slice(inbox.indexOf('CREATE OR REPLACE FUNCTION public.get_admin_chat_inbox_page('),inbox.lastIndexOf('NOTIFY pgrst')));
  await db.exec(`GRANT USAGE ON SCHEMA auth TO authenticated;
   GRANT SELECT ON chat_conversation,chat_message,customer,customer_profile,customer_phone TO authenticated;
   INSERT INTO role_permission SELECT 'ADMIN',unnest(ARRAY['chat_conversation.read','chat_conversation.write','chat_message.read','customer_profile.read','customer_phone.read','customer.read','audit_log.write']);
   INSERT INTO role_permission VALUES ('STAFF','work.chat.handle'),('STAFF','chat_conversation.write'),('STAFF','chat_conversation.read'),('STAFF','audit_log.write');`);
  const admin=randomUUID(), staff=randomUUID();
  for(const [id,role] of [[admin,'ADMIN'],[staff,'STAFF']]){
   await db.query('INSERT INTO auth.users VALUES($1,NULL)',[id]);await db.query("INSERT INTO staff VALUES($1,$1,'active',false)",[id]);await db.query('INSERT INTO staff_role VALUES($1,$2)',[id,role]);
  }
  const guest=randomUUID(), member=randomUUID(), assigned=randomUUID(), message=randomUUID(), asset=randomUUID(), version='2026-12-01T00:00:00Z';
  await db.query("INSERT INTO chat_conversation(id,customer_id,guest_session_id,status,assigned_staff_id,updated_at) VALUES($1,NULL,$1,'bot_handling',NULL,$4),($2,$2,NULL,'waiting_agent',NULL,$4),($3,NULL,$3,'agent_handling',$5,$4)",[guest,member,assigned,version,staff]);
  await db.query("INSERT INTO chat_message(id,conversation_id,sender_type,content) VALUES($1,$2,'guest','Nội dung khách gửi')",[message,guest]);
  await db.query('INSERT INTO chat_asset VALUES($1,$2)',[asset,message]);
  await db.exec(await readFile(root+'310_archive_guest_chat.sql','utf8'));
  const actor=async id=>{await db.exec('RESET ROLE');await db.query("SELECT set_config('test.actor',$1,false)",[id]);await db.exec('SET ROLE authenticated');};
  const page=async filter=>(await db.query("SELECT public.get_admin_chat_inbox_view('',$1,1) AS result",[filter])).rows[0].result;
  const archive=async(id,request=randomUUID(),at=version)=>(await db.query('SELECT public.archive_admin_guest_chat($1,$2,$3) AS receipt',[request,id,at])).rows[0].receipt;
  await actor(staff); await assert.rejects(archive(guest),{code:'42501'});
  await actor(admin);
  assert.equal((await page('all')).total,3);
  await assert.rejects(archive(guest,randomUUID(),'2026-11-01T00:00:00Z'),{code:'PT409'});
  for(const ineligible of [member,assigned])await assert.rejects(archive(ineligible),{code:'PT409',message:'guest_chat_archive_unavailable'});
  const request=randomUUID();
  assert.equal(await archive(guest,request),request);
  assert.equal(await archive(guest,request),request);
  assert.equal((await page('all')).total,2);
  const archived=await page('archived');
  assert.equal(archived.counts.archived,1);
  assert.equal(archived.rows[0].id,guest);
  assert.equal(archived.rows[0].status,'closed');
  assert.equal(archived.rows[0].latest_message.content,'Nội dung khách gửi');
  await db.exec('RESET ROLE');
  assert.equal((await db.query('SELECT message_id FROM chat_asset WHERE id=$1',[asset])).rows[0].message_id,message);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM audit_log')).rows[0].n,1);
  await db.exec(await readFile(root+'310_archive_guest_chat.rollback.sql','utf8'));
  await actor(admin);
  assert.equal((await page('all')).rows.find(row=>row.id===guest).status,'closed');
  await assert.rejects(page('archived'),{code:'22023'});
  console.log('PASS PostgreSQL guest archive: role and assignment scope, stale revision, replay, inbox filters, retained history and rollback.');
 }finally{await db.close();}
}
main().catch(error=>{console.error(error);process.exitCode=1;});
