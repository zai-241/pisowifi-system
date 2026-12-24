#include <WiFi.h>
#include <HTTPClient.h>

// ---------------------------------------------------------
// Configuration
// ---------------------------------------------------------
const char* ssid = "SANI-ZS-ADMIN-WIFI";
const char* password = "secret_password";
const String backendApiUrl = "http://192.168.1.10:4000/api/coin";

// Hardware Pins
const int COIN_PIN = 4; // Connect to the CH-926 (or similar) universal coin slot signal wire
const int LED_PIN = 2;  // Built-in LED

// Coin Slot Configuration
volatile int pulseCount = 0;
unsigned long lastPulseTime = 0;
const unsigned long DEBOUNCE_DELAY_MS = 30; // Debounce
const unsigned long PULSE_TIMEOUT_MS = 600; // Wait 600ms after last pulse to finalize amount

// State
String targetMacAddress = "AA:BB:CC:DD:EE:01"; // In a real production setup, the Captive portal triggers the ESP via websockets or the backend matches active insertion requests.

// ---------------------------------------------------------
// Interrupt Service Routine (Keep as short as possible)
// ---------------------------------------------------------
void IRAM_ATTR detectCoinPulse() {
  unsigned long currentTime = millis();
  if (currentTime - lastPulseTime > DEBOUNCE_DELAY_MS) {
    pulseCount++;
    lastPulseTime = currentTime;
  }
}

void setup() {
  Serial.begin(115200);
  pinMode(LED_PIN, OUTPUT);
  
  // Input pullup is often required if the coin slot pulls to ground
  // Depends on whether the coin slot jumper is set to NO (Normally Open) or NC (Normally Closed)
  pinMode(COIN_PIN, INPUT_PULLUP);
  attachInterrupt(digitalPinToInterrupt(COIN_PIN), detectCoinPulse, FALLING);

  // Connect to Admin Network
  WiFi.begin(ssid, password);
  Serial.print("Connecting to WiFi");
  while (WiFi.status() != WL_CONNECTED) {
    delay(500);
    Serial.print(".");
  }
  Serial.println("\nConnected to WiFi!");
}

void loop() {
  // Check if we have pulses and if they have settled
  if (pulseCount > 0 && (millis() - lastPulseTime > PULSE_TIMEOUT_MS)) {
    int finalCoins = pulseCount;
    // Reset counters FIRST to avoid race conditions if more coins drop quickly
    pulseCount = 0;
    
    // Process final amount
    Serial.print("Pulses detected: ");
    Serial.println(finalCoins);
    
    // Depending on slot configuration, 1 pulse = 1 Peso
    int pesoAmount = finalCoins; // Change calculation here if e.g. 1 peso = 2 pulses
    
    // Send credit request to backend
    creditUser(pesoAmount);
  }
  
  delay(10); // Small delay to yield to ESP32 RTOS tasks
}

void creditUser(int amount) {
  if (WiFi.status() == WL_CONNECTED) {
    digitalWrite(LED_PIN, HIGH);
    
    HTTPClient http;
    http.begin(backendApiUrl);
    http.addHeader("Content-Type", "application/json");
    
    // Create JSON Payload
    String payload = "{\"mac_address\":\"" + targetMacAddress + "\",\"coins\":" + String(amount) + "}";
    
    Serial.println("Hitting Backend API: " + payload);
    int httpResponseCode = http.POST(payload);
    
    if (httpResponseCode > 0) {
      String response = http.getString();
      Serial.println(httpResponseCode);
      Serial.println(response);
    } else {
      Serial.print("Error sending POST request: ");
      Serial.println(httpResponseCode);
    }
    
    http.end();
    digitalWrite(LED_PIN, LOW);
  } else {
    Serial.println("WiFi Disconnected, cannot send coin data!");
  }
}
