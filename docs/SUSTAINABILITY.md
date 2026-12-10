# Keeping Ayn running after the hackathon

## Running costs

| Item | What it is | Cost |
|------|-----------|------|
| Satellite data | NOAA CoastWatch chlorophyll and HYCOM currents | Free, public |
| Hosting | Vercel | Free on Hobby for a pilot; Pro is $20 a month per seat for commercial use |
| Database and live sync | Supabase | Free tier for a pilot; Pro is $25 a month per organisation plus usage |
| Ask Ayn | Groq API | Billed per token; small at one plant's volume (check current rates) |
| Crew alerts | Telegram Bot API | Free |
| Console hardware | ESP32, LED ring, red button, riser | About AED 420 once, from our prototype order |

Prices checked December 2026 on the Vercel and Supabase pricing pages.

At pilot scale the software runs on free tiers. For one production plant the
paid tiers come to about $45 a month (roughly AED 165) before usage.

## Who pays

The plant operator, because a missed bloom costs them output and an emergency
membrane clean. In Abu Dhabi that is the company that runs the plant (for
Shuweihat S4, TAQA and GS Inima), with EWEC as the buyer of the water. The model
is a yearly subscription per plant plus the console at cost. Prices are not set
yet.

## Who maintains it

- Our team maintains the code, the forecasting model and the data connections.
- The plant's control room keeps the console powered and connected to Wi-Fi.
- If we stop, the code is open in this repository and runs on standard
  services, so a plant's own IT team can take it over.

## What it needs next

1. A live feed of the plant's own pressure drop readings into `train_readings`.
2. Calibration of the fouling model against a season of that plant's data.
3. A daily job that pulls the latest NOAA chlorophyll instead of the replayed
   scenario.
