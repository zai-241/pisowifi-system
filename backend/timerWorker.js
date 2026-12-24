const db = require('./db');
const routerApi = require('./routerApi');

function startTimerWorker() {
    console.log("Starting Timer Worker...");
    
    // Run every 1 minute (60000ms)
    setInterval(() => {
        db.all("SELECT id, mac_address, time_balance_minutes FROM users WHERE status = 'connected' AND time_balance_minutes > 0", async (err, users) => {
            if (err) {
                console.error("Timer DB Error:", err);
                return;
            }

            for (const user of users) {
                const newBalance = user.time_balance_minutes - 1;
                
                if (newBalance <= 0) {
                    // Time has expired, disconnect user
                    db.run("UPDATE users SET time_balance_minutes = 0, status = 'disconnected' WHERE id = ?", [user.id]);
                    console.log(`Time expired for MAC ${user.mac_address}. Disconnecting...`);
                    await routerApi.deauthorizeMac(user.mac_address);
                } else {
                    // Reduce time
                    db.run("UPDATE users SET time_balance_minutes = ? WHERE id = ?", [newBalance, user.id]);
                }
            }
        });
    }, 60000);
}

module.exports = startTimerWorker;
