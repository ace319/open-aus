# Explore the grounds

Run from the repository root with Chrome installed. Set CHROME_PATH to override the browser executable.

```sh
npm run build
npm run visit:explore -- --seed=73 --steps=36 --utc=15:46:03
npm run visit:explore -- --mobile --seed=15 --steps=40 --utc=11:23:10
npm run visit:explore -- --size=1280x720 --seed=118 --steps=24 --utc=18:14:00
```

The visitor serves the built grounds on loopback and only permits local GETs and inline resources. It uses the packaged December 27 replay. Times are UTC on December 27, 2026. The clock advances in small jumps between actions. Use the regular patrol for performance measurements.

The visitor tests visible controls at their actual screen coordinates. It explores combinations of aircraft selections, camera gestures, flight filters, runway views, viewport changes, the cockpit and keyboard exits. It skips terminal entry and photo submission. The mobile option uses a phone-sized Chrome viewport with mouse and keyboard automation. Wheel zoom does not test a physical pinch.

The planner favors actions it has tried less in the current view and new combinations with the previous action. A persistent issue increases the weight of the same action in other views. Each run starts with fresh coverage. Use different seeds and starting times to change the available flights and paths.

## Inspect or repeat a finding

Each run prints an evidence directory under `airport/shots/visitor`. Its `trace.json` records the starting time, screen layout, available initial controls, actions, aircraft, camera and target, label visibility and projected runway endpoints. A suspected failure is checked again after 1.6 seconds. Persistent findings include a screenshot. Review these before diagnosing a defect. For example, a deliberate pan may move an aircraft out of view.

```sh
node tools/visitor-patrol.mjs --explore --replay=airport/shots/visitor/EXAMPLE/trace.json --steps=3
```

Replace EXAMPLE with the run directory. Omit the step limit to repeat the whole trace. Replay matches the original controls by action and aircraft identity and uses their current coordinates. It stops if a required control is unavailable. Browser timing can vary even with the same seed. A nonzero exit with a complete trace means a check flagged a problem or a page error occurred. An incomplete trace indicates an interrupted run.

The explorer is separate from the fixed patrol. After confirming a failure, reduce its action list and add a regression check to the relevant browser test.
