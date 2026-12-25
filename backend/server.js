const config = require('./config');
const createApp = require('./app');
const openDb = require('./db');
const { createRouter, macFromIp } = require('./router');

const router = config.live ? createRouter(config.router) : null;
const { app, sync } = createApp({ db: openDb(config.dbPath), config, router, findMac: macFromIp });

// The router counts time down by itself. This repairs it after a restart or a lost connection.
sync();
setInterval(sync, 60_000);

app.listen(config.port, '0.0.0.0', () => {
    console.log(`Piso WiFi is running${config.live ? '' : ' as a demo'}: http://localhost:${config.port} (owner: /admin)`);
});
