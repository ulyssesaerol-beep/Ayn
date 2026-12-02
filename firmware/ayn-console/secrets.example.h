// Copy this file to secrets.h (same folder) and fill it in.
// secrets.h is in .gitignore, so your Wi-Fi password and token stay off GitHub.

// Your phone's hotspot. The ESP32 only joins 2.4 GHz networks: on an iPhone,
// turn on Maximise Compatibility in Personal Hotspot.
#define WIFI_SSID "your-hotspot-name"
#define WIFI_PASSWORD "your-hotspot-password"

// The deployed site, no slash at the end.
#define AYN_URL "https://ayn-pi.vercel.app"

// The same value as AYN_DEVICE_TOKEN in Vercel.
#define DEVICE_TOKEN "paste-the-device-token-here"
