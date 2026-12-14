// Ayn button test. No Wi-Fi, no server, no ring. Just the button on GPIO 27.
//
// Upload this, open the Serial Monitor at 115200, and press the button.
// Every press should print one LOW line and one HIGH line. If a press you made
// prints nothing, the pin never saw it: look at the clips and the tabs.
// Re-upload firmware/ayn-console when you are done.
//
// Wiring: button COM -> GND, button NO -> GPIO 27.

const int BUTTON_PIN = 27;
const int LED_PIN = 2;  // the board's own LED on most ESP32 dev boards

volatile unsigned long edges = 0;     // every change the pin makes, counted by an interrupt
volatile unsigned long lastEdgeMs = 0;

void IRAM_ATTR onEdge() {
  edges++;
  lastEdgeMs = millis();
}

void setup() {
  Serial.begin(115200);
  delay(300);
  pinMode(BUTTON_PIN, INPUT_PULLUP);
  pinMode(LED_PIN, OUTPUT);
  attachInterrupt(digitalPinToInterrupt(BUTTON_PIN), onEdge, CHANGE);
  Serial.println();
  Serial.println("[test] button test ready. Press the button.");
  Serial.printf("[test] pin at start: %s (should be HIGH)\n", digitalRead(BUTTON_PIN) == LOW ? "LOW" : "HIGH");
}

void loop() {
  static int last = HIGH;
  static unsigned long lowAt = 0, edgesAtLow = 0, edgesSeen = 0, presses = 0;

  int level = digitalRead(BUTTON_PIN);
  unsigned long ms = millis();
  digitalWrite(LED_PIN, level == LOW ? HIGH : LOW);

  if (level != last) {
    if (level == LOW) {
      presses++;
      lowAt = ms;
      edgesAtLow = edges;
      Serial.printf("[%lu ms] LOW   press #%lu\n", ms, presses);
    } else {
      Serial.printf("[%lu ms] HIGH  held %lu ms, extra edges during press: %lu\n",
                    ms, ms - lowAt, edges - edgesAtLow - 1);
    }
    last = level;
    edgesSeen = edges;
  }

  // Changes the interrupt counted but the loop never saw: a contact too short to read.
  if (level == HIGH && edges != edgesSeen && ms - lastEdgeMs > 50) {
    Serial.printf("[%lu ms] BLIP  %lu edge(s) the loop missed: a very short contact\n", ms, edges - edgesSeen);
    edgesSeen = edges;
  }

  delay(1);
}
