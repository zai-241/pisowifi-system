<div align="center">

# 📶 SANI-ZS PisoWiFi

**Drop a coin. Get online.**

![ESP32](https://img.shields.io/badge/ESP32-firmware-E7352C?logo=espressif&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-Express-339933?logo=nodedotjs&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-003B57?logo=sqlite&logoColor=white)
![OpenWrt](https://img.shields.io/badge/OpenWrt-router-00B5E2?logo=openwrt&logoColor=white)

</div>

A coin-operated Wi-Fi hotspot. An ESP32 counts coins, a small server turns pesos into minutes, and the router lets the customer through until the time runs out.

## 🪙 The life of a coin

```mermaid
sequenceDiagram
    participant C as 🪙 Coin slot
    participant E as ESP32
    participant B as Backend
    participant R as OpenWrt router
    C->>E: one pulse per peso
    E->>B: POST /api/coin
    B->>B: pesos × 5 = minutes
    B->>R: allow this device
    loop every minute
        B->>B: take 1 minute off
    end
    B->>R: time's up, block it again
```

The default rate is **₱1 = 5 minutes**. Customers can pause their time and resume it later.

## 🧩 What's inside

| Folder | What it does |
|---|---|
| `esp32-coin-slot/` | Counts coin pulses on GPIO 4 and reports them |
| `backend/` | Express API, SQLite database, countdown timer, router control over SSH |
| `captive-portal/` | The page customers see: time left, insert coin, pause and resume |
| `admin-dashboard/` | Package setup only. The dashboard isn't built yet |

## 🚀 Try it without any hardware

```bash
npm install --prefix backend
npm start --prefix backend
```

Open <http://localhost:4000>. With no `?mac=` in the address, the portal shows its built-in simulator tools.

For real hardware, set your Wi-Fi name, password and server address in `esp32-coin-slot/firmware.ino`, set the router login in `backend/routerApi.js`, then flash with `flash.bat` or the Arduino IDE.

## 📡 API

| Method | Path | Purpose |
|---|---|---|
| POST | `/api/coin` | Add time for a device |
| GET | `/api/status/:mac` | Time left and status |
| POST | `/api/pause`, `/api/resume` | Stop or restart the clock |
| GET | `/api/admin/stats` | Total earnings and active users |

## 🚧 Before using this for real

This is a prototype.

- The API has no login, so anyone on the network could add free time.
- Device addresses go into router commands unchecked. They must be validated first.
- The ESP32 credits one fixed test device, not the customer who dropped the coin.
- Speed limits are a placeholder and don't do anything yet.
- Real passwords belong in environment variables, not in the source files.
