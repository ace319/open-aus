# Open AUS photo references

## Review proposed changes on GitHub

The [local photo agent](PHOTO-AGENT.md) turns supported observations into individual pull requests with matched model renders, test results, and a statement of uncertainty. Review the diff on GitHub. Merge, request a revision, close, or delegate through your usual coding assistant. The private library remains available for investigation, conflicting sources, and removal requests.

## Send an observation

Choose **Help build Open AUS** on the homepage or under **About**. The camera-plus button opens the same panel in the airport toolbar, aircraft cards, the terminal walkthrough and the aircraft gallery. Choose up to 15 photos, then press **Submit photos**. No typing or account is required. The permission wording next to the button is saved with each photo when you submit. We do not create a contributor profile or remember permission between submissions.

Share photographs you have the right to share. Add an optional comment about what the model should show. To report a correction without photos, use **Report a correction**. A public source link is optional.

The removable context label shows any gate, detail or 3D view passed by the model. A view contains model camera and target coordinates in meters. For JPEGs, the browser reads the original capture date when available. It does not send GPS, a device identifier or the original filename. Leave the tab open until the upload finishes. You can close the panel while sending and continue exploring in the same view. The confirmation disappears after two seconds. The standalone form resets for your next submission. The full page at `/evidence/` also offers photo requests and text corrections.

The browser resizes supported images to at most 2,200 pixels on the longest side and re-encodes them as JPEG before upload. The Worker removes JPEG application and comment segments again. Neither step obscures details visible in the picture. Reviewers must check those manually. The photo permission reads “By submitting, you confirm that you have the right to share these photographs and grant Open AUS permission to use them to develop and improve the project.” Never expose the library, contributor notes or unreviewed uploads.

## Follow evidence through a model change

1. In a trusted checkout of the main branch, run `npm run review`. Choose **Photos & feedback** at the printed loopback address. Enter the review key to access the production library. The browser keeps the key in tab memory. Lock the library when finished and stop the local server with Ctrl+C.
2. Start with **Submitted**. Use **View submission** to compare all photos in a batch. Assign each photo a location and detail before accepting it. The original context and subsequent decisions remain in the history. Confirm the source, permission, privacy, location and date. Check the displayed reviewer identity and mark it **Reviewed** with a finding. Reject unusable material. Rejection deletes the R2 copy and retains the written record and review history.
3. Choose **All evidence for this object** to see every stage for this location and detail. Keep conflicting accounts separate. Record reference IDs, dates, exact physical features, competing explanations and what each view cannot establish in your notes. Use **Accepted** for a usable source. More evidence can send a decision back to **Reviewed**.
4. Reference the ID in a separate modeling PR. Keep contributor names and private descriptions out of the PR. Record the PR or commit URL with **Modeled**. Compare the changed view with the original observation and record **Verified** with the final link. These links are format-checked. Reviewers confirm their contents and merge state.
5. The private record link opens the complete timeline after authentication. Search by ID, observation, locator or credit. Clear the stage filter to include earlier decisions. The site never applies submissions to geometry automatically.

An object is currently a location plus a detail category, such as Gate 18 and Jet bridge. Use reviewer notes to distinguish individual windows or vehicles. A record stores the model view separately from the contributor’s real vantage point. The starter photo requests are curated in `evidence/submit.js`. The optional gate picker uses positions from the built model.

## Test without a Cloudflare account

Run the following from the repository root with Node 24 or newer and Chrome installed. Set `CHROME_PATH` if Chrome is outside the default Windows or macOS location.

```sh
npm ci
npm run build
npm test
node tools/check-evidence.mjs
```

The last command runs the local desk alongside a loopback-only Miniflare instance with temporary D1 and R2, applies the migration and runs Chrome. It uses the lockfile versions of Miniflare and esbuild supplied by Wrangler. A simulated Turnstile runs only in the test harness. The sample upload uses an existing repository render. No uploaded files or credentials are needed. The harness also checks the Gate 18 card, a text correction, conflicting evidence, authenticated access, review transitions, a stale edit, deletion, locking, private links and the daily cap.

## Enable a separate installation

Production bindings are in `wrangler.jsonc`. Create resources and install secrets before deploying. Missing configuration pauses the form. The public forms and review tools use the production Worker. Keep production data and secrets out of preview builds.

1. Create a private R2 bucket with no public URL, an empty D1 database and a Turnstile widget for the Worker hostname. Use separate resources for staging. Add these top-level binding entries to the chosen Worker configuration, substituting the real names and database ID.

```json
{
  "d1_databases": [{
    "binding": "EVIDENCE_DB",
    "database_name": "aus-evidence",
    "database_id": "<database-id>",
    "migrations_dir": "worker/evidence-migrations"
  }],
  "r2_buckets": [{
    "binding": "EVIDENCE_PHOTOS",
    "bucket_name": "aus-evidence-private"
  }]
}
```

2. Apply the initial migration to that environment with `npx wrangler d1 migrations apply EVIDENCE_DB --remote`. For local Wrangler use `--local`. Make sure the configuration, database and target account match first.
3. Set `EVIDENCE_REVIEW_KEY` to a random secret of at least 32 characters and `EVIDENCE_TURNSTILE_SECRET` to the widget secret using Worker secrets. Set the public `EVIDENCE_SITE_KEY` under the existing `vars` when ready to open submissions. For local manual testing use ignored `.dev.vars` and a widget authorized for localhost. Keep the existing feed variables. Removing the site key pauses intake while keeping reviews available.
4. Test a real challenge and a throwaway, non-sensitive photo in staging. Verify anonymous library access returns 401, reject the record and confirm the bucket object is removed. The Worker assigns the reviewer from the authenticated key. The original Worker secret also supports automation. The second credential uses ACE_REVIEW_SHA256, the lowercase SHA-256 hex digest of a random 32-byte key encoded as unpadded base64url text. Only the digest belongs in configuration. Remove or replace that value and redeploy to revoke or rotate the second credential. Independent deployments must remove the inherited fingerprint or replace it with their own before enabling reviews.

The default limit is 100 photos or corrections per UTC day, counting every photo separately. A selection can contain up to 15 JPEG, PNG or WebP files of up to 20 MiB each. The upload is limited to 2 MiB per resized photo and 12 MiB per batch. The database enforces this during insertion. A failed insertion attempts to remove its pending object. R2 and D1 do not share a transaction. If a storage error occurs, check the database before resubmitting and reconcile orphaned objects or rejected IDs against the bucket. Written records and retained photos do not expire automatically. Set a retention and removal process before launch. Never share raw reviewer credentials, submissions or photos in operational logs.
