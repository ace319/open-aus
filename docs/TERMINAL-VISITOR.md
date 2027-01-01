# Barbara Jordan Terminal visitor

## Flight inspections

Run `npm run visit:flights` to follow the inbound Explore flight at Gate 16
and dispatch the same aircraft after parking. To start at an occupied gate,
run `npm run visit:flights -- --gate=2` or substitute 34. Those tours first
follow the departure, then select the simulated return to that gate.
The local report includes a timeline, JPEGs and `flights.json`. Combine
runs with `node tools/flight-gallery.mjs <run-folder> <other-run-folder>`.
The first folder receives the combined index. Keep the folders together.

The flight visitor uses normal motion with the shared simulation clock
paused between advances of at most half a second. It records images at
six-second intervals, phase changes and selected events. It estimates
touchdown and liftoff from sampled aircraft height. Replay buttons include
lead-in time. The clock advances aircraft independently of real-time road
traffic, so this is unsuitable for judging pacing, frame stalls or road
vehicle conflicts.

Review flags cover selection loss, frame or card clipping, at least 10%
obstruction, camera displacement over 10 m relative to the aircraft between
images, position steps exceeding the speed estimate by over 2 m and
heading changes over 15 degrees per step. The camera comparison omits
the deliberate switch between flights. A separate 320 × 180 depth pass
approximates objects as opaque. A manually reviewed repeat of the first
approach view checks for late scenery when loading is still in progress.

## Stationary inspections

Run `npm run visit:terminal` from the project root with Chrome installed. Use
`CHROME_PATH` to select a specific executable. The visitor starts its own
temporary loopback server, blocks external requests and uses the Explore
lineup in full quality at 1280 × 720 with reduced motion and paused traffic.

Open the timestamped `airport/shots/visitor/<run>/index.html` to review
findings. Uncheck the filter to see every stop. Each screenshot has a local
reproduction path under Reproduce. Use the same viewport and reduced motion.
`tour.json` includes camera positions and targets in local meters, the
underlying bridge plans, visibility samples and page exceptions. The visitor
exits unsuccessfully on a broken run or page exception. Review flags alone
do not fail a run.

* The visitor checks the 36 doors against the corresponding fixed walkways
  and rotundas and records the bridge solver's warnings. Gate 13 uses bus
  boarding. The geometry calculation follows the fixed walkway dimensions
  in `airport/pieces/bridges.js`. Check those constants if the model changes.
  A projected offset can mean the moving tunnel crosses the wall. Inspect
  the image before treating an offset as an open gap.
* For each parked aircraft the visitor selects the gate and
  waits for the view to settle. It projects aircraft vertices against the usable area
  beside the card. A separate 400 × 225 depth test compares the aircraft
  silhouette alone with the same view including terminal, jet bridges,
  vehicles and other parked gate aircraft. It approximates surfaces as
  opaque and excludes interface elements. Small differences are expected.
* The 10% obstruction and 0.5 m fixed footprint thresholds are review
  heuristics. The rotunda check uses a radius of 1.45 m. These checks
  measure internal consistency. They cannot establish real-world accuracy.
  The extra rendering and screenshot work makes this tour unsuitable for
  frame timing. Use `tools/check-arrival.mjs` for descent timing.

## Six portal checks

The local study uses the [City of Austin January 2025 aerial](https://maps.austintexas.gov/image/rest/services/AerialMosaics/Aerials2025/ImageServer/exportImage?bbox=-97.6721,30.2008,-97.6621,30.2044&bboxSR=4326&imageSR=3857&size=6300,2630&format=jpg&compressionQuality=98&f=image)
and the 2021 TxGIO point cloud described in [Sources](SOURCES.md).
Use the model's east/south frame. Compare the aerial traces with returns
5–8 m above the approximate 152.6 m local apron in a 2 m strip immediately
outside each original door. Positive lateral distance follows the facade
tangent (outward normal Z, negative outward normal X). The medians below
include nearby structures and are approximate. At Gate 1 the 4–6 m strip
better isolates the walkway from the building.

| Gate | Median lateral return (m) | Placement decision |
| --- | ---: | --- |
| 1 | +5.0 | Move 2.52 m to the last full portal on the glass wall. Angle the walkway to the original pivot. |
| 9 | −2.7 | Shift −2.5 m toward the north-side roof trace. |
| 10 | +2.7 | Shift +2.25 m and remove the projecting stub. |
| 14 | +1.0 | Shift +0.7 m along the lower bay. |
| 15 | +2.0 | Shift +1.8 m across the facade seam. |
| 16 | +0.2 | Shift +0.25 m along the continuous bay. |

The five short connections use the modeled 1.45 m rotunda radius plus
0.30 m clearance from the finished portal. Roof displacement in the aerial,
occlusion beneath roofs and different acquisition dates limit precision.
The 1.75 m spacing is a modeling assumption. A passing tour checks that
the resulting parts meet and that the solver accepts the current lineup.
