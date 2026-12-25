const fs = require('fs');
const { execFile } = require('child_process');
const net = require('net');
const { Client } = require('ssh2');
const { cleanMac } = require('./devices');

/** The full state the router should have. Sending all of it each time also repairs a rebooted router. */
function buildRules(devices, { downKbps, upKbps }, lan) {
    if (!/^[\w.-]{1,15}$/.test(lan)) throw new Error('ROUTER_LAN is not a valid interface name');
    const paid = devices.map((d) => {
        const mac = cleanMac(d.mac);
        if (!mac) throw new Error('Refusing to send an invalid device address to the router');
        // The router ends the time by itself, even if this server is off
        return `${mac.toLowerCase()} timeout ${Math.max(1, Math.floor(d.seconds))}s`;
    });
    const limit = (kbps) => {
        const kbytes = Math.max(1, Math.round(Number(kbps) / 8));
        return `limit rate over ${kbytes} kbytes/second burst ${kbytes} kbytes`;
    };
    const t = 'inet pisowifi';
    return [
        `flush set ${t} paid`,
        ...(paid.length ? [`add element ${t} paid { ${paid.join(', ')} }`] : []),
        `flush chain ${t} speed`,
        ...['up', 'down', 'down6'].map((s) => `flush set ${t} ${s}`),
        ...(upKbps > 0 ? [`add rule ${t} speed iifname "${lan}" ether saddr @paid update @up { ether saddr ${limit(upKbps)} } drop`] : []),
        ...(downKbps > 0 ? [
            `add rule ${t} speed oifname "${lan}" update @down { ip daddr ${limit(downKbps)} } drop`,
            `add rule ${t} speed oifname "${lan}" update @down6 { ip6 daddr ${limit(downKbps)} } drop`,
        ] : []),
    ].join('\n') + '\n';
}

function runOnRouter(config, command, input) {
    return new Promise((resolve, reject) => {
        const conn = new Client();
        const done = (error) => { conn.end(); error ? reject(error) : resolve(); };
        conn.on('ready', () => conn.exec(command, (error, stream) => {
            if (error) return done(error);
            let problem = '';
            stream.stderr.on('data', (d) => { problem += d; });
            stream.on('data', () => {});
            stream.on('close', (code) => done(code === 0 ? null : new Error(problem.trim() || `Router command failed (${code})`)));
            stream.end(input);
        })).on('error', reject).connect({
            host: config.host, port: config.port, username: config.username, readyTimeout: 10_000,
            ...(config.keyFile ? { privateKey: fs.readFileSync(config.keyFile) } : { password: config.password }),
        });
    });
}

function createRouter(config, run = runOnRouter) {
    const status = { ok: null, error: null, lastSync: null };
    let queue = Promise.resolve();
    return {
        status,
        // One at a time, so an older state can never overwrite a newer one. Never throws.
        sync: (getState) => (queue = queue.then(async () => {
            try {
                const { devices, settings } = getState();
                await run(config, 'nft -f -', buildRules(devices, settings, config.lan));
                Object.assign(status, { ok: true, error: null, lastSync: new Date().toISOString() });
            } catch (error) {
                console.error('Router:', error.message);
                Object.assign(status, { ok: false, error: error.message });
            }
        })),
    };
}

/** Looks up who is really calling. A device could type any address in a link, but can't fake this as easily. */
function macFromIp(address) {
    const ip = String(address).replace(/^::ffff:/, '');
    if (!net.isIPv4(ip)) return Promise.resolve(null);
    if (process.platform === 'linux') {
        const line = fs.readFileSync('/proc/net/arp', 'utf8').split('\n').find((l) => l.split(/\s+/)[0] === ip);
        const mac = cleanMac(line?.split(/\s+/)[3]);
        return Promise.resolve(mac === '00:00:00:00:00:00' ? null : mac);
    }
    return new Promise((resolve) => execFile('arp', ['-a', ip], (error, out) =>
        resolve(error ? null : cleanMac(out.match(/([0-9a-f]{1,2}[:-]){5}[0-9a-f]{1,2}/i)?.[0].split(/[:-]/).map((p) => p.padStart(2, '0')).join(':')))));
}

module.exports = { createRouter, buildRules, macFromIp };
