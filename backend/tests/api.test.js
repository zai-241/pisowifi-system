const { test, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const createApp = require('../app');
const openDb = require('../db');
const { buildRules, createRouter } = require('../router');

const ANA = 'AA:BB:CC:DD:EE:0A';
const BEN = 'AA:BB:CC:DD:EE:0B';
const KEY = 'test-coin-key';
let base, server, clock, phone, sent;

async function start(live = true) {
    clock = Date.now();
    sent = [];
    phone = ANA;
    const router = createRouter({ lan: 'br-lan' }, async (_, command, rules) => { sent.push(rules); });
    const config = { live, coinKey: KEY, adminPassword: 'owner-pass' };
    const { app } = createApp({ db: openDb(':memory:'), config, router: live ? router : null, findMac: async () => phone, now: () => clock });
    server = app.listen(0);
    await new Promise((r) => server.once('listening', r));
    base = `http://127.0.0.1:${server.address().port}`;
}
beforeEach(() => start());
afterEach(() => server.close());

async function call(method, url, body, headers = {}) {
    const r = await fetch(base + url, {
        method, headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers },
        body: body && (typeof body === 'string' ? body : JSON.stringify(body)),
    });
    const text = await r.text();
    let json; try { json = JSON.parse(text); } catch { json = null; }
    return { status: r.status, body: json, text, cookie: r.headers.get('set-cookie')?.split(';')[0] };
}
const coin = (id, coins, key = KEY) => {
    const body = JSON.stringify({ id, coins });
    return call('POST', '/api/coin', body, { 'X-Signature': crypto.createHmac('sha256', key).update(body).digest('hex') });
};
const me = async () => (await call('GET', '/api/me')).body;
const press = (name) => call('POST', `/api/me/${name}`, {});
const owner = async () => {
    const { cookie } = await call('POST', '/api/admin/login', { password: 'owner-pass' });
    return (method, url, body) => call(method, `/api/admin${url}`, body, { Cookie: cookie });
};

test('coins go to whoever pressed Insert Coin', async () => {
    assert.equal((await press('insert')).body.slot.state, 'yours');
    phone = BEN;
    assert.equal((await press('insert')).status, 409);
    assert.equal((await me()).slot.state, 'busy');
    assert.equal((await coin('coin-0001', 5)).status, 200);
    assert.equal((await me()).seconds, 0);
    phone = ANA;
    const ana = await me();
    assert.deepEqual([ana.seconds, ana.status, ana.slot.pesos], [25 * 60, 'connected', 5]);
    await press('insert/done');
    phone = BEN;
    assert.equal((await press('insert')).status, 200);
});

test('a coin sent twice counts once, and fake coins are refused', async () => {
    await press('insert');
    await coin('coin-0001', 1);
    await coin('coin-0001', 1);
    assert.equal((await me()).seconds, 300);
    assert.equal((await coin('coin-0002', 100, 'guess')).status, 401);
    assert.equal((await call('POST', '/api/coin', { id: 'coin-0002', coins: 100 })).status, 401);
    for (const bad of [0, -5, 1.5, 'x', 5000]) assert.equal((await coin('coin-0003', bad)).status, 400);
    assert.equal((await me()).seconds, 300);
});

test('coins dropped before pressing the button are kept for two minutes', async () => {
    await coin('coin-0001', 2);
    clock += 60_000;
    assert.equal((await press('insert')).body.seconds, 600);
    await press('insert/done');
    await coin('coin-0002', 2);
    clock += 121_000;
    phone = BEN;
    assert.equal((await press('insert')).body.seconds, 0);
});

test('time runs down, pauses and resumes', async () => {
    assert.equal((await press('pause')).status, 409);
    await press('insert');
    await coin('coin-0001', 1);
    clock += 100_000;
    assert.equal((await press('pause')).body.status, 'paused');
    clock += 9_999_000;
    assert.equal((await me()).seconds, 200);
    assert.equal((await press('resume')).body.status, 'connected');
    clock += 200_000;
    assert.deepEqual([(await me()).seconds, (await me()).status], [0, 'disconnected']);
    assert.equal((await press('resume')).status, 409);
});

