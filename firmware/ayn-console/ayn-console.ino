// Ayn console firmware, for the ESP32 in the console's drawer.
//
//   LED ring   shows the intake light the dashboard shows: green, amber, red.
//              A white comet circles while the crew has been paged and nobody
//              has acknowledged yet. One green flash when someone does.
//   Red button pages the crew for the train at the top of the cleaning list.
//
// Board: ESP32 Dev Module (ESP32-WROOM-32, CH340C USB).
// Libraries (Arduino IDE, Library Manager): Adafruit NeoPixel, ArduinoJson 7.
// Copy secrets.example.h to secrets.h and fill it in before uploading.
//
// Wiring (docs/CONSOLE.md has the full guide):
//   ring DI  -> GPIO 13     ring 5V -> VIN (5V)     ring GND -> GND
//   button COM -> GND       button NO -> GPIO 27
//   button LED + -> VIN     button LED - -> GND     (always lit)

#include <Adafruit_NeoPixel.h>
#include <ArduinoJson.h>
#include <HTTPClient.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>

#include "secrets.h"

// ---- Pins and settings -----------------------------------------------------

const int RING_PIN = 13;
const int BUTTON_PIN = 27;
// 16 for one ring. 32 if you chain the second ring (ring 1 DO -> ring 2 DI).
const int RING_LEDS = 16;
// 0 to 255. 60 is bright enough for a booth and keeps the USB current low.
const uint8_t BRIGHTNESS = 60;

const unsigned long POLL_MS = 1000;         // how often to ask the server for the light
const unsigned long DEBOUNCE_MS = 40;       // ignore switch bounce shorter than this
const unsigned long PRESS_QUEUE_MS = 60000; // a press made offline is sent if we reconnect within this
const unsigned long STALE_MS = 15000;       // no good answer for this long: show "offline"
const int ACK_BLINKS = 10;                  // green blinks when the crew acknowledges
const unsigned long ACK_BLINK_MS = 400;     // one blink: 240 ms on, 160 ms off

// ---- State -----------------------------------------------------------------

Adafruit_NeoPixel ring(RING_LEDS, RING_PIN, NEO_GRB + NEO_KHZ800);
WiFiClientSecure tls;

enum Light { LIGHT_UNKNOWN, LIGHT_GREEN, LIGHT_AMBER, LIGHT_RED };

Light light = LIGHT_UNKNOWN;
String dispatchId = "";      // latest page the server reported
int incidentStage = 0;
unsigned long recoveredAt = 0;
const unsigned long RECOVERED_GREEN_MS = 5000;
bool dispatchAcked = false;  // has it been acknowledged
unsigned long lastGoodPoll = 0;
unsigned long lastPoll = 0;

// One-off animations layered over the base light.
enum Effect { FX_NONE, FX_PRESSED, FX_SENT, FX_COOLDOWN, FX_ERROR, FX_ACK };
Effect effect = FX_NONE;
unsigned long effectStart = 0;

bool pressQueued = false;
unsigned long pressQueuedAt = 0;

// ---- Setup -----------------------------------------------------------------

void setup() {
  Serial.begin(115200);
  delay(200);
  Serial.println();
  Serial.println("[ayn] console starting");

  pinMode(BUTTON_PIN, INPUT_PULLUP);
  xTaskCreate(buttonTask, "button", 2048, NULL, 2, NULL);  // samples the button on its own
  delay(20);
  Serial.printf("[ayn] button pin at start: %s (should be HIGH)\n", digitalRead(BUTTON_PIN) == LOW ? "LOW" : "HIGH");
  ring.begin();
  ring.setBrightness(BRIGHTNESS);
  ring.clear();
  ring.show();

  // Hackathon shortcut: trust the server without checking its certificate.
  // The device token still protects the routes. For a real install, pin the
  // root certificate with tls.setCACert(...).
  tls.setInsecure();

  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  Serial.printf("[ayn] joining Wi-Fi \"%s\"\n", WIFI_SSID);
}

// ---- Main loop -------------------------------------------------------------

void loop() {
  unsigned long now = millis();

  if (buttonPressed(now)) {
    Serial.println("[ayn] button pressed");
    startEffect(FX_PRESSED);
    render(now);
    if (WiFi.status() == WL_CONNECTED) {
      sendNotify();
    } else {
      // Keep the press and send it when the hotspot comes back.
      pressQueued = true;
      pressQueuedAt = now;
      Serial.println("[ayn] offline, press queued");
    }
  }

  if (WiFi.status() == WL_CONNECTED) {
    if (pressQueued) {
      pressQueued = false;
      if (now - pressQueuedAt < PRESS_QUEUE_MS) sendNotify();
      else Serial.println("[ayn] queued press too old, dropped");
    }
    if (now - lastPoll >= POLL_MS) {
      lastPoll = now;
      poll();
    }
  }

  render(millis());
  delay(16);  // about 60 frames a second
}

// ---- Button ----------------------------------------------------------------

