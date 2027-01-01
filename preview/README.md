# Private grounds preview

The public build uses FlyItaly and the board with December 27 replay as fallback. The private build adds FAA feeds. The private Worker uses its own asset copy and an internal service binding to the observer in #53. Do not change the production traffic flag or deploy this configuration to aus-live.

## Open it

On the enrolled Windows account, run `node preview/access.mjs` or double-click Open-Preview.cmd. For a teammate, run `node preview/access.mjs --invite` locally. Share that eight-hour bearer link privately. Anyone with the link can use it until expiration. Keep links out of logs, issues and screenshots. Replacing SIGN_KEY invalidates all sessions. The launcher reads the matching Windows DPAPI-protected secret from the ignored .wrangler/grounds.dpapi file. A fresh checkout has no access.

## What to test

- FlyItaly supplies the main positions. TAIS supplements airborne tracks. TFDM provides flight events and runway information when available. The AUS board supplies flight schedules, equipment and inferred stands. The browser uses a fixed 12-second display buffer. Gaps near gates and missing aircraft types can still reduce coverage.
- Private tabs check the shared observer about every two seconds while visible. The [observer](../monitor/README.md) controls the upstream quota independently. Flight records are held in memory. The public monitor endpoint remains restricted to authenticated aggregate checks.
- A scheduled pause or exhausted budget triggers replay. After about 16 seconds without a successful fresh snapshot, the tab also reloads into replay. A successful empty FlyItaly report is valid. An outage of a secondary feed alone leaves live mode active. Recovery requires two distinct fresh FlyItaly snapshots. Reloading clears the camera selection. The page and the replay assets still require a working network.
- Run `node preview/visit.mjs` with Chrome installed on the enrolled laptop. The robot measures scene displacement and forces HTTP 503 for its own positions requests. Run when flights are moving. No movement during a sample needs inspection, including quiet periods.

## Deploy

Run `npm ci`, `npm test`, `npm run build` and `node preview/build.mjs` from the repository root. Use a clean build directory. Check that the observer, service binding and private signing secret belong to the intended account. Deploy the observer first if it changed. Deploy only the private viewer with `npx wrangler deploy --config preview/wrangler.json`. Verify unsigned requests for both assets and positions return 404. Use a random secret of at least 32 bytes for SIGN_KEY and never commit it or any provider credentials.
