# Proof

Everything a judge needs to check that Ayn works, in one place.

| Evidence | Where | Status |
|----------|-------|--------|
| Submission video (10 December) | [YouTube](https://www.youtube.com/watch?v=bh6cx6yayTw) | Done |
| Screenshots of the console screen: green, amber, red and crew paged | `proof/screenshots/` | Done |
| Recording of the full console loop: forecast, amber light, silent heads-up, red button dispatch, Telegram ring, Acknowledge, ten green blinks | Link here | To do |
| Photos of the console hardware (riser, ESP32, LED ring, red button, phone stand) | `proof/photos/` | To do |
| Parts list and wiring | [docs/CONSOLE.md](../docs/CONSOLE.md), section 1 | Done |
| Firmware for the console | [firmware/ayn-console](../firmware/ayn-console) | Done |
| Real satellite data used by the first prototype (NOAA CoastWatch chlorophyll, HYCOM currents) | `Ayn_ desalination early warning.html` | Done |
| Feedback from three testers, at least one from water, marine science or Al Dhafra | `proof/testers/` | 2 of 3 ([Dr Karol Sikora, UOWD](testers/karol.md), [Oliver Chipongian, TAQA Transmission](testers/oliver.md)) |
| Partnership bonus: written reply from TAQA Transmission (Senior Engineer, Water Network Studies) on Shuweihat S2 | [proof/partnership/](partnership/README.md) | Done |

## Console screenshots

| | |
|---|---|
| ![Intake light green](screenshots/console-1-green.png) | ![Intake light amber](screenshots/console-2-amber.png) |
| Now: all intakes within normal range | +40 h: amber, bloom about 7 h from Plant A |
| ![Intake light red](screenshots/console-3-red.png) | ![Crew paged](screenshots/console-4-crew-paged.png) |
| +50 h: red, clean A3 within 6 h | Crew paged from the console |

## What the demo simulates

The dashboard replays a 72 hour bloom scenario with twelve invented membrane
trains, so the demo can be run on cue. The first prototype read real NOAA
chlorophyll and HYCOM currents. Shuweihat S4 in Al Dhafra is shown on the map
with its published capacity, but it is not part of the simulation.

## How to add tester feedback

Save each tester's notes as `proof/testers/<first-name>.md` with their role, the
date, what they tried and what they said. A screenshot of a message is fine too.
Ask them before putting their name in the repository.