// The button is sampled every millisecond by its own task, so a press is seen
// even while loop() is busy in an HTTPS request (about a second at a time).
//
// The switch chatters: one press can flick the pin between LOW and HIGH a dozen
// times. So the task does not trust single edges. It keeps a score that goes up
// by two for every LOW sample and down by one for every HIGH sample (0 to 30).
// A press counts when the score reaches 12, which a contact that is LOW for
// even a third of the time will do. The button is ready again only when the
// score has fallen back to 0, so chatter in between changes nothing.
volatile bool pressPending = false;

const int SCORE_MAX = 30;
const int SCORE_PRESSED = 12;
const unsigned long REPEAT_MS = 500;  // ignore a second press this soon after one

void buttonTask(void* arg) {
  (void)arg;
  int score = 0;
  int peak = 0;
  bool down = false;
  unsigned long lastAccepted = 0;
  for (;;) {
    if (digitalRead(BUTTON_PIN) == LOW) {
      score += 2;
      if (score > SCORE_MAX) score = SCORE_MAX;
    } else if (score > 0) {
      score--;
    }
    if (score > peak) peak = score;

    if (!down && score >= SCORE_PRESSED) {
      down = true;
      unsigned long now = millis();
      if (lastAccepted == 0 || now - lastAccepted > REPEAT_MS) {
        lastAccepted = now;
        pressPending = true;
      }
    } else if (score == 0) {
      // Contact was seen but never strong enough to count: say so.
      if (!down && peak > 0) Serial.printf("[ayn] weak contact ignored (peak %d, needs %d)\n", peak, SCORE_PRESSED);
      down = false;
      peak = 0;
    }
    vTaskDelay(1);
  }
}

// True once per press.
bool buttonPressed(unsigned long now) {
  (void)now;
  if (!pressPending) return false;
  pressPending = false;
  Serial.println("[ayn] button pin LOW (pressed)");
  return true;
}

// ---- Server ----------------------------------------------------------------

// GET /api/device: the light colour and the latest page.
void poll() {
  // A fresh connection each time: reusing one TLS connection between polls
  // makes the ESP32 time out (-11) once the server has quietly closed it.
  HTTPClient http;
  http.setReuse(false);
  http.setTimeout(10000);
  http.setConnectTimeout(10000);
  if (!http.begin(tls, String(AYN_URL) + "/api/device")) return;
  http.addHeader("Authorization", String("Bearer ") + DEVICE_TOKEN);
  int code = http.GET();
  if (code != 200) {
    Serial.printf("[ayn] poll failed: %d %s\n", code, code > 0 ? http.getString().c_str() : http.errorToString(code).c_str());
    http.end();
    tls.stop();  // start the next poll from a clean connection
    return;
  }

  // getString handles chunked responses; the body is a few hundred bytes.
  String body = http.getString();
  http.end();
  JsonDocument doc;
  DeserializationError err = deserializeJson(doc, body);
  if (err) {
    Serial.printf("[ayn] bad JSON: %s\n", err.c_str());
    return;
  }

  const char* status = doc["status"] | "";
  Light next = strcmp(status, "critical") == 0 ? LIGHT_RED
               : strcmp(status, "watch") == 0  ? LIGHT_AMBER
               : strcmp(status, "healthy") == 0 ? LIGHT_GREEN
                                                : LIGHT_UNKNOWN;
  if (next != light) Serial.printf("[ayn] light -> %s (hour %d)\n", status, (int)(doc["hour"] | 0));
  light = next;

  JsonVariant d = doc["dispatch"];
  if (d.isNull()) {
    incidentStage = 0;
    dispatchId = "";
    dispatchAcked = false;
  } else {
    String id = d["id"] | "";
    bool acked = d["acked"] | false;
    // Flash green when a page we saw waiting gets acknowledged.
    if (id == dispatchId && acked && !dispatchAcked) {
      Serial.printf("[ayn] acknowledged by %s\n", (const char*)(d["by"] | "the crew"));
      startEffect(FX_ACK);
    }
    int newStage = d["stage"] | 0;
    if (newStage == 4 && incidentStage != 4) recoveredAt = millis();
    incidentStage = newStage;
    dispatchId = id;
    dispatchAcked = acked;
  }
  lastGoodPoll = millis();
}

