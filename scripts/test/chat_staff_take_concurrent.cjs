'use strict';

const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { mkdtemp, readFile, realpath, rm } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const migrations = 'my-server/scripts/database/v1/';
const patch = migrations + '309_chat_staff_take_waiting_only';
const revision = '2026-12-06T01:00:00Z';
function section(sql, start, end) {
    const first = sql.indexOf(start), last = sql.indexOf(end, first + 1);
    assert.ok(first >= 0 && last > first, `Missing SQL fixture segment ${start}`);
    return sql.slice(first, last);
}

async function setup(db) {
    await db.query(`
        CREATE SCHEMA auth; CREATE SCHEMA pawpal_private;
        CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
        CREATE TABLE auth.users(id uuid PRIMARY KEY, banned_until timestamptz);
        CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
            SELECT nullif(current_setting('test.actor',true),'')::uuid
        $$;
        CREATE TABLE staff(id uuid PRIMARY KEY, auth_user_id uuid UNIQUE, employment_status text, must_change_password boolean);
        CREATE TABLE staff_role(staff_id uuid PRIMARY KEY, role_code text);
        CREATE TABLE role_permission(role_code text, permission_code text);
        CREATE TABLE chat_conversation(id uuid PRIMARY KEY, status text, assigned_staff_id uuid, updated_at timestamptz, internal_note text);
        CREATE TABLE chat_message(id uuid PRIMARY KEY, conversation_id uuid, sender_type text, sender_account_id uuid, content text, is_toxic boolean, sentiment_score integer);
        CREATE TABLE audit_log(id uuid PRIMARY KEY, staff_id uuid, action text, entity_name text, entity_id uuid, description text);
        CREATE TABLE appointment(id uuid PRIMARY KEY, staff_id uuid);
        CREATE TABLE appointment_item(appointment_id uuid, staff_id uuid);
        CREATE TABLE taxi_trip(appointment_id uuid, driver_staff_id uuid);
    `);
    const roles = await readFile(migrations + '165_admin_fixed_roles.sql','utf8');
    await db.query(await readFile(migrations + '046_admin_chat_operations.sql','utf8'));
    await db.query(section(roles, 'CREATE OR REPLACE FUNCTION pawpal_private.work_actor()', '-- All direct access by staff identities'));
    await db.query(`CREATE TABLE pawpal_private.work_rpc_catalog(name text PRIMARY KEY, permission_code text NOT NULL);
        INSERT INTO pawpal_private.work_rpc_catalog VALUES ('act_admin_chat','work.chat.handle');`);
    await db.query(section(roles, 'CREATE OR REPLACE FUNCTION pawpal_private.work_rpc_permission(', '-- Adapt reviewed business transactions'));
    await db.query(section(roles, 'DO $$ DECLARE f record; definition text; arglist text;', '-- The existing guarded account workflow'));
    await db.query(`INSERT INTO role_permission VALUES ('STAFF','work.chat.handle'),
        ('ADMIN','chat_conversation.read'),('ADMIN','chat_conversation.write'),('ADMIN','chat_message.write'),('ADMIN','audit_log.write');`);
}

async function waitsOnLock(db,pid) {
    const deadline = Date.now()+2000;
    while (Date.now()<deadline) {
        if ((await db.query('SELECT cardinality(pg_blocking_pids($1))>0 AS blocked',[pid])).rows[0].blocked) return true;
        await new Promise(resolve=>setTimeout(resolve,20));
    }
    return false;
}

