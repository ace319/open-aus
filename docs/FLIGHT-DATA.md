# Flight data and aircraft movement

## What visitors see

The hosted viewer combines [FlyItalyADSB](https://flyitalyadsb.com/) positions ([CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)) with the AUS WebFIDS flight board. The viewer interpolates movement about 12 seconds behind the reports. A board entry can identify a departure without locating its aircraft. Gate occupancy is an estimate. Confirm travel information with the airline.

1. The [public positions endpoint](../worker/positions.mjs) asks the observer for a snapshot and passes through FlyItaly and board events. FAA tracks are available only in the separate private viewer.
2. The [browser client](../preview/client.mjs) accepts reports up to 30 seconds old. An empty fresh snapshot is valid. The [movement model](../airport/combined-movement.mjs) matches observations and smooths short gaps.
3. The viewer switches to the [December 27 replay](MOVEMENT-REPLAY.md) during scheduled pauses or after about 16 seconds without fresh data during playback. The replay uses simulated gate assignments. When the tab sees two distinct fresh snapshots it reloads into live mode.

## Local development

Run `npm run dev` and open `/airport/?flights=replay` for repeatable movement or `/airport/?flights=explore` for simulation. Localhost uses replay by default. Local mode parameters do not override the hosted viewer.

The local preview uses the [gate data adapter](../tools/gate-data.mjs). Run `npm run gates` for the network-free example. For local testing, `npm run gates -- --live` connects to WebFIDS and adsb.lol on demand. The local server is excluded from public assets.

The offline demo binds to 127.0.0.1:8797. The [local live viewer](http://127.0.0.1:8798/) runs separately on port 8798 and includes weather, FAA advisories and D-ATIS. Visible local viewers share a board check each minute and an anonymous ADS-B check every 30 seconds. The local process caps adsb.lol at 450 attempts per rolling day. If unavailable, this personal, noncommercial viewer checks [adsb.fi](https://adsb.fi/) with [provider attribution](https://github.com/adsbfi/opendata#terms). It considers up to two hours of actual arrival events and drops an unavailable board after two minutes. Aircraft registrations stay in process memory and are replaced with temporary random IDs before rendering. Stop with Ctrl+C. Run `node tools/check-turnaround.mjs` against the local demo to exercise the change of flight number in Chrome using test data.

## Local ADS-B reports

The following details apply to `?flights=reports` and the separate `/api/aus-traffic` path. These use different data and prediction rules from the hosted combined viewer. See [Worker services](CLOUDFLARE.md) for provider limits.

The Live ADS-B view uses commercial aircraft position reports. A fresh airborne observation can project up to four minutes of motion using course, speed and climb. A recent runway departure with a weak or missing initial climb rate can trigger up to three minutes of estimated climb. A first airborne report must show a positive climb at flying speed close to the runway centerline for that adjustment. The card keeps reported pressure altitude separate from estimated height above the field. A runway-aligned approach can show an estimated landing and rollout. During a long interval between reports, the viewer can continue the rollout along a mapped taxiway exit. It checks braking distance, pavement and conflicts before using the exit. If no exit fits, the estimate ends with the original runway stop. Away from final approach the viewer eases a reported descent to level flight within a minute. It limits further descent below 450 meters above field elevation and preserves lower reported positions. The feed does not include landing gear state. The viewer infers gear extension from approach alignment, speed and height. If a reported aircraft or reserved path conflicts with the landing, the viewer holds the observed position.

In the WebGL view, moving aircraft can taxi between reports, including gaps of three minutes. The simulation uses reported speed, direction and connected taxiway centerlines. When the track disagrees with the taxiway and the heading closely follows it, the viewer can use heading away from runways and crossings. It slows for turns, keeps reported parked aircraft in place and stops before obstructions and occupied runway entries. It can complete a runway exit already in progress. Estimates use the observation timestamp, so a visitor opening a cached report sees the same point in the simulation. The viewer limits predictions to four minutes even if the backup provider takes longer. A new report takes priority when a smooth correction would go through an obstruction or require an implausible turn. The flight card shows approximate Central times for predicted taxi holds, liftoffs and touchdowns. These times describe simulated motion and cannot confirm airport operations.

Shorter estimates apply when the full taxi route cannot be established. Ordinary runway movement lasts up to 14 seconds. When D-ATIS designates a runway for departures only, a moving aircraft can follow the final mapped taxiway turn onto the clear runway. The aircraft can reach that turn during a longer taxi estimate. When a new observation shows a roll or climb, the viewer uses the last displayed hold position and finishes any turn already in progress. The liftoff countdown starts at the runway edge. The aircraft finishes lining up before accelerating. A first observation already aligned within 300 meters of that threshold can start the roll immediately. A first report 900 to 1,450 meters down a departure-only runway can still start a roll when the aircraft is aligned, moving at 100 to 165 knots and shows no evidence of landing or braking. A low pressure-altitude reading can count as runway contact within the first 1,200 meters. On a shared arrival and departure runway the viewer requires prior evidence of entry. During a long gap between reports, a stopped jet within the first 300 meters and 8 meters of the centerline of a clear departure-only runway can begin an estimated roll after four seconds. This requires an aligned heading. The estimated climb continues through the next expected report, up to the four-minute limit. Aircraft stopped on taxiways, at crossings or in blocked queues wait for another report.

If two observations 60–240 seconds apart show a transition from near a threshold to airborne, the viewer can replay the missing turn, acceleration and rotation. The card labels this delayed animation **Estimated departure replay**. Ground traffic and estimated landings take priority. For a nearby runway-aligned observation, the initial climb estimate lasts up to 90 seconds. If a climbing aircraft has already turned away or traveled farther, the replay requires a matching active departure runway and a reachable outbound position. It climbs straight through gear retraction, then turns toward the reported position, altitude and course. If a newly reported queue occupies the entrance during a departure replay, those new tracks appear once the replay clears them. A conflict with traffic already on screen blocks the replay. These longer estimates last up to four minutes. A new report replaces the estimate.

A new observation can ease in from the previous position along a clear path. When the same jet is still climbing ahead of its estimated departure, the viewer can smooth a forward correction of up to 12 kilometers. Other airborne corrections remain limited to 4 kilometers. The card gives the time of the report and says that movement since then is estimated. Visitors who ask for reduced motion see reported positions only. Recorded samples remain fixed. Estimated positions never connect a bridge. Aircraft may be missing when their transponders are off, the callsign is ambiguous or the airline or aircraft type is unsupported. Primary and recorded positions are from [adsb.lol](https://www.adsb.lol/) under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). The filtered snapshot is available at `/api/aus-traffic`.

The Worker creates daily pseudonyms for aircraft with valid transponder addresses. The primary and backup use the same rotating key. No raw address or registration goes into the traffic cache. Aircraft without a usable address fall back to callsign matching. Airline or type changes rebuild the model.

Live aircraft cards, Activity, hover labels and search use [estimated routes](SOURCES.md#estimated-flight-routes) from a local flight-number lookup. The lookup adds no external requests. An arrow indicates the estimated direction. A two-way arrow means the flight number serves both directions and the current leg is unclear. A dated schedule can supply missing legs, and a confirmed board arrival can supply the origin of a matching ground report. If the other airport is unknown, the card shows the Austin endpoint when the observed movement supports it. An unknown route never supplies a city for a search.

SkyWest flights keep their operating callsign. A supported partner flight number from the trusted board or a [dated AUS schedule match](SOURCES.md#skywest-flights-at-aus) also appears in search, Activity and the aircraft card. For a known registration and type, the Worker can return a partner paint hint without exposing the registration. Paint alone never supplies a ticket number. Conflicting or missing matches keep SkyWest branding. These checks add no upstream calls.

### Gate turnarounds

The Worker checks both board documents on demand alongside position providers. Visitors share a one-minute board retry interval. After two minutes without a fresh pair, the next response omits XML estimates. No background position checks run. The normal ADS-B budget and provider cooldowns still apply.

When position providers fail and a fresh pair is available, the traffic endpoint returns HTTP 200 with `gatesOnly: true`, `source: "Board"`, an empty `aircraft` list and candidate `stands`. The board read time supplies `asOf`. The viewer uses `nextRefresh` to check the board independently of `positionRetry`. Run `node tools/check-live-turns.mjs --gates-only` to test live XML with a synthetic position outage and no ADS-B request.

On a cold start or after a long gap, a completed arrival within two hours can establish a candidate stand. The Worker requires a registration, supported service, equipment and valid gate. Actual departures and observed movement remove estimates. A unique matching scheduled departure for the same aircraft, equipment and gate can identify the next flight. A schedule alone cannot place an aircraft. Tows, gate changes, missing registrations and longer stays can make the estimate incomplete or inaccurate.

ADS-B supplies motion and takes precedence at occupied stands. The viewer checks the modeled aircraft and nearby ground traffic before drawing an estimated arrival. A remembered ADS-B stop must match a stand within 24 meters and face the right way, or within 14 meters without a heading. The Worker retains these sightings for up to 14 hours while reports keep arriving. More than 12 minutes between airport reports resets that memory. A fresh board can still supply recent arrivals.

Identifiers change daily. The Worker keeps the previous day's key for one more day, only to recognize an aircraft that parked before the change. Neither key leaves the Worker.

Run `node tools/audit-flights.mjs airport/traffic-sample.json` to find
missing routes, unclear directions and generic paint. Supply a saved
`/api/aus-traffic` JSON file or pipe the response into the command without
a file argument. This offline check uses one snapshot without previous
movement history. It flags cases for review and cannot verify the accuracy
of an existing city pair or livery.

Traffic requests never read private FlightAware snapshots, even with a bearer credential. The local demo and the optional trusted HTTPS board support inferred occupancy. Nearby ground reports take priority.

When the board is available, a moving aircraft can keep a route after leaving
its stand. The viewer uses existing board reads to match the anonymized
registration, equipment, time and flight number. Regional flights can match
partner ticket numbers with the same digits. A missing registration can
support a schedule estimate only. For multi-stop records the viewer checks
the stop adjacent to Austin against schedule data and labels unresolved stop
order. Route matching never assigns a gate.

The [Austin D-ATIS feed](https://atis.info/api/KAUS) supplies runway context in About. Runway estimates use the direction of travel, runway geometry and mapped entrances. The viewer ignores stale broadcasts and avoids mapping equipment notices to active runways. This visualization is for illustration only.

The backup for this adapter is [AvioADSB](https://avioadsb.org) under [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/). We filter reports to nearby airline flights and remove registrations and hex addresses. The two providers have independent budgets and caches. The fallback checks the network quota at startup each UTC day. It waits for reset if exhausted. The adsb.lol secret stays on requests to that provider only. Disabling the traffic feed also disables the backup. For commercial use, review [AvioADSB’s terms](https://avioadsb.org/terms) before enabling it.

About shows the KAUS weather observation and FAA status in all modes. The National Weather Service station API backs up the Aviation Weather Center. Both count toward the weather budget. Only AUS advisories trigger a banner. Weather adjusts cloud cover, visibility and windsocks while preserving the selected lighting. These views are for visualization only.

In local ADS-B only mode during an outage, Activity offers an optional dated, airline-only sample. This is a filtered adsb.lol report under ODbL 1.0, available at `/airport/traffic-sample.json`. Opening it requires an explicit click and the viewer replaces it when fresh positions return. Run `node tools/check-auto.mjs` to verify recovery and `node tools/check-sample.mjs` with local Wrangler running on port 8795 to simulate an outage. Run `node tools/check-report-states.mjs` to verify the FAA banner and mobile selection with simulated data.

## Aircraft placement in the local traffic preview

The default simulation starts with 19 of 37 passenger gates occupied. The lineup is illustrative.
Select a parked passenger plane and choose **Depart Gate** to watch the bridge retract where fitted,
a tug push back the plane, and the aircraft taxi to runway 18L and take off. If another aircraft
is in the way, the tug waits for clearance. Use the aircraft card to skip a phase or the traffic
bar to change speed. A later simulated arrival returns to the vacant stand under a new flight ID. **About → Reset gates** restores the lineup.

Automatic departures start after 85 seconds of playback. The opening departure queue spaces launches
185 simulated seconds apart, subject to clearance. Arriving aircraft turn around for about 23 minutes.
The flight clock also controls other aircraft when you skip a phase. Turn them off in **About** to choose departures yourself. The **Summer preview** shows
British Airways BA186 (777 at Gate 2) and BA190 (A350 at Gate 3) together. These gate choices and
the demonstration timing are simulated.

The passenger gate options include the 19 brands in
[the AUS directory](https://www.flyaustin.com/aus-airport-airlines-flights), including seasonal airlines.
The airline menu uses [January–October 2026 passenger totals](https://austin.widen.net/view/pdf/y8hoqnhepd)
from page 14.

The simulation uses [recent gate observations](https://chockwise.com/airports/aus) to group
Delta toward the east end, Southwest in the middle and American, United and Alaska farther west.
[AUS shares gates between airlines](https://www.flyaustin.com/fly-aus-blog/connecting-airport-how-common-use-technology-keeps-aus-moving).
Search for an airline or use **Change airline** on the aircraft card at Gates 2, 3, 34 or 37
to switch the displayed carrier. Searching for **Gate 2** shows only the current occupant.

- [KL667](https://www.flightinformation.com/KL667-AMS-AUS) uses Gate 2 in the simulation.
  [BA191](https://www.flightinformation.com/BA191-LHR-AUS) and
  [LH468](https://www.flightinformation.com/LH468-FRA-AUS) share Gate 3.
- The airport reported Gate 6 for [Cayman Airways](https://www.flyaustin.com/news/aus-welcomes-cayman-airways-inaugural-nonstop-service-grand-cayman-launching-carriers-only)
  and Gate 37 for [Porter](https://www.flyaustin.com/fly-aus-blog/porter-airlines-touches-down-aus-bonjour-toronto-ontario-canada)
  at their inaugurals. These are examples of gate use.
- Gate 34 is an estimate for WestJet and Sun Country. The model uses all 36 mapped jet bridges. [Gate 13](https://www.flyaustin.com/concourse-m) serves bus boarding.

## Optional FlightAware snapshots

The separate snapshot experiment is disabled by default. It uses a dated passenger board. It supplies no observed coordinates.

- Recorded gate arrivals require a gate-in event within 90 minutes. A departure or a newer gate event supersedes the old one. Prior events only carry over between overlapping snapshots within that window. The normal 24-hour budget prevents day-old occupancy from carrying forward.
- Estimated gate positions require a registered aircraft with a scheduled and estimated departure, an available gate, and an expected gate-out within 15 minutes. Click the aircraft for its departure estimate.
- Taxiing flights use simulated routes and timing. The board provides status and gate information, without observed coordinates. Routes that cannot maintain separation remain searchable without a position.

Changing a simulated aircraft leaves the recorded snapshot unchanged.

Choose **Gate snapshot** beside search to view recorded passenger gate activity.
The separate local traffic launcher reads the existing viewer's cached board on port 8000.
It never asks the viewer to refresh the board. The cache is held in memory and disappears when
the original viewer stops. The static site alone has no API. On a Worker, opening the snapshot
requests the same-origin board once and can consume a request if the server budget is enabled.

The timestamp uses Austin time. Gate occupancy is inferred from actual gate arrivals in the
90 minutes preceding the snapshot. Actual gate departures, even those still listed as scheduled,
clear earlier arrivals. A later event for the same registration supersedes a previous gate.
Flights without a matching operator, model, paint or usable stand are searchable as board-only results. A blank gate
does not establish that the physical stand was empty.
Cargo and private aircraft remain simulated. The snapshot stays still.

Choose **Schedule replay** beside search to simulate scheduled flights from the
same board. The replay uses the earliest upcoming departure per gate within six hours, preferring
estimated times to scheduled times. It skips cancelled, diverted, already departed and unsupported
flights. The replay starts up to 20 seconds before the first eligible departure. The clock can
jump to the next departure. Aircraft movements and waits for clearance are simulated.
