# The Ayn console: wiring and setup

The console is the booth version of Ayn: a monitor showing the console screen,
an LED ring that shows the intake light, a big red button that pages the crew,
and a phone on a stand running Telegram.

```
 press play          light goes amber       press the red button      crew taps Acknowledge
 72 h replay   -->   silent heads-up   -->  phone rings, screen  -->  screen shows who and when,
 on the screen       on the phone           shows "Crew paged"        ring flashes green
```

Setup takes about an hour the first time: 20 minutes for the server, 20 for the
Arduino IDE, 20 for wiring and testing. Nothing needs soldering if the LED ring
arrives with wires attached (see step 3.2).

## Three-screen rehearsal

Open /plant, /console and /voice at the same origin in three windows. The plant
camera stops touring when it receives a target. Use Resume tour to follow the
bloom again. The windows use browser storage events locally. Separate devices
need the same Supabase project and public Realtime broadcast enabled. Only the
target, forecast hour and optional simulated loss comparison travel on the
focus channel. All open screens in the project share this demo.

Try these English prompts on /voice, spoken or typed.

- “Show the pump at Plant B.”
- “Show me train A3.”
- “What if we delay cleaning A3 by six hours?”
- “Which train should we clean first?”

Named targets and delay comparisons work with typed input without a model.
Microphone transcription and general questions use the existing voice backend.
Ayn selects a single target per question. It prioritizes an explicit train and
otherwise looks for named equipment or the first valid train in the answer.
The equipment highlights identify model geometry. There is no independent
telemetry for each component.

### Simulation

Select What if? on /console or Compare scenarios on /dashboard. The comparison
uses a snapshot at the selected hour, even if playback continues. Try A3 near
+72 h to see a six-hour delay push up lost output. Early in playback both
options can have the same downtime. A request to do nothing models a 72-hour
wait followed by cleaning. Unspecified delays default to six hours.

These are illustrative assumptions. The model holds the current pressure rate
constant until cleaning, uses a two-hour clean and adds an hour of recovery per
hour beyond the 15% limit, capped at six extra hours. Flow is nameplate MIGD
times 4,546.09 cubic metres per day, divided by 24. Estimated lost production
equals hourly flow times downtime. Defaults are AED 4 per cubic metre and
1.5 cubic metres per household per day. Edit assumptions for a single comparison.
Opening a new comparison restores defaults. Results are scenario estimates and
do not change the forecast or operate equipment.

### Incident response

Run drill on /console rehearses the five stages locally without contacting
Telegram. For live use, apply the updated supabase/notifications.sql and
configure the existing Telegram webhook and service role. A delivered dispatch
opens the newest incident. Tap Acknowledge, Start inspection, Complete
intervention and Verify recovery in the original Telegram message. Each step
records the crew member and time. Verification is a crew confirmation.
The console then offers a downloadable text report. Download it before
resetting the demo. Minimize returns to the forecast and View incident reopens it.

Reflash the updated ESP32 sketch to see the progress colours. The moving
light is white while waiting, blue after acknowledgement, cyan for inspection,
violet after intervention and green after verification. The base colour still
shows intake risk. Device polling shows the latest page for ten minutes.

Run the offline checks with Node 24 or newer using
`node --test scripts/test-operations.mjs`. The webhook check mocks Telegram and Supabase.

## 1. Parts

Bought:

| Part | Used for |
|------|----------|
| Metal monitor riser with drawer | Monitor on top, ESP32 and cables in the drawer |
| AITRIP ESP32-WROOM-32, Type-C, CH340C (x2) | The console's brain. One is a spare |
| DIYmall WS2812B 16-LED ring (x2) | The intake light. One is a spare, or chain both |
| Easyget 100 mm 5 V illuminated dome button | Pages the crew |
| UCTRONICS alligator-clip jumpers | Clip onto the button's tabs |
| DuPont female-to-female jumpers | Ring and ESP32 header pins |
| UGREEN USB-A to USB-C cable | Power and uploads |
| Tycom phone stand | Crew phone |

