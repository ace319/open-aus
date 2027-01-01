# Open AUS feed observer

The independent open-aus-observer Worker has no production binding. Public replay is separate. Run commands from the repository root.

## Routine checks

- Run `node monitor/status.mjs` on the enrolled Windows account with PowerShell 7. Exit code 2 means the sample is missing or over four minutes old. Use --check only for a manual sample. Cron and the backup alarm share a reservation for each UTC minute.
- The Cloudflare Container reads both FAA queues continuously. Avoid competing consumers. A restart may wait up to five minutes after the last launch. A failed connection or a stream silent over 15 minutes can trigger recycling. Verify increasing message totals after startup. These reset on restart. XML element counts are not aircraft counts.
- Each minute the Worker checks the advisory WebFIDS arrivals and departures and evaluates available FlyItalyADSB reports within 12 nautical miles. It compares callsign and type for fresh commercial candidates. Positions older than 30 seconds or without age count as stale. Ground movement requires at least two knots. Missing exact matches alone do not establish missing traffic.
- The observer retains aggregate daily statistics for today and seven prior UTC days plus current alert state. Peaks describe snapshots. Issues open after five positive checks and clear after three negative checks. Review alerts as well as actionable for recurring substitutes and neutral liveries. FAA silence over 180 seconds and a stale ADS-B majority with at least three stale positions are warning conditions.
- The laptop automation reviews current and previous UTC day summaries daily at 2 PM Austin time and deduplicates findings against ace319/open-aus issue #52. Laptop availability and GitHub access are required for posting. Only publish sanitized aggregates. Browser movement regressions require a separate synchronized replay test.

## Monthly budget

One basic instance running for 744 hours costs about $7.17 in memory and disk after the included allowances. At 10% of its quarter-core CPU allocation, add $0.89, or about $8.06 incremental to the existing $5 Workers plan. This is a scenario, not a measured monthly bill. Shared allowances, network egress and other Worker and Durable Object usage can change it. See [container rates](https://developers.cloudflare.com/containers/platform/pricing/) and [FlyItaly limits](https://flyitalyadsb.com/data/api/).

## Credentials and maintenance

Use Cloudflare Worker secrets for SWIM_CONFIG, FLYITALY_B64 and READ_KEY. Encoding only transports values. Keep an independent copy in a password manager for recovery. Do not put credentials into Git, arguments, logs, issues or chat. The local .wrangler/observer-read.dpapi holds the separate Windows user-protected bearer for status and manual sampling. No GitHub credential goes to Cloudflare.

To rotate a provider secret, select the authorized Wrangler profile and set CLOUDFLARE_ACCOUNT_ID to the observer account. Verify local ignored .wrangler/observer-account contains that ID and .wrangler/observer-queues contains the connection username, STDDS queue and TFDM queue on three lines. Check the broker hosts in Watch.java against the subscriptions. Run `java monitor/Enroll.java` with a current JDK. Enter the changed FlyItaly key or both FAA connection passwords in the masked dialog. Leave the unchanged group blank. Verify after restart. If the status key is lost, replace READ_KEY and the local DPAPI copy together.

After renderer changes regenerate with `node monitor/catalog.mjs`, review the fleet diff and run `node --test monitor/audit.test.mjs worker/*.test.mjs`. Deploy only with `npx wrangler deploy --config monitor/wrangler.json` in the correct account. Check status twice a minute apart after warmup.

One basic instance runs continuously. Monitor actual CPU and shared allowances in Cloudflare billing. The shared FlyItaly budget is 285,000 calls per UTC month. Demand requests target four seconds while following and eight seconds while exploring. Idle checks run once per minute. A daily allocation can slow the cadence, and FlyItaly pauses from 02:00 to 04:30 Austin time. The FAA queues and board remain independent. See [private preview](../preview/README.md). To retire the monitor, disable the laptop task and use `npx wrangler delete --config monitor/wrangler.json` only after confirming the target open-aus-observer and accepting loss of its history. Verify the associated container is removed. Disabling cron alone leaves the alarm active.
