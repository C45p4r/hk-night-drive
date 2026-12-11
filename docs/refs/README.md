# Reference pack

## In this folder

| File | What it is |
| --- | --- |
| `mockup-driving-pov.png` | The approved 2D mockup of the driving view at 1440×900, traced from press photo T_12831. It's the layout target for golden frame 3, not the look target |
| `cockpit-2d-trace.py` | The source of that trace. Every part is drawn in the photo's own pixels (1344×896) and mapped to the screen with `X = 1.0714·x`, `Y = 26 + 1.0714·y`. Read it for exact positions of vents, buttons and trim lines |

The design canvas, which holds all mockups (driving, parked HUD, car park intro storyboard, phone, visor, cluster), is private to Caspar: https://claude.ai/artifact/KPn6WTVyPzdfCjVJ8JnfoF

## Lexus UK press photos: CT 200h interior (2018–current)

Gallery: https://media.lexus.co.uk/images/lexus-ct-200h-interior-2018-current/

These photos are for **editorial use only**. Don't commit them or ship them. For local alignment work, download them into `docs/refs/local/` and copy T_12831 to `public/_ref/T_12831.jpg` for the dev `G` overlay. Both folders are gitignored.

| Photo | Use |
| --- | --- |
| [T_12831](https://media.lexus.co.uk/wp-content/uploads/sites/3/2017/11/T_12831-scaled.jpg) | **The camera target.** Right-hand-drive driver's-seat view: dash, wheel, cluster, centre stack, console, A-pillar, door mirror, door |
| [T_12832](https://media.lexus.co.uk/wp-content/uploads/sites/3/2017/11/T_12832-scaled.jpg) | Other interior angle |
| [T_12834](https://media.lexus.co.uk/wp-content/uploads/sites/3/2017/11/T_12834-scaled.jpg) | Centre console close-up |
| [T_12835](https://media.lexus.co.uk/wp-content/uploads/sites/3/2017/11/T_12835-scaled.jpg) | Centre console close-up |
| [T_12836](https://media.lexus.co.uk/wp-content/uploads/sites/3/2017/11/T_12836-scaled.jpg) | Screen / dash detail |
| [T_12838](https://media.lexus.co.uk/wp-content/uploads/sites/3/2017/11/T_12838-scaled.jpg) | Interior detail |
| [T_12839](https://media.lexus.co.uk/wp-content/uploads/sites/3/2017/11/T_12839-scaled.jpg) | Interior detail |
| [T_12840](https://media.lexus.co.uk/wp-content/uploads/sites/3/2017/11/T_12840-1-scaled.jpg) | Interior detail |
| [T_12841](https://media.lexus.co.uk/wp-content/uploads/sites/3/2017/11/T_12841-scaled.jpg) | Interior detail |
| [T_12842](https://media.lexus.co.uk/wp-content/uploads/sites/3/2017/11/T_12842-scaled.jpg) | Interior detail |
| [T_12843](https://media.lexus.co.uk/wp-content/uploads/sites/3/2017/11/T_12843-scaled.jpg) | Interior detail |

The photographed car isn't an F Sport: it has cream trim, a different wheel badge and a light headliner. Caspar's car is the F Sport with the Black/Red interior. Keep the photo's geometry and swap in his trim.

## The Island Eastern Corridor: public photos (links only)

For the look and the road furniture. Don't download or commit them; anything used as a texture needs its own licence check and a `CREDITS.md` entry. Some show people, so never trace or use those.

| Link | What it shows |
| --- | --- |
| [Commons: Island Eastern Corridor](https://commons.wikimedia.org/wiki/Category:Island_Eastern_Corridor) | The whole category, with sub-categories by year |
| [Island Eastern Corridor at night](https://commons.wikimedia.org/wiki/File:Island_Eastern_Corridor_at_night_(revised).jpg) | Near Tai Koo Shing, February 2015: the deck, lamps and towers at night |
| [Citybus 619 views, dusk](https://commons.wikimedia.org/wiki/Category:Citybus_Route_619_-_Views_from_Island_Eastern_Corridor) | From a bus on the deck at about 6 pm, June 2020, toward Causeway Bay: gantries, parapets, lamps, markings |
| [Citybus 788 views](https://commons.wikimedia.org/wiki/Category:Citybus_Route_788_-_Views_from_Island_Eastern_Corridor) | From a bus on the deck, July 2020, by day: barrier and lamp-post spacing, signs |
| [North Point, Java Road, evening](https://commons.wikimedia.org/wiki/File:HK_North_Point_%E6%B8%A3%E8%8F%AF%E9%81%93_222_Java_Road_%E6%B5%B7%E9%97%9C%E7%B8%BD%E9%83%A8%E5%A4%A7%E6%A8%93_Customs_HQ_Building_n_Street_lamps_Road_bridge_Sept-2011_evening.jpg) | The viaduct and its street lamps from below, September 2011 |
| [Highways Department photo album](https://www.hyd.gov.hk/40A/OnlinePhotoAlbum/20/) | Highways Department archive photos of the corridor |
| [Wikipedia: Island Eastern Corridor](https://en.wikipedia.org/wiki/Island_Eastern_Corridor) | Route, history and layout; the exit table (westbound exits 5, 6, 6B and their destinations) |
| [Wikipedia: 東區走廊](https://zh.wikipedia.org/wiki/%E6%9D%B1%E5%8D%80%E8%B5%B0%E5%BB%8A) | Lane count (4 lanes each way, Causeway Bay to Taikoo Shing; 3 to Shau Kei Wan; 2 to Chai Wan), 70 km/h, and the exit table's Chinese names: 九龍（東）, 東區海底隧道, 北角, 銅鑼灣, 跑馬地, 灣仔, 九龍（中） |

### The layout the drive uses (M4)

From the two exit tables, read as raw wikitext on 2026-12-07 (`src/drive/road/exits.ts`, `layout.ts`):

- Four lanes westbound. Lane 1 (left) is the exit lane; it peels off as the slip road after the gantry and comes back as the next loop's lane 1. Lanes 2–4 are the mainline, Route 4, which carries on to Central by the Central–Wan Chai Bypass.
- One exit per loop, in turn: **5** Kowloon (East) 九龍（東） / Eastern Harbour Crossing 東區海底隧道 (Route 2); **6** North Point 北角; **6B** Causeway Bay 銅鑼灣 / Wan Chai 灣仔. The 6B row also lists Happy Valley and Kowloon (Central); a lane panel has room for two.
- Still open: the real number of lanes each exit takes (the drive uses one), which side the bypass link leaves from, and whether a real gantry at each exit signs the mainline as "Central 中環". There's no expressway lay-by drawing in Vol. 3, so the lay-by's size is a judgement.

## Transport Department: *Transport Planning & Design Manual*, Vol. 3

Signs and road markings. Current edition (August 2026): [V3_08_2026.pdf](https://www.td.gov.hk/filemanager/en/content_5055/V3_08_2026.pdf), 38.4 MB, listed on the [TPDM page](https://www.td.gov.hk/en/publications_and_press_releases/publications/tpdm/index.html). A local copy sits in `docs/refs/local/tpdm/` (gitignored); don't commit it.

What the drive uses, and where (the values are in `src/drive/road/layout.ts`, `MARKING`):

| Element | Marking | Source |
| --- | --- | --- |
| Lane lines | RM 1102: 2 m mark, 7 m gap, 100 mm (70 km/h or more) | Table 5.4.2.1 |
| Edge lines | RM 1109: continuous, 100 mm, on the marginal strip | Table 5.4.2.7, 5.4.2.30 |
| Line between the exit lane and the mainline, approaching the gantry | RM 1143: 300 mm, 1 m mark, 1 m gap | 5.4.2.23, Diagrams 5.4.2.4(A), (B) |
| The same line from the gantry to the split (no lane changes) | RM 1001 double white lines: two continuous 150 mm lines, 100 mm apart | 5.3.2.1–2, 3.4.2.26 |
| Gore at the split and the rejoin | RM 1036 / 1035 prohibitory chevrons: 90°, pointing toward oncoming traffic, 2–3 m pitch, no gap to the outline | 5.3.2.41–42, 5.5.3.10, Diagrams 5.5.3.7, 5.6.4.3 |
| After the rejoin | RM 1105 warning line: 6 m mark, 3 m gap, at least 7 marks | Table 5.4.2.3, 5.6.4.10 |
| Lay-by mouth | RM 1107: 1 m mark, 1 m gap, 100 mm (100 mm kept on expressways); green studs across it | 5.4.2.20–23, Table 5.4.2.6, 5.5.2.4 |
| Lay-by outer edge | RM 1109 edge line, continuous, 100 mm | Table 5.4.2.7 |
| Gantry headroom | At least 5.1 m for new structures, to the lowest part of the gantry | 2.3.3.34, 3.2.6.10 |

Signs added in M4 checkpoint 2 (`src/drive/road/layout.ts` `GANTRIES`, `src/drive/signs/roadside.ts`):

| Element | Rule | Source |
| --- | --- | --- |
| Lane-drop signing sequence | AIS at 1 km, ADS at 500 m, FADS 200–300 m before the DS, DS at the back of the nose. The 1.6 km loop puts them at s 170, 670, 1170 and 1420 | 3.4.2.4, Diagram 3.4.2.4(i) |
| Countdown markers | Not used for lane drops, so the drive has none | 2.3.4.9 |
| Chainage markers | Small plates every 100 m on both parapets, main km signs | 3.3.11, Diagram 3.3.11.1 |
| Speed-limit repeaters | 70 roundels, 750 mm, in pairs on both sides, 400–900 m apart | Table 2.3.2.4 |

Journey time indicators follow TD's [Journey Time Indication System page](https://www.td.gov.hk/en/transport_in_hong_kong/its/its_achievements/journey_time_indication_system_/index.html): three tunnel modules (Western, Cross-Harbour, Eastern), minutes in green, amber or red. The real westbound sets on the IEC are near Lei King Wan (before exit 5) and City Garden (before exit 6B); the drive puts one in those two loops. Its mounting height and offset are a judgement.

Still open: the IEC's real chainage at the start of the loop (`CHAINAGE_BASE_KM` = 3.6 is an estimate), and emergency telephones, which are left out because no evidence was found that the IEC has them.

Not stated in Vol. 3, so taken from its drawings or still open: the chevron stripe width (0.46 of the pitch, as drawn) and the chevron outline width (200 mm, as for expressway junction edge lines, 5.6.4.5). The exact gantry clearance and the lane and marginal-strip widths are in Vol. 2, which isn't downloaded.

## CT 200h cabin: public references (links only)

Caspar no longer has the car, so these stand in for his own photos. Don't download or commit them. Australian, UK and Japanese sources show right-hand-drive cars. Some photos show people, so never trace or use those.

| Link | What it's for |
| --- | --- |
| [CarExpert: 2018 CT 200h F Sport, interior](https://www.carexpert.com.au/lexus/ct/2018/f-sport/interior) | Australian (RHD) F Sport cabin |
| [CarAdvice: 2018 CT 200h F Sport review](https://www.caradvice.com.au/604982/2018-lexus-ct200h-f-sport-review/) | Australian (RHD) F Sport review gallery: wheel, cluster, console |
| [Auto Express: 2017 facelift review pictures](https://www.autoexpress.co.uk/101539/new-lexus-ct-200h-2017-facelift-review-pictures) | UK (RHD) facelift cabin and exterior |
| [Car Watch (Impress): CT200h gallery](https://car.watch.impress.co.jp/img/car/docs/427/656/html/31.jpg.html) | Japanese (RHD) close-ups; step through the gallery for the console and panel |
| [Lexus Enthusiast: 2018 CT 200h photo gallery](https://lexusenthusiast.com/2017/06/15/photo-gallery-the-updated-2018-lexus-ct-200h/) | Facelift press photos, interior and exterior (LHD and RHD mixed) |
| [Lexus UK: 2018 CT 200h launch release](https://media.lexus.co.uk/styling-safety-upgrades-lead-changes-2018-lexus-ct-200h-hybrid/) | Official release with high-resolution photos, editorial use only |
| [Lexus Europe newsroom: the refreshed CT 200h](https://newsroom.lexus.eu/lexus-ct-200h-evolves-with-sportier-styling-interior-updates--innovative-equipment/) | F Sport trim and interior combinations |
| [Outlines: Lexus CT200h blueprint](https://getoutlines.com/blueprints/26590/lexus-ct200h-tag-blueprints) | Dimensioned front, side, rear and top views of the facelift (4350 long, 2600 wheelbase, 940/810 overhangs, 1450 high, 1765 wide). `scripts/blender/exterior.py` takes its profiles, plan and window line from it. A local copy is kept in `docs/refs/local/ct-blueprint/` (gitignored); check the exterior with orthographic renders laid over it |
| [Toyota global newsroom: 2018 minor change](https://global.toyota/en/newsroom/lexus/34073822.html) | Facelift changes and the 10.3-inch screen |
| [Lexus pressroom: Drive Mode Select](https://pressroom.lexus.com/lexus-ct-200h-offers-standard-drive-mode-select-with-four-driving-modes-acceleration-steering-feel-illumination-and-meter-style-change-based-on-driver-selection/) | How the cluster and dial change with the mode |
| [Owner's manual: instrument cluster](https://www.manualslib.com/manual/1314933/Lexus-Ct200h.html?page=198) and [driving mode switch](https://www.manualslib.com/manual/1714670/Lexus-Ct200h.html?page=267) | Gauge layout, warning lamps, the dial's action |
| [eBay: CT200h climate control units](https://www.ebay.com/b/HVAC-Controls-Control-Units-for-Lexus-CT200h/33545/bn_21346260) | Straight-on photos of the climate panel; the 2014–2020 part is 55900-76080 |
| [wiperblades.co.uk: CT 200h blades](https://www.wiperblades.co.uk/lexus-ct-200h-windscreen-wiper-blades) | UK blade sizes |
| [Lexus Parts Now: CT200h wiper parts](https://www.lexuspartsnow.com/oem-2017-lexus-ct200h-windshield_wiper.html) | Wiper arm and blade diagram |

What they settle:

- **Drive mode:**
  - Turning the dial left gives ECO and turning it right gives SPORT; pressing it returns to NORMAL. EV has its own button.
  - In ECO, NORMAL and EV, the cluster, the dial and a spotlight in the cluster are lit hybrid blue. In SPORT they all turn red.
  - In SPORT, the left screen shows a tachometer in place of the hybrid system indicator, except while cruise control is on.
- **Wipers (UK, RHD):**
  - The driver's blade, on the right, is 26 in (660 mm) and the passenger's is 18 in (457 mm).
  - Parked, they sit low along the base of the glass, mostly hidden under the bonnet's rear edge.
- **F Sport trim:** two-tone Flare Red and Black leather is an F Sport combination, which matches Caspar's Black/Red.

## Still wanted

- Straight-on photos of the 2018 centre panel and the cluster at night in each mode, from an open source. The links above are the closest so far. Caspar no longer has the car.
- Night dashcam footage of the IEC westbound (none found under an open licence): gantries, lane splits, barriers, the skyline ahead.
- Font licences: the Transport typeface family and the Chinese face.

## M7 checkpoint 1: routes off the Corridor (2026-12-11)

Read from OpenStreetMap through the Overpass API on 2026-12-11 (© OpenStreetMap contributors, ODbL; add to `CREDITS.md` and the About dialog once any of it is built). Way ids are given so each claim can be checked; routes were traced over the one-way tags with a shortest-path search, so they are legal routes, not necessarily the ones a local would pick.

### What the map says about the westbound exits

| Exit | Where it leaves (lat, lon) | OSM way | Signed destinations in OSM | Versus `road/exits.ts` |
| --- | --- | --- | --- | --- |
| 5 | Eastern Harbour Crossing branch, ≈ 22.2900, 114.2131 | 681882496 and neighbours (Route 2) | not tagged | matches |
| 6 | North Point Interchange slip, 22.2930, 114.2082 | 26994570 (1 lane) | North Point | matches |
| 6B | The surface split before the Bypass tunnel, 22.2913, 114.1931 | 909080895 (4 lanes) | Causeway Bay 銅鑼灣; Kowloon (C) 九龍（中）; Central (via Gloucester Road) 中區（經告士打道）, cross-harbour tunnel symbol | ours signs Causeway Bay / Wan Chai: **check against a street photo before changing** |

- No other westbound off-slip exists between North Point and Causeway Bay. The Tong Shui Road slip (27030718, 288198086–87, 800116352) is an **on**-slip onto the westbound Corridor, which is what makes a clean way back.
- West of the 6B split the mainline is the Central–Wan Chai Bypass (Route 4, motorway, 3 lanes, in tunnel). Victoria Park Road's link (`Central Wan Chai Bypass`, trunk_link 271670213 …) also joins Route 4 westbound.

### Roundabouts

No roundabout sits on the Corridor or its slips. The nearest real one is **on Tai Hang Road at Lai Tak Tsuen Road and Fuk Kwan Avenue** (ways 969815760–62, 2 lanes, ≈ 22.2769, 114.1946), up the hill behind Tin Hau. Others in the area (Hong Yue Street, Hong Shing Street in Quarry Bay; Chai Wan Road) are behind the drive or far off its routes.

### Car parks near the exits

| Car park | OSM | Notes |
| --- | --- | --- |
| Tin Hau Car Park, 1 King's Road | node 1003282467, multi-storey, public | On the TD's list of government car parks (428 car spaces). Entrance road: service way 86363042 off Hing Fat Street |
| City Garden car park, North Point | relation 16133346, underground, public | Off City Garden Road |
| Lai Tak Tsuen car park, Tai Hang | node 1003282413, surface | Next to the roundabout. Public access not confirmed: check before choosing |
| Fitfort, North Point | node 1011184171, multi-storey, public | Off Tsat Tsz Mui Road |
| Wilson Parking (Viking Building), Tin Hau | node 1700635863, multi-storey, public | Off Electric Road |

### Candidate routes

**A. Tin Hau Car Park** (government car park; no roundabout)
- There, by exit 6B (1.7 km): the Corridor 575 m → slip 146 m → Hing Fat Street 149 m → Wing Hing Street 216 m → King's Road 428 m (tram tracks) → Hing Fat Street 97 m → car park road 57 m.
- Back (1.7 km): car park road → King's Road 33 m → Ngan Mok Street 126 m → Lau Li Street 61 m → Electric Road 143 m → Lau Sin Street 24 m → Hing Fat Street 120 m → Victoria Park Road 194 m → onto Route 4 westbound (the Bypass link).

**B. City Garden, North Point** (the most direct return onto the Corridor itself)
- There, by exit 6 (2.1 km): the Corridor 340 m → North Point Interchange slip 368 m → Man Hong Street 117 m → King's Road 1.06 km (tram tracks) → Fortress Hill Road 12 m → Power Street 110 m → City Garden Road 70 m.
- Back (1.3 km to the Corridor): City Garden Road 134 m → Wharf Road 149 m → North Point Road 49 m → Java Road 211 m → Tong Shui Road 151 m → on-slip 256 m → **the westbound Corridor**.

**C. Lai Tak Tsuen, Tai Hang** (the one with a real roundabout)
- There, by exit 6B (2.9 km): as A to King's Road 376 m → Tung Lo Wan Road 506 m → Tung Lo Wan Drive 100 m → Tai Hang Road Flyover 77 m → Tai Hang Road 472 m → Lai Tak Tsuen Road 218 m.
- Back (2.8 km): Lai Tak Tsuen Road 186 m → **Tai Hang Road roundabout** → Tai Hang Road 612 m (downhill) → Tung Lo Wan Road 48 m → Moreton Terrace 169 m → Causeway Road 342 m → Hing Fat Street 247 m → Victoria Park Road 194 m → onto Route 4 westbound.

### Still to check before building
- Exit 6B's sign text on a current photo (OSM's tags versus ours).
- Lai Tak Tsuen car park's public access, and every car park's real entrance (barrier side, ramp, height limit).
- Signal positions along each route (OSM tags only some), and which junctions have yellow boxes and lane arrows.
- The street-level signs on each route: TD blue (primary) and white (local) direction signs, read from photos, not made up.
- King's Road carries tram tracks: tracks are scenery, trams stay out of scope (v2 traffic).

### Decided and checked (2026-12-11)
- Caspar chose all three routes, A, B and C.
- Exit 6B's sign: OSM tags Causeway Bay; Kowloon (C); Central (via Gloucester Road), and the English Wikipedia table lists Causeway Bay, Happy Valley, Wan Chai and Kowloon (Central). Both name Causeway Bay and Kowloon (C), and the drive's Causeway Bay / Wan Chai is in only one. Still no photo of the current sign: leave `exits.ts` until one is found (Street View or a fresh photo).
- Lai Tak Tsuen car park: no source found on whether visitors can park there by the hour. It is a housing estate car park, so the drive may need its real visitor rule; ask Caspar, or check on site or in Street View, before checkpoint 4 builds it.
