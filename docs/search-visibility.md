# Open AUS search checks

Run `npm run visit:search` for the public site. The daily GitHub Actions job
runs the same command at 14:37 UTC on main and writes findings to its run summary.
Failures appear as failed runs. This job does not file issues, request indexing,
start a container or contact flight providers.

For a local build run `npm run visit:audit`. The search check runs before the
flight and camera checks. For a focused browser check, serve dist on loopback
and run `node tools/check-search-views.mjs http://127.0.0.1:PORT`. The full
patrol includes that check with `node tools/visitor-patrol.mjs --full`.
It checks the terminal, runway overview and aircraft gallery at desktop and
phone widths using local data.

## Google reporting

The public checks cover the sitemap, robots rules, HTTP responses, noindex
directives, canonicals, metadata, headings, homepage links and site name.
Only Search Console can confirm Google's indexed version. A successful
crawl check does not establish that a page is indexed.

For optional Google reporting, enable the Search Console API in a Google
Cloud project. Use a dedicated service account with read access to the
openausairport.com domain property. Configure
[Workload Identity Federation](https://github.com/google-github-actions/auth#setup)
for that account. Restrict the provider to ace319/open-aus on refs/heads/main
and the search-visibility workflow. Grant that identity permission to
impersonate only the dedicated service account. Set these repository variables.

- `GSC_PROVIDER` holds the full workload identity provider resource name.
- `GSC_SERVICE_ACCOUNT` holds the service account email address.

Run the workflow manually on main to verify access. The job requests a
short-lived webmasters.readonly token. Never commit keys or put tokens in
repository variables. For a local check, the script accepts a short-lived
`GSC_TOKEN` environment variable.

The [inspection report](https://developers.google.com/webmaster-tools/v1/urlInspection.index/inspect)
lists Google's verdict for each canonical URL. Pending discovery is informational.
An explicit failure, blocked crawl or conflicting Google canonical needs review.
[Search Analytics](https://developers.google.com/webmaster-tools/v1/searchanalytics/query)
compares two seven-day windows, omitting the most recent days for reporting lag.
An empty response means data is unavailable. Reports contain only site totals.
