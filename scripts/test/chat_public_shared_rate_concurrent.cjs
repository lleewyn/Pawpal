'use strict';

const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { mkdtemp, readFile, realpath, rm } = require('node:fs/promises');
const { createServer } = require('node:net');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

async function localPort() {
    const server = createServer();
    await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    return port;
}

async function run() {
    const modulePath = require.resolve('embedded-postgres', { paths: [process.env.PAWPAL_PG_MODULE_ROOT || __dirname] });
    const { default: EmbeddedPostgres } = await import(pathToFileURL(modulePath).href);
    const tempRoot = await realpath(tmpdir());
    const directory = await mkdtemp(path.join(tempRoot, 'pawpal-postgres-test-'));
    const port = await localPort();
    const logs = [];
    const pg = new EmbeddedPostgres({
        databaseDir: path.join(directory, 'database'), user: 'postgres', password: randomUUID(), port,
        authMethod: 'scram-sha-256', persistent: true,
        postgresFlags: ['-h', '127.0.0.1', '-c', 'max_connections=12', '-c', 'shared_buffers=16MB'],
        onLog: value => logs.push(String(value)), onError: value => logs.push(String(value))
    });
    const dbPath = 'my-server/scripts/database/v1/295_public_chat_shared_rate';
    const clients = [];
    let started = false;
    try {
        await pg.initialise();
        await pg.start();
        started = true;
        for (let index = 0; index < 2; index++) {
            const client = pg.getPgClient();
            await client.connect();
            clients.push(client);
        }
        const [first, second] = clients;
        await first.query('CREATE SCHEMA pawpal_private; CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;');
        await first.query(await readFile(dbPath + '.sql', 'utf8'));
        const ip = '1'.repeat(64), fingerprint = 'a'.repeat(64), conversation = randomUUID();
        const admit = async (client, chat, request = randomUUID(), source = ip) =>
            (await client.query('SELECT public.admit_public_chat_turn($1,$2,$3,$4) AS value', [chat, request, source, fingerprint])).rows[0].value;
        const request = randomUUID();
        await first.query('BEGIN');
        const winner = await admit(first, conversation, request);
        const duplicate = admit(second, conversation, request);
        await first.query('COMMIT');
        assert.equal(winner.status, 'admitted');
        assert.equal((await duplicate).status, 'busy');
        await second.query('SELECT public.release_public_chat_turn($1,$2)', [request, winner.lease]);
        assert.equal((await admit(second, conversation, request)).status, 'admitted');
        const runBatch = async client => {
            const results = [];
            for (let i = 0; i < 8; i++) results.push((await admit(client, conversation)).status);
            return results;
        };
        const batch = (await Promise.all([runBatch(first), runBatch(second)])).flat();
        assert.equal(batch.filter(status => status === 'admitted').length, 9);
        assert.equal(batch.filter(status => status === 'limited').length, 7);
        await first.query(await readFile(dbPath + '.rollback.sql', 'utf8'));
        const { rows } = await second.query("SELECT to_regclass('pawpal_private.public_chat_turn_buckets') AS buckets");
        assert.equal(rows[0].buckets, null);
        console.log('PASS PostgreSQL with 2 independent connections: 10 accepted turns, 7 limited, retry and rollback.');
    } catch (error) {
        console.error(logs.slice(-8).join('\n'));
        throw error;
    } finally {
        await Promise.allSettled(clients.map(client => client.end()));
        if (started) await pg.stop();
        const resolved = await realpath(directory);
        if (path.dirname(resolved) === tempRoot && path.basename(resolved).startsWith('pawpal-postgres-test-')) {
            await rm(resolved, { recursive: true });
        }
    }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
