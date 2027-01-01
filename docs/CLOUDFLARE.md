# Open AUS on Cloudflare Workers

This branch serves the 3D airport, aircraft gallery and flight API from one Worker named `aus-live`. Static assets use Cloudflare's asset service. The site keeps the WebGL and software renderers, local Three.js files, aircraft selection and existing gate plan.

## Local checks

Use Node 24 and npm. Run `npm ci`, `npm test` and `npm run dev`. Visit the local address Wrangler prints. Tests use simulated responses. Leave provider and access credentials unset during development. Run `node tools/check-board-worker.mjs` to exercise eight simultaneous requests against a local AeroAPI fixture in the Workers runtime.

## Deploy

Sign in with `npx wrangler login`, then run `npm run deploy`. The asset build creates a fresh `dist/` from a list of browser files. Do not publish the repository root. Deploying the Worker leaves existing Vercel deployments alone.

For Git deployments, connect the existing Worker under **Settings → Builds** to `ace319/open-aus`. Select `main` as the production branch. Use the repository root, build command `npm test` and deploy command `npx wrangler deploy`. Use `npx wrangler preview` for non-production branches. The [Preview configuration](https://developers.cloudflare.com/workers/previews/configuration/) gives each branch its own AustinBoard storage. Keep production secrets out of Previews. Each Preview allows 24 anonymous traffic attempts per day and 12 each for weather, status and D-ATIS. FlightAware, backup traffic and background polling are off.

Wrangler runs `npm run build` before development and deployment through the
`build.command` setting in `wrangler.jsonc`. To check a fresh checkout without
publishing, run `npm ci` and then `npx wrangler deploy --dry-run`. Confirm that
Wrangler prepares the viewer and finds the assets in `dist/`.

Invite collaborators from the individual Worker's **Invite** menu. An Editor can deploy code. Admin also allows deletion of this Worker. People who can deploy code can use the Worker's secrets, so grant access only to trusted collaborators.

## Public traffic

Production runs at https://openausairport.com. Keep www and the workers.dev hostname connected to aus-live so bookmarked pages redirect. Public feeds and submissions use the same origin. Keep openausairport.com on the evidence Turnstile widget. GitHub Pages publishes only redirects for /open-aus/ links. Include new page paths in wrangler.jsonc and the Pages redirect build.

Old /aus-live/ Pages bookmarks retire with the rename. Keep the former repository name unused so GitHub can redirect repository links and Git operations. Run `node tools/check-pages-redirects.mjs` with Chrome installed to check the new Pages redirects offline.

During review the public viewer uses `PUBLIC_TRAFFIC='replay'` in `airport/live.js`. The [December 27 recording](MOVEMENT-REPLAY.md) and simulated board repeat daily on Austin time. Public URLs cannot change the traffic source. Test current reports on localhost with `/airport/?flights=live`. To restore live reports with automatic fallback, change the constant to `'auto'`, rebuild and deploy.

Keep `WEBFIDS_ENABLED=aus-turns` and `TRAFFIC_WATCH=false`. The current limit of 480 uses adaptive refreshes. Enable the 25-second cadence only with an approved project key and the 960 limit described below. For maintenance, set `PUBLIC_TRAFFIC='simulation'` and rebuild.

In `auto` mode, a valid empty report stays live. During an ADS-B outage the viewer uses current AUS gate assignments. **Live board** indicates estimated motion from confirmed departures and updated arrival estimates. **Gates only** indicates parked aircraft without modeled movement. The viewer skips ambiguous records and competing movements. These estimates use the existing board cache and never add coordinates to the ADS-B feed. The viewer switches between gate estimates and live positions in place. If neither feed is available on startup, the viewer shows labeled simulation. During a later loss of both sources, it retains the timestamped last report for three minutes before reloading while visible and online. Recovery from simulation also reloads the viewer, so camera and selection can reset.

The public default `WEBFIDS_ENABLED=aus-turns` supplements ADS-B with [AUS WebFIDS](https://www.flyaustin.com/) gate estimates and next departures. Both this mode and the card-only `aus-advisory` mode use only the two fixed HTTP endpoints on port 8080, block redirects and send no credentials. HTTP cannot authenticate the board in transit. About explains this limitation. Set `WEBFIDS_ENABLED=false` to disable board reads. Raw XML and registrations stay out of shared storage and browser responses.

## Flight data

The public viewer uses free feeds only. FlightAware is an isolated private experiment, disabled by default with `FLIGHTAWARE_DAILY_LIMIT=0`. When enabled, the private board requests a single page with [FlightAware's airline filter](https://www.flightaware.com/commercial/aeroapi/resources/aeroapi-openapi.yml) (`type=Airline`). A passenger carrier list also filters saved pages before display. The viewer distinguishes three kinds of aircraft.

- Recorded gate arrivals require a gate-in event within 90 minutes. A departure or a newer gate event supersedes the old one. Prior events only carry over between overlapping snapshots within that window. The normal 24-hour budget prevents day-old occupancy from carrying forward.
- Estimated gate positions require a registered aircraft with a scheduled and estimated departure, an available gate, and an expected gate-out within 15 minutes. Click the aircraft for its departure estimate.
- Taxiing flights use simulated routes and timing. The board provides status and gate information, without observed coordinates. Routes that cannot maintain separation remain searchable without a position.

The private FlightAware views at `/airport/?flights=snapshot` and `/airport/?flights=departures` use a dated board and never request ADS-B. Mismatched airline codes and unsupported aircraft stay searchable without a model. Keep these views private and separate unless the license permits broader use.

Provision `FLIGHTAWARE_API_KEY` and an independent random 256-bit `AUS_BOARD_ACCESS` value using Wrangler secret prompts. Keep both out of source, URLs and browser storage. The owner's local launcher attaches the latter as a bearer credential only to same-origin GET requests for `/api/aus-flights` from those two views. No FlightAware key is needed on the device.

HEAD checks configuration without a paid call. The `X-AUS-Flights` header returns `unconfigured` (503), `paused`, `private` or `enabled` (204). Public GET requests receive 403 when private. Authorized GET requests share a single Durable Object across regions and query strings. With `FLIGHTAWARE_DAILY_LIMIT` set to 1, one attempt for one KAUS page is allowed per rolling 24 hours. Successes are cached for that window. Failures count too. There is no scheduled refresh. This caps requests, not dollars. Set the limit to zero and redeploy to pause access.

## Free airport feeds

On localhost, use `?flights=reports` for ADS-B only or `?flights=explore` for simulation. Local Auto keeps the choice of manual recovery for testing. See [Public traffic](#public-traffic) for hosted behavior.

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

Run `node tools/check-live-turns.mjs` for an opt-in live check. It requests one anonymous ADS-B report and the two board documents, exercises the viewer’s stand geometry, checks duplicate gates and identities, and verifies that another visitor reuses the cache.

Background checks are optional. With `TRAFFIC_WATCH` set to `"true"`, the first visit starts a check every four minutes even without visitors. This shares the traffic cache and daily limit, using about 360 of 480 requests on an otherwise idle day. The default is `"false"`.

Identifiers change daily. The Worker keeps the previous day's key for one more day, only to recognize an aircraft that parked before the change. Neither key leaves the Worker.

Run `node tools/audit-flights.mjs airport/traffic-sample.json` to find
missing routes, unclear directions and generic paint. Supply a saved
`/api/aus-traffic` JSON file or pipe the response into the command without
a file argument. This offline check uses one snapshot without previous
movement history. It flags cases for review and cannot verify the accuracy
of an existing city pair or livery.

Traffic requests never read private FlightAware snapshots, even with a bearer credential. The local demo and the optional trusted HTTPS board support inferred occupancy. Nearby ground reports take priority.

The local preview adapts [verde88’s gate prototype](../tools/gate-data.mjs). Run `npm run gates` for the network-free example. For local testing, `npm run gates -- --live` connects to WebFIDS and adsb.lol on demand. The local server is excluded from public assets. The Worker reads the same two HTTP board URLs in the public modes described under [Public traffic](#public-traffic). Neither mode uses a FlightAware key.

When the board is available, a moving aircraft can keep a route after leaving
its stand. The viewer uses existing board reads to match the anonymized
registration, equipment, time and flight number. Regional flights can match
partner ticket numbers with the same digits. A missing registration can
support a schedule estimate only. For multi-stop records the viewer checks
the stop adjacent to Austin against schedule data and labels unresolved stop
order. Route matching never assigns a gate.

**Optional full board matching.** Use only with authorized HTTPS feeds. Set Worker secrets `WEBFIDS_ARRIVALS_URL` and `WEBFIDS_DEPARTURES_URL` to the complete XML URLs, then set `WEBFIDS_ENABLED=true`. Only the traffic Durable Object reads these URLs, with redirects disabled and a shared one-minute retry interval. Checks run on demand when a visitor requests traffic. Both responses must parse. Two-minute-old boards are discarded. Completed arrivals in the last two hours establish candidate stands. Registration, type and gate link a unique next departure and destination. Movement cancels inferred occupancy through subsequent radio silence. The Worker stores sanitized events and daily pseudonyms. Disable the switch to stop enrichment on the next request. Pages reads the Worker response.

**Optional local receiver.** An operator with a receiver and permission to display its data can configure `AUS_RECEIVER_URL` as a Worker secret pointing to a trusted HTTPS readsb aircraft.json endpoint. Set `AUS_RECEIVER_ENABLED=true` to prefer it. One shared check every 15 seconds serves active visitors. A full day at that rate requires 5,760 receiver reads. When unavailable, the Worker backs off and uses the existing providers under their separate limits. The traffic switch still controls all sources. The receiver receives no adsb.lol or FlightAware credentials. The local receiver and full HTTPS board matching are off by default. Test them with `node --test worker/combined-feeds.test.mjs` using fixtures.

The offline demo binds to 127.0.0.1:8797. The [local live viewer](http://127.0.0.1:8798/) runs separately on port 8798 and includes weather, FAA advisories and D-ATIS. Visible local viewers share a board check each minute and an anonymous ADS-B check every 30 seconds. The local process caps adsb.lol at 450 attempts per rolling day. If unavailable, this personal, noncommercial viewer checks [adsb.fi](https://adsb.fi/) with [provider attribution](https://github.com/adsbfi/opendata#terms). It considers up to two hours of actual arrival events and drops an unavailable board after two minutes. Aircraft registrations stay in process memory and are replaced with temporary random IDs before rendering. Stop with Ctrl+C. Run `node tools/check-turnaround.mjs` against the local demo to exercise the change of flight number in Chrome using test data.

The [Austin D-ATIS feed](https://atis.info/api/KAUS) supplies runway context in About. Runway estimates use the direction of travel, runway geometry and mapped entrances. The viewer ignores stale broadcasts and avoids mapping equipment notices to active runways. This visualization is for illustration only.

The backup for this personal project is [AvioADSB](https://avioadsb.org) under [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/). We filter reports to nearby airline flights and remove registrations and hex addresses. The two providers have independent budgets and caches. The fallback checks the network quota at startup each UTC day. It waits for reset if exhausted. The adsb.lol secret stays on requests to that provider only. Disabling the traffic feed also disables the backup. For commercial use, review [AvioADSB’s terms](https://avioadsb.org/terms) before enabling it.

About shows the KAUS weather observation and FAA status in all modes. The National Weather Service station API backs up the Aviation Weather Center. Both count toward the weather budget. Only AUS advisories trigger a banner. Weather adjusts cloud cover, visibility and windsocks while preserving the selected lighting. These views are for visualization only.

| Route | Refresh interval | Daily setting | Maximum |
| --- | --- | --- | --- |
| `/api/aus-traffic` | 25 seconds on the approved project budget, otherwise adaptive (15–180 seconds) | TRAFFIC_DAILY_LIMIT | 480 by default, 960 with an approved project key and explicit configuration |
| `/api/aus-traffic` backup | 15 minutes in Live ADS-B | AVIOADSB_DAILY_LIMIT | 96 |
| `/api/aus-atis` | 10 minutes in Live ADS-B | ATIS_DAILY_LIMIT | 144 |
| `/api/aus-weather` | 10 minutes | WEATHER_DAILY_LIMIT | 144 |
| `/api/aus-status` | 5 minutes | STATUS_DAILY_LIMIT | 288 |

Activity shows the current refresh interval and the next check in Austin time. The Worker shares one report across viewers. The browser pauses requests in hidden tabs, and no background scheduler polls for aircraft.

With a confirmed project key and an explicit limit of 960, viewers share one refresh every 25 seconds for the first 900 attempts of each UTC day. The final 60 attempts use three-minute intervals. Six hours of active use takes about 864 attempts, plus session rounding and retries. Leave background checks off. The shared cache stops refreshing when nobody is watching. The full-motion viewer buffers 30 seconds to interpolate between reports and can start immediately when two previous public snapshots are cached. History is bounded to consecutive polls with the same board policy and UTC day. On a cold start the scene remains explorable while the buffer fills. An optional simulated film is separate from live playback. Data gaps use the existing estimator.

Below a limit of 900, the Worker reserves three-minute coverage until UTC midnight. With at least five requests to spare, it checks every 15 seconds for runway entries, rolls, low approaches and initial climbs. Ordinary taxi movement needs 30 spare requests for a 30-second check. With one to four spare requests, runway activity gets a one-minute interval. With no spare capacity, all traffic returns to three minutes. Parked aircraft and high overflights alone stay at three minutes. An unauthenticated fallback after key rejection stays at three minutes. Provider cooldowns still apply.

Cloudflare outbound addresses can share an anonymous quota with other customers. The Worker sends the optional `ADSB_LOL_API_KEY` secret only to api.adsb.lol. The [adsb.lol limits guide](https://www.adsb.lol/docs/open-data/api/) lists the free [adhoc project key](https://www.adsb.lol/request) at 1,000 requests a day and the [no-account key](https://www.adsb.lol/mmb) at 500 a day for 30 days. Keep the default 480 for anonymous access and 30-day keys. Only after verifying approval for the 1,000-per-day project key, set `TRAFFIC_DAILY_LIMIT` to 960 to leave headroom. The Worker cannot infer a key's tier. Installing a key alone leaves the configured daily limit unchanged. There is no automatic renewal.

Set a daily setting to zero or omit it to disable that feed. Each feed uses a separate shared Durable Object. It counts attempts before fetching, caches transient failures for five minutes and respects longer Retry-After delays. An aircraft provider access denial triggers a 24-hour cooldown. The browser stops polling when hidden. HEAD returns the configured state without upstream requests. Worker requests still count separately from upstream quotas. Run `node tools/check-feeds.mjs https://openausairport.com` to check real feeds in a separate browser profile.

In local ADS-B only mode during an outage, Activity offers an optional dated, airline-only sample. This is a filtered adsb.lol report under ODbL 1.0, available at `/airport/traffic-sample.json`. Opening it requires an explicit click and the viewer replaces it when fresh positions return. Run `node tools/check-auto.mjs` to verify recovery and `node tools/check-sample.mjs` with local Wrangler running on port 8795 to simulate an outage. Run `node tools/check-report-states.mjs` to verify the FAA banner and mobile selection with simulated data.

### If the key is refused

When adsb.lol rejects the configured key, Activity shows “Access key refused” even if aircraft remain visible. The traffic endpoint returns `"keyRefused":true` and the header `X-AUS-Key: refused`. The Worker logs the name of the secret and a short reason. It stores a fingerprint to recognize a change without saving the key in the report cache.

The Worker waits at least 24 hours before trying that refused key again. It can still request positions anonymously at three-minute intervals and use AvioADSB as backup. Both keyed and anonymous adsb.lol attempts count toward the same daily limit. Removing the key preserves the anonymous cache and any provider retry deadline. A replacement key gets a new attempt on the next traffic request if there is budget left. An already open tab may wait until its displayed retry time.

To check a replacement key before saving it, run this in Bash. Paste the key at the hidden prompt. This check uses one adsb.lol request.

```bash
(
  IFS= read -rs -p 'adsb.lol key: ' key || exit 1
  printf '\n'
  printf 'x-api-key: %s\n' "$key" | curl -sS -o /dev/null -w '%{http_code}\n' -H @- https://api.adsb.lol/v2/point/30.1945/-97.6699/15
)
```

A 200 response means the provider accepted the request. A 401 indicates a credential problem. To install a working key, run `npx wrangler secret put ADSB_LOL_API_KEY --name aus-live` and enter it at the prompt. Check `/api/aus-traffic` for `"source":"adsb.lol"` and the absence of `keyRefused`. If the provider accepts the key locally but refuses it from Cloudflare, check the sanitized response reason and ask adsb.lol about hosting support.

## Verification

Check the renderer badge at `/airport/`, orbit the scene, select an aircraft, and check `/plane/`. Verify the flight endpoint with `curl -I` before any live GET. Use `npx wrangler deployments list` to review published versions.

### Desktop rendering check

On a machine with WebGL and Chrome, run `node tools/check-cloudflare-viewer.mjs https://openausairport.com`. Set `CHROME_PATH` if Chrome is installed outside the default macOS location. This checks the actual desktop renderer, all ten airport layers and a Southwest aircraft card.

Desktop browsers start with the full airport. Use `/airport/?quality=lite` for a lower-power view or `/airport/?intro=1` for the opening camera move. Touch devices start in the lighter mode. If WebGL fails, the viewer attempts recovery with a smaller scene, then software 3D. The badge shows the active renderer. Explore runs at normal speed without a playback toolbar. About lets you disable road traffic or turn on camera rotation separately.

To check frame pacing, run `node tools/check-frame-rate.mjs http://127.0.0.1:8787` against a local preview. It starts a separate Chrome test profile at 1400 × 750 with a 2× pixel ratio. Cars and aircraft run during the Roads, Orbit and Home samples. Once paused and settled, the scene should draw zero frames. The rendering limits are 60 FPS during interaction, 30 while following or drifting, 20 for regular traffic, 15 at long distance and 10 after a minute of inactivity or when unfocused. Actual rates depend on the GPU and display. Camera motion temporarily reduces rendering resolution on dense screens. The scene sharpens again 500 ms after movement stops.
