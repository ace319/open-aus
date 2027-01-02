# Local development and testing

Use Node.js 24 and npm at the root of a fresh checkout. Leave production credentials unset. The automated test suite uses fixtures.

```sh
npm ci
npm test
npm run build
npm run dev
```

Open the address Wrangler prints. Try `/airport/?flights=replay` for a repeatable scene and `/plane/` to inspect aircraft. Stop the server with Ctrl+C. Run the checks relevant to your change from the repository root. Browser checks need Chrome. Set `CHROME_PATH` if the tool cannot find it.

| What changed | Focused check |
| --- | --- |
| Flight board | `node tools/check-board-worker.mjs` exercises concurrent requests with a local fixture. |
| Recorded movement | Follow the desktop and mobile [replay checks](MOVEMENT-REPLAY.md#checking-the-recording). |
| Search and navigation | Run `npm run visit:audit` and compare the [visitor audit](VISITOR-AUDIT.md) with the [terminal checks](TERMINAL-VISITOR.md). |
| Ground movement | See [grounds explorer](GROUNDS-EXPLORER.md) and [ramp performance](RAMP-PERFORMANCE.md). |
| Photo submission | Run the [local evidence test](EVIDENCE.md#test-without-a-cloudflare-account) with temporary storage. |

For visual changes, reproduce the same camera position and time before and after the edit. Compare close and wide views, and include the browser and screen size in the pull request.
