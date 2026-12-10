# What already exists, and how Ayn is different

## Satellite red tide warning in the Gulf

In 2013 Masdar Institute (now part of Khalifa University) and Bayanat for
Mapping and Surveying Services started a project to build satellite tools for
water quality in the Arabian Gulf. It covered red tide detection, monitoring and
forecasting, with desalination plants named as one of the users. Sources:
Khalifa University news release (11 August 2013) and The National, "Looking to
the skies for early warnings of red tide danger in the Gulf".

That work answers the question "where is the bloom, and where is it going?".

## What Ayn adds

Ayn starts where a bloom forecast stops and turns it into an action inside the
plant:

1. It ranks the plant's reverse osmosis trains by how soon each one reaches its
   cleaning limit, so the operator knows which train fouls first.
2. It sends the crew a silent heads-up when the intake light turns amber.
3. A person confirms the dispatch, from the screen or the red button on the
   console, and the crew's phones ring through Telegram.
4. A crew member taps Acknowledge, and the console and dashboard both show it.

To our knowledge, no tool in use at UAE plants links a bloom forecast to a
ranked list of RO trains and a crew dispatch with acknowledgement. We have not
checked every commercial product, so we say "to our knowledge".

## Limits we state openly

- The fouling model is rule based and not calibrated against a real plant.
- Satellite chlorophyll misses blooms under cloud and below the surface.
- The demo trains are invented. A real plant would feed its own pressure drop
  readings into the `train_readings` table.
