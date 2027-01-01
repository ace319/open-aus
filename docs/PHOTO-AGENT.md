# Photo proposals for Open AUS

See [Ace's review guide](PHOTO-APPROVAL.md) for the difference between a recognizable upgrade and a marginal refinement. Recommendations are advisory.

Ace reviews ordinary GitHub PRs. The original photograph stays out of Git, the public site and PR discussions. Each PR explains what changed, what is inferred and how to reproduce the camera. Merge it, close it, request changes or hand its branch to your usual assistant. The runner never approves or merges. For example, the Gate 16 proposal added a vertical sign for Second Bar + Kitchen along the concourse.

## One-time setup on the trusted review computer

Use one dedicated, clean clone of `ace319/open-aus` with Git, GitHub CLI, Chrome, Node 24+ and a signed-in Codex CLI supporting image input and structured output. The Git account needs branch push access and GitHub CLI needs PR creation access. Run `npm ci` after checkout. Keep the clone and local state out of shared folders.

On Windows the runner reads the current user's encrypted key from `%LOCALAPPDATA%\OpenAUS\evidence-review-key.xml`. Other environments may inject `OPEN_AUS_REVIEW_KEY` from a private secret store. This existing credential can also modify the library. Only the parent needs it. Never install it in GitHub Actions, an untrusted PR checkout, or a prompt. The runner calls only GET endpoints on the production Worker.

Codex receives the resized photo, model context and optional observation for inference. Use an account approved for private submissions. Local orchestration does not mean offline inference. Use a dedicated profile with no unnecessary plugins, connections or credentials. The CLI runs in read-only mode with ephemeral sessions. Treat proposed code and prose as untrusted, even after automated checks.

## Running the queue

After this workflow is merged, start in the dedicated clone.

```sh
node tools/photo-queue.mjs check
node tools/photo-queue.mjs run
```

`check` tests library and duplicate lookup without saving a source or invoking a model. `run` handles one candidate and stops before publication. It changes the local branch and can leave a proposed diff for inspection. See the output directory for the render pair. Publish an inspected comparison with `node tools/photo-queue.mjs publish "Short title" "Observable change" "Confidence and limits"`. A held case is recorded privately. An empty inbox costs no model calls.

For ongoing PR creation, schedule this command on the same machine under the same user, with the clone root as working directory. Enable only after validating a local run. A reasonable starting interval is hourly, with overlapping runs disabled. No schedule is installed by merging.

```sh
node tools/photo-queue.mjs run --publish
```

The runner pages through submitted photos, checks the permission snapshot and creates a private inventory of stable features. Each reading stores a feature key, finding, uncertainty, basis, confidence, approximate photo box and starting level of detail. The scan records a photo digest, baseline commit and model. Set `OPEN_AUS_MODEL` to pin the CLI model. An unspecified model is recorded as unknown. Set `OPEN_AUS_STATE_DIR` to an independent private directory outside the checkout for trials.

One run takes at most one pending feature. Generic features with strong evidence come first within a photo. Subsequent runs can propose other details from the same photo. Branches and decisions are per feature. A matching key on another photo supplies earlier findings to the reviewer. A prior proposal on another photo holds a duplicate for comparison. Key matching is exact and cannot detect every synonym. Corrections and other stages remain in the archive.

The agent proposes two walking views. It marks fixed landmarks in the photo and primary render, can correct the pose once and records the root mean square distance in normalized image coordinates. A missing or weak camera match requires human review. The inspection angles do not reconstruct lens parameters or establish physical dimensions.

The renderer blocks external requests and reuses both poses. Feature boxes are selected before editing. Each crop is sampled at 32 by 16 pixels. Distance combines mean absolute RGB differences (60%) with gradient differences (40%). Both views must improve at least 5% and two distance units, with a visible pixel change. This heuristic can be fooled by lighting, obstructions or a poor crop. A separate visual review checks both pairs for meaning and regressions. A rejected attempt is rolled back before one retry. Do not infer exact text, color or dimensions from the scores.

Before publication the runner checks the photo is still pending, the patch and four renders are unchanged, main is current, and terminal tests pass. Only generated model images are stored in `docs/reviews/`. They are excluded from the viewer. The original and private observations stay out of GitHub.

## Recovery and audit

Local state lives under `%LOCALAPPDATA%\OpenAUS\proposals` or `~/.local/state/OpenAUS/proposals`. Each case preserves separate proposals, holds and scan history. GitHub is authoritative for merge and closure. The archive's manual statuses are independent. To rescan a submitted photo, run `node tools/photo-queue.mjs revisit PRIVATE_RECORD_ID` from the updated clone with the scheduler idle. Existing proposal links survive. Previously held observations can become pending again. Old single-result records stay closed until explicitly revisited.

- A failed job stops the next run. Inspect the active branch and private files. If the process was killed, remove the `running` lock only after confirming its PID is gone.
- `node tools/photo-queue.mjs cancel` clears active private inputs and comparison images. It leaves work in Git untouched. Preserve any useful edits and restore a clean dedicated checkout before retrying. Rename a stale local proposal branch if its base changed.
- If a push succeeded but PR creation failed, inspect the branch, open its PR in GitHub, then run `node tools/photo-queue.mjs link NUMBER FULL_HEAD_SHA`. For an existing manually created PR without an active job, use `adopt PRIVATE_RECORD_ID NUMBER FULL_HEAD_SHA` on the trusted computer. Confirm the correspondence first. Neither command publishes the private record ID.
- For a manual inspection use `next`, then `before -304 -12 -304 0 2.8 -310 -6 -304 0 2.8` for two example Gate 16 poses. Each pose is eye X/Z, target X/Z and height in metres. Make the edit and run `after`. Manual inspection does not qualify for automated publication. Use normal GitHub review and `link` or use `hold "private finding"` on a clean proposal branch.

Run `node --test worker/photo-queue.test.mjs` for offline coverage. These tests substitute deterministic agent replies and never submit photos or open PRs.
