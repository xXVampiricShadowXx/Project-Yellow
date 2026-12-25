# Pieces made by others

| Piece | License | Where |
|---|---|---|
| MapLibre GL JS 6.21.0 (its helper file is lightly changed so it can start in a locked-down frame) | BSD-3-Clause | `web/maplibre-gl*`, `web/maplibre-LICENSE.txt` |
| satellite.js 7.2.0 (its optional compiled part is left out) | MIT | `lib/satellite.js/` |
| Sofia Sans and Sofia Sans Semi Condensed | SIL Open Font License 1.1 | `web/fonts/` |
| World outline from Natural Earth, through world-atlas | ISC for the package, public domain for the shapes | `web/world.json` |
| Tide constants published by NOAA CO-OPS, read from the Neaps tide database by Open Waters | Public domain | `data/tides.json` |

# Where the data comes from

The page lists every source, and how it is doing, under "Every source, right now". Amtraker's data is under the Open Data Commons Attribution License. OpenStreetMap data is under the Open Database License.

Bus, light rail, Sounder and ferry data is provided as is by Community Transit, Everett Transit, Intercity Transit, King County Metro, Kitsap Transit, Sound Transit and Washington State Ferries, most of it under Sound Transit's Transit Data Terms of Use. None of their files are kept in this repository, and none of them made or checked this map. `web/lines.json` and `web/stops.json` are rough sketches worked out for this project from where buses were seen going; the program replaces them with the agencies' own shapes when it can. `test/real/lightning.grib2.gz` is a public domain file from NOAA.
