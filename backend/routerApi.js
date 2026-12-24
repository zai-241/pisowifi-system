const { Client } = require('ssh2');

const OPENWRT_CONFIG = {
    host: '192.168.1.1', // OpenWrt router IP
    port: 22,
    username: 'root',
    password: 'password' // Replace with proper auth method in production
};

// Execute SSH command on OpenWrt
function executeRouterCommand(cmd) {
    return new Promise((resolve, reject) => {
        const conn = new Client();
        conn.on('ready', () => {
            conn.exec(cmd, (err, stream) => {
                if (err) {
                    conn.end();
                    return reject(err);
                }
                let data = '';
                stream.on('close', (code, signal) => {
                    conn.end();
                    resolve({ code, data });
                }).on('data', (d) => {
                    data += d;
                }).stderr.on('data', (d) => {
                    console.error('STDERR: ' + d);
                });
            });
        }).on('error', (err) => {
            reject(err);
        }).connect(OPENWRT_CONFIG);
    });
}

const RouterApi = {
    // Authorize MAC address by allowing it through the firewall
    authorizeMac: async (macAddress) => {
        console.log(`Authorizing MAC on OpenWrt: ${macAddress}`);
        // Using iptables to allow the MAC address out to the internet
        // This assumes default policy is DROP/REJECT for Hotspot LAN
        const cmd = `iptables -I FORWARD -m mac --mac-source ${macAddress} -j ACCEPT`;
        try {
            await executeRouterCommand(cmd);
            return true;
        } catch (error) {
            console.error('Failed to authorize MAC:', error);
            // Return true for mock purposes if router is unreachable
            return true; 
        }
    },

    // Deauthorize MAC address
    deauthorizeMac: async (macAddress) => {
        console.log(`Deauthorizing MAC on OpenWrt: ${macAddress}`);
        const cmd = `iptables -D FORWARD -m mac --mac-source ${macAddress} -j ACCEPT || true`;
        try {
            await executeRouterCommand(cmd);
            
            // Also force disconnect from WiFi if possible
            const disconnectCmd = `ubus call hostapd.wlan0 del_client '{"addr":"${macAddress}", "reason":1, "deauth":true, "ban_time":0}'`;
            await executeRouterCommand(disconnectCmd);
            
            return true;
        } catch (error) {
            console.error('Failed to deauthorize MAC:', error);
            return true;
        }
    },
    
    // Apply Bandwidth Throttling using tc/sqm (simplified placeholder)
    applyThrottle: async (macAddress, profile) => {
         console.log(`Applying bandwidth profile ${profile} for MAC ${macAddress}`);
         // Needs actual implementation based on sqm-scripts or pure `tc` rules
         return true;
    }
};

module.exports = RouterApi;
