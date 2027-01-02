# Open AUS photo references

[Share an observation](https://openausairport.com/evidence/) or learn how to test the submission form locally.

## Send an observation

Choose **Help build Open AUS** on the homepage or under **About**. The camera-plus button opens the same panel in the airport toolbar, aircraft cards, the terminal walkthrough and the aircraft gallery. Choose up to 15 photos, then press **Submit photos**. No typing or account is required. The permission wording next to the button is saved with each photo when you submit. We do not create a contributor profile or remember permission between submissions.

Share photographs you have the right to share. Add an optional comment about what the model should show. To report a correction without photos, use **Report a correction**. A public source link is optional.

The removable context label shows any gate, detail or 3D view passed by the model. A view contains model camera and target coordinates in meters. For JPEGs, the browser reads the original capture date when available. It does not send GPS, a device identifier or the original filename. Leave the tab open until the upload finishes. You can close the panel while sending and continue exploring in the same view. The confirmation disappears after two seconds. The standalone form resets for your next submission. The full page at `/evidence/` also offers photo requests and text corrections.

The browser resizes supported images to at most 2,200 pixels on the longest side and re-encodes them as JPEG before upload. The Worker removes JPEG application and comment segments again. Neither step obscures details visible in the picture. Reviewers must check those manually. The photo permission reads “By submitting, you confirm that you have the right to share these photographs and grant Open AUS permission to use them to develop and improve the project.” Never expose the library, contributor notes or unreviewed uploads.

## How a photo informs a change

Reviewers check the location, date, permission and visible details. A submission never updates the model automatically. If two views disagree, describe the uncertainty and seek a second reference. Keep original uploads and private notes out of public issues and pull requests.

For a visual change, compare the original and revised model from the same walking position and a second angle. Explain what a visitor can now recognize. For example, a distinctive storefront sign may help someone locate a gate. Check nearby signs and sight lines too. A photograph taken at an angle rarely establishes exact dimensions.

## Test without a Cloudflare account

Run the following from the repository root with Node 24 or newer and Chrome installed. Set `CHROME_PATH` if Chrome is outside the default Windows or macOS location.

```sh
npm ci
npm run build
npm test
node tools/check-evidence.mjs
```

The last command runs the local desk alongside a loopback-only Miniflare instance with temporary D1 and R2, applies the migration and runs Chrome. It uses the lockfile versions of Miniflare and esbuild supplied by Wrangler. A simulated Turnstile runs only in the test harness. The sample upload uses an existing repository render. No uploaded files or credentials are needed. The harness also checks the Gate 18 card, a text correction, conflicting evidence, authenticated access, review transitions, a stale edit, deletion, locking, private links and the daily cap.
