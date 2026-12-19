# Ayn | Algal bloom early warning for desalination plants

[Demo video](https://youtu.be/akNgww-1rGo) · [Live demo](https://ayn-pi.vercel.app) · [Dashboard](https://ayn-pi.vercel.app/dashboard) · [Three-screen walkthrough](#try-the-three-screen-demo) · [Run locally](#quick-start)

Ayn helps desalination crews answer three questions. Which intake is in the path
of a bloom? Which reverse osmosis (RO) train will need cleaning first? How much
water production could an earlier clean preserve?

The demo follows a **simulated 72-hour bloom** across three UAE plants and
12 fictional RO trains. Ask a question in English to locate equipment in 3D,
compare cleaning times, or rehearse a crew response through recovery. The home
page is public. The interactive screens require the demo password.

Built for **Tatweer, Track 1: Environment**, with a focus on plants on the Al
Dhafra coast such as Shuweihat S4.

## Demo video

[![Ayn demo video](https://img.youtube.com/vi/akNgww-1rGo/hqdefault.jpg)](https://youtu.be/akNgww-1rGo)

[Watch the demo on YouTube](https://youtu.be/akNgww-1rGo) (3:51). It shows the full loop on the physical
console: the replay builds from green to red, the red button pages the crew on
Telegram, the crew acknowledges, and the ring tracks recovery. It then shows
Ask Ayn by voice and the feedback from the people who tested Ayn.

| | |
|---|---|
| ![Console, intake light red](proof/screenshots/console-3-red.png) | ![Crew paged](proof/screenshots/console-4-crew-paged.png) |

[Earlier six-minute walkthrough from the 10 December check-in](https://www.youtube.com/watch?v=bh6cx6yayTw) · [Project files](https://drive.google.com/drive/folders/1huCG4z7EGji_0Pzo0uXcq5q7JUJyLdiU?usp=sharing)

## Try the three-screen demo

Open these pages in separate windows of the same browser. One monitor per
window works best. For a single screen, use the [dashboard](https://ayn-pi.vercel.app/dashboard).

| Screen | What to try |
| --- | --- |
| [Console](https://ayn-pi.vercel.app/console) | Move the forecast timeline, compare cleaning times and follow an incident. |
| [Voice](https://ayn-pi.vercel.app/voice) | Press Space to speak in English, type a question or select a suggested prompt. |
| [Plant](https://ayn-pi.vercel.app/plant) | Watch the camera pause its tour, switch plants and outline the selected equipment. Choose **Resume tour** to return to automatic tracking. |

1. On **Voice**, ask “Show me the pump at Plant B.” Look for the highlighted pump on **Plant**.
2. On **Console**, drag the timeline to **+72 h**, when A3 has reached the cleaning limit.
3. Ask “What if we delay cleaning A3 by six hours?” **Plant** highlights A3 and **Console** opens the water impact comparison. Move the delay slider to see how the result changes.
4. Close the comparison and select **Run drill** on **Console**. Advance through acknowledgement, inspection, intervention and recovery. Download the incident report before exiting the drill.

> **For rehearsals**, use **Run drill** to simulate the response without contacting the crew.
> With Telegram enabled, playing the forecast can send a real silent heads-up.
> **Page from screen**, **Notify crew** and the physical red button send real crew alerts.

## What the water estimates mean

Open **What if? · Water impact** on the console or **Compare scenarios** on the
dashboard. Both options use the same forecast snapshot, so playback can continue
without changing the comparison. The simulator leaves the shared forecast unchanged.

| Measure | How Ayn estimates it |
| --- | --- |
| Downtime | A two-hour clean plus one recovery hour for each hour past the 15% pressure-drop limit, capped at six extra hours. |
| Output at risk | Train capacity in million imperial gallons per day (MIGD) × 4,546.09 ÷ 24 × downtime in hours, giving cubic metres. |
| Household equivalent | Lost output divided by an assumed 1.5 m³ per household per day. |
| Financial exposure | Lost output valued at AED 4 per m³. |
| Output preserved | Estimated loss with a delayed clean minus estimated loss with an immediate clean. |

The model projects pressure drop at the current rate. Early in the replay, both
choices may finish with the same downtime because neither crosses the limit.
**Edit assumptions** changes capacity, water value, household demand and cleaning
or recovery times for the current comparison. These figures illustrate potential
losses. They are not measured savings or operating instructions.

## Why it matters

Algal blooms clog intake screens and foul RO membranes. In 2009 a harmful algal
bloom forced the Ghaleelah desalination plant in Ras Al Khaimah to shut down for
up to ten hours a day for several days. Most UAE drinking water comes from
desalination, and Abu Dhabi is moving most of its capacity to RO, which is more
sensitive to fouling than thermal plants.

Shuweihat S4 RO in Al Dhafra supplies up to 70 million imperial gallons a day
(318,225 m³) of drinking water, mainly for the Al Dhafra region (EWEC, 2022). It
is shown on Ayn's map for reference.

## How the crew responds

The console ranks trains by time to their cleaning limit. The intake light
separately tracks bloom risk. A person decides whether to dispatch the crew.

| Stage | Crew action | ESP32 ring with updated firmware |
| --- | --- | --- |
| Crew paged | Press the red button or page from the app. | White moving light |
| Crew acknowledged | Tap **Acknowledge** in Telegram. | Ten green blinks, then blue moving light |
| Inspection started | Tap **Start inspection**. | Cyan moving light |
| Intervention completed | Tap **Complete intervention**. | Violet moving light |
| Recovery verified | Tap **Verify recovery**. | Green moving light |

Each Telegram step updates the original message and records who acted and when.
The console shows elapsed time and offers a downloadable report after the crew
confirms recovery. The ring's base colour continues to show intake risk.

See the [console guide](docs/CONSOLE.md) for parts, wiring, firmware and rehearsal
instructions. The [ESP32 sketch](firmware/ayn-console/ayn-console.ino) polls
`/api/device` once a second.

## For the judges

| Criterion | Where to look |
|-----------|---------------|
| Proof | [proof/README.md](proof/README.md) for walkthrough, screenshots and evidence checklist |
| Novelty | [docs/PRIOR-WORK.md](docs/PRIOR-WORK.md) for the Masdar Institute and Bayanat red tide work, and what Ayn adds |
| Impact on Al Dhafra | [Shuweihat S4](#why-it-matters) and [water estimates](#what-the-water-estimates-mean) |
| Sustainability | [docs/SUSTAINABILITY.md](docs/SUSTAINABILITY.md) for running costs, who pays, who maintains it |
| Partnership | [proof/partnership/](proof/partnership/) |

## Quick start

Use Node.js 24 or newer for the app and test scripts. From the repository root, run

```bash
npm install
npm run dev
```

Open [Console](http://localhost:3000/console), [Plant](http://localhost:3000/plant)
and [Voice](http://localhost:3000/voice) in the same browser. Without service keys,
you can type the two example prompts above, compare cleaning times and run a drill.
Local windows share the clock and focus through browser storage events.

### Optional services

Copy the settings you need from [`.env.example`](.env.example) into `.env.local`
and restart the development server after changing them.

| Feature | Setup |
| --- | --- |
| Microphone and general questions | Add `GROQ_API_KEY`. Use localhost or HTTPS and allow microphone access. |
| Shared clock and focus across devices | Run [schema.sql](supabase/schema.sql) and set the two public Supabase variables. Use the same project on all screens and enable Realtime broadcast. |
| Simulated reading updates | Add the server-side service role key and run `npm run live` in a second terminal. This advances the shared clock and writes readings. |
| Telegram and incident history | Run [notifications.sql](supabase/notifications.sql) and follow [Notify crew](#notify-crew). |
| Physical console | Configure `AYN_DEVICE_TOKEN` and flash the [firmware](firmware/ayn-console) using the [console guide](docs/CONSOLE.md). |

### Checks

```bash
node --test scripts/test-operations.mjs
npx tsc --noEmit
npm run build
```

The tests cover voice targeting, water estimates and incident progression with
mocked Telegram and Supabase requests. See [DEMO.md](DEMO.md) for the shared
forecast walkthrough.

## Architecture

- **Next.js and Three.js** render the dashboard and three linked screens.
  [Focus routing](lib/ayn/focus.ts) sends a plant and equipment target, forecast
  hour and optional comparison through local storage events and Supabase
  Realtime broadcast. Audio and transcripts stay out of the focus messages.
- **Supabase** stores the shared clock, train readings and incident records.
  The console and dashboard drive the clock. Voice and Plant follow it.
- **Forecast and impact models** run in [model.ts](lib/ayn/model.ts) and
  [impact.ts](lib/ayn/impact.ts). A language model is unnecessary for the calculations.
- **Telegram and ESP32** use server routes for dispatch and response tracking.
  The device reads the latest dispatch for ten minutes.

## Forecasting model

A simulated chlorophyll patch drifts along the UAE coast over 72 hours. Each
intake receives a risk score between 0 and 1. Each train's pressure drop rises
at its base rate plus its bloom sensitivity multiplied by intake risk.
Readings from `train_readings` override the simulated values for covered hours.

A train is **critical** at a pressure drop of 15% above its clean baseline,
on **watch** if the current rate would take it to the limit within 72 hours,
and **healthy** otherwise. The list ranks trains by estimated time to the limit.

## Ask Ayn

| Stage | Model | Role |
|-------|-------|------|
| 1 | `whisper-large-v3` | Mic → text |
| 2 | `openai/gpt-oss-20b` | Fixes misheard words ("strain A3" → "train A3") |
| 3 | `openai/gpt-oss-120b` | Answers from the numbers on screen |
| 4 | Browser speech | Speaks the answer |

For general questions, the app sends the question and a snapshot of fleet
metrics, train rankings and intake risk to `/api/ask`. Override the default
models with `GROQ_CHAT_MODEL`, `GROQ_STT_MODEL` and `GROQ_CORRECT_MODEL`.

On **Voice**, a named train takes priority. For broader questions, Ayn can use
the answer to select a train or equipment such as intake screens, filters,
pumps and the brine outfall. A highlight identifies one model component at a
time. It does not indicate an independent sensor reading.

## API

| Method | Path | Description |
|--------|------|-------------|
| POST | `/api/ask` | Answer a question from the current snapshot |
| POST | `/api/transcribe` | Whisper transcription + correction pass |
| GET | `/api/health` | Which Groq models are configured |
| GET | `/api/notify` | Whether Telegram alerts and tracking are configured |
| POST | `/api/notify` | Page the crew for a train (`dispatch`) or send the automatic heads-up (`warning`) |
| GET | `/api/notify/setup` | List chats and configure the Telegram webhook |
| POST | `/api/telegram` | Record crew milestones after checking the Telegram secret header |
| GET | `/api/device` | Return intake status and the latest dispatch stage with `AYN_DEVICE_TOKEN` |
| POST | `/api/device/notify` | Page the crew from the console button with `AYN_DEVICE_TOKEN` |

## Notify crew

The device playing the forecast sends one silent heads-up per run when the
intake light first leaves green. A manual page starts the incident workflow.
A second page within 15 seconds counts as the same press.

### Telegram setup

1. In Telegram, message **@BotFather**, send `/newbot` and copy the token.
2. Create a group for the crew and add the bot to it. Send `/chatid` in the group.
3. In the Supabase SQL editor, run [`supabase/notifications.sql`](supabase/notifications.sql).
4. In Vercel, add `TELEGRAM_BOT_TOKEN` and `SUPABASE_SERVICE_ROLE_KEY`, then redeploy.
5. Signed in, open `/api/notify/setup`. Copy your group's id from `chatsSeen` (it
   starts with `-100`) into `TELEGRAM_CHAT_ID`, redeploy, and open
   `/api/notify/setup` once more to point the webhook at the deployment.

For existing installations, rerun the current [notifications.sql](supabase/notifications.sql)
to add the `progress` JSONB column. Without Supabase, Telegram can still deliver
a page and show acknowledgement, but the full incident timeline requires tracking.

## Data model

| Table | Key | Columns |
|-------|-----|---------|
| `scenario` | `id = 1` | `hour` (0–72), `playing`, `updated_at` |
| `notifications` | `id` | `kind`, `train_id`, `plant_id`, `hour`, `message`, `sent_at`, `delivered`, `acknowledged_at`, `acknowledged_by`, `progress`, `source` |
| `train_readings` | `(train_id, hour)` | `pressure_drop`, `feed_pressure`, `permeate_flow`, `salt_rejection`, `energy_use`, `sdi`, `days_since_clean` |

The demo permits public reads of these tables and anonymous updates to the
shared clock. Only use fictional data and a dedicated demo crew account.
See [schema.sql](supabase/schema.sql) and [notifications.sql](supabase/notifications.sql)
for the access policies.

## Deployment

The [Vercel configuration](vercel.json) routes the Next.js frontend and FastAPI
backend. From a checkout linked to the intended Vercel project, run
`vercel --prod` to publish. Apply the Supabase scripts separately and reflash
the ESP32 when the sketch changes.

With `AYN_DEMO_PASSWORD` set, the home page stays public and a signed cookie
unlocks the interactive screens for 30 days. The Telegram webhook and device
routes use their own credentials.

### Environment variables

| Variable | Where | Purpose |
|----------|-------|---------|
| `AYN_DEMO_PASSWORD` | Vercel + `.env.local` | Enable the demo password gate |
| `AYN_SESSION_SECRET` | Vercel + `.env.local` | Signs the 30-day session cookie (defaults to the password) |
| `GROQ_API_KEY` | Vercel + `.env.local` | Ask Ayn chat, Mic, correction |
| `NEXT_PUBLIC_SUPABASE_URL` | Vercel + `.env.local` | Realtime project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Vercel + `.env.local` | Public read/write key |
| `SUPABASE_SERVICE_ROLE_KEY` | Vercel + `.env.local`, server only | Simulator writes, crew alert records |
| `TELEGRAM_BOT_TOKEN` | Vercel + `.env.local` | Notify crew bot, from @BotFather |
| `TELEGRAM_CHAT_ID` | Vercel + `.env.local` | The crew group the bot posts to |
| `AYN_DEVICE_TOKEN` | Vercel + the console firmware's `secrets.h` | Lets the console ESP32 call `/api/device` |

## Honest limits

- The 72-hour replay uses a stylised bloom and simulated telemetry. Shuweihat S4
  is a reference point on the map. The demo does not monitor its operations.
- The first prototype used NOAA CoastWatch chlorophyll and HYCOM current
  snapshots. The current replay does not ingest a live satellite feed.
- The fouling and downtime models have not been calibrated against plant data.
  Recovery is confirmed by a crew member. Ayn does not control plant equipment.
- The demo password protects the app screens. Supabase's public read policies
  and shared clock still require tighter access controls before operational use.

## Also in this repo

- `Ayn_ desalination early warning.html` — the original single-page build (real
  ocean data, in-browser gradient boosting, Three.js RO train).
- `backend/` — optional FastAPI server (Ollama or Claude, local Whisper) used by
  that page.