Still needed:

- A USB wall plug, 5 V and at least 1 A (any phone charger).
- A small box for the button, with an 85 to 90 mm hole in the lid. Cardboard or
  foam board is fine. The button is too big for the riser.
- The monitor. Anything landscape works: the console screen scales itself to fit.

## 2. Server setup (once)

### 2.1 Device token

The ESP32 proves who it is with a shared secret. Make one:

```bash
node -e "console.log(require('crypto').randomBytes(24).toString('hex'))"
```

In Vercel, Settings, Environment Variables, add `AYN_DEVICE_TOKEN` with that
value. Keep the value: it goes into the firmware in step 4.3.

### 2.2 Database

In the Supabase SQL editor, run [`supabase/notifications.sql`](../supabase/notifications.sql)
again. It adds the `source` column and the new message kinds. It is safe to
run more than once.

### 2.3 Deploy and check

```bash
git push origin main
npx vercel --prod
```

Check the device route answers (swap in your token):

```bash
curl -H "Authorization: Bearer YOUR_TOKEN" https://ayn-pi.vercel.app/api/device
```

You should get something like `{"status":"healthy","hour":0,"topTrain":"A3","dispatch":null}`.

| Answer | Meaning |
|--------|---------|
| `Wrong device token` | The token in the request does not match Vercel's |
| `AYN_DEVICE_TOKEN is not set` | Add it in Vercel and redeploy |
| `Supabase is not set up` | `NEXT_PUBLIC_SUPABASE_URL` or `SUPABASE_SERVICE_ROLE_KEY` is missing |

### 2.4 The console screen

On the computer driving the monitor, open https://ayn-pi.vercel.app/console and
sign in with the demo password. Press **F** for full screen.

| Key | Does |
|-----|------|
| Space | Play or pause the 72 h forecast |
| R | Reset to now |
| F | Full screen |

The ring follows whatever this screen is showing, because the screen publishes
its hour to Supabase as it plays. The dashboard has a **Console mode** link in
its header too.

### 2.5 The voice screen (second monitor)

On the second monitor, open https://ayn-pi.vercel.app/voice. It is Ask Ayn on
its own screen: a big microphone button, the question, and the answer in large
type, read aloud. It follows the hour the console screen is showing, so answers
always match the main monitor; it never moves the clock itself.

| Key | Does |
|-----|------|
| Space | Start listening (press again to stop), or stop an answer being read |
| Esc | Stop reading the answer |

Visitors can also tap one of the suggested questions or type one. Use the
https address: browsers only allow the microphone on secure pages. The first
time, the browser asks for microphone access; allow it.

### 2.6 The plant screen (third monitor)

Open https://ayn-pi.vercel.app/plant. It is the 3D plant on its own screen,
with the trains at that plant beside it. Like the voice screen, it follows the
hour the console is showing.

- **Follow the bloom** (on by default) shows the plant the bloom threatens
  most, so it switches to Plant A as the bloom drifts in. Pick a plant to pin it.
- **Tour** moves the camera between the overview, the vessel row and the intake
  every 12 seconds. Dragging or zooming the plant stops it; press Tour to restart.
- Click a vessel or a train in the list for its readings and forecast.

## 3. Wiring

### 3.1 Pins

```
                 ESP32 DevKit (USB-C at the bottom)
                 ┌───────────────────────┐
                 │                       │
   ring 5V  ───► │ VIN (5V)       GPIO 13│ ◄─── ring DI (data in)
   ring GND ───► │ GND            GPIO 27│ ◄─── button NO
 button COM ───► │ GND                   │
                 │          USB-C        │ ◄─── USB cable to the wall plug
                 └───────────────────────┘

   button LED +  ───►  VIN (5V)      the button glows whenever the console is on
   button LED -  ───►  GND
```