async function verify(db, first, second) {
    const addActor = async role => {
        const id = randomUUID();
        await db.query('INSERT INTO auth.users VALUES ($1,NULL)',[id]);
        await db.query("INSERT INTO staff VALUES ($1,$1,'active',false)",[id]);
        await db.query('INSERT INTO staff_role VALUES ($1,$2)',[id,role]);
        return id;
    };
    const worker = await addActor('STAFF'), other = await addActor('STAFF'), admin = await addActor('ADMIN');
    const conversation = async (status, assigned = null) => {
        const id = randomUUID();
        await db.query('INSERT INTO chat_conversation VALUES ($1,$2,$3,$4,NULL)',[id,status,assigned,revision]);
        return id;
    };
    const actor = async (client, id) => {
        await client.query('RESET ROLE');
        await client.query("SELECT set_config('test.actor',$1,false)",[id]);
        await client.query('SET ROLE authenticated');
    };
    const take = async (client, id, request = randomUUID(), version = revision) =>
        (await client.query("SELECT public.act_admin_chat($1,$2,$3,'take','') AS receipt",[request,id,version])).rows[0].receipt;

    await actor(first,worker);
    await actor(second,other);
    const waiting = await conversation('waiting_agent'), request = randomUUID();
    assert.equal(await take(first,waiting,request),request,'TAKE-01');
    assert.equal(await take(first,waiting,request),request,'A lost acknowledgement can be retried');
    await assert.rejects(take(first,await conversation('bot_handling')),{code:'42501',message:'staff_chat_take_unavailable'},'TAKE-02');
    await assert.rejects(take(second,waiting,request),{code:'PT409',message:'chat_request_conflict'});
    for (const [status, owner] of [['agent_handling',other],['agent_handling',worker],['waiting_agent',other],['waiting_agent',worker],['resolved',null],['closed',null],['completed',null],['blocked',null],[null,null]]) {
        await assert.rejects(take(first,await conversation(status,owner)),{code:'42501',message:'staff_chat_take_unavailable'},`Unavailable status or owner ${status} ${owner}`);
    }
    const permission = await conversation('waiting_agent');
    await db.query("DELETE FROM role_permission WHERE role_code='STAFF' AND permission_code='work.chat.handle'");
    await assert.rejects(take(first,permission),{code:'42501',message:'work_access_forbidden'},'TAKE-08');
    await assert.rejects(take(first,waiting,request),{code:'42501',message:'work_access_forbidden'},'Replay still requires permission');
    await db.query("INSERT INTO role_permission VALUES ('STAFF','work.chat.handle')");
    await assert.rejects(take(first,permission,randomUUID(),'2026-01-01T00:00:00Z'),{code:'PT409',message:'chat_changed'});

    await actor(first,admin);
    const forAdmin = await conversation('bot_handling'), adminRequest = randomUUID();
    assert.equal(await take(first,forAdmin,adminRequest),adminRequest,'TAKE-09');
    await assert.rejects(take(first,await conversation('waiting_agent',other)),{code:'42501',message:'chat_assigned_to_other'});
    await assert.rejects(take(first,await conversation('closed')),{code:'PT409',message:'chat_not_open'});

    await actor(first,worker);
    const contested = await conversation('waiting_agent'), winning = randomUUID();
    const pid = (await second.query('SELECT pg_backend_pid() AS pid')).rows[0].pid;
    await first.query('BEGIN');
    assert.equal(await take(first,contested,winning),winning);
    const competing = assert.rejects(take(second,contested),{code:'PT409',message:'chat_changed'},'TAKE-10');
    let blocked = false;
    try {
        blocked = await waitsOnLock(db,pid);
        await first.query('COMMIT');
    } finally {
        await first.query('ROLLBACK');
        await competing;
    }
    assert.ok(blocked,'The second request hit the first transaction’s row lock');

    const permissionRequest = randomUUID();
    await db.query('BEGIN');
    await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,46))',[permissionRequest]);
    const pending = assert.rejects(take(second,permission,permissionRequest),{code:'42501',message:'work_access_forbidden'});
    try {
        assert.ok(await waitsOnLock(db,pid),'Staff passed the initial check and waited on the request lock');
        await db.query("DELETE FROM role_permission WHERE role_code='STAFF' AND permission_code='work.chat.handle'");
        await db.query('COMMIT');
    } catch (error) {
        await db.query('ROLLBACK');
        await pending.catch(()=>{});
        throw error;
    }
    await pending;
    await db.query("INSERT INTO role_permission VALUES ('STAFF','work.chat.handle')");
    assert.equal((await db.query('SELECT status FROM chat_conversation WHERE id=$1',[permission])).rows[0].status,'waiting_agent');
    assert.deepEqual((await db.query('SELECT assigned_staff_id,status FROM chat_conversation WHERE id=$1',[contested])).rows,
        [{assigned_staff_id:worker,status:'agent_handling'}]);
    for (const [id, receipt, assignee] of [[waiting,request,worker],[forAdmin,adminRequest,admin],[contested,winning,worker]]) {
        assert.deepEqual((await db.query('SELECT id,staff_id,action FROM audit_log WHERE entity_id=$1',[id])).rows,
            [{id:receipt,staff_id:assignee,action:'CHAT_ADMIN_OPERATION'}]);
        assert.deepEqual((await db.query('SELECT id,sender_type FROM chat_message WHERE conversation_id=$1',[id])).rows,
            [{id:receipt,sender_type:'system'}]);
    }
    assert.equal((await db.query('SELECT count(*)::int AS count FROM audit_log')).rows[0].count,3);
    await db.query(await readFile(patch + '.rollback.sql','utf8'));
    const oldPolicy = await conversation('bot_handling'), rollbackRequest = randomUUID();
    assert.equal(await take(first,oldPolicy,rollbackRequest),rollbackRequest,'Rollback restores the previous rule');
    await db.query(await readFile(patch + '.sql','utf8'));
    await assert.rejects(take(first,await conversation('bot_handling')),{code:'42501',message:'staff_chat_take_unavailable'});
}

