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

## What these checks establish

The public checks cover the sitemap, robots rules, HTTP responses, noindex
directives, canonicals, metadata, headings, homepage links and site name.
Only Search Console can confirm Google's indexed version. A successful
crawl check does not establish that a page is indexed.