| From | To | Wire |
|------|----|------|
| Ring **5V** (or VCC) | ESP32 **VIN** | DuPont |
| Ring **GND** | ESP32 **GND** | DuPont |
| Ring **DI** (or IN) | ESP32 **GPIO 13** (`D13` or `13`) | DuPont |
| Button switch **COM** | ESP32 **GND** | Alligator clip |
| Button switch **NO** | ESP32 **GPIO 27** | Alligator clip |
| Button LED **+** | ESP32 **VIN** | Alligator clip |
| Button LED **−** | ESP32 **GND** | Alligator clip |

The board has more than one GND pin. Use any of them; they are the same.

If your AITRIP set came with the black expansion board, push the ESP32 into it.
Each GPIO then has its own row of pins, often marked G, V and S (ground, power,
signal). Use the **S** pin for GPIO 13 and GPIO 27. Check the board's power
jumper before using its V pins: on some it is 3.3 V.

### 3.2 The LED ring

Look at the back of the ring. There are three or four pads: **DI** (data in),
**5V**, **GND** and sometimes **DO** (data out).

- If it came with a lead attached, push DuPont jumpers onto the lead's pins.
- If the pads are bare, the "no soldering" plan does not work for the ring.
  Small alligator clips can hold on bare pads for a test, but they slip. Ask a
  maker space or a friend with an iron to solder on three header pins; it is a
  five-minute job.

Data goes into **DI**, not DO. To use both rings as one 32-LED light, connect
ring 1 **DO** to ring 2 **DI**, both 5V to VIN and both GND to GND, then set
`RING_LEDS = 32` at the top of the firmware.

### 3.3 The button

The 100 mm dome has two sets of tabs underneath:

- The **microswitch**, usually a small box with three tabs marked **COM**,
  **NO** and **NC**. Use COM and NO. Leave NC empty.
- The **LED**, two tabs marked **+** and **−** (or red and black wires).

Clip the alligator ends onto the tabs and push the other ends onto the ESP32's
pins. Make sure no two clips touch each other: wrap the jaws in a bit of tape
once they are on.

### 3.4 Power

USB-C from the ESP32 to the wall plug. That powers the board, the ring and the
button LED. The firmware keeps the ring at about a quarter of full brightness,
so a 1 A plug is plenty.

## 4. Firmware

### 4.1 Arduino IDE and the ESP32 package

1. Install the Arduino IDE 2 from https://www.arduino.cc/en/software.
2. File, Preferences, **Additional boards manager URLs**, add:
   `https://espressif.github.io/arduino-esp32/package_esp32_index.json`
3. Tools, Board, Boards Manager. Search **esp32** and install
   **esp32 by Espressif Systems**.
4. Tools, Manage Libraries. Install **Adafruit NeoPixel** and **ArduinoJson**
   (version 7).

### 4.2 The CH340 USB driver (Windows)

The AITRIP board talks over a CH340C chip. Plug the board in and open Device
Manager. If it shows up under **Ports (COM & LPT)** as `USB-SERIAL CH340 (COM5)`
or similar, you are set. If it shows as an unknown device, install the driver
from the chip maker, WCH: search "CH341SER" on wch-ic.com, run the installer,
then unplug and replug the board.

Use the UGREEN cable. Some USB-C cables only carry power, and the board will not
show up at all with those.

### 4.3 Secrets

In `firmware/ayn-console/`, copy `secrets.example.h` to `secrets.h` and fill in:

- `WIFI_SSID` and `WIFI_PASSWORD`: your phone's hotspot. The ESP32 only joins
  **2.4 GHz** networks. On an iPhone, turn on **Maximise Compatibility** under
  Personal Hotspot. On Android, set the hotspot band to 2.4 GHz.
- `AYN_URL`: `https://ayn-pi.vercel.app`
- `DEVICE_TOKEN`: the token from step 2.1.

`secrets.h` is in `.gitignore`, so it never reaches GitHub.

### 4.4 Upload

1. Open `firmware/ayn-console/ayn-console.ino` in the Arduino IDE.
2. Tools, Board: **ESP32 Dev Module**. Tools, Port: the CH340 COM port.
3. Click Upload. If it stops at `Connecting....___....`, hold the **BOOT**
   button on the board until the upload starts, then let go.
