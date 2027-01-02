# Sources

Use these references to check measurements and distinguish observed details from modeling estimates. See [flight data](FLIGHT-DATA.md) for live position sources and [movement replay](MOVEMENT-REPLAY.md) for the recorded day.
None of the photographs or imagery below is in the repository: they belong to their authors and are used only as
reference while building. Keep your own copies in `airport/ref/` or `plane/ref/`, which git ignores.

## The airport

- **Layout**: OpenStreetMap, pulled with the query in `airport/ref/q.txt` (raw result in `airport/ref/slice.json`)
  and converted to meters by `airport/bake.py` into `airport/data.js`. Open Database License.
- **Aerial photograph**: Esri World Imagery at zoom 19, stitched by `airport/tools/fetch-aerial.py` into
  `airport/ref/aerial.jpg` (not in the repository). The model's coordinates were checked by laying a straight-down
  render over it. `airport/ref/aerial.json` records its bounds.
- **South service area**. The supplied Google Maps aerial view of Emma Browning Avenue and Metal Road
  informed the layout around the former South Terminal. Buildings, work equipment, the basin and parking
  are approximate scenery. See the [AUS closure announcement](https://www.flyaustin.com/news/south-terminal-closure-marks-new-chapter-aus-expansion)
  and [general aviation facilities](https://www.flyaustin.com/general-aviation-and-fixed-base-operations-fbo-austin-bergstrom-international-airport).
- **Fleet mix and airline shares**: the airport's Aviation Activity Report for October 2026, from
  https://www.flyaustin.com/activity-reports, and its Air Service Snapshot for December 2026.
- **Fidelity reference**: Bike Around NYC, https://bikearoundnyc.com/

Each piece of the airport says in its opening comment what it measured and from what. In short:

| Piece | Positions | Heights and dimensions |
| --- | --- | --- |
| Ground | Pavement edges traced from the aerial to about a quarter meter; the tone of every slab read off the photograph, so old and new concrete sit where they really are | Slab sizes measured: 20 ft slabs on the apron, 25 ft lanes on the runway and taxiways |
| Runway 18L | Every marking measured in the runway's own frame from the aerial; the map's centerline agrees to about 0.3 m | FAA AC 150/5340-1M Change 1 (markings), 150/5340-30J (lighting), 150/5340-18H (signs). Where the photograph differs from the standard (threshold bar, stripe width, chevron width), the photograph is followed and the difference is noted in the file |
| Markings | Centerlines from OpenStreetMap, corrected on the aerial | The same three FAA advisory circulars |
| Terminal | Plan from the aerial; OpenStreetMap for the older building, the photograph for the 2019 expansion where the map is about 5 m off | Roof heights and expansion roof edges from the 2021 LiDAR check below. Facades from the architect's published photographs of the expansion and the Wikimedia Commons photograph "Austin-Bergstrom International Airport tarmac December 2024". Concourse floor 4.2 m above the apron, derived and not published |
| Jet bridges | Rotundas, walkways, parked bridges and roof widths from the aerial | Floor height from aerial shadows; tunnel, cab, canopy, stairs and tires from manufacturer and airport specification sheets; reference photographs of bridges at Austin and other US airports |
| Vehicles | Placed by rule around each parked aircraft, checked against every aircraft in a script | JBT B250 tug, TUG MA-50 tractor, Clyde 15F2800 cart, TUG 660 belt loader, Global CT16 catering truck, Garsite 5,000 gallon refueler, TLD GPU-409, IATA LD3 container. Photographs listed below |
| Surroundings | Buildings, light masts, trees and parked cars from the aerial (tree crowns and car bays found by script) | Heights from shadow lengths, with the sun 45 to 46 degrees high, worked out from a taxiing 737 in the photograph |

Ground equipment pilot references

- [Textron TUG MA](https://textrongse.txtsv.com/products/tractors/tug-ma) and [Clyde 15F3400 cart](https://www.clydemachines.com/pdf/baggage-carts/15F_3400_Baggage_Cart.pdf) for the tractor layout and fifth-wheel steering. The train keeps the existing cart bodies. Drawbar and axle locations follow the modeled geometry.
- [Accessair vacuum lavatory truck](https://accessairsystems.com/products/lavatory-service-units/vacuum-lavatory-truck/) for the tank, suction line and rear working platform. These are representative designs. The exact equipment at AUS has not been verified. The models use procedural geometry and the existing shared texture atlas.

Vehicles and ground equipment, photographs on Wikimedia Commons:
- https://commons.wikimedia.org/wiki/File:Menzies_Aviation_aircraft_tug.jpg
- https://commons.wikimedia.org/wiki/File:Pushback_tug_carrying_a_towbar.JPG
- https://commons.wikimedia.org/wiki/File:Tow_bar_of_Boeing_737.JPG
- https://commons.wikimedia.org/wiki/File:Fedex_Tug_%2853882149575%29.jpg
- https://commons.wikimedia.org/wiki/File:Baggage_tractor.jpg
- https://commons.wikimedia.org/wiki/File:DSC00628_-_The_Tugger_and_Luggage_Cart_%2842335483605%29.jpg
- https://commons.wikimedia.org/wiki/File:Flickr_-_jimf0390_-_JimF_05-22-10-0003a_baggage_handling_carts.jpg
- https://commons.wikimedia.org/wiki/File:HighLiftTruckJGS.jpg
- https://commons.wikimedia.org/wiki/File:Food_truck_at_the_Fort_Lauderdale-Hollywood_International_Airport_-_Flickr_-_Trinity.jpg
- https://commons.wikimedia.org/wiki/File:Hydrant_Cart_in_Dulles_International_Airport.jpg
- https://commons.wikimedia.org/wiki/File:Aircraft_Ground_Power_Unit_at_Wagga_Wagga_Airport_01.jpg
- https://commons.wikimedia.org/wiki/File:Boston_-_airport_vehicle_04a.JPG
- https://commons.wikimedia.org/wiki/File:Lavatory_service_vehicle_in_action_at_KBP.JPG
- https://commons.wikimedia.org/wiki/File:Aircraft_lavatory_service.jpg
- https://commons.wikimedia.org/wiki/File:United_Airlines_Boeing_757-200_N58101_at_Boston_January_2026.jpg
- https://commons.wikimedia.org/wiki/File:Unit_load_devices_of_Korean_Air_on_San_Francisco_International_Airport-0379.jpg
- https://commons.wikimedia.org/wiki/File:Charlottesville-Albemarle_Airport_Ramp_1.png
- https://commons.wikimedia.org/wiki/File:Belt_loader.jpg
- https://commons.wikimedia.org/wiki/File:Belt_Loader_at_the_N%E1%BB%99i_B%C3%A0i_International_Airport.jpg
- https://commons.wikimedia.org/wiki/File:Delta_Air_Lines_Airbus_A321neo_N531DA_parked_at_Boston_May_2026.jpg
- https://commons.wikimedia.org/wiki/File:Delta_Air_Lines_Airbus_A220-300_N337DU_at_gate_A18_at_Boston_May_2026.jpg
- https://commons.wikimedia.org/wiki/File:American_Airbus_A321_N156UW_at_Chicago_O%27Hare_with_speed_tape_June_2025.jpg
- https://commons.wikimedia.org/wiki/File:American_Eagle_Embraer_170_N855RW_pushback_at_Boston_January_2026.jpg
- https://commons.wikimedia.org/wiki/File:Delta_Air_Lines_Airbus_A321neo_N503DZ_at_San_Francisco_August_2022.jpg
- https://commons.wikimedia.org/wiki/File:Jet_air_starter.JPG
- https://commons.wikimedia.org/wiki/File:Baggage_loading_into_airplane.jpg
- https://commons.wikimedia.org/wiki/File:American_Airlines_757_%286349808298%29.jpg
- https://commons.wikimedia.org/wiki/File:Delta_N925XJ_Bombardier_CRJ900_EVV0824.jpg

The pieces were built by agents that ran out of time before writing their reports, so a few photographs they
looked at are not listed by name. If you can name a source for something here, add it.

## The whole field (phase 2)

- **Layout**: OpenStreetMap for the whole airport and its surroundings, pulled with `airport/ref/q-field.txt` and
  baked by `airport/bake-field.py` into `airport/field.js`. Open Database License.
- **Aerial photographs**: Esri World Imagery, the whole airport at zoom 17 (`python3 airport/tools/fetch-aerial.py
  field`, about 1.03 m per pixel), and closer crops at zoom 18 and 19 that each builder fetched for its own area
  with the same tool. Not in the repository.

| Piece | Measured from |
| --- | --- |
| Ground | Pavement widths found every 10 m by the brightness step at each edge, on a zoom 18 crop of the core of the airfield and the zoom 17 image beyond it; tones from a 14 m grid read off the same images. The old Air Force runway and its taxiways were placed by eye from the photograph |
| Runways | Zoom 19 crops of all four runway ends, resampled into each runway's frame. Threshold to threshold the runways measure 3,733.5 m and 2,742.7 m, which are the published 12,250 ft and 9,000 ft. FAA AC 150/5340-1M, 150/5340-30J and 150/5340-18H for anything the photograph does not settle |
| Markings | OpenStreetMap centerlines, stand lines and holds, checked against zoom 19 crops of the west and cargo aprons; FAA dimensions as in phase 1 |
| Terminal | A zoom 19 crop of the original terminal (walls from brightness profiles, primary roof heights from 2021 LiDAR) and Wikimedia Commons photographs: "AUS-Roadways.JPG", "AUSRamp-Feb2010.JPG", "Austin-Bergstrom International Airport plane at gate 01.jpg", "AUSCentralConcourse.JPG" and two aerial obliques from 2015 |
| Airside | Building outlines and the map's height tags; zoom 19 crops of the tower, cargo, private aviation and fuel areas for roof forms and door sides; heights from shadows. The control tower from the Wikimedia Commons photograph "Control tower at Austin-Bergstrom International Airport.jpg" and the map's 69.5 m |
| Landside | Building, road and lot outlines from the map, checked on the zoom 17 image; tree crowns found in it by color and size. The Hilton from the Wikimedia Commons photograph "HiltonHotelAustinAirport.jpg" |
| Horizon | The map's land use, woods, water, roads and 4,200 buildings outside the airport; ground colors sampled from the zoom 17 image on a 30 m grid; downtown Austin's towers placed at their real latitude and longitude, with approximate heights |
| Vehicles | The new types (cargo loaders, pallet dollies, airstairs, apron bus, FBO refueler, small tug, golf cart, cars, vans, box truck) use typical published sizes for their class, assumed rather than measured from photographs |

## Barbara Jordan Terminal survey

[TxGIO Bexar & Travis Counties Lidar, 2021](https://api.tnris.org/api/v1/resources/?collection_id=447db89a-58ee-4a1b-a61f-b918af2fb0bb&limit=1000),
Montopolis NE, archive ending in 3097512_lpc.zip, tile stratmap21-28cm_3097512c4.laz.
Use the tile's NAD83(2011) Texas Central projection and NAVD88 heights in US survey feet
(1200/3937 metres per foot). Map into the local frame in airport/bake.py. The site ships
only model dimensions. Keep scans outside the site.

The scene has a flat apron. Use 152.85 m NAVD88 as its common zero. Class 2 ground
medians immediately beside the west, central and east sections were about 152.85,
152.92 and 152.75 m respectively. Extending the slope of the distant south apron
under the building biases the northern roofs. Compare median elevations in clear
roof interiors after subtracting this common zero. Representative windows in model metres follow.

| Surface | x range | z range | Median above apron (m) | Model (m) |
| --- | --- | --- | ---: | ---: |
| West deck | -789 to -746 | -12 to -9 | 11.10 | 11.1 |
| West spine | -793 to -744 | -24 to -18 | 15.46 | 15.4 |
| Landside | -525 to -480 | -40 to -26 | 13.81 | 13.9 |
| Connector | -500 to -435 | -18 to -15 | 13.99 | 14.0 |
| Central crescent | -475 to -415 | -8 to 16 | 20.42 | 20.4 |
| South strip | -460 to -425 | 25 to 28 | 11.08 | 11.2 |
| Old east arm | -248 to -207 | -43 to -25 | 11.20 | 11.2 |
| Expansion | -157 to -120 | -43 to -27 | 21.36 | 21.3 |

In the original expansion frame (origin -97.2, -35.45, rotation 1.17 degrees),
the high roof drops to the louver level at u about -75.8 and +77.7 m. Check the
median surface in 0.1 m bins across the middle 20 m of the roof. For the outer
canopy, use returns above 17 m and take the median of the second outermost hit
in each 2 m strip to suppress isolated fixtures. The ends are -82.38 and +84.33 m,
and the long sides are near v = -20.85 and +20.91 m. The apparent 7.6 m east
shift in the January 2025 city aerial is inconsistent with these returns.
Only the upper roof assemblies moved. No datum correction from the aerial was
applied to the apron, bridge pivots or doors. The west extension opened after the
scan and retains the photographic estimates. Interior floor heights remain inferred.

## Retired 727 on the closed strip

[AirHistory’s record for N487FE](https://www.airhistory.net/photo/346301/N487FE)
identifies the former FedEx 727 withdrawn at Austin in 2013 for airport fire services.
The model uses the [ICAO 727-200 dimensions](https://www.icao.int/APAC/Meetings/2014%20AOPWP2/WP%2014.pdf#page=141)
for its overall length, span, height and wheelbase. The white body, faded purple tail
and remaining markings are estimates of its appearance after retirement.

The project owner’s Google Maps screenshot in `old plane.pdf` guided the placement
by the southern diagonal turnoff, the concrete pad, access road and yellow crosses.
The position and southeast heading are estimates from that oblique view.
Search for `727` or `N487FE`, or open `?view=trainer` to see the aircraft.
It is fixed scenery and takes no gate or flight slot.

## Airline paint

Traced by eye and by measurement from these photographs. The shapes are redrawn in code; no photograph is included.

| Airline | Taken from the photographs | Photographs |
| --- | --- | --- |
| Porter | E195-E2 wordmark placement, alternating diagonal tail lettering, white engines and silver belly | [C-GKQK at Tampa](https://commons.wikimedia.org/wiki/File:Porter_Airlines_C-GKQK_Embraer_E195-E2_aircraft_at_Tampa_International_Airport.jpg), [C-GKON](https://commons.wikimedia.org/wiki/File:Embraer_E195-E2_-_Porter_Airlines_-_C-GKON.jpg) |
| United | The globe, line, lettering and dorsal fin | [United Airbus A320 N484UA BWI MD1](https://commons.wikimedia.org/wiki/File:United_Airbus_A320_N484UA_BWI_MD1.jpg), [Boeing 737 MAX 9 - United Airlines - N37440](https://commons.wikimedia.org/wiki/File:Boeing_737_MAX_9_-_United_Airlines_-_N37440.jpg) |
| United Express | Two-tone titles above the windows, globe, flag and belly stripe | [Embraer E175 N84378](https://commons.wikimedia.org/wiki/File:N84378_ERJ-175,_United_Express,_SeaTac_05-12-26_(55321022515).jpg), [CRJ-550 N562GJ](https://commons.wikimedia.org/wiki/File:N562GJ_-_Bombardier_CRJ-550_-_United_Express.jpg), [United E175 in Hartford](https://commons.wikimedia.org/wiki/File:United_E175_in_Hartford.jpg) (N612UX), [Mesa United Express Embraer E175 N89304 MD1](https://commons.wikimedia.org/wiki/File:Mesa_United_Express_Embraer_E175_N89304_MD1.jpg) |
| Allegiant | The ribbon, lettering, sun and tail | [Allegiant Air Airbus A320 N295NV KDEN 27 June 2025](https://commons.wikimedia.org/wiki/File:Allegiant_Air_Airbus_A320_N295NV_KDEN_27_June_2025.jpg), [Allegiant Airbus A320 N286NV BWI MD2](https://commons.wikimedia.org/wiki/File:Allegiant_Airbus_A320_N286NV_BWI_MD2.jpg), [Allegiant Air 737 MAX 8-200 N820NV](https://commons.wikimedia.org/wiki/File:Allegiant_Air_737_MAX_8-200_N820NV.jpg) |
| Frontier | The lettering, arrow, engines, rear panel and polar bear | [Frontier Airbus A321 neo N653FR BWI MD1](https://commons.wikimedia.org/wiki/File:Frontier_Airbus_A321_neo_N653FR_BWI_MD1.jpg), [Frontier Airbus A321 neo N665FR BWI MD1](https://commons.wikimedia.org/wiki/File:Frontier_Airbus_A321_neo_N665FR_BWI_MD1.jpg), [Frontier Airbus A321 N710FR BWI MD1](https://commons.wikimedia.org/wiki/File:Frontier_Airbus_A321_N710FR_BWI_MD1.jpg) |
| Copa | The tail arcs, gold line and titles | [Copa Boeing 737-8 MAX HP-9814CMP BWI MD1](https://commons.wikimedia.org/wiki/File:Copa_Boeing_737-8_MAX_HP-9814CMP_BWI_MD1.jpg), [Copa Boeing 737-800 HP-1854CMP BWI MD1](https://commons.wikimedia.org/wiki/File:Copa_Boeing_737-800_HP-1854CMP_BWI_MD1.jpg) |
| Alaska Airlines | Script lettering, blue and green stripes and tail portrait | [737-900 N306AS](https://commons.wikimedia.org/wiki/File%3AAlaska_Airlines_-_Boeing_737-900_%28N306AS%29_-_Anchorage.jpg) |
| JetBlue | Blue fuselage, Mint tiles and A220 Hops bands | [JetBlue livery refresh](https://www.news.jetblue.com/latest-news/press-release-details/2023/JetBlue-Introduces-Its-Boldest-Bluest-Plane--Ever--With-Livery-Refresh-Reflecting-Its-Role-as-Industry-Disruptor/), [A220 Hops](https://www.airportspotting.com/taming-the-blue-jetblues-new-a220-hops-livery/) |
| WestJet | White engines, lettering and angular maple leaf | [737 MAX C-FNWD](https://commons.wikimedia.org/wiki/File%3AWestJet%27s_New_Livery_C-FNWD.jpg) |
| Cayman Airways | Sir Turtle, gold trim, stars and waves | [737 MAX VP-CIW](https://commons.wikimedia.org/wiki/File%3ACayman_Airways_737_MAX_8_VP-CIW_1st_delivery_flight.jpg) |
| Air Canada | Cockpit mask, belly and maple leaf roundels | [737 MAX C-FSDB](https://commons.wikimedia.org/wiki/File%3AC-FSDB_Boeing_737-Max_8_Air_Canada_SJU_21.1.23_%2854326437697%29.jpg) |
| Aeroméxico | Navy fin, eagle warrior, red ribbon, flag and split wingtip colors | [MAX 8 N110JS](https://commons.wikimedia.org/wiki/File:Aeromexico_Boeing_737-8_MAX_N110JS_IAD_VA3.jpg) and [MAX 9 XA-MFO](https://commons.wikimedia.org/wiki/File:Boeing_737_MAX_9_-_Aeromexico_-_XA-MFO_-_02.jpg) |

## The aircraft

Photographs are on Wikimedia Commons; search for the file name. Published dimensions are from the manufacturers
where a document could be found.

| Aircraft | Measured from | Published figures |
| --- | --- | --- |
| Boeing 737-800 | "Delta N3759 Boeing 737-800 MSP - July 2018 (46603323602).jpg" | Wheelbase 15.60 m, used for scale |
| Boeing 737 MAX 8 | "N8751R @ LAS, 2026-01-25.jpg", "N8848Q @ LAS, 2026-01-25.jpg" (livery and wingtip; engine from published figures) | |
| Airbus A320 | "N103US (33462863050).jpg", "Iberia a320-200 planform ec-hyc arp.jpg", "N151AN @ DFW, 2019-10-23.jpg" | Airbus product pages: lengths 37.57, 33.84, 44.51 m; wheelbase 12.64 m; track 7.59 m; body width 3.95 m; height 11.76 m |
| Airbus A220-300 | "N328DU @ SBA, 2024-06-08.jpg", "N316DU @ SFO, 2025-01-16.jpg" | Airbus A220 airport planning document, December 2026 |
| Embraer E175 | "N292SY (55154129663).jpg" | Embraer APM-2259 airport planning manual |
| Bombardier CRJ-700 and CRJ-900 | "N706PS CVG (48594312877).jpg", "Bombardier CRJ-700, N710PS, American Eagle (18752342421).jpg" | Bombardier CRJ900 Airport Planning Manual CSP C-020 |
| Gulfstream G550 | "N2120 Gulfstream G550, Marana Regional 03-01-26 (55159444853).jpg", "Gulfstream G550, Private JP6697734.jpg" | Gulfstream specification sheet: 29.39 m long, 28.50 m span, 7.87 m high |
| Cessna 208B | "FedEx Feeder (West Air) Cessna 208B Super Cargomaster N844FE (cn 208B0149) (42238235174).jpg", "Caravan three views.png" | Textron Grand Caravan EX figures: 12.67 m long, 15.87 m span |
| Boeing 767-300 freighter | "N643AZ B767-300F, Amazon Prime Air, SeaTac 05-12-26 (55320787938).jpg", "Amazon Prime Air N307AZ Boeing 767-300 (49054519693).jpg" | Civil Jet Aircraft Design data tables: body 53.67 m, width 5.03 m, wheelbase 22.76 m |
| Boeing 777-200ER | "PH-BQB KLM Royal Dutch Airlines Boeing 777-206(ER) taxiing 13july 2013 pic7.JPG" | Same tables: body 62.78 m, width 6.20 m, wheelbase 25.88 m |
| Boeing 787-9 | "D-ABPM.jpg", "Boeing 787-9 Dreamliner - Lufthansa D-ABPD (55109508106).jpg" | Length 62.81 m, span 60.12 m, wheelbase 25.83 m, body width 5.77 m |
| Airbus A350-1000 | "G-XWBA A350-1000 British Airways LHR 4.11.20.jpg", "British Airways G-XWBF A350-1041 HND 26-09-2024.jpg" | Airbus: length 73.79 m, span 64.75 m, wheelbase 32.48 m, body width 5.96 m |

The landing animation uses representative engine installations. Safran describes
the [A320ceo four-door system](https://www.safran-group.com/products-services/airbus-a320ceo-thrust-reversers),
the [E170/E175 cascade system](https://www.safran-group.com/products-services/embraer-e170175-nacelle-systems)
and the [G550 target doors and fixed nozzle](https://www.safran-group.com/products-services/gulfstream-g500550-thrust-reversers).
Door travel and deployment timing are visual estimates. Flight reports do not
identify the actual reverser setting or every engine option.

The 737-700, 737-900, 737 MAX 9, A319, A321 and CRJ-900 are stretches of a measured aircraft using published
plug lengths, and were not measured themselves.

Each type file in `plane/types/` says in its opening comment what was measured and what was assumed.

## Passenger cabins and landing gear

The sample seating plans are defined in [the aircraft seating model](../airport/seating.js). The layouts fit the modeled aircraft and may differ from an airline’s actual configuration.

The [Airbus A320 aircraft characteristics guide](https://aircraft.airbus.com/sites/g/files/jlcbta126/files/2024-06/AC_A320_0624.pdf#page=93) describes the forward nose-wheel fold and inboard main gear movement. The [737 operations manual](https://toulouse747.com/wp-content/uploads/2018/12/Boeing-B737-700-800-900-Operations-Manual.pdf#page=1457) describes the exposed main wheel faces. Hinge positions, door shapes, suspension and timing are visual approximations.

## Cabins and security checkpoints

The seat layouts in `airport/seating.js` are typical ones, fitted to the modeled cabins. Three were compared with
published seat counts: [Alaska's 737-900ER](https://www.alaskaair.com/content/travel-info/our-aircraft/737-900-er)
(178, matched), United's 737 MAX 9 seat maps on united.com (179, we show 176) and
[British Airways' A350-1000](https://www.headforpoints.com/2020/06/28/best-seat-british-airways-a350-seat-map)
(331, we show 337). The rest have not been checked against a source.

The checkpoints and their lanes come from
[the airport's security page](https://www.flyaustin.com/travel-security-austin-bergstrom-international-airport),
read in December 2026. Their positions on the map are approximate.

## Arrivals curb

The rectangular concrete supports and raised curb follow the
[City of Austin curbside photographs on page 10](https://airportscouncil.org/wp-content/uploads/2019/03/Ramonika-Carr.pdf#page=10).
The island width and the bends of the bypass are estimates fitted to the
model's departures deck and pickup lanes.

## Departures curb

The dark illuminated screens and short brackets under the louvered canopy follow
the [AUS curbside photos on page 11](https://airportscouncil.org/wp-content/uploads/2019/03/Ramonika-Carr.pdf#page=11).
The simulator uses two-sided screens. Dimensions, locations and airline groups are estimates.

## Inside the terminal

`airport/inside/` draws the public concourse level. `plan.js` works the walls, windows, doors and ceilings out from the outside building (`AUS.terminal.outline`), so both stay in step. `shops.js` lists the shops, restrooms and checkpoints, `model.js` furnishes the floor and `walk.js` is the view itself. It loads the first time someone presses Terminal view.

| What | Where it comes from |
| --- | --- |
| Hall, west concourse, expansion and finishes | Photographs in the [Wikimedia Commons category for the terminal](https://commons.wikimedia.org/wiki/Category:Barbara_Jordan_Terminal,_Austin-Bergstrom_International_Airport), used for reference only |
| Curved red trim, hanging fixtures and banners | [Central concourse photograph](https://commons.wikimedia.org/wiki/File:AUSCentralConcourse.JPG). The skyline graphic is original. The spacing follows the model's trusses. |
| Boarding desks | The [Gate 3 photograph](https://commons.wikimedia.org/wiki/File:DL_AUS_GATE_AREA.jpg) shows backlit numbers, a dark monitor surround, pale segmented counters, monitor stands and a separate reader podium. The model uses this arrangement across the concourse with wood fronts in the older halls. Dimensions, display graphics and scanner placement are approximate. |
| Concourse signs | [Expansion](https://commons.wikimedia.org/wiki/File:Barbara_Jordan_Terminal_Concourse_2021.jpg) and [west concourse](https://commons.wikimedia.org/wiki/File:AUS-WestConcourse-b.JPG) photos informed the contrast between the dark freestanding signs and the older projecting gate numbers. |
| Drinking fountains | [City design guide, volume 2, page 13](https://austintexas.gov/sites/default/files/images/Airport/Environmental/Design_CADD/DDG_Volume_02.pdf#page=14) documents Jill Bedgood’s cast medallions above secure-side fountains. The star is an original stand-in. Locations by the modeled restrooms and fountain heights are estimates. |
| The round two-level bar | The same photographs. The airport's [LEED profile](https://austintexas.gov/sites/default/files/images/Airport/Environmental/leed_profile.pdf) says a moonlight tower inspired it |
| Shop and restaurant names, and the gate each is near | The airport's [Shop and Dine directory](https://www.flyaustin.com/shop-and-dine-aus), read December 29, 2026 |
| Where they stand, with restrooms and checkpoints | [OpenStreetMap](https://www.openstreetmap.org/copyright), © OpenStreetMap contributors, ODbL. Its gates line up with the model's within 2 m for most and 7 m at worst |
| Corrections to those positions | Several places sit tens of meters from the gate the airport gives, among them Jo's Coffee, Starbucks, Hut's and InMotion. They were moved by eye to the gate and neighbors that Google Maps also shows |
| The main stage by Gate 19 | The airport's [live music page](https://www.flyaustin.com/live-music-air-airport) |
| Aircraft, traffic and light outside | The same scene the aerial view shows, at the same moment |
| Departures and gate screens | [AUS WebFIDS departures](http://content.abia.org:8080/webfids/webfids?action=updateDepartures) via the shared Worker cache. Live boards show current-minute and future departures in Austin time, using the estimate when available. Completed flights drop out. Through flights can have multiple destinations. Shared displays sort by destination, then departure time and flight number. Gate screens take the earliest eligible departure at that gate, regardless of the aircraft model. |
| Display layout and gate numbers | Contributor photos at Gates 20, 18 and 7. Four columns of 24 rows with flanking posters at Gate 20. Other contributor photos informed the three-column wall display (24 rows per panel, one poster) and the six-column overhead display (14 rows per panel, two posters). Each format pages independently. The 12-second rotation, text, graphics and placements are approximations. The model extends Gate 7's pedestal style to Gates 1–12 and uses projecting signs on nearby columns in the older halls, with hanging signs where no matching column exists. |

The [AUS departures map](https://airportmaps.flyaustin.com/) helped locate Kendra Scott and the vending machines flanking the [Mini Market pop-up](https://austin.widen.net/content/y7prfvqp55/web/Market-%5B512%5D-Pop-up-Shop.jpg?v=5dfab85f-4197-40e2-9d36-6917edd52ab6) beside Gate 13. The airport photo informed the L-shaped cases and souvenir rack. This kiosk is separate from Market [512] by Gate 12. The [City service areas](https://services.austintexas.gov/edims/document.cfm?id=477484#page=54) informed shop depths at Gates 14 and 15. They may include kitchens or storage. The visible depths and the split between The Beerdrop and Noble Sandwiches are estimates.

Positions are approximate, usually within a few meters. For eight places only the gate or the neighbors are known, so the exact spot is a guess: Thurman's, Earl Campbell's Taco Truck, The Saxon Pub, SkySpa, The Scoreboard, Noble Sandwiches, Market [512] and the main stage. Left out: Barton Springs Express food vending, the restrooms on the ramp side near Gate 30, and Half Moon Empanadas, which is before security. Shops change, so check the directory and update `shops.js`.

Signs use plain lettering. The [venue photo references](TERMINAL-SHOPS.md) inform the finishes, fixtures and displays in `interiors.js`. Layouts and stock are approximate. Posters and travelers are invented, and the figures do not show how busy the terminal is. The Gate 13 escalator landing and ramp-level boarding room are modeled after [AUS photographs](https://www.flyaustin.com/concourse-m). Do not use this view to find your way at the airport.

The open atrium, paired escalators, sloped infeed conveyors and silver baggage belts follow the [City of Austin airport presentation, page 13](https://services.austintexas.gov/edims/document.cfm?id=367364#page=13). The number towers and guitar displays draw on [AUS carousel art](https://www.flyaustin.com/fly-aus-blog/suitcase-serenade-spotlight-our-guitars-baggage-claim) and [the airport’s international arrivals directions](https://www.flyaustin.com/customs-international-travel). The hall dimensions, guitar designs, concealed baggage returns and bag timing are illustrative. Signs and Find bags share one arrivals list. The AUS WebFIDS arrivals XML supplies a `bags` field. The viewer accepts only a single carousel from 1 through 8 and leaves missing live assignments blank. The December 27 replay has no recorded belt assignments. Its estimates use typical airline groupings observed in one December 29 sample, additional Southwest capacity at 5, and an approximate list of international origins for 8. These estimates do not describe official fixed airline assignments or measured baggage delivery times.

The [AUS lower-level map](https://austin.widen.net/view/pdf/uisrighof8/print_baggage-claim.pdf?t.download=true) informs pickup columns A–M, two pedestrian crossings and the shuttle island. [Airport accessibility guidance](https://www.flyaustin.com/aus-all-accessibility-services) locates information desks by 3 and 5. [AUS Lost and Found](https://www.flyaustin.com/about) is behind 1. The curb, signs, traffic, door spacing, service counters and garage exterior are approximate. The walk ends at the garage frontage. The upper lobby includes illustrative check-in counters. The garage interior and security screening are outside this walkthrough’s current scope.

The upper lobby takes visual cues from the [AUS ticket lobby photograph](https://commons.wikimedia.org/wiki/File:AUSTicketLobby2.JPG). Airline placement, kiosk locations and the landscape panels are illustrative. The [airport’s 2025 international arrivals update](https://www.flyaustin.com/fly-aus-blog/international-arrivals-improvements-have-arrived-aus) documents passport processing before baggage collection, dedicated carousel 8 and the ability to switch carousels 6 and 7 between domestic and international use. The simulation keeps 6 and 7 in domestic service. [Photos of the finished hall](https://airportimprovement.com/article/austin-intl-welcomes-international-arrivals-with-open-arms-more-queuing-space-and-new-baggage-carousels/) inform the booth screens, queue rails, windows and finishes. The murals are original abstractions. The walking routes, number of desks and room dimensions are approximate.

Aircraft lights are estimates based on flight phase and runway position. ADS-B does not report the switches.
The simulator follows [FAA AIM 4-3-24](https://www.faa.gov/air_traffic/publications/aim_html/chap4_section_3.html)
for taxi, lineup, crossing and takeoff. It uses the cockpit's 542 ft field elevation for the 10,000 ft landing-light cutoff.
Wingtip colors and viewing angles follow [14 CFR 25.1385](https://www.law.cornell.edu/cfr/text/14/25.1385)
and [25.1387](https://www.law.cornell.edu/cfr/text/14/25.1387), with a small overlap straight ahead for visibility.

Weather effects use the KAUS report when available. The selectable previews in Settings affect the scenery only.

## Inside the cockpit

`airport/cockpit/` draws the flight deck of the selected aircraft. `deck.js` cuts the windows from the same body curves and flight deck glass the outside model uses (`body` and `cockpit` in `plane/types/`), then builds the panels, seats and controls. `art.js` paints the panels and draws the displays. `view.js` carries the camera with the aircraft.

- **Typical, not certified.** Each family gets its own arrangement: a yoke or a sidestick, the number and size of displays, the panel color. Switch positions, labels and spacing are illustrative.
- **What the displays read.** Ground speed, height, heading, climb, pitch and bank come from the motion on this page. The map draws the runways, taxiways and terminal in `airport/field.js` and `airport/data.js` with the moving aircraft around you. Speeds are ground speed (GS) and headings are true (TRU). Heights are feet above sea level.
- **What is estimated.** Engine, flap, brake, fuel and system values follow the phase of flight. The page has no such data for real aircraft.

## SkyWest flights at AUS

[SkyWest operates for four partners](https://www.skywest.com/skywest-media-room/affiliates).
The lookup in `plane/types/aus-airlines.js` covers the December 24, 2026 through January 3, 2027
Austin holiday schedule. These are dated estimates. A route in a saved itinerary must agree with the lookup.
Check a new timetable before extending these dates.

[SKW107K](https://map.flights/skw107k) is the Austin to Jacksonville
callsign for [Delta Connection DL3772](https://www.flight.info/DL3772).
The return leg uses SKW3772. The E175 alias covers December 21 through
January 3, including the [December 21 flight by N243SY](https://map.flights/aircraft/n243sy).
The [N243SY photograph](https://www.jetphotos.com/photo/12246393) confirms the
Delta Connection paint. Other suffixed callsigns can use verified aircraft
paint without assigning a ticket number.

- United Express — [5803, San Francisco](https://map.flights/route/KSFO-KAUS).
- Delta Connection — [3678, Palm Springs](https://www.flight.info/DL3678),
  [3731, Indianapolis](https://www.flightstats.com/v2/flight-tracker/DL/3731?date=27&flightId=1427195652&month=12&year=2026), [3831, Phoenix](https://www.flight.info/DL3831), [3876, Denver](https://www.flightstats.com/v2/flight-tracker/DL/3876?date=24&flightId=1426714773&month=12&year=2026),
  [3960, Nashville](https://map.flights/skw3960), [3915, Bozeman](https://www.airnavradar.com/data/flights/DL3915), [3770, Columbus](https://flyteam.jp/en/flightnumber/DL3770), [3814, Palm Springs](https://www.flightstats.com/v2/flight-tracker/DL/3814) and [4121, McAllen](https://uk.trip.com/flights/status-dl4121/).
- American Eagle — [6186, Los Angeles](https://www.flightradar24.com/data/flights/aa6186), [6506, Los Angeles](https://www.flight.info/AA6506) and [4985, Dallas–Fort Worth](https://planefinder.net/data/flight/AA4985/page/1).
- Alaska Airlines — [3293](https://www.airnavradar.com/data/flights/AS3293), [3464](https://www.flight.info/AS3464) and [3489](https://planefinder.net/data/flight/AS3489) for San Diego.

The [AS3301 timetable](https://www.flight.info/AS3301) and
[Austin departure history](https://www.flightradar24.com/data/flights/as3301)
identify the Austin to San Diego E175 service as Alaska Airlines, operated by
SkyWest. The SKW3301 estimate covers December 24 through February 9, 2027.
The next published route for that number is Pasco to Seattle.

The [AA6189 schedule](https://www.flightradar24.com/data/flights/aa6189)
shows the CRJ-700 using the same number in both directions between DFW and
Austin. The fallback covers only the morning turnaround on December 24–31.
The board can identify the airline even when the direction is unclear.

A separate December 27–28 list covers 17 more SkyWest services. It cross-checks
the [Austin airport board](http://content.abia.org:8080/webfids/) against operating
legs from the standing data below, including the number, airport and equipment.
Additional operating records include [Bozeman](https://www.airportia.com/flights/oo3714/bozeman/austin/),
[Aspen](https://www.flightradar24.com/data/callsigns/skw6482) and
[Dallas–Fort Worth](https://www.airnavradar.com/data/flights/AA6243).
The viewer also uses the [Mesa](https://www.mesa-air.com/partners-fleet)
and [Horizon](https://news.alaskaair.com/current-fleet/) E175 partners for paint.
These operator matches alone do not supply a ticket number or destination.

The aircraft lookup in `airport/commercial.js` uses individual public fleet records checked in December 2026.
Examples include [United Express](https://www.planespotters.net/airframe/embraer-erj-175-n85369-united-express/r1pqd2),
[Delta Connection N322SY](https://www.jetphotos.com/photo/12227714),
[Delta Connection](https://www.planespotters.net/airframe/embraer-erj-175-n326sy-delta-connection/e2kdq6),
[American Eagle](https://www.planespotters.net/airframe/embraer-erj-175-n514sy-american-eagle/e5od9g) and
[Alaska](https://www.planespotters.net/airframe/embraer-erj-175-n185sy-alaska-airlines/r1p8n6) E175s,
American Eagle CRJ700s [N708SK](https://www.planespotters.net/airframe/bombardier-crj-700-n708sk-american-eagle/edkw5q) and [N770SK](https://www.planespotters.net/airframe/bombardier-crj-700-n770sk-american-eagle/r110ng)
and a [Delta Connection CRJ900](https://www.planespotters.net/airframe/bombardier-crj-900-n831sk-delta-connection/edw4xv).
The lookup expires April 1, 2027 UTC because aircraft can be repainted or reassigned.

## Adding a source

When you measure from something new, add a line here with a link, and say in your pull request what you took from
it. Prefer sources anyone can open: Wikimedia Commons, manufacturer documents, government publications.

## Estimated flight routes

The live viewer matches operating callsigns against an offline extract of
[Virtual Radar Server standing data](https://github.com/vradarserver/standing-data) (CC0).
The extract includes the stops immediately before and after AUS. Passing flights
use a separate list of legs whose great-circle paths come within 60 nautical miles
of AUS. The viewer checks the aircraft's altitude, speed and track before showing
one of those routes. Flight numbers can be reused, so these are estimates.

The [December 27 replay](MOVEMENT-REPLAY.md) uses a separate set of estimated
endpoints in `airport/replay.js`. Match the local operating day, time, direction
and physical track, including departures delayed past midnight from December 26.
The route is the leg touching Austin. For example,
[UA2196](https://www.flightera.net/en/flight_details/United%2BAirlines-Austin-Houston/UA2196/KAUS/2026-12-27)
went to Houston Intercontinental before continuing to Raleigh and
[WN345](https://www.flightera.net/en/flight_details/Southwest%2BAirlines-Austin-Indianapolis/WN345/KAUS/2026-12-27)
went to Indianapolis. Other checks include
[WN375 to Phoenix](https://www.flightera.net/en/flight_details/Southwest%2BAirlines-Austin-Phoenix/WN375/KAUS/2026-12-26),
[WN440 through Austin](https://www.flightstats.com/v2/flight-tracker/WN/440?date=27&flightId=1427263307&month=12&year=2026),
[AA6494 to Aspen](https://www.flightera.net/en/flight_details/American%2BAirlines-Austin-Aspen/AA6494/KAUS/2026-12-27)
and [WN732 from Amarillo](https://ca.trip.com/flights/status-wn732/).
Silent gate periods and overnight aircraft can retain the last inbound number.
The replay has no matching airport XML, so these endpoints remain estimates.
Check the whole recording with `node --test worker/replay.test.mjs` after edits.

For December 28, 2026, the local board listed several cities for a single
flight. The viewer checks the adjacent leg against the listed stops, regardless
of row order. References for departures include
[WN429](https://www.flightradar24.com/data/flights/wn429/schedules/5902155612),
[WN878](https://www.flightradar24.com/data/flights/wn878/schedules/5905561843),
[WN2285](https://aviability.com/en/flight/wn2285-southwest),
[WN399](https://www.flightradar24.com/data/flights/WN399),
[WN4216](https://www.flightradar24.com/data/flights/wn4216) and
[WN2737](https://www.flightradar24.com/data/flights/wn2737).
Arrival checks include [WN3530](https://www.flight.info/WN3530),
[WN3572](https://www.flight.info/WN3572) and
[WN1232](https://www.flightradar24.com/data/flights/wn1232/schedules/5905562761).
For [WN8824 on December 28](https://www.airnavradar.com/data/registration/N8873S),
the AUS board and flight history agreed on Hartford/Bradley to Austin. The
board listed a 737-800 and the observed aircraft was a 737 MAX 8.
[AA4162](https://www.flight.info/AA4162) and [WN873](https://www.flight.info/WN873)
are passing services. WN873 also has the same scheduled leg on December 29 and 30.
When the board omits a registration, a unique number, operator, type
and time match can supply a schedule estimate only. It cannot assign a gate.

For the December 28 local observation of the Alaska 737 MAX 9, the
[AS1400 schedule](https://www.flightstats.com/v2/flight-details/AS/1400)
lists Seattle to Cancún. A ground report at Austin does not establish the
reason for the stop or confirm the next leg. The viewer labels the published
itinerary separately and gives a matched airport board leg priority.

For the December 27, 2026 observations, the [WN878 schedule](https://www.flightradar24.com/data/flights/wn878/schedules/5906551594)
and [DL2259 schedule](https://www.flightradar24.com/data/flights/dl2259/schedules/5905971321)
supply time-specific corrections. Evening observations were checked against the
[Austin airport board](http://content.abia.org:8080/webfids/) for WN285, WN459, WN1314,
DL1491 and OO9915. The viewer uses local scheduled or updated times and does
not poll the board. Additional schedule references include
[WN285 to Burbank](https://www.flight.info/WN285),
[WN459 from Nashville](https://fvmobile.flightview.com/flynashville/FidsDeparture.aspx?c=203470&fids=103212%7C2WN%3A459%3ABNA%3A20261227%3A1620%3A),
[WN1314 from Jacksonville](https://flyteam.jp/en/airline_route/jax_aus/flight_schedule),
[WN1314 onward to Las Vegas](https://www.flight.info/WN1314) and
[DL1491 to Atlanta](https://www.skyscanner.com/flight-tracker/delta/dl1491).
[WN381 to Chicago Midway](https://www.flightinformation.com/WN381-AUS-MDW)
uses the [published service dates and aircraft types](https://flyteam.jp/flightnumber/WN381).
On December 27 the Austin feed also reported a B738 still on the ground at
20:34 CT after the 19:25 scheduled departure. For that report the matching
window extends through one hour after the observation.
For [AA596](https://www.airnavradar.com/data/flights/AA596), American used the same number
in both directions. The [December 27 departure listing](https://www.aeropuertos.net/en/austin-airport-departures/)
updated the Austin to Dallas-Fort Worth leg from 17:50 to 20:36 CT.
The viewer uses that estimate for the outbound A319 seen taxiing at 20:55 CT.
The 21:09 CT observations near 36R on December 27 match the departures
[G43215 to Provo](https://www.flight.info/G43215) and
[WN2756 to San Diego](https://www.flightera.net/en/flight_details/Southwest%2BAirlines-Austin-San%2BDiego/WN2756/KAUS/2026-12-27).
WN2756 also served Washington to Austin earlier that evening.
Some dates repeat only where the same scheduled service and equipment were listed.

[UA2406](https://www.flight.info/UA2406) and
[WN4274](https://www.flightradar24.com/data/flights/wn4274) are estimated
crossings on December 27. These use approximate passage times near Austin and
the same altitude, ground speed and course checks as other crossings. All
dated matches require the operating callsign and aircraft type within an
hour of the reference time or observed interval. A through service can have two matching legs.

The December 27 evening and December 28 morning exceptions reflect the
[Austin board](http://content.abia.org:8080/webfids/) and updated times available
during the December 27 review. Only the stop adjacent to Austin belongs in
a route. Examples include [WN418](https://www.flightstats.com/v2/flight-tracker/WN/418),
[WN4741](https://www.flight.info/WN4741), [WN359](https://www.flightradar24.com/data/flights/wn359/schedules/5906546690)
and [WN447](https://www.flightradar24.com/data/flights/wn447).
The December 24 recording also uses [DL3876](https://www.flightstats.com/v2/flight-tracker/DL/3876?date=24&flightId=1426714773&month=12&year=2026),
[AA5440](https://www.flight.info/AA5440) and [WN4997](https://www.flightstats.com/v2/flight-tracker/WN/4997?date=24&flightId=1426776831&month=12&year=2026).
When ground track is absent, a crossing estimate requires a single candidate,
at least 300 knots and a heading within 20 degrees of the expected course.

To refresh the lookup, download the [SQLite archive](https://www.virtualradarserver.co.uk/Files/vrs-standing-data.zip),
extract it outside the site and run the following with Node 24. Check changed routes against
current schedules before updating any tests that refer to the previous extract.

```sh
node tools/build-routes.mjs /path/to/vrs-standing-data.sqb
npm test
npm run build
```

## Special aircraft paint

These are stylized interpretations of the December 2026 reference list. The viewer checks the airline, aircraft type and registration. Flight numbers alone do not select paint. Recheck the references after repaints or fleet transfers.

| Airline | Aircraft | Design reference |
|---|---|---|
| Southwest | N8655D | [New Mexico One](https://www.flightradar24.com/data/aircraft/n8655d) |
| Southwest | N9019R | [Florida One](https://www.planespotters.net/airframe/boeing-737-max-8-n9019r-southwest-airlines/r1d1lg) |
| Southwest | N8681M | [Triple Crown One](https://www.planespotters.net/airframe/boeing-737-800-n8681m-southwest-airlines/e22xx4) |
| Frontier | N318FR | [Flower the Hummingbird](https://www.planespotters.net/airframe/airbus-a320neo-n318fr-frontier-airlines/edw7qx) |
| Frontier | N670FR | [Kevin the Gila Monster](https://planecaptures.com/photo/20260531173946) |
| Southwest | N500WR | [Freedom One](https://www.flightradar24.com/data/aircraft/N500WR) |
| Southwest | N8710M | [Imua One](https://www.flightradar24.com/data/aircraft/N8710M) |
| Southwest | N8653A | [California One](https://www.flightradar24.com/data/aircraft/N8653A) |
| Southwest | N8660A | [Lone Star One](https://www.flightradar24.com/data/aircraft/n8660a) |
| American | N915NN | [TWA retro](https://www.flightradar24.com/data/aircraft/n915nn) |
| Southwest | N8646B | [Nevada One](https://www.flightradar24.com/data/aircraft/n8646b) |
| Southwest | N8690A | [Colorado One](https://www.planespotters.net/airframe/boeing-737-800-n8690a-southwest-airlines/r1pn5d) |
| Southwest | N8977G | [Louisiana One](https://www.flightradar24.com/data/aircraft/n8977g/) |
| Southwest | N1776R | [Independence One](https://www.flightradar24.com/data/aircraft/n1776r/) |
| Southwest | N8619F | [Illinois One](https://www.flightradar24.com/data/aircraft/n8619f) |
| American | N905NN | [AstroJet retro](https://www.flightradar24.com/data/playback/42a85cf0) |
| Southwest | N955WN | [Arizona One](https://www.flightradar24.com/data/aircraft/N955WN) |
| Southwest | N8555Z | [Tennessee One](https://www.planespotters.net/airframe/boeing-737-800-n8555z-southwest-airlines/egzmod) |
| Southwest | N280WN | [Missouri One](https://www.planespotters.net/airframe/boeing-737-700-n280wn-southwest-airlines/rox201) |
| Southwest | N214WN | [Maryland One](https://www.planespotters.net/airframe/boeing-737-700-n214wn-southwest-airlines/egx94v) |
| Southwest | N8719Q | [Liberty One](https://www.flightradar24.com/blog/flight-tracking-news/special-aircraft-tracking/airlines-celebrate-united-states-semiquincentennial-with-special-liveries/) |
| Alaska | N933AK | [Seattle Kraken](https://www.alaskaair.com/content/travel-info/our-aircraft/737-9-max-seattle-kraken) |
| JetBlue | N531JL | [Blue Finest (NYPD)](https://commons.wikimedia.org/wiki/Category:JetBlue_Blue_Finest_livery) |
| JetBlue | N615JB | [Blue Bravest (FDNY)](https://www.planespotters.net/airframe/airbus-a320-200-n615jb-jetblue/382n43) |
| JetBlue | N706JB | [Spotlight](https://www.planespotters.net/airframe/airbus-a320-200-n706jb-jetblue/rzw08l) |
| Frontier | N330FR | [Junior the Lynx](https://www.flyfrontier.com/plane-tails/land-animals/junior-the-lynx/) |
| Frontier | N680FR | [Spirit the Golden Eagle](https://www.flightradar24.com/data/aircraft/n680fr) |
| Frontier | N710FR | [Fallon the Falcon](https://www.flyfrontier.com/plane-tails/sky-animals/fallon-the-falcon/) |
| Southwest | N872CB | [Canyon Blue Retro](https://www.airhistory.net/photo/936399/N872CB) |
| United | N75435 | [Continental Retro](https://www.planespotters.net/airframe/boeing-737-900er-n75435-united-airlines/ep6mgo) |
| American | N916NN | [Reno Air Heritage](https://www.planespotters.net/airframe/boeing-737-800-n916nn-american-airlines/ey1gq2) |
| American | N580UW | [America West Heritage](https://www.planespotters.net/airframe/airbus-a321-200-n580uw-american-airlines/rqpzxd) |
| JetBlue | N746JB | [New York Jets (2025)](https://www.planespotters.net/airframe/airbus-a320-200-n746jb-jetblue/r116o1) |
| United | N78285 | [Stars and Stripes](https://www.flightradar24.com/blog/flight-tracking-news/special-aircraft-tracking/united-adds-two-stars-and-stripes-special-livery-aircraft/) |

## Southeast Austin scenery

The full viewer includes a simplified [OpenStreetMap](https://www.openstreetmap.org/copyright)
extract from December 30, 2026. Map data © OpenStreetMap contributors, [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/).
The derived data is available in `airport/pieces/region-data.js` under that license.
The supplied bird’s-eye view informed the visual comparison. The viewer uses no imagery from it.

Road and river centerlines, land use and building outlines are projected into the airport's
local meter grid. Heights, bridge profiles, lane widths, traffic, parked vehicles, trees,
roof colors and loading bays are illustrative. Small buildings use oriented rectangles.
The outer factory outline replaces its overlapping component halls.

To refresh the map, run each query separately in Overpass and save the resulting JSON outside
the public site using the filenames below. From the repository root run

```sh
node tools/bake-region.mjs ../aus-region-data.json ../aus-region-land.json ../aus-region-plant.json ../aus-region-yards.json
node --test worker/region.test.mjs
npm run build
```

`aus-region-data.json`

```
[out:json][timeout:35];
(
  way[highway~"^(motorway|trunk|primary|secondary|tertiary|residential|motorway_link|trunk_link|primary_link|secondary_link)$"](30.154,-97.755,30.247,-97.582);
  way[waterway~"^(river|stream)$"](30.154,-97.755,30.247,-97.582);
  way[building~"^(industrial|warehouse|commercial|school|apartments|retail)$"](30.16,-97.755,30.24,-97.585);
);
out geom;
```

`aus-region-land.json`

```
[out:json][timeout:35];
(
  way[building=yes](30.16,-97.755,30.241,-97.582);
  way[landuse~"^(industrial|construction|farmland|meadow|forest|grass|quarry|residential)$"](30.155,-97.758,30.248,-97.582);
  way[natural~"^(wood|water|scrub|wetland)$"](30.155,-97.758,30.248,-97.582);
  way[leisure~"^(park|golf_course|pitch)$"](30.155,-97.758,30.248,-97.582);
  way[amenity=school](30.155,-97.758,30.248,-97.582);
);
out geom;
```

`aus-region-plant.json`

```
[out:json][timeout:35];
(
  way[building](30.210,-97.633,30.231,-97.606);
  way[highway=service](30.21,-97.633,30.231,-97.606);
  way[amenity=parking](30.21,-97.633,30.231,-97.606);
  way["building:part"](30.21,-97.633,30.231,-97.606);
  relation[building](30.21,-97.633,30.231,-97.606);
);
out geom;
```

`aus-region-yards.json`

```
[out:json][timeout:35];
(
  way[highway=service][!service](30.158,-97.755,30.245,-97.6936);
  way[amenity=parking](30.158,-97.755,30.245,-97.6936);
  way[highway=unclassified](30.155,-97.755,30.246,-97.582);
  way[highway=service][!service](30.155,-97.631,30.210,-97.582);
  way[amenity=parking](30.155,-97.631,30.210,-97.582);
);
out geom;
```
