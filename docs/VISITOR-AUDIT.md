# Open AUS visitor audit

Start with `npm run visit:campaign` from the repository root. This runs the
unit tests, builds once, then runs two surveys with different flight pairs.
A significant finding stops the campaign after the current survey and its
follow-ups. Read the report, fix the cause and restart the campaign. For one
survey use `npm run visit:audit`. Chrome runs locally against
the production build. The visitor uses Explore and simulated responses. It
keeps screenshots, measurements and logs under `airport/shots/visitor`.
The printed audit directory contains an index and a machine-readable summary.
Keep sibling run directories together. The evidence stays outside the site.

## Choose coverage before changing the viewer

| Journey | What breaks the experience | How to investigate |
| --- | --- | --- |
| Enter from the homepage or directly | Missing scene, blocked input, long frame | Compare the slowest submission with the surrounding marks. Repeat motion tests in isolation. Check interruption, reduced motion and worker fallback. |
| Enter Explore on GitHub Pages | Simulation starts behind the welcome page, the scene reloads, or search fails | Click immediately and again in a separate session after terminal preload. Check Gate 18, resumed traffic and all scenery layers after entry. |
| Find a gate, flight or place | A displayed name disappears or Enter lands on another result | Query the current inventory. Inspect the first result and test other names with the same structure. |
| Inspect a stand | A misplaced bridge, clipped plane, obstructed view or unreachable close button | Compare overview and ramp views across device sizes. Repeat at other gates and nearby screen sizes. |
| Rotate or resize mid-task | The existing selection no longer fits | Test transitions separately from fresh selections. Retain failed size pairs as regression cases. |
| Explore the cabin or a changing flight | Seat memory, controls, gate identity or tracking breaks | Exercise the existing cabin, turnaround and ground-view checks with local data. |
| Follow a flight | Lost selection, camera jump, clipping, or geometry blocking the aircraft | Compare arrival and departure at the same stand. Review the event and adjacent frames in the flight gallery. Repeat failures and visit neighboring gate numbers. |

Use `npm run visit:audit -- --cycle=1` to change the exploratory flight pair.
Increment the cycle on subsequent passes. Gates 2, 16 and 34 remain controls. Gate 3 is now a permanent regression
case after the first survey found an obstructed arrival.
Cycle zero starts with the first other occupied stand in numerical order.
`npm run visit:audit -- --full` includes the full occupied Explore lineup
and the default Gate 16 arrival. Browser workloads run sequentially.

## Decide what to fix

1. Check that the run completed. An unavailable browser or incomplete
   scenario is a coverage gap. Diagnose it before interpreting a clean result.
2. Group observations by cause. P1 covers blocked tasks and lost subjects.
   P2 covers repeatable visibility, navigation and timing defects. P3 records
   a timing outlier pending confirmation. Within a tier, prefer widespread
   failures on common journeys. Review screenshots to separate model defects,
   intentional occlusion and errors in the test itself.
3. Reproduce the smallest failing journey. Compare affected and unaffected
   cases and vary one factor at a time. Save the failing measurements before
   changing the shared code. Add the important cases to the permanent checks.
4. Fix the cause. Repeat the same inputs, thresholds and controls before
   expanding to a new cycle. Inspect the resulting images. Preserve the
   original scenario when a fix would otherwise hide it from the survey.
5. Stop a campaign when two successive cycles with distinct exploratory
   routes have no unresolved P1 or confirmed P2 findings, the original
   failures pass, and the unit tests pass. Record any open exceptions and
   their evidence explicitly. A single clean survey cannot certify the airport.

The command collects evidence and returns a nonzero status on P1 or P2.
Diagnosis and changes to the viewer are separate engineering steps. The
visitor does not edit or deploy the application. The opening benchmark
uses a 100 ms frame gap target. Flight sampling has separate limits, explained
in [Terminal visitor](TERMINAL-VISITOR.md). A camera test cannot establish
survey accuracy, real-world operating procedures or mobile hardware performance.
