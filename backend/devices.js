const MAC = /^([0-9A-F]{2}:){5}[0-9A-F]{2}$/;

/** Returns a clean MAC address, or null. Nothing else may ever reach the database or the router. */
function cleanMac(value) {
    const mac = String(value ?? '').trim().toUpperCase().replace(/-/g, ':');
    return MAC.test(mac) ? mac : null;
}

const CLAIM_MS = 60_000;      // How long the coin slot stays yours after each coin
const UNCLAIMED_MS = 120_000; // Coins dropped before pressing the button wait this long

/** Everyone's time, and who the coin slot is serving right now. */
function createDevices(db, now = Date.now) {
    const q = {
        one: db.prepare('SELECT * FROM users WHERE mac_address = ?'),
        all: db.prepare('SELECT * FROM users ORDER BY last_active DESC, id DESC LIMIT 200'),
        running: db.prepare('SELECT * FROM users WHERE expires_at > ?'),
        save: db.prepare(`INSERT INTO users (mac_address, expires_at, seconds_left) VALUES (?, ?, ?)
            ON CONFLICT (mac_address) DO UPDATE SET expires_at = excluded.expires_at,
            seconds_left = excluded.seconds_left, last_active = CURRENT_TIMESTAMP`),
        settings: db.prepare('SELECT rate_per_peso AS rate, down_kbps AS downKbps, up_kbps AS upKbps FROM settings LIMIT 1'),
        seen: db.prepare('SELECT 1 FROM transactions WHERE event_id = ?'),
        sale: db.prepare('INSERT INTO transactions (mac_address, peso_amount, minutes_credited, event_id) VALUES (?, ?, ?, ?)'),
        claimSale: db.prepare('UPDATE transactions SET mac_address = ?, minutes_credited = ? WHERE event_id = ?'),
    };
    let claim = null;     // { mac, until, pesos }
    let unclaimed = [];   // [{ eventId, pesos, at }]

    const view = (row) => {
        const running = row?.expires_at > now();
        const seconds = running ? Math.ceil((row.expires_at - now()) / 1000) : row?.expires_at ? 0 : row?.seconds_left || 0;
        return { mac: row?.mac_address, seconds, status: running ? 'connected' : seconds > 0 ? 'paused' : 'disconnected', lastActive: row?.last_active };
    };
    const get = (mac) => ({ ...view(q.one.get(mac)), mac });
    const settings = () => q.settings.get();
    const activeClaim = () => (claim && claim.until > now() ? claim : null);

    function addSeconds(mac, seconds) {
        const total = Math.max(0, get(mac).seconds + seconds);
        q.save.run(mac, total ? now() + total * 1000 : null, 0);
        return get(mac);
    }
    function pause(mac) {
        const device = get(mac);
        if (device.status !== 'connected') return false;
        q.save.run(mac, null, device.seconds);
        return true;
    }
    function resume(mac) {
        const device = get(mac);
        if (device.status !== 'paused') return false;
        q.save.run(mac, now() + device.seconds * 1000, 0);
        return true;
    }

    /** Reserves the coin slot for one customer, so coins never go to someone else. */
    function claimSlot(mac) {
        const current = activeClaim();
        if (current && current.mac !== mac) return false;
        claim = { mac, until: now() + CLAIM_MS, pesos: current?.pesos || 0 };
        const rate = settings().rate;
        for (const coin of unclaimed.filter((c) => c.at > now() - UNCLAIMED_MS)) {
            q.claimSale.run(mac, coin.pesos * rate, coin.eventId);
            addSeconds(mac, coin.pesos * rate * 60);
            claim.pesos += coin.pesos;
        }
        unclaimed = [];
        return true;
    }
    function releaseSlot(mac) {
        if (activeClaim()?.mac === mac) claim = null;
    }

    /** The coin slot may send the same coin twice after a bad connection; it only counts once. */
    function coin(eventId, pesos) {
        if (q.seen.get(eventId)) return;
        const current = activeClaim();
        if (!current) {
            q.sale.run(null, pesos, 0, eventId);
            unclaimed.push({ eventId, pesos, at: now() });
            return;
        }
        const minutes = pesos * settings().rate;
        q.sale.run(current.mac, pesos, minutes, eventId);
        addSeconds(current.mac, minutes * 60);
        current.pesos += pesos;
        current.until = now() + CLAIM_MS;
    }

    return {
        get, settings, addSeconds, pause, resume, claimSlot, releaseSlot, coin,
        list: () => q.all.all().map(view),
        running: () => q.running.all(now()).map(view),
        slotFor: (mac) => {
            const current = activeClaim();
            if (!current) return { state: 'free' };
            return current.mac === mac
                ? { state: 'yours', pesos: current.pesos, seconds: Math.ceil((current.until - now()) / 1000) }
                : { state: 'busy' };
        },
    };
}

module.exports = { createDevices, cleanMac };
