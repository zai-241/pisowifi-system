const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const dbPath = path.resolve(__dirname, 'pisowifi.db');
const db = new sqlite3.Database(dbPath, (err) => {
    if (err) {
        console.error('Error connecting to database:', err.message);
    } else {
        console.log('Connected to the SQLite database.');
        initDb();
    }
});

function initDb() {
    db.serialize(() => {
        // Users Table
        db.run(`CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            mac_address TEXT UNIQUE NOT NULL,
            ip_address TEXT,
            time_balance_minutes INTEGER DEFAULT 0,
            status TEXT DEFAULT 'disconnected',
            bandwidth_profile TEXT DEFAULT '1M/1M',
            last_active DATETIME DEFAULT CURRENT_TIMESTAMP
        )`);

        // Transactions Table
        db.run(`CREATE TABLE IF NOT EXISTS transactions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            mac_address TEXT,
            peso_amount INTEGER,
            minutes_credited INTEGER,
            timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
        )`);

        // Settings Table
        db.run(`CREATE TABLE IF NOT EXISTS settings (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            rate_per_peso INTEGER DEFAULT 5,
            global_bandwidth_limit TEXT DEFAULT '2M/2M'
        )`);

        // Seed default setting if not exists
        db.get("SELECT COUNT(*) AS count FROM settings", (err, row) => {
            if (row && row.count === 0) {
                db.run(`INSERT INTO settings (rate_per_peso, global_bandwidth_limit) VALUES (5, '2M/2M')`);
            }
        });
    });
}

module.exports = db;
