'use strict';
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs');
const { PGlite } = require(process.env.PAWPAL_PGLITE_MODULE || '@electric-sql/pglite');

const migrations = 'my-server/scripts/database/v1/';

async function main() {
    const db = new PGlite();
    try {
        await db.exec(`
            CREATE SCHEMA auth;
            CREATE SCHEMA pawpal_private;
            CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT current_setting('test.actor')::uuid $$;
            CREATE FUNCTION pawpal_private.owns_customer(uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT $1=auth.uid() $$;
            CREATE FUNCTION pawpal_private.evidence_customer(uuid) RETURNS uuid LANGUAGE sql AS $$ SELECT $1 $$;
            CREATE FUNCTION pawpal_private.evidence_admin(uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT false $$;
            CREATE TABLE staff(id uuid, auth_user_id uuid, employment_status text, must_change_password boolean);
            CREATE FUNCTION pawpal_private.has_permission(text) RETURNS boolean LANGUAGE sql
                AS $$ SELECT EXISTS (SELECT 1 FROM staff WHERE auth_user_id=auth.uid()) $$;
            CREATE TABLE sales_order(id uuid PRIMARY KEY, customer_id uuid, order_status text);
            CREATE TABLE sales_order_detail(id uuid PRIMARY KEY, order_id uuid);
            CREATE TABLE appointment(id uuid PRIMARY KEY, customer_id uuid, appointment_status text);
            CREATE TABLE appointment_item(id uuid PRIMARY KEY, appointment_id uuid, status text);
            CREATE TABLE review(id uuid PRIMARY KEY, sales_order_detail_id uuid UNIQUE, appointment_item_id uuid UNIQUE,
                rating integer, review_content text, review_status text NOT NULL DEFAULT 'pending', updated_at timestamptz DEFAULT now());
            CREATE TABLE media_upload_session(id uuid PRIMARY KEY, purpose text, review_id uuid, review_line_id uuid,
                review_kind text, created_by uuid, state text);
            CREATE TABLE media_asset(id uuid PRIMARY KEY, session_id uuid, status text);
            CREATE TABLE review_media(review_id uuid, media_asset_id uuid, display_order integer);
            CREATE TABLE audit_log(id uuid PRIMARY KEY, staff_id uuid, action text, entity_name text, entity_id uuid, description text);
        `);
        const media = fs.readFileSync(migrations + '199_review_media.sql', 'utf8');
        await db.exec(media.slice(media.indexOf('CREATE FUNCTION pawpal_private.review_media_access'), media.indexOf('REVOKE ALL ON FUNCTION')));
        const owner = randomUUID(), order = randomUUID(), booking = randomUUID();
        const salesLine = randomUUID(), serviceLine = randomUUID(), legacyLine = randomUUID(), hiddenLine = randomUUID();
        const legacy = randomUUID(), hidden = randomUUID();
        await db.query("INSERT INTO sales_order VALUES ($1,$2,'completed')", [order, owner]);
        await db.query('INSERT INTO sales_order_detail VALUES ($1,$4),($2,$4),($3,$4)', [salesLine, legacyLine, hiddenLine, order]);
        await db.query("INSERT INTO appointment VALUES ($1,$2,'completed')", [booking, owner]);
        await db.query("INSERT INTO appointment_item VALUES ($1,$2,'completed')", [serviceLine, booking]);
        await db.query("INSERT INTO review(id,sales_order_detail_id,rating,review_status) VALUES ($1,$2,4,'pending'),($3,$4,2,'hidden')", [legacy, legacyLine, hidden, hiddenLine]);
        await db.exec(fs.readFileSync(migrations + '299_publish_reviews_without_required_comment.sql', 'utf8'));
        const read = async id => (await db.query('SELECT review_status,review_content,updated_at::text FROM review WHERE id=$1', [id])).rows[0];
        assert.equal((await read(legacy)).review_status, 'published');
        assert.equal((await read(hidden)).review_status, 'hidden');

        await db.query("SELECT set_config('test.actor',$1,false)", [owner]);
        const cases = [
            { kind: 'sales', transaction: order, line: salesLine, fn: 'submit_own_sales_reviews' },
            { kind: 'service', transaction: booking, line: serviceLine, fn: 'submit_own_service_reviews' }
        ];
        for (const entry of cases) {
            const review = randomUUID(), session = randomUUID(), asset = randomUUID();
            const send = async details => (await db.query(`SELECT public.${entry.fn}($1,$2::jsonb) AS ids`, [entry.transaction, JSON.stringify([details])])).rows[0].ids;
            const raw = { id: review, line_id: entry.line, rating: 5 };
            await assert.rejects(() => send({ ...raw, rating: 0 }), /invalid_review_line/);
            await assert.rejects(() => send({ ...raw, content: 'x'.repeat(3001) }), /invalid_review_line/);
            await assert.rejects(() => send({ ...raw, media_asset_ids: [asset] }), /review_media_forbidden/);
            assert.equal(await read(review), undefined);
            await db.query("INSERT INTO media_upload_session VALUES ($1,'review_image',$2,$3,$4,$5,'verified')", [session, review, entry.line, entry.kind, owner]);
            await db.query("INSERT INTO media_asset VALUES ($1,$2,'verified')", [asset, session]);
            const details = { ...raw, content: entry.kind === 'sales' ? undefined : ' \t\n ', media_asset_ids: [asset] };
            assert.deepEqual(await send(details), [review]);
            assert.equal((await read(review)).review_content, null);
            assert.equal((await read(review)).review_status, 'published');
            assert.deepEqual(await send({ ...details, content: null }), [review]);
            assert.equal((await db.query('SELECT count(*)::int AS count FROM review_media WHERE review_id=$1', [review])).rows[0].count, 1);
            entry.review = review;
        }

        const admin = randomUUID();
        await db.query("INSERT INTO staff VALUES ($1,$2,'active',false)", [randomUUID(), admin]);
        await db.query("SELECT set_config('test.actor',$1,false)", [admin]);
        const serviceReview = cases[1].review;
        const changeVisibility = async status => db.query(
            'SELECT public.moderate_admin_service_review($1,$2,$3,$4,$5)',
            [randomUUID(), serviceReview, (await read(serviceReview)).updated_at, status, 'Xử lý nội dung']
        );
        await assert.rejects(() => changeVisibility('pending'), /invalid_review_moderation/);
        await changeVisibility('hidden');
        assert.equal((await read(serviceReview)).review_status, 'hidden');
        await changeVisibility('published');
        assert.equal((await read(serviceReview)).review_status, 'published');
        console.log('PASS rating-only and photo submissions publish atomically, retries stay idempotent, and moderation controls visibility.');
    } finally {
        await db.close();
    }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
