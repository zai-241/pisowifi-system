const express = require('express');
const cors = require('cors');
const db = require('./db');
const routerApi = require('./routerApi');
const startTimerWorker = require('./timerWorker');

const app = express();
const PORT = process.env.PORT || 4000;

app.use(cors());
app.use(express.json());

// Serve the Captive Portal UI locally for testing
const path = require('path');
app.use('/', express.static(path.join(__dirname, '../captive-portal')));

// Start the background worker
startTimerWorker();

// ----------------------------------------------------
// PI/ESP32 API: Endpoints for coin insertions
// ----------------------------------------------------
app.post('/api/coin', (req, res) => {
    const { mac_address, coins } = req.body;

    if (!mac_address || !coins) {
        return res.status(400).json({ error: 'MAC address and coin amount are required' });
    }

    db.get("SELECT rate_per_peso FROM settings LIMIT 1", (err, setting) => {
        if (err || !setting) return res.status(500).json({ error: 'Settings not found' });
        
        const rate = setting.rate_per_peso;
        const minutesAdded = coins * rate;

        db.get("SELECT id, time_balance_minutes FROM users WHERE mac_address = ?", [mac_address], async (err, user) => {
            if (err) return res.status(500).json({ error: 'Database error' });

            if (user) {
                // Update existing user
                const newBalance = user.time_balance_minutes + minutesAdded;
                db.run("UPDATE users SET time_balance_minutes = ?, status = 'connected', last_active = CURRENT_TIMESTAMP WHERE id = ?", [newBalance, user.id]);
                
                // Track transaction
                db.run("INSERT INTO transactions (mac_address, peso_amount, minutes_credited) VALUES (?, ?, ?)", [mac_address, coins, minutesAdded]);
                
                // Ensure MAC is authorized on router
                await routerApi.authorizeMac(mac_address);
                
                return res.json({ success: true, message: 'Time credited', time_balance_minutes: newBalance });
            } else {
                // Create new user record
                db.run("INSERT INTO users (mac_address, time_balance_minutes, status) VALUES (?, ?, 'connected')", [mac_address, minutesAdded], async function(err) {
                    if (err) return res.status(500).json({ error: 'Failed to create user' });
                    
                    db.run("INSERT INTO transactions (mac_address, peso_amount, minutes_credited) VALUES (?, ?, ?)", [mac_address, coins, minutesAdded]);
                    await routerApi.authorizeMac(mac_address);
                    
                    return res.json({ success: true, message: 'User created and time credited', time_balance_minutes: minutesAdded });
                });
            }
        });
    });
});

// ----------------------------------------------------
// Captive Portal API: Status checks
// ----------------------------------------------------
app.get('/api/status/:mac', (req, res) => {
    const mac = req.params.mac;
    db.get("SELECT time_balance_minutes, status FROM users WHERE mac_address = ?", [mac], (err, user) => {
        if (err || !user) {
            return res.json({ error: 'No active session', time_balance_minutes: 0, status: 'disconnected' });
        }
        res.json({ success: true, time_balance_minutes: user.time_balance_minutes, status: user.status });
    });
});

app.post('/api/pause', async (req, res) => {
    const { mac_address } = req.body;
    db.get("SELECT time_balance_minutes FROM users WHERE mac_address = ?", [mac_address], async (err, user) => {
        if (user && user.time_balance_minutes > 0) {
            db.run("UPDATE users SET status = 'paused' WHERE mac_address = ?", [mac_address]);
            await routerApi.deauthorizeMac(mac_address);
            res.json({ success: true, message: 'Timer paused' });
        } else {
            res.status(400).json({ error: 'Invalid state or no time left' });
        }
    });
});

app.post('/api/resume', async (req, res) => {
    const { mac_address } = req.body;
    db.get("SELECT time_balance_minutes FROM users WHERE mac_address = ?", [mac_address], async (err, user) => {
        if (user && user.time_balance_minutes > 0) {
            db.run("UPDATE users SET status = 'connected' WHERE mac_address = ?", [mac_address]);
            await routerApi.authorizeMac(mac_address);
            res.json({ success: true, message: 'Timer resumed' });
        } else {
            res.status(400).json({ error: 'Invalid state or no time left' });
        }
    });
});

// ----------------------------------------------------
// Admin API endpoints (simplified for brevity)
// ----------------------------------------------------
app.get('/api/admin/stats', (req, res) => {
    let stats = { total_earnings: 0, active_users: 0 };
    
    db.serialize(() => {
        db.get("SELECT SUM(peso_amount) as total FROM transactions", (err, row) => {
            if (row) stats.total_earnings = row.total || 0;
            
            db.get("SELECT COUNT(*) as count FROM users WHERE status = 'connected'", (err, r) => {
                if (r) stats.active_users = r.count;
                res.json(stats);
            });
        });
    });
});

app.listen(PORT, '0.0.0.0', () => {
    console.log(`Piso WiFi Backend running on port ${PORT}`);
});
