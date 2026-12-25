const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const express = require('express');
const { createDevices, cleanMac } = require('./devices');

const DAY = 24 * 60 * 60 * 1000;
const same = (a, b) => {
    const hash = (v) => crypto.createHash('sha256').update(String(v)).digest();
    return crypto.timingSafeEqual(hash(a), hash(b));
};

function createApp({ db, config, router, findMac, now = Date.now }) {
    const app = express();
    const devices = createDevices(db, now);
    const sync = () => (router ? router.sync(() => ({ devices: devices.running(), settings: devices.settings() })) : Promise.resolve());

    app.disable('x-powered-by');
    app.use(express.json({ limit: '10kb', verify: (req, res, body) => { req.rawBody = body; } }));
    app.use('/api', (req, res, next) => {
        res.set('Cache-Control', 'no-store');
        // Other websites can't send JSON here, so they can't press buttons for a customer or the owner
        if (req.method !== 'GET' && !req.is('json')) return res.status(415).json({ error: 'Send JSON.' });
        next();
    });

    // ── Coin slot ──────────────────────────────────────────────
    // The ESP32 signs each message with COIN_KEY, so the key itself never travels over Wi-Fi.
    app.post('/api/coin', (req, res) => {
        const expected = crypto.createHmac('sha256', config.coinKey).update(req.rawBody || '').digest('hex');
        if (!same(req.get('X-Signature') || '', expected)) return res.status(401).json({ error: 'Bad signature.' });
        const { id, coins } = req.body;
        if (typeof id !== 'string' || !/^[\w-]{8,64}$/.test(id) || !Number.isInteger(coins) || coins < 1 || coins > 1000) {
            return res.status(400).json({ error: 'Invalid coin message.' });
        }
        devices.coin(id, coins);
        sync();
        res.json({ success: true });
    });

    // ── Customer page ──────────────────────────────────────────
    const customer = express.Router();
    customer.use(async (req, res, next) => {
        // In the demo, ?mac= picks a pretend phone. For real customers the address is always looked up.
        req.mac = config.live ? await Promise.resolve(req.socket.remoteAddress).then(findMac).catch(() => null) : cleanMac(req.query.mac) || 'AA:BB:CC:DD:EE:01';
        if (!req.mac) return res.status(400).json({ error: "Can't recognize your device. Reconnect to the Wi-Fi, then try again." });
        next();
    });
    const me = (req) => {
        const { mac, seconds, status } = devices.get(req.mac);
        return { mac, seconds, status, rate: devices.settings().rate, demo: !config.live, slot: devices.slotFor(req.mac) };
    };
    customer.get('/', (req, res) => res.json(me(req)));
    const action = (name, run, error) => customer.post(name, (req, res) => {
        if (!run(req.mac)) return res.status(409).json({ error });
        sync();
        res.json(me(req));
    });
    action('/pause', devices.pause, 'You have no running time to pause.');
    action('/resume', devices.resume, 'You have no paused time.');
    action('/insert', devices.claimSlot, 'Someone else is inserting coins. Please wait a moment.');
    action('/insert/done', (mac) => { devices.releaseSlot(mac); return true; });
    if (!config.live) {
        customer.post('/demo-coin', (req, res) => {
            const coins = Number(req.body.coins);
            if (![1, 5, 10, 20].includes(coins)) return res.status(400).json({ error: 'Pick a coin.' });
            devices.claimSlot(req.mac);
            devices.coin(crypto.randomUUID(), coins);
            res.json(me(req));
        });
    }
    app.use('/api/me', customer);

    // ── Owner ──────────────────────────────────────────────────
    const sessions = new Map(); // token → when it ends
    let attempts = [];
    const token = (req) => /(?:^|;\s*)admin=([a-f0-9]{64})/.exec(req.get('Cookie') || '')?.[1];
    const cookie = { httpOnly: true, sameSite: 'strict', path: '/' };

    app.post('/api/admin/login', (req, res) => {
        attempts = attempts.filter((t) => t > now() - 60_000);
        if (attempts.length >= 10) return res.status(429).json({ error: 'Too many tries. Wait a minute.' });
        if (!same(req.body.password, config.adminPassword)) {
            attempts.push(now());
            return res.status(401).json({ error: 'Wrong password.' });
        }
        for (const [t, ends] of sessions) if (ends < now()) sessions.delete(t);
        const value = crypto.randomBytes(32).toString('hex');
        sessions.set(value, now() + DAY);
        res.cookie('admin', value, { ...cookie, maxAge: DAY }).json({ success: true });
    });

    const admin = express.Router();
    admin.use((req, res, next) => (sessions.get(token(req)) > now() ? next() : res.status(401).json({ error: 'Please sign in.' })));
    admin.post('/logout', (req, res) => {
        sessions.delete(token(req));
        res.clearCookie('admin', cookie).json({ success: true });
    });
    admin.get('/overview', (req, res) => {
        const sum = (where) => db.prepare(`SELECT COALESCE(SUM(peso_amount), 0) AS pesos FROM transactions ${where}`).get().pesos;
        const list = devices.list();
        res.json({
            today: sum("WHERE date(timestamp, 'localtime') = date('now', 'localtime')"),
            total: sum(''),
            days: db.prepare(`SELECT date(timestamp, 'localtime') AS day, SUM(peso_amount) AS pesos FROM transactions
                WHERE date(timestamp, 'localtime') > date('now', 'localtime', '-7 days') GROUP BY day ORDER BY day`).all(),
            sales: db.prepare(`SELECT id, mac_address AS mac, peso_amount AS pesos, minutes_credited AS minutes,
                datetime(timestamp, 'localtime') AS time FROM transactions ORDER BY id DESC LIMIT 20`).all(),
            online: devices.running().length,
            devices: list,
            settings: devices.settings(),
            router: config.live ? router.status : { demo: true },
        });
    });
    admin.get('/sales.csv', (req, res) => {
        const rows = db.prepare("SELECT datetime(timestamp, 'localtime') AS time, mac_address, peso_amount, minutes_credited FROM transactions ORDER BY id").all();
        res.type('text/csv').attachment('sales.csv')
            .send(['Time,Device,Pesos,Minutes', ...rows.map((r) => [r.time, r.mac_address || 'Unclaimed', r.peso_amount, r.minutes_credited].join(','))].join('\r\n'));
    });
    admin.put('/settings', (req, res) => {
        const { rate, downKbps, upKbps } = req.body;
        const whole = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;
        if (!whole(rate, 1, 1440)) return res.status(400).json({ error: 'Minutes per peso must be from 1 to 1440.' });
        if (!whole(downKbps, 0, 1_000_000) || !whole(upKbps, 0, 1_000_000)) return res.status(400).json({ error: 'Speeds must be whole numbers. Use 0 for no limit.' });
        db.prepare('UPDATE settings SET rate_per_peso = ?, down_kbps = ?, up_kbps = ?').run(rate, downKbps, upKbps);
        sync();
        res.json(devices.settings());
    });
    admin.post('/devices/:mac/:action', (req, res) => {
        const mac = cleanMac(req.params.mac);
        const { minutes } = req.body;
        if (!mac) return res.status(400).json({ error: 'Invalid device address.' });
        if (req.params.action === 'time') {
            if (!Number.isInteger(minutes) || Math.abs(minutes) > 10_080) return res.status(400).json({ error: 'Enter whole minutes, up to a week.' });
            devices.addSeconds(mac, minutes * 60);
        } else if (req.params.action === 'pause') devices.pause(mac);
        else if (req.params.action === 'resume') devices.resume(mac);
        else return res.status(404).json({ error: 'Not found.' });
        sync();
        res.json(devices.get(mac));
    });
    app.use('/api/admin', admin);
    app.use('/api', (req, res) => res.status(404).json({ error: 'Not found.' }));

    // ── Pages ──────────────────────────────────────────────────
    const dashboard = path.join(__dirname, '../admin-dashboard/dist');
    app.use('/admin', express.static(dashboard), (req, res) => {
        if (fs.existsSync(path.join(dashboard, 'index.html'))) return res.sendFile(path.join(dashboard, 'index.html'));
        res.status(503).send('The dashboard is not built yet. Run "npm run build" first.');
    });
    app.use(express.static(path.join(__dirname, '../captive-portal')));
    app.use((error, req, res, next) => {
        if (res.headersSent) return next(error);
        if (!error.expose) console.error(error);
        res.status(error.status || 500).json({ error: error.expose ? 'Invalid request.' : 'Something went wrong. Please try again.' });
    });

    return { app, devices, sync };
}

module.exports = createApp;
