// Copy this file to config.h and fill it in. config.h stays on your computer; git ignores it.
#pragma once

const char* WIFI_NAME = "your-wifi-name";
const char* WIFI_PASSWORD = "your-wifi-password";

// The computer running the backend
const char* COIN_URL = "http://192.168.1.10:4000/api/coin";

// The same text as COIN_KEY on the server
const char* COIN_KEY = "paste-your-coin-key-here";

// Most coin slots send one pulse per peso
const int PESOS_PER_PULSE = 1;
