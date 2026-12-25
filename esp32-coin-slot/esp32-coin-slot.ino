// Counts coin slot pulses and reports them to the PisoWiFi server.
// The server decides who gets the time: whoever pressed "Insert Coin".
#include <HTTPClient.h>
#include <WiFi.h>
#include <mbedtls/md.h>

#include "config.h"

const int COIN_PIN = 4;  // Signal wire of a CH-926 or similar coin slot
const int LED_PIN = 2;   // Built-in LED

const unsigned long DEBOUNCE_MS = 30;
const unsigned long COIN_DONE_MS = 600;  // No pulse for this long means the coin is finished
const unsigned long RETRY_MS = 3000;

volatile int pulseCount = 0;
volatile unsigned long lastPulse = 0;

// One message at a time. It keeps the same id until the server confirms it,
// so a coin is never lost to bad Wi-Fi and never counted twice.
int waitingPesos = 0;
int sendingPesos = 0;
String sendingId;
unsigned long lastTry = 0;
uint32_t messageCount = 0;
String bootId;

void IRAM_ATTR onPulse() {
  unsigned long now = millis();
  if (now - lastPulse > DEBOUNCE_MS) {
    pulseCount++;
    lastPulse = now;
  }
}

void setup() {
  Serial.begin(115200);
  pinMode(LED_PIN, OUTPUT);
  pinMode(COIN_PIN, INPUT_PULLUP);
  attachInterrupt(digitalPinToInterrupt(COIN_PIN), onPulse, FALLING);

  WiFi.setAutoReconnect(true);
  WiFi.begin(WIFI_NAME, WIFI_PASSWORD);
  // The radio must be on first, or the random number repeats after a restart
  bootId = String(esp_random(), HEX) + String(esp_random(), HEX);
  Serial.println("Coin slot ready");
}

String sign(const String& message) {
  byte hash[32];
  mbedtls_md_hmac(mbedtls_md_info_from_type(MBEDTLS_MD_SHA256),
                  (const unsigned char*)COIN_KEY, strlen(COIN_KEY),
                  (const unsigned char*)message.c_str(), message.length(), hash);
  char hex[65];
  for (int i = 0; i < 32; i++) sprintf(hex + i * 2, "%02x", hash[i]);
  return String(hex);
}

bool sendCoins(const String& id, int pesos) {
  String body = "{\"id\":\"" + id + "\",\"coins\":" + String(pesos) + "}";
  HTTPClient http;
  http.setConnectTimeout(3000);
  http.setTimeout(3000);
  http.begin(COIN_URL);
  http.addHeader("Content-Type", "application/json");
  http.addHeader("X-Signature", sign(body));
  int code = http.POST(body);
  http.end();
  Serial.printf("Sent %d peso(s): %d\n", pesos, code);
  if (code == 401) Serial.println("COIN_KEY doesn't match the server's.");
  return code == 200;
}

void loop() {
  noInterrupts();
  int pulses = 0;
  if (pulseCount > 0 && millis() - lastPulse > COIN_DONE_MS) {
    pulses = pulseCount;
    pulseCount = 0;
  }
  interrupts();
  waitingPesos += pulses * PESOS_PER_PULSE;

  if (sendingPesos == 0 && waitingPesos > 0) {
    sendingPesos = min(waitingPesos, 1000);  // The most the server takes in one message
    waitingPesos -= sendingPesos;
    sendingId = bootId + "-" + String(++messageCount);
    lastTry = millis() - RETRY_MS;
  }

  if (sendingPesos > 0 && WiFi.status() == WL_CONNECTED && millis() - lastTry >= RETRY_MS) {
    if (sendCoins(sendingId, sendingPesos)) sendingPesos = 0;
    lastTry = millis();
  }

  // The light stays on while coins are waiting to be sent, or while Wi-Fi is down
  digitalWrite(LED_PIN, sendingPesos > 0 || WiFi.status() != WL_CONNECTED);
  delay(10);
}