4. Tools, Serial Monitor, set to **115200 baud**. You should see:

```
[ayn] console starting
[ayn] joining Wi-Fi "your-hotspot-name"
[ayn] light -> healthy (hour 0)
```

## 5. What the ring means

| Ring | Meaning |
|------|---------|
| Green, steady | Intake light green |
| Amber, breathing | Intake light amber: the bloom is on its way |
| Red, pulsing | Intake light red: an intake is at critical risk |
| White comet circling over the colour | The crew has been paged and nobody has acknowledged |
| Ten green blinks | Someone tapped Acknowledge |
| Dim white while the button is down | Sending the page |
| Two amber sweeps | The page went out |
| Two short white blinks | Already paged in the last 15 s, nothing sent |
| Three red blinks | The page did not go out (see Serial Monitor) |
| Blue comet | Looking for Wi-Fi or the server |
| Grey | Connected, no answer yet |

## 6. Test run

1. Phone hotspot on, console plugged in. The ring goes blue, then green.
2. On the console screen, press **Space**. The ring follows: green, then
   amber at +28 h (the crew phone gets a silent heads-up), then red at +47 h.
   The whole replay takes 14 seconds, so amber comes about 5 s in and red
   about 9 s in.
3. Press the red button. The ring sweeps amber twice, the console screen shows
   **Crew paged**, and the crew phone rings.
4. On the phone, tap **Acknowledge**. Within a second or two the screen shows
   **Acknowledged** with the name, and the ring blinks green ten times.
5. Press **R** on the console screen before the next visitor.

## 7. Troubleshooting

| Problem | Fix |
|---------|-----|
| Ring stays blue | Hotspot not on 2.4 GHz, wrong password in `secrets.h`, or `AYN_URL` has a typo. The Serial Monitor shows which. |
| Ring flickers or shows wrong colours | The ESP32's 3.3 V data signal is at the edge of what a 5 V ring accepts. Move the ring's 5V wire from VIN to the **3V3** pin: it gets slightly dimmer and the data becomes reliable. |
| Ring does nothing | Data wire on DO instead of DI, or on the wrong GPIO. |
| Button does nothing | Clips on COM and NC instead of COM and NO. The Serial Monitor prints `[ayn] button pressed` on every press. |
| Button LED off | LED + and − swapped, or the LED tabs are not clipped. |
| Three red blinks on press | Read the Serial Monitor. `401`: token mismatch. `503`: Telegram or Supabase not set up on Vercel. |
| Ring colour does not follow the screen | The console screen needs Supabase live mode: its badge should say **Live**, not Simulated. |
| Phone gets the page but the screen never shows Acknowledged | Open `/api/notify/setup` once while signed in, to point Telegram's webhook at the deployment. |
| Board not found when uploading | Install the CH340 driver (4.2) and use a data USB cable. |

## 8. How it talks to the server

The ESP32 asks `GET /api/device` about every 0.7 s. The answer is the intake
light, worked out from the hour the console screen is showing, and the latest
page in the last 10 minutes:

```json
{ "status": "watch", "hour": 31, "topTrain": "A3", "dispatch": { "id": "…", "train": "A3", "acked": false, "by": null } }
```

A button press is `POST /api/device/notify`. The server pages the crew for the
train at the top of the cleaning list, with the same message, cooldown and
Acknowledge flow as the **Notify crew** button on screen. Both routes are
public in `proxy.ts` and check `Authorization: Bearer <AYN_DEVICE_TOKEN>`
instead of the demo password.

If the hotspot drops when the button is pressed, the firmware keeps the press
and sends it when it reconnects, as long as that is within a minute.

## USB mode (no Wi-Fi on the ESP32)

If the hotspot or venue Wi-Fi is unreliable, run the console over USB. The
ESP32 reports the button to the laptop, and a small program on the laptop pages
the crew and feeds the ring. See [bridge/README.md](../bridge/README.md).
