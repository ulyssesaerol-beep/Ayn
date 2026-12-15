// Ayn button firmware, USB mode, for a board that only reads the red button.
// The LED ring is on another board (ayn-ring-usb). No Wi-Fi.
//
//   ESP32 -> laptop   PRESS             the red button was pressed
//   ESP32 -> laptop   INFO ...          a note, for example a weak contact that was ignored
//   laptop -> ESP32   ?                 who are you? (answers READY ayn-button-usb)
//
// The laptop runs bridge/ayn-bridge.mjs. Board: ESP32 Dev Module. No libraries.
// Close the Serial Monitor before you start the bridge: only one program can
// hold the USB port.
//
// Wiring:
//   button COM -> GND       button NO -> GPIO 27
//   button LED + -> VIN     button LED - -> GND     (always lit)
// The small blue LED on the board blinks for 200 ms on each press.

const int BUTTON_PIN = 27;
const int LED_PIN = 2;  // the on-board LED

void setup() {
  Serial.begin(115200);
  pinMode(BUTTON_PIN, INPUT_PULLUP);
  pinMode(LED_PIN, OUTPUT);
  xTaskCreate(buttonTask, "button", 2048, NULL, 2, NULL);  // samples the button on its own
  delay(200);
  Serial.println();
  Serial.println("READY ayn-button-usb");
}

volatile unsigned long weakCount = 0;
unsigned long weakShown = 0;
unsigned long ledOffAt = 0;

void loop() {
  while (Serial.available()) {
    char c = (char)Serial.read();
    if (c == '?') Serial.println("READY ayn-button-usb");
  }

  if (buttonPressed()) {
    Serial.print("PRESS\n");
    digitalWrite(LED_PIN, HIGH);
    ledOffAt = millis() + 200;
  }
  if (ledOffAt && millis() > ledOffAt) {
    digitalWrite(LED_PIN, LOW);
    ledOffAt = 0;
  }

  if (weakCount != weakShown) {
    weakShown = weakCount;
    Serial.print("INFO weak button contact ignored\n");
  }
  delay(5);
}

// ---- Button ----------------------------------------------------------------

// Sampled every millisecond by its own task. The switch chatters, so the task
// keeps a score: up by two for every LOW sample, down by one for every HIGH one
// (0 to 30). A press counts when the score reaches 12, and the button is ready
// again when the score is back to 0.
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
      if (!down && peak > 0) weakCount++;
      down = false;
      peak = 0;
    }
    vTaskDelay(1);
  }
}

// True once per press.
bool buttonPressed() {
  if (!pressPending) return false;
  pressPending = false;
  return true;
}