test('the router gets who is online, how long, and the speed limit', async () => {
    await press('insert');
    await coin('coin-0001', 1);
    assert.match(sent.at(-1), /paid \{ aa:bb:cc:dd:ee:0a timeout 300s \}/);
    assert.match(sent.at(-1), /ip daddr limit rate over 250 kbytes\/second/);
    await press('pause');
    assert.doesNotMatch(sent.at(-1), /add element/);
    assert.throws(() => buildRules([{ mac: '; reboot', seconds: 5 }], {}, 'br-lan'), /invalid device/);
});

test('real customers are recognized by the network, not by the link', async () => {
    assert.equal((await call('GET', `/api/me?mac=${BEN}`)).body.mac, ANA);
    phone = null;
    assert.equal((await call('GET', '/api/me')).status, 400);
    phone = ANA;
    assert.equal((await call('POST', '/api/me/demo-coin', { coins: 5 })).status, 404);
    // Another website can only send forms, not JSON
    assert.equal((await call('POST', '/api/me/pause', 'a=1', { 'Content-Type': 'application/x-www-form-urlencoded' })).status, 415);
});

test('the owner area needs the password', async () => {
    assert.equal((await call('GET', '/api/admin/overview')).status, 401);
    assert.equal((await call('GET', '/api/admin/sales.csv')).status, 401);
    for (let i = 0; i < 10; i++) assert.equal((await call('POST', '/api/admin/login', { password: 'no' })).status, 401);
    assert.equal((await call('POST', '/api/admin/login', { password: 'owner-pass' })).status, 429);
    clock += 61_000;
    const admin = await owner();
    assert.equal((await admin('GET', '/overview')).status, 200);
    await admin('POST', '/logout', {});
    assert.equal((await admin('GET', '/overview')).status, 401);
});

test('the owner sees sales, changes rates and adjusts time', async () => {
    const admin = await owner();
    assert.equal((await admin('PUT', '/settings', { rate: 10, downKbps: 0, upKbps: 800 })).status, 200);
    assert.equal((await admin('PUT', '/settings', { rate: 0, downKbps: 0, upKbps: 0 })).status, 400);
    assert.doesNotMatch(sent.at(-1), /daddr/);
    await press('insert');
    await coin('coin-0001', 3);
    const { body } = await admin('GET', '/overview');
    assert.deepEqual([body.today, body.total, body.online, body.devices[0].seconds, body.router.ok], [3, 3, 1, 1800, true]);
    assert.match((await admin('GET', '/sales.csv')).text, /AA:BB:CC:DD:EE:0A,3,30/);
    assert.equal((await admin('POST', `/devices/${ANA}/time`, { minutes: -10 })).body.seconds, 1200);
    assert.equal((await admin('POST', `/devices/${ANA}/time`, { minutes: -100 })).body.status, 'disconnected');
    assert.equal((await admin('POST', '/devices/x/time', { minutes: 5 })).status, 400);
});

test('the demo works without a router', async () => {
    server.close();
    await start(false);
    const r = await call('POST', `/api/me/demo-coin?mac=${BEN}`, { coins: 5 });
    assert.deepEqual([r.body.mac, r.body.seconds], [BEN, 1500]);
});

test('time from the older version is kept', () => {
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'piso-')), 'old.db');
    const old = new DatabaseSync(file);
    old.exec(`CREATE TABLE users (id INTEGER PRIMARY KEY, mac_address TEXT UNIQUE NOT NULL, ip_address TEXT, time_balance_minutes INTEGER DEFAULT 0,
        status TEXT, bandwidth_profile TEXT, last_active DATETIME DEFAULT CURRENT_TIMESTAMP);
        INSERT INTO users (mac_address, time_balance_minutes, status) VALUES ('aa:bb:cc:dd:ee:0a', 7, 'connected')`);
    old.close();
    for (let i = 0; i < 2; i++) {
        const db = openDb(file);
        const { devices } = createApp({ db, config: { live: true, coinKey: '', adminPassword: '' } });
        assert.deepEqual([devices.get(ANA).seconds, devices.get(ANA).status], [420, 'paused']);
        db.close();
    }
});
