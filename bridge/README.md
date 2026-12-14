# USB bridge

Runs the console without Wi-Fi on the ESP32. The ESP32 is plugged into the laptop,
tells it when the button is pressed, and the laptop pages the crew over its own
internet connection. The laptop also reads the light from the server and sends it
to the ring.

```
button  --USB-->  ayn-bridge.mjs  --HTTPS-->  Ayn server  -->  Telegram
ring    <--USB--  ayn-bridge.mjs  <--HTTPS--  Ayn server
```

Use it when the hotspot or venue Wi-Fi is unreliable. The laptop still needs
internet, but it already does for the dashboard, and a laptop on Ethernet or a
stable Wi-Fi is far steadier than an ESP32 on a phone hotspot.

## Set up

1. In Arduino IDE open `firmware/ayn-console-usb/ayn-console-usb.ino`, choose
   ESP32 Dev Module and the console's port, and upload. It needs only the
   Adafruit NeoPixel library and no `secrets.h`.
2. Close the Arduino Serial Monitor. Only one program can use the USB port.
3. In a terminal, from the project folder:

   ```
   cd bridge
   npm install
   npm start
   ```

The bridge finds the ESP32 by itself. If it picks the wrong port, name it with
`npm start -- --port COM4`.

It reads the server address and device token from `firmware/ayn-console/secrets.h`
(the same file the Wi-Fi firmware uses), or from the `AYN_URL` and
`AYN_DEVICE_TOKEN` environment variables, or from `.env.local` in the project
root. The token is never printed.

Opening the port restarts the ESP32. That is normal.

## What you see

| Ring | Meaning |
|------|---------|
| Dim blue comet | The bridge is not running, or the laptop cannot reach the server |
| Green, amber, red | The intake light, as on the dashboard |
| White | The press is being sent |
| Two amber sweeps | Crew paged |
| Two white blinks | Already paged a moment ago |
| Three red blinks | The page did not go out |
| Ten green blinks | The crew acknowledged |

If a page fails, the bridge beeps, keeps retrying every two seconds for a minute,
and sends the page as soon as the connection is back. The ring blinks red once
when the first try fails and amber when a retry gets through.

## Going back to Wi-Fi

Upload `firmware/ayn-console/ayn-console.ino` again. The two firmwares do not
need each other.
