# Project Yellow: a live map

One map of what moves and what changes around Snohomish County and the rest of Washington, from free public data: buses, light rail, trains, ferries, ships, planes, satellites, rain, snow, wind, tides, rivers, storm warnings, earthquakes and more.

It is one system, not a stack of layers. Everything is kept as the same kind of record, ages by the same rule, runs on one clock, and opens the same card. Where it can, the data changes the ground itself: snow lies white, rain falls where it is falling, the shore widens as the tide goes out, rivers swell as they near flood.

## Start it

You need [Node.js](https://nodejs.org), version 20 or newer. There is nothing else to install.

- **Windows:** double-click `Start map.bat`. Your browser opens the map. Close the black window to stop it.
- **Mac or Linux:** run `node server.js`, then open http://localhost:8124.

Only your own computer can see the page. It asks the sources for news only while the page is open.

## Make it better with two free keys

It works without any key. These two add detail. Copy `settings.example.json` to `settings.json` and put them there. That file stays on your computer and is never part of the shared code.

- `onebusaway`: King County and Everett bus numbers and next stops
- `wsdot`: ferry positions every few seconds, with exact delays

What has really run: every source here answered for real on December 25, 2026, except these, which are written from their documentation because they need a key or could not be reached from where this was built. If one of them does not work, the rest carry on, and the page says so.

- the two keyed sources above
- the timetable files of Community Transit and King County Metro
- Intercity Transit (Olympia) and Kitsap Transit (Bremerton)

`off` turns sources off by name, for example `["air", "border"]`. `askingAs` is how the program introduces itself to the sources, for example the address of the project's page once it has one.

## How it is built

| Part | What it does |
|---|---|
| `src/record.js` | The one record and the one rule for aging. The page uses the same file. |
| `src/sources/` | One short entry per source: where to ask, how often, who to credit, and how to turn the answer into records. |
| `src/keeper.js` | Asks each source on its own schedule, backs off when one struggles, stops when nobody is looking. |
| `src/world.js` | Holds everything, and leaves out readings that make no sense: no real place, from the future, too far too fast, out of range. |
| `src/grib.js`, `png.js`, `protobuf.js`, `gtfs.js`, `tide.js` | Small readers for the formats the sources use, and the tide calculator. |
| `server.js` | Serves the page and sends it the news once a second. |
| `web/` | The page. |

To add a source, add one entry to a file in `src/sources/` that returns records. If it is a new kind of thing, give the kind one line in `src/record.js`.

Run the tests with `node --test`.

## Kind to people

Small private boats, private planes' owners, phones, emergency calls and cameras are left out on purpose. Freight trains and trucks have no public positions, so their lines carry a daily average and nothing moves on them.

## Before sharing it with the public

The plane feed (adsb.fi) is free for personal, non-commercial use, and the boat feed (Open Waters) is free for personal use. Ask both first. Sound Transit's terms, which cover all the local bus and train feeds, ask for an email address from whoever runs a public version, and that the terms are passed on to people who get the data from it. Part of the boat data comes from AISHub, which does not allow raw positions to be passed on.

## License

The code here is under the MIT License, in `LICENSE`. Pieces made by others keep their own licenses, listed in `NOTICE.md`. The live data belongs to the agencies and projects that share it.

Not for navigation, catching a ferry, or deciding whether you are safe from a flood or a storm.
