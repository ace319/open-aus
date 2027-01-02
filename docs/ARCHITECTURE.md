# How Open AUS works

The browser draws the airport from geometry and data in this repository. A Worker serves the built site and handles requests for changing information. Start with [local setup](TESTING.md).

## Trace a feature

| Feature | Start here | Further reading |
| --- | --- | --- |
| Homepage and entry points | [Homepage](../index.html) and [page generator](../worker/entry-pages.mjs) | [Search visibility](search-visibility.md) |
| Airport and terminal | [Viewer](../airport/index.html) and [pieces](../airport/pieces/) | [Airport modeling](../airport/HOWTO.md), [shops](TERMINAL-SHOPS.md), [arrival](ARRIVAL.md) |
| Aircraft and liveries | [Aircraft builder](../plane/aircraft.js) and [types](../plane/types/) | [Aircraft modeling](../plane/HOWTO.md) and [sources](SOURCES.md) |
| Aircraft movement | [Mode selection](../airport/live.js), [live client](../preview/client.mjs) and [replay](../airport/replay.js) | [Flight data](FLIGHT-DATA.md) and [recorded movement](MOVEMENT-REPLAY.md) |
| Photo submissions | [Form](../evidence/submit.js) | [Evidence and local tests](EVIDENCE.md) |

## From source to a browser

The [build script](../worker/build.mjs) assembles browser assets in `dist/`. It copies the shared client from `preview/client.mjs` to `airport/preview.mjs` in the build. Edit the source file and rebuild to see changes.

The [Worker](../worker/index.mjs) routes API calls and serves pages alongside static assets. The [observer](../monitor/) collects feed data. The public positions endpoint filters the snapshot before sending it to the viewer. The [Worker guide](CLOUDFLARE.md) describes the bindings for an independent installation.
