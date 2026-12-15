// Ayn ring firmware, USB mode, for a board that only drives the LED ring.
// The button is on another board (ayn-button-usb). No Wi-Fi.
//
// The laptop runs bridge/ayn-bridge.mjs, which does all the internet work:
//
//   laptop -> ESP32   P                 the red button was just pressed (white at once)
//   laptop -> ESP32   S <c> <n> <w>     the light: c = g, a, r, u (unknown) or x (no data),
//                                       n = incident stage 0 to 4, w = 1 if a page is waiting
//   laptop -> ESP32   E <name>          an effect: sent, cooldown, error or ack
//   laptop -> ESP32   ?                 who are you? (answers READY ayn-ring-usb)
//
// Board: ESP32 Dev Module. Library (Library Manager): Adafruit NeoPixel.
// Close the Serial Monitor before you start the bridge: only one program can
// hold the USB port.
//
// Wiring:
//   ring DI  -> GPIO 13     ring 5V -> VIN (5V)     ring GND -> GND

#include <Adafruit_NeoPixel.h>

// ---- Pins and settings -----------------------------------------------------

const int RING_PIN = 13;
// 16 for one ring. 32 if you chain the second ring (ring 1 DO -> ring 2 DI).
const int RING_LEDS = 16;
const uint8_t BRIGHTNESS = 60;

const unsigned long BRIDGE_STALE_MS = 6000;  // no light from the laptop for this long: show "offline"
const unsigned long RESULT_WAIT_MS = 25000;  // after a press, wait this long for the laptop's answer
const int ACK_BLINKS = 10;
const unsigned long ACK_BLINK_MS = 400;

// ---- State -----------------------------------------------------------------

Adafruit_NeoPixel ring(RING_LEDS, RING_PIN, NEO_GRB + NEO_KHZ800);

enum Light { LIGHT_UNKNOWN, LIGHT_GREEN, LIGHT_AMBER, LIGHT_RED, LIGHT_OFFLINE };

Light light = LIGHT_OFFLINE;
int incidentStage = 0;
unsigned long recoveredAt = 0;
const unsigned long RECOVERED_GREEN_MS = 5000;
bool dispatchWaiting = false;  // paged and nobody has acknowledged yet
unsigned long lastState = 0;   // when the laptop last sent the light; 0 = never

enum Effect { FX_NONE, FX_PRESSED, FX_SENT, FX_COOLDOWN, FX_ERROR, FX_ACK };
Effect effect = FX_NONE;
unsigned long effectStart = 0;

String rx = "";  // the line being read from the laptop

// ---- Setup -----------------------------------------------------------------

void setup() {
  Serial.begin(115200);
  ring.begin();
  ring.setBrightness(BRIGHTNESS);
  ring.clear();
  ring.show();

  delay(200);
  Serial.println();
  Serial.println("READY ayn-ring-usb");
}

// ---- Main loop -------------------------------------------------------------
// Nothing in here waits for the network, so the ring stays quick.

void loop() {
  readBridge();
  render(millis());
  delay(16);  // about 60 frames a second
}

// ---- Laptop ----------------------------------------------------------------

void handleLine(const String& s) {
  if (s == "?") {
    Serial.println("READY ayn-ring-usb");
    return;
  }
  if (s == "P") {
    startEffect(FX_PRESSED);  // white until the laptop answers
    return;
  }
  if (s.length() < 3) return;
  if (s[0] == 'S' && s[1] == ' ') {
    char c = 'x';
    int stage = 0, waiting = 0;
    if (sscanf(s.c_str(), "S %c %d %d", &c, &stage, &waiting) == 3) {
      light = c == 'g' ? LIGHT_GREEN
              : c == 'a' ? LIGHT_AMBER
              : c == 'r' ? LIGHT_RED
              : c == 'u' ? LIGHT_UNKNOWN
                         : LIGHT_OFFLINE;
      if (stage == 4 && incidentStage != 4) recoveredAt = millis();
      incidentStage = stage;
      dispatchWaiting = waiting != 0;
      lastState = millis();
    }
  } else if (s[0] == 'E' && s[1] == ' ') {
    String e = s.substring(2);
    if (e == "sent") startEffect(FX_SENT);
    else if (e == "cooldown") startEffect(FX_COOLDOWN);
    else if (e == "error") startEffect(FX_ERROR);
    else if (e == "ack") startEffect(FX_ACK);
  }
}

void readBridge() {
  while (Serial.available()) {
    char c = (char)Serial.read();
    if (c == '\n') {
      handleLine(rx);
      rx = "";
    } else if (c != '\r' && rx.length() < 80) {
      rx += c;
    }
  }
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
  bool offline = lastState == 0 || now - lastState > BRIDGE_STALE_MS || light == LIGHT_OFFLINE;
  unsigned long t = now - effectStart;

  // One-off effects first. Each ends by setting effect back to FX_NONE.
  switch (effect) {
    case FX_PRESSED:  // instant feedback while the laptop sends the page
      if (t < RESULT_WAIT_MS) {
        fill(rgb(255, 255, 255, 0.35f));
        ring.show();
        return;
      }
      startEffect(FX_ERROR);  // no answer from the laptop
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
    // Dim blue comet: no light from the laptop (bridge not running, or no internet there).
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
  if (dispatchWaiting) comet(now, 1200, 255, 255, 255);
  else if (incidentStage == 1) comet(now, 2000, 100, 160, 255);
  else if (incidentStage == 2) comet(now, 1100, 20, 210, 255);
  else if (incidentStage == 3) comet(now, 1600, 210, 120, 255);
  // Stage 4 (recovery done): no comet, the ring goes back to the plain danger colour.

  ring.show();
}
