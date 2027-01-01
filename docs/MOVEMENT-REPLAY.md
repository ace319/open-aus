# Open AUS grounds movement replay

## Team review

On localhost, open `/airport/?flights=replay` to loop the recorded review day. Production ignores that parameter and follows `PUBLIC_TRAFFIC` in `airport/live.js`. The replay starts at the current Austin time of day and advances at normal speed. A recorded next report is already available, so there is no extra 30-second wait. At midnight the roster resets, including any aircraft in flight. The quiet hours of the recording repeat too.

The 3,456 snapshots in `airport/aus-20261227.bin` are gzip JSON derived from ADSB.lol under ODbL 1.0. About links to the processed files. The temporary simulated board in `airport/board-20261227.bin` uses the same 533 ground/air transitions. Its gate times and assignments are estimates. It has no matching XML or weather.

The generator prefers observed stand matches. Otherwise it ranks gates by observed airline use, avoids conflicting stops and pairs consecutive arrival and departure legs on the same track for up to three hours. Missing gate times use eight minutes after landing or fifteen minutes before takeoff. An unpaired leg gets up to forty minutes on stand. A simulated stay is suppressed when the aircraft or either flight number is reported. Nearby observed ground aircraft also take precedence at placement. The board and simulated occupancy cards identify the simulation.

