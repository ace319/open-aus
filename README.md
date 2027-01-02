# Open AUS

Explore Austin-Bergstrom International Airport in 3D, from both runways to the view through the terminal windows. Watch aircraft move across the field, search the flight board and walk through the concourse to find what’s near each gate.

**[Open the airport](https://openausairport.com/airport/)** · [Take the homepage tour](https://openausairport.com/) · [Meet the project founder](https://openausairport.com/#about)

Open AUS is an independent, open-source project conceived and managed by [Ace Dowling](https://www.linkedin.com/in/ace-dowling-0866b6248/). Ace researches airport operations, sets priorities and directs development.

## Try Gate 14

1. In the airport viewer, search for **Gate 14**. Choose **Gate 14** at the top of the results to open the gate card.
2. Check **Next at this gate**. You may see departures even when the model has no aircraft matched to the gate.
3. Select **Walk to Gate 14**. The view moves inside the Barbara Jordan Terminal. Search for a shop or another gate, or open the list of nearby places.
4. Select **Airport** to return to the starting view. Choose **Runways** to see both runways from above.

You can also start with a flight number, airline or city. A flight can appear on the board even when its aircraft isn’t visible in the model.

## Flight information

Aircraft positions appear about 12 seconds behind live reports. The AUS flight board supplies departure information, and the model estimates gate occupancy. If live tracking is unavailable, a labeled replay shows movements recorded on December 27, 2026 with a simulated board and gate assignments. Confirm travel details with your airline.

[How live tracking works](docs/FLIGHT-DATA.md) · [How the replay works](docs/MOVEMENT-REPLAY.md)

## Help improve the model

[Explore the Open AUS roadmap](docs/ROADMAP.md) to see what’s available today and what we’re working on next.

See a gate sign, storefront or aircraft detail that looks wrong? [Share a photo](https://openausairport.com/evidence/) or [report a correction](https://openausairport.com/evidence/#kind=Correction). Include the location and what you expected to see. For a flight issue, add the flight number and the date and time in Austin.

Follow the project on [Instagram](https://www.instagram.com/openausairport/) and [X](https://x.com/AceDowling).

## Run Open AUS locally

To work on the code, install Git and Node.js 24, then run these commands in a terminal.

```sh
git clone https://github.com/ace319/open-aus.git
cd open-aus
npm ci
npm test
npm run dev
```

Open the local address Wrangler prints. The development server builds the site and runs the airport viewer and its supporting services. Local development starts with the recorded replay. Press Ctrl+C to stop the server. See [architecture](docs/ARCHITECTURE.md) and [testing](docs/TESTING.md) for more detail.

To propose a change, read the [contribution guide](CONTRIBUTING.md). For a visual correction, include a reference photo or published dimensions and a screenshot of the updated model.

## Data and sources

The airport layout uses data from [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). The [source notes](docs/SOURCES.md) document the photographs, measurements and references used to model the airport and aircraft.

The viewer uses [three.js](https://threejs.org) for rendering and Hanken Grotesk and Instrument Serif for typography.

## Contributors

Ace Dowling maintains Open AUS. Dean Dowling created the original AUS Live project and contributed the cabin, vehicles and visitor experience. Tim (verde88) contributed the gate prototype and flight tracking. The project also includes work by other Open AUS contributors.

## License and trademarks

The code is under the [MIT License](https://github.com/ace319/open-aus/blob/main/LICENSE). Map-derived data (`airport/data.js`, `airport/ref/slice.json`) is
under the Open Database License.

This project is not affiliated with, endorsed by or connected to Austin-Bergstrom International Airport, the City
of Austin, or any airline or aircraft manufacturer. Airline names, logos and liveries are trademarks of their
owners and appear only to identify the aircraft that fly to Austin. Aircraft type names belong to their
manufacturers. Registrations painted on the models are invented.
