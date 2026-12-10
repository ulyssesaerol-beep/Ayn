# Ayn: algal bloom early warning for desalination plants

**Live dashboard: [ayn-pi.vercel.app](https://ayn-pi.vercel.app)** (the home page is public; the dashboard asks for the demo password)

Ayn warns a seawater reverse osmosis (RO) plant when an algal bloom is heading
for its intake. It forecasts which RO train will reach its cleaning limit first,
pages the duty crew on Telegram, and tracks who acknowledged. A physical console
in the control room shows the intake status on a light ring and has a big red
button to dispatch the crew.

Built for **Tatweer, Track 1: Environment**, with a focus on plants on the Al
Dhafra coast such as Shuweihat S4.

| | |
|---|---|
| ![Console, intake light red](proof/screenshots/console-3-red.png) | ![Crew paged](proof/screenshots/console-4-crew-paged.png) |

- 6 minute walkthrough (10 December check-in): https://www.youtube.com/watch?v=bh6cx6yayTw
- Project files: https://drive.google.com/drive/folders/1huCG4z7EGji_0Pzo0uXcq5q7JUJyLdiU?usp=sharing

## Why it matters

Algal blooms clog intake screens and foul RO membranes. In 2009 a harmful algal
bloom forced the Ghaleelah desalination plant in Ras Al Khaimah to shut down for
up to ten hours a day for several days. Most UAE drinking water comes from
desalination, and Abu Dhabi is moving most of its capacity to RO, which is more
sensitive to fouling than thermal plants.

Shuweihat S4 RO in Al Dhafra supplies up to 70 million imperial gallons a day
(318,225 m³) of drinking water, mainly for the Al Dhafra region (EWEC, 2022). It
is shown on Ayn's map for reference.

## How it works

1. **Forecast.** A bloom drifts along the coast over 72 hours and each intake
   gets a risk score.
2. **Rank.** Every RO train gets a fouling forecast and the trains are ranked by
   hours until their cleaning limit.
3. **Heads-up.** When the intake light first turns amber, the crew gets a silent
   Telegram message. Nobody has to act yet.
4. **Dispatch.** A person presses the red button on the console, or Notify crew
   on screen. The crew's phones ring.
5. **Acknowledge.** A crew member taps Acknowledge. Every screen shows it and
   the console ring blinks green ten times.

## Screens

| Screen | Link | Used for |
|--------|------|----------|
| Home | [/](https://ayn-pi.vercel.app) | Public overview |
| Dashboard | [/dashboard](https://ayn-pi.vercel.app/dashboard) | Map, forecast, train list, Ask Ayn |
| Console | [/console](https://ayn-pi.vercel.app/console) | Main control room monitor |
| Voice | [/voice](https://ayn-pi.vercel.app/voice) | Ask Ayn by voice on a second monitor |
| Plant | [/plant](https://ayn-pi.vercel.app/plant) | 3D plant view on a third monitor |

All screens follow one shared clock in Supabase, so they always show the same
forecast hour.

## Hardware console

An ESP32 with a 16-LED ring shows the intake light (green, amber, red), and a
100 mm red button pages the crew. It polls `/api/device` once a second. Parts
list, wiring and setup: [docs/CONSOLE.md](docs/CONSOLE.md). Firmware:
[firmware/ayn-console](firmware/ayn-console).

## For the judges

| Criterion | Where to look |
|-----------|---------------|
| Proof | [proof/README.md](proof/README.md): video, screenshots, hardware photos, tester feedback |
| Novelty | [docs/PRIOR-WORK.md](docs/PRIOR-WORK.md): the Masdar Institute and Bayanat red tide work, and what Ayn adds |
| Impact on Al Dhafra | Shuweihat S4 on the map; [Why it matters](#why-it-matters) |
| Sustainability | [docs/SUSTAINABILITY.md](docs/SUSTAINABILITY.md): running costs, who pays, who maintains it |
| Partnership | [proof/partnership/](proof/partnership/) |

What is real and what is simulated: the demo replays a simulated 72 hour bloom
scenario with twelve invented trains so it can run on cue. The first prototype
(`Ayn_ desalination early warning.html`) read real NOAA CoastWatch chlorophyll
and HYCOM currents. Details under [Honest limits](#honest-limits).

## Architecture

```
┌──────────────────────────────────────────────────────────────┐
│  Next.js dashboard (App Router, client components)           │
│  ├── Realtime ← Supabase postgres_changes                    │
│  │     ├── scenario        the shared forecast hour          │
│  │     └── train_readings  live pressure drop + metrics      │
│  ├── REST → /api/ask         Groq gpt-oss-120b               │
│  ├── REST → /api/transcribe  Groq whisper-large-v3           │
│  ├── lib/ayn/model.ts        deterministic fallback          │
│  └── Plant view              Three.js, 12 trains, 3 plants   │
└───────────────────────┬──────────────────────────────────────┘
                        │ realtime + REST
┌───────────────────────▼──────────────────────────────────────┐
│  Supabase (Postgres + Realtime)                              │
│  ├── scenario         id = 1, hour 0–72, updated_at          │
│  ├── train_readings   (train_id, hour) → ΔP + 7 metrics      │
│  └── publication      supabase_realtime                      │
└──────────────────────────────────────────────────────────────┘
```

## Quick Start

```bash
# 1. Install
npm install

# 2. Ask Ayn (optional — the dashboard runs without it)
#    free key: https://console.groq.com/keys
echo "GROQ_API_KEY=gsk_..." >> .env.local

# 3. Run
npm run dev        # http://localhost:3000 (home) → /dashboard

# 4. Supabase live mode (optional)
#    run supabase/schema.sql in the SQL editor, then add the three
#    Supabase vars from .env.example to .env.local
npm run live       # auto-advance 1 h every 4 s
```

> Every feature works without Supabase or Groq — the dashboard falls back to the
> simulated model in `lib/ayn/model.ts`.

## Live demo

The `scenario` row is the clock. Any device can move it; every other device
follows over realtime.

| Action | Device |
|--------|--------|
| Drag the timeline | laptop — writes `scenario.hour` |
| Follow the clock | phone — automatic, no refresh |
| Ask a question at that hour | phone — Ask Ayn uses the shared hour |
| Push a reading | Supabase table editor → `train_readings` |
| Auto-advance | `npm run live` (optional) |

Step-by-step run sheet: [`DEMO.md`](DEMO.md).

**Private demo.** When `AYN_DEMO_PASSWORD` is set, the home page stays public and the dashboard asks for it on the first visit on each device and a signed httpOnly cookie keeps that device unlocked for 30 days. The gate also covers `/api/*`, so the assistant cannot be used without it.

## Forecasting model

| Stage | Component | Role |
|-------|-----------|------|
| 1 | **Bloom drift** | Chlorophyll patch position and per-intake risk over 72 h |
| 2 | **Fouling** | ΔP rises with organic load, temperature and days since clean |
| 3 | **Train state** | Hours to the 15% cleaning limit → health + status |
| 4 | **Fleet** | KPIs, ranked trains, recommendation, alert feed |

**Bloom drift** — a stylised patch travels along the UAE coast; each intake gets a
0–1 risk that peaks as the patch passes. It drives the map, the 3D intake
colours and every train's fouling rate.

**Fouling** — `pressureDropAt()` integrates base rate + bloom sensitivity ×
intake risk, so any hour is reproducible everywhere. Live rows in
`train_readings` replace the curve for the hours they cover; the rest keep
forecasting.

**Status** — `critical` at or past 15% ΔP, `watch` if the limit is reached inside
the 72 h horizon, `healthy` otherwise. The train list ranks by hours-to-limit.

## Ask Ayn

| Stage | Model | Role |
|-------|-------|------|
| 1 | `whisper-large-v3` | Mic → text |
| 2 | `openai/gpt-oss-20b` | Fixes misheard words ("strain A3" → "train A3") |
| 3 | `openai/gpt-oss-120b` | Answers from the numbers on screen |
| 4 | Browser speech | Speaks the answer |

The panel sends the question plus a snapshot of the current hour (fleet KPIs,
ranked trains, intake risk) to `/api/ask`, so answers always match what is on
screen. Override the models with `GROQ_CHAT_MODEL`, `GROQ_STT_MODEL` and
`GROQ_CORRECT_MODEL`.

## API

| Method | Path | Description |
|--------|------|-------------|
| POST | `/api/ask` | Answer a question from the current snapshot |
| POST | `/api/transcribe` | Whisper transcription + correction pass |
| GET | `/api/health` | Which Groq models are configured |
| GET | `/api/notify` | Whether Telegram alerts and tracking are configured |
| POST | `/api/notify` | Page the crew for a train (`dispatch`) or send the automatic heads-up (`warning`) |
| GET | `/api/notify/setup` | One-time Telegram setup: lists chats, sets the webhook |
| POST | `/api/telegram` | Telegram webhook (Acknowledge taps); public, checks Telegram's secret header |
| GET | `/api/device` | Console ESP32: intake light colour and the latest page; public, checks `AYN_DEVICE_TOKEN` |
| POST | `/api/device/notify` | Console ESP32: the red button pages the crew; public, checks `AYN_DEVICE_TOKEN` |

## Notify crew

Ayn sends two kinds of Telegram message:

- **Heads-up**, automatic. Once per playback run, when the intake light first
  leaves green, the device driving the clock sends a silent message saying the
  bloom is on its way. No Acknowledge button: nobody has to act yet.
- **Page**, by a person. The red button on the [Ayn console](docs/CONSOLE.md),
  or **Notify crew** on the recommendation card, pages the crew for the train
  at the top of the cleaning list. It rings the phone and has an
  **Acknowledge** button. Tapping it stamps the page with who acknowledged it,
  and every open screen shows it within a second. A second page inside 15 s is
  treated as the same press.

Each screen shows a full-screen moment when a page goes out and when it is
acknowledged.

Setup (about ten minutes):

1. In Telegram, message **@BotFather**, send `/newbot` and copy the token.
2. Create a group for the crew and add the bot to it. Send `/chatid` in the group.
3. In the Supabase SQL editor, run [`supabase/notifications.sql`](supabase/notifications.sql).
4. In Vercel, add `TELEGRAM_BOT_TOKEN` and `SUPABASE_SERVICE_ROLE_KEY`, then redeploy.
5. Signed in, open `/api/notify/setup`. Copy your group's id from `chatsSeen` (it
   starts with `-100`) into `TELEGRAM_CHAT_ID`, redeploy, and open
   `/api/notify/setup` once more to point the webhook at the deployment.

Without Supabase the button still sends, but acknowledgements only show in Telegram.

## Data model

| Table | Key | Columns |
|-------|-----|---------|
| `scenario` | `id = 1` | `hour` (0–72), `playing`, `updated_at` |
| `notifications` | `id` | `kind`, `train_id`, `plant_id`, `hour`, `message`, `sent_at`, `delivered`, `acknowledged_at`, `acknowledged_by` |
| `train_readings` | `(train_id, hour)` | `pressure_drop`, `feed_pressure`, `permeate_flow`, `salt_rejection`, `energy_use`, `sdi`, `days_since_clean` |

Reads are public (RLS select). The clock row is writable with the anon key so a
phone can follow a laptop; readings are written with the service role by the
simulator or by hand in the table editor. Full SQL:
[`supabase/schema.sql`](supabase/schema.sql).

## Deployment

Vercel needs no configuration beyond env vars:

| Variable | Where | Purpose |
|----------|-------|---------|
| `AYN_DEMO_PASSWORD` | Vercel + `.env.local` | Password gate; unset means the site is open |
| `AYN_SESSION_SECRET` | Vercel + `.env.local` | Signs the 30-day session cookie (defaults to the password) |
| `GROQ_API_KEY` | Vercel + `.env.local` | Ask Ayn chat, Mic, correction |
| `NEXT_PUBLIC_SUPABASE_URL` | Vercel + `.env.local` | Realtime project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Vercel + `.env.local` | Public read/write key |
| `SUPABASE_SERVICE_ROLE_KEY` | Vercel + `.env.local`, server only | Simulator writes, crew alert records |
| `TELEGRAM_BOT_TOKEN` | Vercel + `.env.local` | Notify crew bot, from @BotFather |
| `TELEGRAM_CHAT_ID` | Vercel + `.env.local` | The crew group the bot posts to |
| `AYN_DEVICE_TOKEN` | Vercel + the console firmware's `secrets.h` | Lets the console ESP32 call `/api/device` |

The Mic needs a secure context: use the Vercel https URL, not a LAN IP.

## Honest limits

- Plant telemetry is simulated; the fouling curves are a teaching model, not a
  calibrated one.
- The bloom advection is stylised. The original single-page version
  (`Ayn_ desalination early warning.html`) used real NOAA chlorophyll and HYCOM
  current snapshots.
- Output-at-risk and fleet health are rough estimates.
- The password gate keeps the dashboard private, but the Supabase anon key is
  public by design: someone who extracts it could still write the scenario row.
  Demo-grade, not production auth.

## Also in this repo

- `Ayn_ desalination early warning.html` — the original single-page build (real
  ocean data, in-browser gradient boosting, Three.js RO train).
- `backend/` — optional FastAPI server (Ollama or Claude, local Whisper) used by
  that page.