Transponders report altitude for a standard air pressure of 29.92 inches. On December 27 it was 30.27 to 30.46, so the recorded values are 300 to 500 ft low. `seaLevel` in `airport/replay.js` corrects each reading with the [KAUS altimeter setting for that hour](https://mesonet.agron.iastate.edu/request/download.phtml?network=TX_ASOS). Descent paths of 263 arrivals in the recording give the same correction to within about 30 ft. A replacement day needs its own 25 hourly values. Live reports are not corrected yet and still read as pressure altitude.

## Terminal departure screens

The concourse and gate screens use the same estimated gate times and assignments as the activity list, including when an aircraft has no position report. The concourse shows four hours of upcoming departures, extending to the next eleven flights during quiet periods. A +1 marks departures after the replay loops at midnight. Each gate shows its earliest upcoming departure. Destination matching uses the original recorded departure time, aircraft type and outbound direction. Unresolved destinations appear as Pending after the alphabetical list.

## Recording a replacement board

`node tools/sample-board.mjs --day` reads both official WebFIDS feeds once per minute for 24 hours. Each successful snapshot appends sanitized cache data and candidate stands to a local `.wrangler/aus-board-<start>.ndjson` file. The adjacent status JSON records the process ID, timestamps, successes and failures. Keep the computer awake and connected. A missed minute cannot be recovered from a later request. The recorder exits automatically. Do not run a second copy for the same window.

For a replacement, use ADS-B covering the same UTC window. A rolling day can span two daily archives. Match by operating flight, aircraft type, direction and time, verify ambiguous matches separately and retain gaps. The recording's local aircraft IDs cannot be joined directly to ADS-B IDs. Check coverage before switching the replay.

Choose Runways in the bottom bar to see both runways. The local Chrome checks load the recording at 09:46 Austin time and follow SWA345 while AAL2604 is landing on the opposite side of the field. They also check SWA428's climb, midnight and the absence of live API requests.

```sh
# Regenerate only when replacing the packaged data from the local extracts
node tools/visit-movement.mjs --export .wrangler/kaus27.ndjson .wrangler/kaus28.ndjson
node tools/visit-movement.mjs --gate-history .wrangler/kaus27.ndjson .wrangler/kaus28.ndjson
npm run build
node tools/check-replay.mjs
node tools/check-replay.mjs --mobile
```

The packaged run joined 14,540 intervals. Taxi error was 2.34 m median and 9.84 m at the 90th percentile. The fast ground figures were 5.76 m and 23.63 m. Across 250 ms samples the robot flagged 330 high-speed heading differences over roughly 20 degrees, 12 nearly flat climbing samples and four abrupt pitch changes at report boundaries. These are animation diagnostics, not observed aircraft attitudes.

### Follow-up on attitude and stale reports

The updated run joined 14,742 intervals. Fallback aircraft now follow the curve tangent and carry pitch across refreshes. On this day, large high-speed direction errors went from 330 quarter-second samples to zero, pitch jumps over 0.08 rad from four to zero and nearly level climbing samples from 12 to six. The 265 reverse deployments had no repeats and none in the air.

Repeated taxi reports no longer restart a forecast. A late fix can continue on straight, steady, paved segments for up to 15 seconds. Ground jumps above 50 m fell from 90 to 38 across 13,851 boundaries. A separate check against 6,932 held-out taxi observations following reports older than five seconds found median error of 3.80 m and 90th-percentile error of 17.62 m, previously 3.86 m and 18.12 m. Errors over 50 m fell from 216 to 200. The fresh-report position percentiles above were unchanged.

## Gate coverage and board diagnostics

To regenerate the separate December 27 estimates run `node tools/visit-movement.mjs --gate-history .wrangler/kaus27.ndjson .wrangler/kaus28.ndjson`. The output in `airport/shots/history/aus-20261227.json` is local and excluded from the site. The generator checks all runway events against the packaged day, then uses the higher-frequency fixes. Two stand observations at least ten seconds apart, with a two-hour limit and no intervening conflicting position, support a candidate stop. The nearest preceding landing and following takeoff must match the airframe and respective callsigns within 45 minutes of the first and last observations. This yields 112 arrival and 118 departure gate estimates, including 61 possible turns. First and last observations do not establish actual gate times. The resulting file can be checked against independent records when available.

The December 27 recording uses stand geometry and reported positions. The nearest modeled stop must be within 24 m, with at least 9 m separation from the next best match. Aircraft must be below 2.5 knots and a reported heading must agree within 55 degrees. Competing claims on the same gate suppress the match. No historical XML assignments are added. Across 3,456 snapshots the robot found a median of one match, a peak of seven and 779 snapshots without any. It matched 33 distinct stands over the day. This measures observed coverage, not airport utilization.

Run `node tools/sample-board.mjs 3` for three samples a minute apart. This reads the official advisory AUS XML through the production cache and stand logic, saving sanitized records under `.wrangler`. The file contains the board cache and candidate stands before reconciling with observed aircraft. IDs are local to the sample. Raw XML and registrations are excluded. Do not attach this file to another day's replay.

For an integrated replay, capture time-aligned board data and aircraft positions with the same pseudonymous IDs, retain report timestamps and test gate releases, stale board expiry and aircraft overrides. A board-only capture can exercise gate logic independently. It cannot establish the actual occupants on December 27.

## Original movement comparison

Austin local day, December 27, 2026. The input contains 280,315 observations, of which 197,328 passed the traffic parser. The two runs replay the same 25-second polls. The baseline uses the local taxi-continuity planner. The delayed viewer uses a shared 30-second clock and the next available poll. It falls back to the existing planner when fixes cannot be joined. Of 23,172 aircraft intervals, 14,543 used the new curves. The total includes stationary aircraft.

Run from the grounds worktree with the locally extracted ADSB.lol archive.

```sh
node tools/visit-movement.mjs .wrangler/kaus27.ndjson .wrangler/kaus28.ndjson
```

## Horizontal error in metres

| Sample | Fixes | Baseline median | Buffered median | Baseline P90 | Buffered P90 | Over 50 m before → after |
|---|---:|---:|---:|---:|---:|---:|
| Taxi | 48,166 | 40.80 | 2.34 | 200.00 | 9.82 | 21,456 → 106 |
| Fast ground | 8,050 | 55.48 | 5.76 | 354.06 | 23.63 | 4,181 → 84 |
| Within 30 s of arrival transition | 18,732 | 19.01 | 5.67 | 214.62 | 16.59 | 4,937 → 17 |
| Within 30 s of departure transition | 12,912 | 132.04 | 8.45 | 536.06 | 29.95 | 9,656 → 238 |

Each poll takes the most recent eligible fix per track, up to 30 seconds old. The visitor checks later recorded positions when the initial fix was at most five seconds old. It excludes the next control fix from both scores. Taxi requires two ground speeds from 2.5 to 40 knots. Fast ground includes a speed above 40 knots with both speeds at least 2.5 knots. Arrival and departure windows overlap the ground samples. The transitions come from low airborne and fast ground reports within 30 seconds. They are approximate. Error is relative to recorded ADS-B, with more weight on frequently reporting flights. No historical board or ATIS data was injected.

## Continuity and animation

At eligible refresh boundaries the visitor compares the outgoing and incoming positions at the same instant. Taxi corrections above 50 m fell from 541 to zero out of 6,541. Fast ground corrections above 50 m fell from 119 to zero out of 129. The 90th percentile peak taxi rotation rate inside each interval fell from 9.17 to 5.18 degrees per second. This measures trajectory continuity. It does not measure browser frame time.

At quarter-second intervals the visitor checks the gear target, exhaust power range, sampled position and reverser command. The archive had 599 raw ground flag changes. Thirty bursts of three or five changes each lasted at most 4.79 seconds. Collapsing each burst to its net direction left 265 arrivals and 268 departures. All had a corresponding landing roll or climb within the visitor’s matching window. This tests whether the movement appeared, not the exact second of contact. The delayed model issued reverse on 265 distinct arrival events, with no repeats, airborne activations or activations matched to departures. The archive supplies no direct mechanical telemetry.

A separate Chrome check with three historical snapshots exercised the built viewer. Gear was extended during approach. Reverse went from closed through 73% to fully deployed after contact, remaining deployed through the next refresh. The full-day run used the movement and animation functions offline. Live service latency, actual equipment settings, GPU performance across the day and board handoffs require separate checks.

## Follow-up investigation

Of the original 48 taxi corrections above 50 m, 32 crossed a callsign change and 16 started with ground reports 25 to 30 seconds old. A matching physical track, airline, type and credible taxi motion now allow the curve to continue across a flight number change. The old flight retains its own metadata. An older ground fix may connect to a fresh one within 55 seconds.

The original join metric requires a moving aircraft and a fresh incoming report. Expanding the check to every consecutive ground pair, including repeated, stopped and older reports, found 256 corrections above 50 m in 13,851 boundaries in the first delayed version. The identity and report age changes reduced this to 216. All 216 had an incoming report over five seconds old. Interpolating slow taxi segments up to late fixes and limiting onward travel to five seconds reduced that count to 90. The original prediction engine had 891 such corrections.

## Startup checks

On a warm start Chrome showed movement immediately using two prior reports and the latest poll. With no history it allowed exploration and offered the separate simulated film. A test with a controlled clock showed no live aircraft at 25 seconds. At 30 seconds the aircraft was on approach, with the film still playing. Closing the film revealed the continuing approach. The 30-second figure assumes regular polls and excludes outages.

## Finding aircraft from the aerial view

Arrivals and Departures use the shared AUS board, including services with no position. The panel shows the next five flights, and See all lists the next three hours. Every flight opens a card with its gate, time and next step. The aircraft view, seating and cockpit need a matched aircraft. A colored word such as Taxiing or Landing marks a flight on the move. The warm-up message and the optional simulated arrival film are below the full list. The airport clock continues while the film plays.

## Data

ADSB.lol daily archives for [December 27](https://github.com/adsblol/globe_history_2026/releases/tag/v2026.12.27-planes-readsb-prod-0) and [December 28](https://github.com/adsblol/globe_history_2026/releases/tag/v2026.12.28-planes-readsb-prod-0), [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Input files remain local. Historical aircraft type matches may differ from current registry assignments.
