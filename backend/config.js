const crypto = require('crypto');
const path = require('path');

const env = process.env;
const live = !!env.ROUTER_HOST; // Without a router the server runs as a demo

if (live) {
    const missing = ['COIN_KEY', 'ADMIN_PASSWORD'].filter((name) => !env[name]);
    if (!env.ROUTER_PASSWORD && !env.ROUTER_KEY_FILE) missing.push('ROUTER_KEY_FILE or ROUTER_PASSWORD');
    if (missing.length) {
        console.error(`Set these before going live: ${missing.join(', ')}. See the README.`);
        process.exit(1);
    }
}

const adminPassword = env.ADMIN_PASSWORD || crypto.randomBytes(6).toString('hex');
if (!env.ADMIN_PASSWORD) console.log(`Admin password for this run: ${adminPassword}`);

module.exports = {
    live,
    port: Number(env.PORT) || 4000,
    dbPath: env.DB_PATH || path.join(__dirname, 'pisowifi.db'),
    coinKey: env.COIN_KEY || crypto.randomBytes(32).toString('hex'),
    adminPassword,
    router: {
        host: env.ROUTER_HOST,
        port: Number(env.ROUTER_PORT) || 22,
        username: env.ROUTER_USER || 'root',
        password: env.ROUTER_PASSWORD,
        keyFile: env.ROUTER_KEY_FILE,
        lan: env.ROUTER_LAN || 'br-lan',
    },
};
