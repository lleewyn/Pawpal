'use strict';

const assert=require('node:assert/strict');
const { randomUUID }=require('node:crypto');
const { readFile }=require('node:fs/promises');
const { PGlite }=require(process.env.PAWPAL_PGLITE_MODULE||'@electric-sql/pglite');

async function main(){
    const db=new PGlite();
    try{
        await db.exec('CREATE SCHEMA pawpal_private; CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;');
        const base='my-server/scripts/database/v1/295_public_chat_shared_rate';
        await db.exec(await readFile(base+'.sql','utf8'));
        const ip='a'.repeat(64), fingerprint='b'.repeat(64), conversation=randomUUID();
        const admit=async(c,r=randomUUID(),f=fingerprint)=>{
            const {rows}=await db.query('SELECT public.admit_public_chat_turn($1,$2,$3,$4) AS result',[c,r,ip,f]);
            return rows[0].result;
        };
        const first=randomUUID(), admitted=await admit(conversation,first);
        assert.equal(admitted.status,'admitted');
        assert.equal((await admit(conversation,first)).status,'busy');
        assert.equal((await admit(randomUUID(),first)).status,'conflict');
        assert.equal((await admit(conversation,first,'c'.repeat(64))).status,'conflict');
        await db.query('SELECT public.release_public_chat_turn($1,$2)',[first,admitted.lease]);
        assert.equal((await admit(conversation,first)).status,'admitted');
        for(let index=1;index<10;index++)assert.equal((await admit(conversation)).status,'admitted');
        assert.equal((await admit(conversation)).status,'limited');
        for(let chat=0;chat<5;chat++){
            const other=randomUUID();for(let turn=0;turn<10;turn++)assert.equal((await admit(other)).status,'admitted');
        }
        assert.equal((await admit(randomUUID())).status,'limited');
        await db.exec("UPDATE pawpal_private.public_chat_turn_buckets SET accepted_at=ARRAY[clock_timestamp()-interval '2 minute'];");
        assert.equal((await admit(conversation)).status,'admitted');
        await db.exec('SET ROLE anon;');
        await assert.rejects(admit(conversation),error=>error.code==='42501');
        await db.exec('RESET ROLE;');
        await db.exec(await readFile(base+'.rollback.sql','utf8'));
        assert.equal((await db.query("SELECT to_regclass('pawpal_private.public_chat_turn_requests') AS relation")).rows[0].relation,null);

        // Minimal storage fixtures exercise the new wrappers without installing the entire PawPal schema.
        await db.exec(`CREATE TABLE public.chat_conversation(id uuid PRIMARY KEY,customer_id uuid,guest_session_id uuid);
            CREATE TABLE public.chat_message(id uuid PRIMARY KEY);
            CREATE FUNCTION pawpal_private.chat_media_access(uuid,text,uuid,boolean) RETURNS boolean LANGUAGE sql AS
            $$ SELECT EXISTS(SELECT 1 FROM public.chat_conversation WHERE id=$3 AND customer_id=$1) $$;
            CREATE FUNCTION public.read_public_guest_seed(uuid) RETURNS jsonb LANGUAGE sql AS $$ SELECT '{"recent_questions":[]}'::jsonb $$;
            CREATE FUNCTION public.post_public_chat_message_media(uuid,uuid,timestamptz,uuid,text,text,text,boolean,integer,text,boolean,boolean,uuid[]) RETURNS uuid LANGUAGE sql AS
            $$ INSERT INTO public.chat_message(id) VALUES($1) ON CONFLICT DO NOTHING; SELECT $1 $$;`);
        const owner=randomUUID(), newOwner=randomUUID(), message=randomUUID();
        const statePath='my-server/scripts/database/v1/296_public_chat_context';
        await db.exec(await readFile(statePath+'.sql','utf8'));
        await db.query('INSERT INTO public.chat_conversation(id,customer_id) VALUES($1,$2)',[conversation,owner]);
        const read=async who=>(await db.query('SELECT public.read_public_chat_seed_with_context($1,$2,null) AS seed',[conversation,who])).rows[0].seed;
        const save=(id,state)=>db.query(`SELECT public.post_public_chat_message_with_context($1,$2,now(),$3,null,'test','test',false,2,'test',false,true,'{}',$4::jsonb)`,[id,conversation,owner,state]);
        await save(message,{topic:'grooming',pet:'cat',kg:5});
        assert.deepEqual((await read(owner)).conversation_state,{topic:'grooming',pet:'cat',kg:5});
        await save(message,{topic:'taxi'});
        assert.equal((await read(owner)).conversation_state.topic,'grooming');
        await assert.rejects(save(randomUUID(),{topic:'grooming',raw:'contact data'}),error=>error.code==='22023');
        await assert.rejects(read(newOwner),error=>error.code==='42501');
        await db.query('UPDATE public.chat_conversation SET customer_id=$1 WHERE id=$2',[newOwner,conversation]);
        assert.equal((await read(newOwner)).conversation_state,null);
        await db.exec(await readFile(statePath+'.rollback.sql','utf8'));
        assert.equal((await db.query("SELECT to_regclass('pawpal_private.public_chat_context') AS relation")).rows[0].relation,null);
        console.log('PASS PostgreSQL migrations: shared buckets, replay, expiry, state, ownership and rollback.');
    }finally{await db.close();}
}

main().catch(error=>{console.error(error);process.exitCode=1;});