// POST /api/device/notify: page the crew. Retries once on a network error.
void sendNotify() {
  for (int attempt = 1; attempt <= 2; attempt++) {
    HTTPClient http;
    http.setReuse(false);
    http.setTimeout(15000);
    http.setConnectTimeout(10000);
    if (!http.begin(tls, String(AYN_URL) + "/api/device/notify")) continue;
    http.addHeader("Authorization", String("Bearer ") + DEVICE_TOKEN);
    http.addHeader("Content-Type", "application/json");
    int code = http.POST("{}");
    String body = code > 0 ? http.getString() : "";
    http.end();

    if (code == 200) {
      if (body.indexOf("\"cooldown\"") >= 0) {
        Serial.println("[ayn] already paged a moment ago");
        startEffect(FX_COOLDOWN);
      } else {
        Serial.printf("[ayn] crew paged: %s\n", body.c_str());
        startEffect(FX_SENT);
        lastPoll = 0;  // pick up the new page straight away
      }
      return;
    }
    Serial.printf("[ayn] notify failed (attempt %d): %d %s\n", attempt, code, code > 0 ? body.c_str() : HTTPClient::errorToString(code).c_str());
    tls.stop();
    if (code > 0) break;  // the server answered; trying again will not help
    delay(400);
  }
  startEffect(FX_ERROR);
}

// ---- Ring ------------------------------------------------------------------

void startEffect(Effect e) {
  effect = e;
  effectStart = millis();
}

uint32_t rgb(uint8_t r, uint8_t g, uint8_t b, float level) {
  return ring.Color((uint8_t)(r * level), (uint8_t)(g * level), (uint8_t)(b * level));
}

void fill(uint32_t c) {
  for (int i = 0; i < RING_LEDS; i++) ring.setPixelColor(i, c);
}

// A bright dot running round the ring with a fading tail.
void comet(unsigned long t, unsigned long periodMs, uint8_t r, uint8_t g, uint8_t b) {
  float head = (float)(t % periodMs) / periodMs * RING_LEDS;
  for (int k = 0; k < 5; k++) {
    int i = ((int)head - k + RING_LEDS) % RING_LEDS;
    float level = 1.0f - k * 0.22f;
    ring.setPixelColor(i, rgb(r, g, b, level));
  }
}

void render(unsigned long now) {
  bool offline = WiFi.status() != WL_CONNECTED || now - lastGoodPoll > STALE_MS;
  unsigned long t = now - effectStart;

  // One-off effects first. Each ends by setting effect back to FX_NONE.
  switch (effect) {
    case FX_PRESSED:  // instant feedback while the request is in flight
      fill(rgb(255, 255, 255, 0.35f));
      ring.show();
      return;
    case FX_SENT:  // two quick sweeps of amber: the page is out
      if (t < 900) {
        ring.clear();
        comet(t, 450, 255, 150, 20);
        ring.show();
        return;
      }
      break;
    case FX_COOLDOWN:  // two short white blinks: already paged, nothing sent
      if (t < 700) {
        fill(((t / 175) % 2 == 0) ? rgb(255, 255, 255, 0.5f) : 0);
        ring.show();
        return;
      }
      break;
    case FX_ERROR:  // three red blinks: the page did not go out
      if (t < 1500) {
        fill(((t / 250) % 2 == 0) ? rgb(255, 0, 0, 1.0f) : 0);
        ring.show();
        return;
      }
      break;
    case FX_ACK:  // ten green blinks, then back to the intake colour
      if (t < ACK_BLINKS * ACK_BLINK_MS) {
        bool on = (t % ACK_BLINK_MS) < ACK_BLINK_MS * 6 / 10;
        fill(on ? rgb(0, 255, 60, 1.0f) : 0);
        ring.show();
        return;
      }
      break;
    default:
      break;
  }
  effect = FX_NONE;

  if (offline) {
    // Dim blue comet: looking for Wi-Fi or the server.
    ring.clear();
    comet(now, 1400, 0, 60, 255);
    ring.show();
    return;
  }

  // Base light. Green is steady, amber breathes, red pulses faster.
  float level = 1.0f;
  uint8_t r = 0, g = 0, b = 0;
  switch (light) {
    case LIGHT_GREEN:
      r = 0, g = 220, b = 90;
      break;
    case LIGHT_AMBER:
      r = 255, g = 140, b = 0;
      level = 0.55f + 0.45f * (0.5f + 0.5f * sinf(now / 2200.0f * TWO_PI));
      break;
    case LIGHT_RED:
      r = 255, g = 20, b = 10;
      level = 0.45f + 0.55f * (0.5f + 0.5f * sinf(now / 900.0f * TWO_PI));
      break;
    default:
      r = 60, g = 60, b = 60;
      level = 0.4f;
  }
  // Recovery just finished: hold steady green for 5 seconds, then show the danger colour again.
  if (incidentStage == 4 && now - recoveredAt < RECOVERED_GREEN_MS) {
    r = 0, g = 220, b = 90;
    level = 1.0f;
  }
  fill(rgb(r, g, b, level));

  // Paged, nobody has acknowledged yet: a white comet circles over the light.
  if (dispatchId.length() > 0 && !dispatchAcked) comet(now, 1200, 255, 255, 255);
  else if (incidentStage == 1) comet(now, 2000, 100, 160, 255);
  else if (incidentStage == 2) comet(now, 1100, 20, 210, 255);
  else if (incidentStage == 3) comet(now, 1600, 210, 120, 255);
  // Stage 4 (recovery done): no comet, the ring goes back to the plain danger colour.

  ring.show();
}
