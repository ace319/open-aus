# Worker services

The [Worker entry point](../worker/index.mjs) serves browser assets and same-origin APIs. The application builds a selected set of files into `dist/`. Use [local development and testing](TESTING.md) to work without production access.

## Public traffic

The hosted viewer uses `POST /api/positions`. The OBSERVER service binding supplies shared snapshots. See [flight data](FLIGHT-DATA.md) for timing, attribution and replay behavior. The table below covers the **separate** traffic, weather and airport information endpoints. Its quotas do not control FlyItaly.

| Route | Refresh interval | Daily setting | Maximum |
| --- | --- | --- | --- |
| `/api/aus-traffic` | 25 seconds on the approved project budget, otherwise adaptive (15–180 seconds) | TRAFFIC_DAILY_LIMIT | 480 by default, 960 with an approved project key and explicit configuration |
| `/api/aus-traffic` backup | 15 minutes in Live ADS-B | AVIOADSB_DAILY_LIMIT | 96 |
| `/api/aus-atis` | 10 minutes in Live ADS-B | ATIS_DAILY_LIMIT | 144 |
| `/api/aus-weather` | 10 minutes | WEATHER_DAILY_LIMIT | 144 |
| `/api/aus-status` | 5 minutes | STATUS_DAILY_LIMIT | 288 |

The BOARD binding provides shared Durable Object storage for these requests. A missing or zero daily limit disables the corresponding feed. FlightAware is optional and disabled by default.

## If the key is refused

When adsb.lol rejects the configured key, Activity shows “Access key refused” even if aircraft remain visible. The traffic endpoint returns `"keyRefused":true` and the header `X-AUS-Key: refused`. The Worker logs the name of the secret and a short reason. It stores a fingerprint to recognize a change without saving the key in the report cache.

The Worker waits at least 24 hours before trying that refused key again. It can still request positions anonymously at three-minute intervals and use AvioADSB as backup. Both keyed and anonymous adsb.lol attempts count toward the same daily limit. Removing the key preserves the anonymous cache and any provider retry deadline. A replacement key gets a new attempt on the next traffic request if there is budget left. An already open tab may wait until its displayed retry time.

## Running a separate installation

Use your own Worker configuration and resources. The [configuration in this repository](../wrangler.jsonc) shows the binding names and asset routes. Use a separate account or namespace, replace the service targets and database and bucket identifiers, and remove inherited reviewer fingerprints and widget keys. Keep credentials outside Git. A standalone static build can display the recorded airport without an observer.

- Live positions require a compatible OBSERVER service with a Demand entry point. The public endpoint expects a same-origin viewer request and a demand mode of explore or follow.
- The optional traffic adapter reads the AUS board in `aus-turns` mode over HTTP. The connection cannot authenticate the board in transit. Treat gate information as advisory.
- Photo submissions require a private R2 bucket (EVIDENCE_PHOTOS), D1 database (EVIDENCE_DB) with the [schema migrations](../worker/evidence-migrations), and your own Turnstile and reviewer credentials. For a local example with disposable storage, see [photo references](EVIDENCE.md).
