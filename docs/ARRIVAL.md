# Airport arrival and prebuilt ground

The default first view opens on a flat-color diagram. The title holds through the initial renderer submissions. The camera approaches the gates from the southeast, banks by up to 3.9 degrees and rolls level at the configured Home pose. Pointer, wheel and keyboard input interrupt it. Reduced motion, explicit camera links and the existing cinematic capture path bypass the short approach.

On the full viewer, terminal-worker.js runs the same terminal generator as the synchronous path. It transfers position, normal, UV and index buffers, bitmaps and bridge connection data. The viewer creates materials, shader hooks and meshes. The sky worker paints the full-resolution sky for incoming weather reports. Initial lighting waits for the same image, and stale results are discarded. The existing paint worker remains responsible for ground and marking textures.

For comparisons, append query options to the viewer URL.

| Option | Effect |
| --- | --- |
| arrival=simple | Use the same curve on a single canvas |
| arrival=0 | Skip the short approach |
| sky=main | Paint the sky synchronously |
| geometry=main | Build the terminal synchronously |
| coverage=0 | Rasterize ground from the source field |

## Descent timing

The homepage can prepare the airport before Explore. In the full viewer, approach.js draws the diagram and parked aircraft on an independent worker canvas. Travel slows as it nears the gates while the main renderer builds the terminal, aircraft, bridges, markings and pavement. Texture uploads for those airport layers yield after about 4 MiB or 5 ms of work. The first completed layer after the ground (normally the runway) triggers the transition if the camera is moving. If preload finishes first, the entire airport is available for the turn.

The main renderer submits the scene at 90% of the path (arrival-detail). The diagram catches up to that same pose (arrival-turn), then fades over the live view as the camera eases through the last 10% in about 860 ms. The remaining vehicle and scenery layers can finish after arrival-settled. Resolution, meshes, shadows and materials in the live viewer are unchanged. Without a worker canvas, the viewer moves the main camera after preparing the terminal and defers remaining aircraft refinement until the camera settles.

Use the browser check below with MAX_DESCENT_MS set to 100 for an optional strict timing check. It records renderer submissions from the frame immediately before arrival-motion through the first frame at or after arrival-settled. The metric excludes the title and subsequent refinements. GPU presentation and browser compositor timing can differ.

## Rebuilding coverage

The compact asset stores lossless coverage samples, pavement classes, grass masks and wear for 70 tiles. It contains no photographs. The viewer still generates the final surfaces using the existing mesh and material code. The build verifies the source fingerprint and raw data hash. A stale source fingerprint disables the optimization. Missing, late or invalid network responses fall back to local rasterization.

After changing data.js, field.js, kit.js or pieces/ground.js, run these commands from the repository root with Chrome installed. Set CHROME_PATH if Chrome is outside the usual install location.

```sh
npm run build
node tools/bake-coverage.mjs
npm run build
npm test
```

Include airport/coverage.bin and worker/coverage.json together with changes to the source. The baker serves only dist on a temporary loopback port, disables live traffic and captures the same procedural coverage used by the fallback. It checks the tile layout before writing. Update the format checks in the baker and coverage.test.mjs if the tile dimensions or record layout change.

## Checking the viewer

Serve the built site locally. Run `node tools/check-arrival.mjs http://127.0.0.1:8787` using the appropriate local port. The browser check covers homepage preload, drag interruption, reduced motion, unavailable worker and coverage files, and the 36 terminal doors and bridge plans. The arrival-start, arrival-motion, arrival-settled, arrival-interrupted, aus-terminal-worker and aus-coverage marks help isolate camera movement and background work in a performance trace.

The visitor campaign also runs `node tools/check-preload.mjs http://127.0.0.1:8787/`
against a local build with the Pages simulation link. It tests immediate entry
and entry after terminal preload. The second case requires the same scene and
a paused simulation before entry, then a viewer reveal under one second.
This measures the reveal separately from search availability and landscape
completion. Append `0 5` for five immediate clicks or `60000` for a one-minute
stay on the welcome page. Set `IMMEDIATE_BUDGET_MS` for a local timing budget.