async function main() {
    const modulePath = require.resolve('embedded-postgres',{paths:[process.env.PAWPAL_PG_MODULE_ROOT || __dirname]});
    const {default: EmbeddedPostgres} = await import(pathToFileURL(modulePath).href);
    const root = await realpath(tmpdir());
    const directory = await mkdtemp(path.join(root,'pawpal-staff-take-'));
    const port = await new Promise((resolve,reject)=>{
        const socket=require('node:net').createServer();
        socket.once('error',reject).listen(0,'127.0.0.1',()=>{const {port}=socket.address();socket.close(error=>error?reject(error):resolve(port));});
    });
    const logs = [], pg = new EmbeddedPostgres({databaseDir:path.join(directory,'db'), user:'postgres', password:randomUUID(), port,
        persistent:true, initdbFlags:['--encoding=UTF8','--locale=C'], postgresFlags:['-h','127.0.0.1','-c','statement_timeout=5000'],
        onLog:value=>logs.push(String(value)), onError:value=>logs.push(String(value))});
    const clients = [];
    let started = false;
    try {
        await pg.initialise();
        await pg.start();
        started = true;
        for (let index=0;index<3;index++) {
            const client=pg.getPgClient();
            await client.connect();
            clients.push(client);
        }
        const [db, first, second] = clients;
        await setup(db);
        if (!process.argv.includes('--without-migration')) await db.query(await readFile(patch + '.sql','utf8'));
        await verify(db,first,second);
        console.log('PASS PostgreSQL TAKE-01–10: direct RPC, two independent staff connections, replay, audit, and rollback.');
    } catch (error) {
        if (!started) console.error(logs.slice(-5).join('\n'));
        throw error;
    } finally {
        await Promise.allSettled(clients.map(client=>client.end()));
        if (started) await pg.stop();
        const resolved = await realpath(directory);
        if (path.dirname(resolved) === root && path.basename(resolved).startsWith('pawpal-staff-take-')) await rm(resolved,{recursive:true});
    }
}

main().catch(error=>{console.error(error);process.exitCode=1;});
