# Shared baggage train rendering

## Findings

Sixteen moving trains now take **seven train draw calls** in the wide view, down from 128. The full airport went from 570 to 449 calls, a 21% reduction. The same 2,905,165 triangles were submitted. Increasing the optimized load from one train to sixteen added one draw call for the second beacon phase.

The median CPU time for updating all vehicles fell 13%, from 0.1578 to 0.1368 ms. The effect on total frame time was small. Slower wide-view frames without a shadow refresh took longer in this run. Keep the pilot limited while checking performance on other machines.

### Controlled comparison with 16 tractors and 64 carts

| Full airport | Original baggage cart pilot | Shared renderer |
| --- | ---: | ---: |
| Wide view, regular frame | 21.0 / 22.9 ms | 20.7 / 25.2 ms |
| Wide view, refreshed shadows | 25.1 / 28.6 ms | 24.6 / 28.3 ms |
| Close turn, regular frame | 7.6 / 11.2 ms | 7.6 / 11.2 ms |
| Close turn, refreshed shadows | 9.3 / 13.9 ms | 9.1 / 13.7 ms |
| Vehicle CPU update | 0.1578 / 0.1672 ms | 0.1368 / 0.1482 ms |

Times are median / 95th percentile. The controlled test alternated the vehicle code from commit `a389c23` and the local version in one scene. Both used the same local terminal geometry, including the existing uncommitted terminal edits. Chrome ran headless at 1600 × 900 on an Intel Arc B390. Each camera, train count and renderer combination used 120 measured frames per shadow condition after warmup. The frame measurements include a synchronous GPU readback. The CPU measurement used 24 batches of 500 updates. The controlled test disabled aircraft holds and external traffic feeds.

**Close-up tradeoff.** The camera saw one or two tractors on the turn. The new renderer checks visibility for the trains as a group. It submitted 1,931,476 triangles instead of 1,894,112, an increase of 2.0%, while cutting draw calls from 253 to 245. Median regular frame time was unchanged. If this cost grows with route coverage, divide the fleet into spatial groups.

## Playback in the viewer

The viewer ran the optimized renderer with simulated aircraft, normal yielding and the camera still or orbiting. The order was 1, 4, 8, 16, 16, 8, 4 and 1 active trains. Each sample ran for three seconds after 1.1 seconds of settling. Every active tractor moved more than one metre in every sample. The values below show the two passes.

| Trains | Still camera, fps | Orbit, fps | Orbit 95th percentile interval, ms |
| ---: | ---: | ---: | ---: |
| 1 | 20.01 / 20.01 | 60.03 / 60.03 | 17.6 / 17.3 |
| 4 | 20.02 / 20.01 | 60.05 / 60.05 | 17.5 / 17.3 |
| 8 | 20.01 / 20.01 | 60.04 / 60.04 | 17.4 / 17.6 |
| 16 | 20.01 / 20.01 | 60.05 / 58.70 | 17.3 / 17.8 |

The viewer targets 20 fps with a still camera and 60 fps in motion. Playback measures the viewer's normal frame schedule. The controlled comparison above waits for a GPU readback on every frame and uses a separate camera. Its timings are for comparing the two renderers within that test.

## What changed

The renderer shares tractor bodies, cart body variants, tires, steering assemblies and two alternating beacon phases. Each train still owns its steering and wheel travel. It fills the shared buffers only for active parts and updates the bounds from the body positions once per frame.

All 262 automated tests passed. The browser comparison verified matching transforms for the original and shared renderers, including wheels, hitches and beacon positions, at the bend and through route resets and partial entry. The wide view included all 16 tractors, 64 carts and 320 tires. Only the test harness added extra trains.

## Repeat the comparison

The current comparison uses `8d9bc1f` as the baseline so both renderers use the same runway exclusion zones. The original measurements above predate that change. With that commit available locally, run `npm run build`, then `python -m http.server 8796 --bind 127.0.0.1 --directory dist`. In a separate terminal at the repository root, set `CHROME_PATH` if needed and run the following.

```sh
node tools/check-ramp-scale.mjs http://127.0.0.1:8796 --compare
node tools/check-ramp-scale.mjs http://127.0.0.1:8796 --playback
```
