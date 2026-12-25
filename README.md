<div align="center">

# 📶 SANI-ZS PisoWiFi

**Drop a coin. Get online.**

![ESP32](https://img.shields.io/badge/ESP32-firmware-E7352C?logo=espressif&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-Express-339933?logo=nodedotjs&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-003B57?logo=sqlite&logoColor=white)
![OpenWrt](https://img.shields.io/badge/OpenWrt-router-00B5E2?logo=openwrt&logoColor=white)

<img src="docs/screenshots/owner.png" alt="The owner's page, with sales, devices and settings" width="820">

</div>

A coin-operated Wi-Fi hotspot. An ESP32 counts coins, a small server turns pesos into minutes, and the router lets the customer through until the time runs out.

## 🪙 The life of a coin

```mermaid
sequenceDiagram
    participant C as 📱 Customer
    participant E as 🪙 Coin slot (ESP32)
    participant B as Backend
    participant R as OpenWrt router
    C->>B: press Insert Coin
    B->>B: reserve the slot for this phone
    C->>E: drop a coin
    E->>B: signed message: 5 pesos
    B->>B: pesos × 5 = minutes
    B->>R: let this phone in for 25 minutes
    R->>R: time's up, block it again
```

The default rate is **₱1 = 5 minutes**. Customers can pause their time and resume it later.

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/insert-coin.png" alt="Waiting for the customer's coins"></td>
    <td width="50%"><img src="docs/screenshots/customer.png" alt="The customer's time left, with buttons to add or pause time"></td>
  </tr>
</table>

*The pictures come from the demo, with made-up sales and devices.*

## 🧩 What's inside

| Folder | What it does |
|---|---|
| `captive-portal/` | The page customers see: time left, insert coin, pause and resume |
| `admin-dashboard/` | The owner's page: sales, devices, rates and speed limits |
| `backend/` | Express API and SQLite database |
| `router/` | Rules for the OpenWrt router: who gets through, for how long, how fast |
| `esp32-coin-slot/` | Counts coin pulses on GPIO 4 and reports them |

## 🚀 Try it without any hardware

You need Node.js 22.13 or newer.

```bash
npm install
npm start
```

Open <http://localhost:4000> for the customer page, which has pretend coins to drop. The owner's page is at <http://localhost:4000/admin>, and its password is printed when the server starts.

## 🔧 Set up the real thing

You need a computer that stays on, an OpenWrt router (22.03 or newer) and an ESP32 with a coin slot. Give the computer a fixed address, and connect it to the same network as the customers. That's how it recognizes their phones.

1. **Server.** Copy `backend/.env.example` to `backend/.env` and fill it in, then run `npm start`.
2. **Router.** Copy the `router/` folder to the router. Then run this there, with your server's address and the devices that should always be online for free:

   ```bash
   sh setup.sh http://192.168.1.10:4000 AA:BB:CC:DD:EE:FF
   ```

   Include your own computer, or you'll lose internet too.
3. **Coin slot.** Copy `esp32-coin-slot/config.example.h` to `config.h`, fill it in, and flash with `flash.bat` or the Arduino IDE.
4. **Test it.** Drop real coins and check that the pesos on the owner's page match, before you open for business.

## 🛡️ How it stays fair

- Coins go only to the phone that pressed **Insert Coin**. Forgot to press it? The coins wait two minutes.
- The coin slot signs its messages, so nobody on the Wi-Fi can fake a coin. A message sent twice counts once.
- The router ends each customer's time by itself, even if the server is off.
- The server looks up each phone's address on the network, so a link can't pretend to be someone else.

## 🧪 Tests

```bash
npm test
```

Pull requests also compile the ESP32 firmware and try the router rules with pretend computers (`router/test.sh`).

## 📝 Good to know

- Someone skilled can copy a paying phone's address. Every PisoWiFi that recognizes phones this way has that limit.
- Many phones use a new private address when they forget and rejoin the Wi-Fi. Their old time stays with the old address, and you can move it with **Change time**.
- Coins still waiting to be sent are lost if the ESP32 loses power.
