const { DatabaseSync } = require('node:sqlite');

function openDb(file) {
    const db = new DatabaseSync(file);
    db.exec(`
        PRAGMA journal_mode = WAL;
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            mac_address TEXT UNIQUE NOT NULL,
            last_active DATETIME DEFAULT CURRENT_TIMESTAMP
        );
        CREATE TABLE IF NOT EXISTS transactions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            mac_address TEXT,
            peso_amount INTEGER,
            minutes_credited INTEGER,
            timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
        );
        CREATE TABLE IF NOT EXISTS settings (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            rate_per_peso INTEGER DEFAULT 5
        );
    `);

    const columns = (table) => db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
    const add = (table, name, type) => {
        if (columns(table).includes(name)) return false;
        db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${type}`);
        return true;
    };

    // Time is running when expires_at is set, and waiting in seconds_left when paused.
    add('users', 'expires_at', 'INTEGER');
    if (add('users', 'seconds_left', 'INTEGER NOT NULL DEFAULT 0') && columns('users').includes('time_balance_minutes')) {
        // Keep the time people had in the older version, paused until they resume it
        db.exec(`UPDATE users SET seconds_left = time_balance_minutes * 60, mac_address = UPPER(mac_address)`);
    }
    add('transactions', 'event_id', 'TEXT');
    db.exec('CREATE UNIQUE INDEX IF NOT EXISTS one_credit_per_coin ON transactions (event_id)');
    add('settings', 'down_kbps', 'INTEGER NOT NULL DEFAULT 2000');
    add('settings', 'up_kbps', 'INTEGER NOT NULL DEFAULT 2000');
    if (!db.prepare('SELECT 1 FROM settings').get()) db.exec('INSERT INTO settings (rate_per_peso) VALUES (5)');
    return db;
}

module.exports = openDb;
