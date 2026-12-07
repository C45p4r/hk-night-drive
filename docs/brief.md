# HK Night Drive — design brief

> Exported from the design doc (rev 63) on 2026-12-03 for build sessions. CLAUDE.md lists corrections made since; where they differ, CLAUDE.md wins. Two diagrams in the doc are replaced here by text placeholders. On 2026-12-04 the drive became a standalone project instead of Caspar's portfolio: the portfolio parts (pages, page lanes, visor links, CV eject, the co-pilot over case studies) have been taken out of this brief, and everything else stands.

Dec 2, 2026 · @Gwai

## Concept

HK Night Drive is an endless night drive through a cyberpunk Hong Kong, seen from the driver's seat of my own Lexus CT200h. It starts in a car park, drives out onto the Island Eastern Corridor and never ends. The car drives itself; visitors can take the wheel with WASD.

**Experience goals**

- **Memorable in 5 seconds.** The first frame is unmistakably a rainy night drive in Hong Kong, before a word is read.
- **Easy in 30 seconds.** Nothing to learn: the car drives itself, and the controls and credits are one card away in the sun visor.
- **Personal.** A real car, real roads, real nostalgia.
- **Calm, not a game.** Lo-fi, rain, sodium light. No score, no crashes, no timer.

**Why build it:** it shows real-time 3D, performance engineering and product taste in one place.

## Look & feel

Neon-soaked Hong Kong just after rain: dense, vivid signage stacked up building faces, and wet asphalt that mirrors every colour. As realistic as a browser allows: physically based materials, real-scale geometry and film-like lighting, with quality scaling down per device. The mood reference is a rainy night shopping district: saturated multi-colour light boxes, a deep navy sky, glossy roads with long vertical streaks of reflected colour. We use it for mood only; the stock photo itself never goes on the site.

**Palette**

| Role | Colour | Where |
| --- | --- | --- |
| Night sky | `#070A1C` deep navy | Sky; never pure black, so neon reads against it |
| Neon red | `#FF2D3C` | Shop signs, tail lights, the dominant warm |
| Neon yellow / amber | `#FFC21A` | Light boxes, sodium lamps, road glow |
| Neon magenta | `#FF2E88` | Kowloon signs, reflections |
| Neon cyan / blue | `#22B8FF` | Signs, tunnel strips, HUD accents |
| Neon green | `#2EE07A` | Pharmacy-style signs, traffic lights |
| Expressway green | `#00703C` | Gantry signs |
| Interior | `#121212` with Flare-style red `#7A1218` | Dashboard, red leather |

**Wet streets and reflections (the signature look)**

- **Signage density:** in Kowloon, every building face carries stacked vertical and horizontal light boxes in 4–6 hues. Signs are emissive textures with a slight flicker on a few.
- **Wet road:** low roughness asphalt with a puddle mask; signs and lamps reflect as long vertical streaks (stretched reflections), sharper in puddles, blurred on damp asphalt.
- **Rain on the glass:** droplets on the windscreen refract and blur the neon into bokeh; wipers clear them on an interval.
- **Bloom and haze:** strong bloom on emissive surfaces, light fog so distant signs glow softly, a faint chromatic halo on the brightest lights.
- **Life:** traffic, flickering signs, rain, steam from a street stall vent, a ferry crossing the harbour. No people anywhere: no pedestrians, no cyclists, no driver's hands or body, no visible drivers in other cars (tinted glass).
- **Inside the car:** neon colour spills across the red leather and dash as signs pass.

**Rendering approach:** planar or screen-space reflections on the road, emissive maps + bloom (postprocessing), animated droplet normal map on the windscreen, instanced sign boards. Lite mode and phones use baked reflection textures instead of live reflections.

## Cinematic direction

The site plays like a short Hong Kong film: the driver's seat is home, and a few brief exterior shots punctuate the big moments.

**Camera shots (exterior shots 2–4 s, no people ever)**

| Moment | Shot | Then |
| --- | --- | --- |
| Leaving the car park | Low exterior tracking shot as the white CT200h noses out of the exit into the neon street | Cut back to POV |
| Joining the Corridor | Drone pull-up revealing the harbour and the Central skyline ahead | Drops back into the seat |
| Pulling over | Side tracking shot as the car eases onto a lay-by | POV as it stops |
| Back to the road | Rear chase shot as the car merges back into traffic | POV |

Rules: any key, click or tap skips a shot instantly; shots never play while the dialog is open; reduced motion and Simple view turn them off; letterbox bars appear only during shots.

**Film look: Wong Kar-wai Hong Kong**

- Grade: saturated reds and greens, warm sodium highlights, deep teal-black shadows, a slightly lifted black point.
- Step-printed motion smear (low frame-rate blur with trails) used only in transitions: lane changes, exits, shot cuts. Never while reading.
- Fine film grain, a soft halation glow around bright neon, gentle vignette.
- All in the single post-processing pass, scaled down per quality tier.

**Sound: music + ambience (opt-in)**

- Lo-fi playlist on the phone.
- Driving mix, all driven by speed and load: the hybrid's near-silent EV hum at low speed, the 1.8 L petrol engine fading in under acceleration and higher speed; wind noise rising around the A-pillars and mirrors with speed; tyre roar plus wet hiss on asphalt, with a thud at every expansion joint. On top: rain on the roof and glass, wiper thunk, indicator tick on lane changes, tunnel whoosh, exit barrier clunk, the car park's buzzing tube in the intro.
- Music ducks while the About this drive dialog is open and fades back when it closes.

**Accessibility and control (always available)**

- Experience level is chosen automatically from the device test and the OS reduced-motion setting.
- A "Skip to content" link is the first thing keyboard users reach.
- A small control strip on the passenger side of the dash is always visible: **Simple view** (the still poster with plain HTML), **Reduce motion** (no shots, smears, sway or bumps), **Sound** on/off. The same settings live on the Octopus card in the visor pouch.
- Choices are remembered for the next visit.

**Fixed moment:** always about 2 a.m., just after rain, light drizzle. One mood, tuned to perfection.

**Loading: film title card.** While the world loads, a black screen shows bilingual opening credits ("c45p4r presents" / 「c45p4r 出品」), the car park's buzzing tube fading in. If loading takes under a second, the card shows for one beat and goes.

**Details and encounters**

| Detail | How it works |
| --- | --- |
| Turn signals | Every lane change blinks the cluster arrow, the mirror repeater and the tick sound; autopilot signals too |
| Horn | H key or the wheel centre sounds the CT200h horn |
| Hazard lights | Hazard button blinks orange through the cabin and across the wet road reflections, then pulls over |
| Defog writing | Front defog clears a fogged windscreen; for a moment a hand-drawn message appears in the fog, then fades |
| Special encounters | Occasionally (every few minutes, never twice in a row): a police car (EV saloon in police livery) passes with lights on, or a double-decker bus looms past. v1 sticks to the five traffic models; ambulances, minibuses and classic cars wait for v2. No people visible in any of them |

**Typography**

- **Signs:** a Transport-style sans for English plus a bold CJK sans for Chinese, white on green, like real HK gantries, with real bilingual destinations (Central 中環, Wan Chai 灣仔).
- **Panels:** a clean grotesk (for example Inter or Geist) for reading; a mono for small HUD labels.

**Sound (all optional, muted until "start engine")**

- Lo-fi from the phone (see Phone music player)
- Soft rain, tyre hiss, the hybrid's near-silent EV hum, a tunnel whoosh
- Indicator tick when changing lanes

## The car: Lexus CT200h F Sport (late-2017 facelift)

My car: white exterior, Black/Red leather interior, right-hand drive. The whole cabin is recreated in 3D, and there is no web-style header or footer: navigation lives in the car's own accessories.

**Screen layout**

| Screen area | Car part | Job on the site |
| --- | --- | --- |
| Top | Driver's sun visor, half down, with a pouch of paper corners; rear-view mirror; Autotoll tag on the glass | Props and the About this drive card (see Navigation) |
| Middle | Windscreen, A-pillars, white bonnet edge | The drive, gantry signs, the HUD dialog |
| Bottom | Full dashboard and centre panel, F Sport wheel, phone | Live status and working controls |

**F Sport cabin details**

| Part | Real detail | Notes |
| --- | --- | --- |
| Seats and door trim | Black/Red leather ([Toyota](https://global.toyota/en/newsroom/lexus/34073822.html)) | Red bolsters catch neon light at night |
| Steering wheel | F Sport wheel with audio buttons ([Driving Electric](https://drivingelectric.com/lexus/ct/209/lexus-ct-200h-2011-2020-interior-comfort)) | Wheel buttons = music skip and volume |
| Pedals | Aluminium sports pedals ([Auto Express](https://autoexpress.co.uk/lexus/ct/105127/lexus-ct-200h-refreshed-with-revised-trim-range)) | Visible in the intro when sitting down |
| Cluster | Reconfigurable, with a 4.2-inch TFT ([Lexus UK](https://media.lexus.co.uk/wp-content/uploads/sites/3/2021/06/1612172792210129MCTFullRelease.pdf)) | Blue in Eco/Normal, red in Sport |
| Console trim | Alloy-look centre console ([CarExpert](https://www.carexpert.com.au/lexus/ct/2018/f-sport/interior)) | Naguri aluminium was optional (see Open questions) |

**Primary visual reference:** Lexus UK's official [CT 200h interior (2018–current) press photos](https://media.lexus.co.uk/images/lexus-ct-200h-interior-2018-current/), including a right-hand-drive driver's-seat view (T\_12831), the centre console close-ups (T\_12834, T\_12835) and the screen-and-vents shot (T\_12836). Layout from those photos: the widescreen stands in a shallow cradle on top of the dash, left of centre; two wide centre vents sit below it with the hazard switch between them and the analogue clock at their right end; the climate strip runs under the vents with a silver trim line across the dash; the console rises below with the audio row, a large silver drive-mode knob (ECO / PUSH NORMAL / SPORT) flanked by TRC OFF and EV MODE, seat-heater dials, the dash-mounted shift lever with its R/N/D/B gate and a separate P switch, and the Remote Touch controller with MAP / MENU keys behind; outer vents at both ends of the dash; a three-spoke wheel with switches on both spokes and a silver lower spoke; the wiper stalk on the left of the column and the indicator/lights stalk on the right (Japanese RHD convention); cruise lever at the lower right. The POWER button's exact position in an RHD car still needs confirming. All of it is modelled, every vent, stalk and physical button, in its real place.

**Instrument cluster, every gauge live** (layout from the CT200h owner's manual, [Club Lexus copy](https://www.clublexus.com/forums/attachments/ct-200h-model-2011-2017/241604d1333362895-mileage-display-sec_02-02.pdf))

| Gauge or lamp | Real behaviour | On the site |
| --- | --- | --- |
| Hybrid System Indicator (left screen) | Shows hybrid output or regeneration: CHG / ECO / PWR zones | Needle follows autopilot acceleration and braking |
| Tachometer (left screen, Sport mode) | Replaces the Hybrid System Indicator in Sport | Drive mode dial to Sport swaps the dial and turns the rings red |
| Speedometer (single central dial, screens either side) | Vehicle speed | Live speed; W/S change it |
| Shift position indicator | P R N D B | D when driving, P when parked; R flashes briefly when backing out of the car park bay |
| Fuel gauge | Fuel remaining | Fixed around 2/3 (a nod: E means it's time to contact me) |
| ECO / SPORT lamps | Change colour with drive mode | Follow the drive mode dial |
| READY / EV lamps | Hybrid ready; EV-only running | READY lights at START; EV lights in EV mode |
| Multi-information display | Trip info, hybrid status, settings | Next gantry distance, current lane, trip |
| Outside temperature | Shown in the cluster | Fixed at a humid 24°C |
| Turn signal arrows | Blink with the indicator | Blink on every lane change |

The steering wheel rim sits in front of the cluster and hides its lower edge, as from a real driver's seat.

**Centre panel, recreated control by control (every one works)**

| Control | Real CT200h detail (sources) | Job on the site |
| --- | --- | --- |
| 10.3-inch widescreen | Sits on top of the centre console ([CarsGuide](https://www.carsguide.com.au/lexus/ct200h/vs/lexus-is300h)) | Nav map following the car along the Corridor; boot animation at start-up |
| Analogue clock, emergency flasher (hazard) | On the instrument panel's centre section ([owner's manual index](https://www.notice-facile.com/en/manual/1239336/lexus+ct-200h-2011)) | Clock = visitor's local time; hazard = pull over and park |
| Climate controls | Dual-zone with digital display ([CarExpert](https://www.carexpert.com.au/lexus/ct/2018/f-sport/interior)); climate and audio controls run along the lower centre console ([CarsGuide](https://www.carsguide.com.au/lexus/ct200h/vs/lexus-is300h)) | Temp = rain intensity, fan = wiper speed, front defog clears a fogged windscreen (easter egg) |
| Audio with CD slot | An old-school CD player among those lower controls ([CarsGuide](https://www.carsguide.com.au/lexus/ct200h/vs/lexus-is300h)) | Volume knob = music volume |
| Shift lever + P switch | Short spring-loaded joystick reviewers call dash-mounted ([CarAdvice](https://www.caradvice.com.au/604982/2018-lexus-ct200h-f-sport-review/)), with a separate P position switch ([manual](https://www.notice-facile.com/en/manual/1239336/lexus+ct-200h-2011)) | D when driving; P lights when parked |
| Remote Touch controller | Joystick-style controller directly behind the shift lever ([Lexus](https://pressroom.lexus.com/lexus-ct-200h-design/)) | Moves the cursor on the nav map |
| Drive mode select dial | Rotary dial on the centre console: turn right for Sport, push for Normal, turn left for Eco ([CarAdvice](https://www.caradvice.com.au/604982/2018-lexus-ct200h-f-sport-review/)) | Drive pace and cluster colour |
| EV drive mode switch, seat heater switches | Both in the centre console group ([manual](https://www.notice-facile.com/en/manual/1239336/lexus+ct-200h-2011)); seat heaters are rotating knobs ([Goodwood](https://www.goodwood.com/grr/road/the-goodwood-test/the-goodwood-test-lexus-ct200h/)) | EV = near-silent cruise; seat heat warms the colour grade |
| Cupholders, USB / AUX, power outlet, security indicator | Centre console group ([manual](https://www.notice-facile.com/en/manual/1239336/lexus+ct-200h-2011)); two deep cupholders ([CarAdvice](https://www.caradvice.com.au/604982/2018-lexus-ct200h-f-sport-review/)) | A lemon tea carton in the cupholder; security LED blinks before START |
| POWER (ignition) switch | On the instrument panel ([manual](https://www.notice-facile.com/en/manual/1239336/lexus+ct-200h-2011)); exact spot in an RHD car to confirm from photos | START in the intro |
| Parking brake | Foot-operated pedal ([manual](https://www.notice-facile.com/en/manual/1239336/lexus+ct-200h-2011)) | A release clunk in the sound mix when pulling out of the bay |
| Overhead | Interior and personal lights by the mirror, sun visors with vanity mirrors, optional moon roof switches ([manual](https://www.notice-facile.com/en/manual/1239336/lexus+ct-200h-2011)) | Visor = props and the About this drive card; personal lights glow faintly |

**Phone:** in a vent mount to the right of the steering wheel (door side), as in my car.

**Driver's-eye camera:** the camera sits where my eyes were: behind the steering wheel on the right, seat slightly reclined, looking straight down the lane. That puts the wheel and cluster centred low in the frame, the centre stack to the left and angled toward the driver, the rear-view mirror left of centre, the near (right) A-pillar thick and close, the far one thin. The white bonnet shows over the dash and catches neon reflections, and the right side mirror is visible through the door glass. The camera rides the road (see Road feel below).

**A real 3D cabin, not flat panels.** Every surface is modelled volume at true scale: the dash curves away toward the passenger side, the centre stack has depth with buttons that stand proud, the cluster sits recessed under its hood, the wheel has thickness, the door has a pocket and armrest, the seats and the B-pillar are just out of view. Depth is sold by:

- **Parallax:** the camera moves slightly (sway and bumps), so near parts (wheel, pillar) shift more than far ones (passenger dash, mirror), and the city shifts against the cabin.
- **Light that wraps the space:** passing lamps and neon sweep across the dash, leather and headliner in order, front to back; soft shadows sit in recesses (contact shadows, baked ambient occlusion).
- **Reflections:** the windscreen faintly reflects the dash top at night; glossy trim and the screen glass catch passing lights.
- **Subtle depth of field:** the cluster and near wheel are a touch soft when the eye is on the road, and the road softens when the dialog opens on the HUD.

**Road feel (camera motion, all off with Reduce motion)**

| Motion | What it simulates | Size |
| --- | --- | --- |
| Continuous micro-vibration | Asphalt texture | Under 1 px, faster with speed |
| Expansion-joint thumps | The flyover's deck joints, every \~40 m | A quick 2–3 px dip and rebound, with a tyre thud |
| Gentle sway | Body roll and the driver's head | Slow, a few px side to side; leans into lane changes |
| Braking and pulling away | Weight transfer | Small pitch forward when slowing to park, back when accelerating |

The cabin and the world move as one rigid body with the camera (springy, not floaty); the world parallax does the rest.

**No humans, ever.** No character model is created or shown: no hands on the wheel, no arms, no reflection of a driver, no pedestrians or cyclists. The POV is a disembodied camera; the wheel turns by itself and the START button lights up when pressed. In the intro, walking is camera movement only, with no shadow or footsteps shown.

**Reference photos still help:** the centre panel straight-on, the cluster at night in each mode, and the phone mount.

## First visit: the car park intro

A 20–30 second interactive opening on the first visit only. "Skip intro" is always visible; returning visitors and reduced-motion users go straight to the drive.

1. **Walk to the car.** Walking POV in an old, dim HK car park at night: low concrete ceiling, painted pillar numbers, oil stains, and fluorescent tubes that flicker irregularly (one buzzing, one dying). The white CT200h is first seen from about 35° off its front-left corner: spindle grille, headlights and the left flank all in view. Click or tap to walk; the camera approaches along that angle, then rounds the bonnet to the driver's door on the right; it unlocks and its welcome lights come on (the real car lights up for 15 seconds on unlock, [Lexus UK](https://media.lexus.co.uk/wp-content/uploads/sites/3/2021/06/1612172792210129MCTFullRelease.pdf)).
2. **Sit in.** The door opens, the camera lowers into the red seat, the door closes with a muffled thunk, cabin lights fade up.
3. **Adjust the mirror.** The rear-view mirror is slightly off; drag it straight. This teaches dragging and shows the car park behind. The sound choice appears here (sound on / stay silent).
4. **Press START.** The engine start button glows. On press: cluster needle sweep, the 10.3-inch screen boots with a c45p4r splash, READY lamp, the phone lights up and the music fades in. This click is what unlocks audio in the browser.
5. **Drive out.** Gear to D and pull out of the bay. The light builds from dark to bright: the dim car park with its flickering tubes, the spiral ramp lit by a few sodium lamps, the exit barrier framed against a glowing opening, then out onto the wet, neon street and up onto the Island Eastern Corridor westbound. Exposure opens up as you leave, like eyes adjusting. Autopilot takes over and the card in the visor glints once to show where the controls and credits are.

The car park is a small extra scene loaded first (budget < 2 MB) while the city streams in behind it.

## The drive

**v1 is one road: the Island Eastern Corridor**, the elevated harbourfront highway on Hong Kong Island, westbound at night, driving toward the glowing Central and Wan Chai skyline. Victoria Harbour and the Kowloon shore sit on the right, the driver's side in an HK car; North Point and Quarry Bay towers crowd the left. The view improves the further you drive, which suits an endless loop. One road, done really well, beats three done thinly. Tsing Ma and the Kowloon flyovers move to v2.

**The endless-road illusion (treadmill loop)**

The car never really moves. The camera stays put while the road, barriers, lamps, gantries and city slide toward it and recycle behind it, like a treadmill.

| Piece | How it loops |
| --- | --- |
| Road | \~6 tiles of 100 m each; the tile that passes the camera jumps to the front. Lane markings and puddles scroll with the tile's texture offset. |
| Barriers, lamps, kilometre posts | Instanced; positions wrap every tile, with small random gaps so the rhythm never looks mechanical. |
| Buildings (left side) | Pool of \~40 facades from the city kit; each recycled block is re-dressed from a seed (type, height, signs, add-ons). |
| Harbour + Kowloon shore (right), Central skyline (ahead) | Very far away, so it moves slowly (parallax); a long panorama that drifts and wraps. |
| Gantries and signs | Real 3D objects placed on the road, repeating every loop (see Navigation). |
| Traffic | A few cars overtake or fall back, then wrap round out of sight. |

One loop (approach, signs, gantry, lane split, merge back) lasts about 30 seconds at autopilot speed, then repeats with a new dressing of the city.

**Road geometry: never flat, never straight for long**

- **Spline road:** each tile is a section of a smooth 3D spline, so the road gently climbs and dips (about ±3% grade, like a flyover deck over its piers) and bends left and right in long, shallow curves, with slight banking on bends.
- **Seeded variety:** curvature, grade and bank change per tile from the seed, within limits that feel like a real urban expressway; joins are always smooth.
- **The camera follows the road:** the view pitches over crests and into dips, yaws through bends, and the horizon and skyline shift accordingly. The Central skyline drifts across the windscreen as the road curves, appearing and hiding behind buildings.
- **Lane split sections** use real slip-road geometry: the exit lanes diverge on their own curve and drop slightly, with hatched gore markings.
- **Golden-frame tests** use a fixed seed so curves land in the same place every time.

**Irregular roadside (randomised per tile)**

| Object | Variation |
| --- | --- |
| Noise barriers | Mix of transparent panels, solid grey panels and cantilevered semi-enclosures; heights 3–6 m; some panels scratched, stained or missing their ribs; gaps where side roads pass |
| Parapets and crash barriers | Concrete parapet with drainage slots; steel barriers with reflectors at irregular spacing |
| Planters and greenery | Planter boxes on the parapet and median with shrubs and climbers (some lush, some sparse), occasional trees on the city side, weeds in joints |
| Lamp posts | Sodium and LED heads mixed; a few flickering or out; slight lean and spacing variation |
| Highway kit | Gantry and cantilever signs, CCTV poles, emergency telephones, kilometre/chainage markers, drainage pipes, maintenance walkways under the deck edge |
| Clutter | Cable trays, rust streaks, faded paint patches, puddles at low points of the road |

Nothing is placed at a fixed interval: each object has a base spacing plus random offset, and a small chance of being skipped.

**Driving rules**

- Traffic keeps left, as in HK. Fast lane on the right.
- The road has the real IEC mainline lane count. Exits peel off on their own slip roads as scenery; autopilot never takes them.
- Elevated flyover: concrete parapets, crash barriers, curved noise barriers on the city side, harbour visible over the right parapet.

**Traffic (v1): five models, light night traffic**

| # | Model (generic, unbadged) | Colour variants | Notes |
| --- | --- | --- | --- |
| 1 | Urban taxi (Comfort Hybrid style) | Red only, as HK urban taxis | Roof sign lit |
| 2 | Large MPV (Alphard style) | Black, pearl white, silver | Very common in HK at night |
| 3 | EV saloon | White, grey, deep blue; police livery variant | The occasional police car with lights on is this model |
| 4 | Light van (HiAce style) | White, silver | Delivery van; no logos |
| 5 | Double-decker bus | Generic night-route livery | Rare: at most one per loop |

Rules: 0–3 other vehicles in view, usually 1; long empty stretches of road; the same model never appears twice in a row, and the same model + colour not within about two minutes; the police variant at most once every few minutes. Cars overtake and fall back at believable speeds. No people visible in any vehicle (tinted glass).

**Real HK road signs and markings**

All signs and markings follow the Transport Department's standards (Transport Planning & Design Manual, Volume 3; [Road Users' Code](https://www.td.gov.hk/en/road_safety/road_users_code/index/chapter_8_the_language_of_the_road/direction_signs_/index.html)). Key rules for the build:

- **Colour:** direction signs on expressways are green; on major trunk roads they are blue; local destinations are white. The Corridor is an expressway, so its gantries and advance signs are green.
- **Route and exit numbers:** the route number is black on a yellow shield (the Corridor is Route 4), and exit numbers are white on black, as on real signs.
- **Text:** English above Traditional Chinese, in the Transport typeface family (Transport Heavy on dark backgrounds) with a matching Chinese face.
- **Other signs:** chainage markers at regular intervals, countdown markers before exits, the expressway symbol, speed limit roundels, and a journey time indicator gantry (red / amber / green digits).
- **Markings:** broken white lane lines, continuous edge lines, hatched warning areas at the slip road splits, chevrons and rumble areas at the gore, and lane words in the standard HK letter and character road-marking style.
- **Source of truth:** match the manual's drawings and real IEC photos for sizes, spacing and colours; nothing invented.

**Controls**

| Input | Action |
| --- | --- |
| None (default) | Autopilot cruises at a calm speed and takes no exits |
| W / ↑ | Accelerate |
| S / ↓ | Brake |
| A D / ← → | Change lane left / right (lane-based steering, smooth and impossible to crash) |
| P or Space | Pull over and park at the next lay-by |
| Esc | Back to autopilot / close a panel |

Any key takes over from autopilot; after 15 s with no input, autopilot quietly resumes. Free steering was rejected: it makes signs easy to miss and turns the site into a game.

## City kit: buildings and street props

The city is built from at least 16 HK building types and 30+ street props, mixed per section, so no two blocks look alike. Every type is a modular kit (base, mid floors, roof) with swappable signs, colours and add-ons.

**Building types**

| # | Type | Signature details | Sections |
| --- | --- | --- | --- |
| 1 | Tong lau (pre-war shophouse) | Arcaded ground-floor shop, deep balconies, 3–5 storeys | Kowloon |
| 2 | Post-war tenement (1950s–60s) | Iron window grilles, rooftop huts, AC units, laundry poles | Kowloon |
| 3 | Composite building on a main road | Stacked shop signs, projecting neon frames, LED boards | Kowloon |
| 4 | Public housing slab block | Long corridors, repeating windows, estate name in big characters | Kowloon, Island |
| 5 | Cross-shaped housing tower | 30–40 storeys, four wings, rooftop water tanks | Lantau approach, Island |
| 6 | Private residential tower on a podium | 40–60 storeys, clubhouse podium, red aircraft lights on top | All |
| 7 | Glass office tower | Curtain wall, lit logo crown, lift-lobby glow | Island skyline |
| 8 | Mall podium with giant screen | Full-facade LED screen, glowing entrances | Kowloon, Island |
| 9 | Industrial building | Loading bays, big strip windows, goods lifts, tenant signs | Kowloon East |
| 10 | Hotel tower | Vertical neon name down one edge | Kowloon, Island |
| 11 | Municipal market / services building | Concrete fins, cooked-food centre sign | Kowloon |
| 12 | Small temple or roadside shrine | Red and gold, incense coils, lanterns | Kowloon |
| 13 | Construction site | Bamboo or metal scaffolding, green safety net, hoarding | All |
| 14 | Petrol station | Bright canopy, price board | Highway edges |
| 15 | Multi-storey car park | Ramps, open floors, fluorescent tubes (also the intro scene) | Kowloon |
| 16 | Footbridge and covered walkway | Links buildings over the road, lit roof | Kowloon, Island |

**Facade add-ons (randomised per building):** window AC units with drip stains, iron grilles, bamboo laundry poles, rooftop huts and water tanks, roller shutters, light boxes, vertical signs, LED tickers, scaffold patches.

**Street props**

| Group | Props |
| --- | --- |
| Kerbside | Green-grey pedestrian guard rails, bollards, green post boxes, litter bins, three-colour recycling bins, fire hydrants, planters with trees |
| Lighting and signals | Tall grey street lamps, traffic lights with audible crossing signals, Belisha beacons at zebra crossings |
| Road markings | 望右 LOOK RIGHT / 望左 LOOK LEFT at crossings, double yellow lines, yellow box junctions, zebra stripes |
| Transport | Bus stops with route boards, double-decker buses, red and green minibuses, red / green / blue taxis, delivery vans, trams in the Island section (v2; v1 traffic is limited to the five models under The drive) |
| Street life | Newspaper kiosk, dai pai dong stall, plastic stools, cardboard collector's trolley, parked scooters |
| Highway | Crash barriers, curved noise barriers, overhead gantries, toll-tag lanes, emergency phones, kilometre posts |

**Mix by section**

- **v1, Island Eastern Corridor:** city side packs housing slabs, cross-shaped towers, podium towers, composite buildings with signs, a hotel, a construction site, petrol station, footbridges; harbour side is water, ferries, and the Kowloon skyline with LED crowns. Highway props dominate: barriers, noise barriers, gantries, lamps, kilometre posts.
- **v2:** Kowloon flyovers / Mong Kok (densest street-level kit) and Tsing Ma / Lantau Link.

**Variation rules:** each block draws a random set of building types, heights, sign colours and add-ons from a seed, so the endless road keeps changing but stays believable. Props are instanced for performance.

## Navigation

There is nowhere to navigate to: the drive is the whole experience. Lane changes, the gantries and the visor are part of the drive, not a menu.

**Gantry signs**

- **All signs are real 3D objects in the world**, lit and reflected on the wet road, approaching and passing overhead. Nothing sign-like is a flat overlay on the screen.
- **Every loop repeats the same sequence**, with real IEC westbound destinations:
  1. Roadside advance sign, 1 km, with lane arrows.
  2. Roadside advance sign, 500 m.
  3. Lane destination words painted on the asphalt where the real road has them, HK style.
  4. Overhead gantry: one green panel per lane, English over Chinese, a down arrow over each lane, the route shield on the mainline panel.
  5. Exit split: the exit lanes peel off one after another as slip roads; the mainline carries on, and the road narrows back for the next loop.
- **Controls:** A / D (or ← →) change lane within the mainline.
- The cluster TFT shows "Gantry in 300 m" and the lane you're in.

**Pulled over: the HUD**

- P or Space pulls over at the next lay-by: the car stops, the gear goes to P, wipers pause, rain and neon keep moving outside.
- The HUD is a head-up display projected on the windscreen: a Lexus-style HUD (as on the 2018 NX, RC and LS) added to my CT200h as the one custom feature; the real car never had one. It shows the About this drive dialog as real HTML (crisp, selectable, searchable) with a soft luminous look and a dark tint behind the text so it meets contrast standards. The CT200h's physical buttons and big centre panel stay exactly as they are.

**Sun visor pouch (always available):** no web header. The driver's sun visor is half down, with three things in its pouch:

| In the visor | What it does |
| --- | --- |
| Octopus card | Decoration |
| Car park ticket | Decoration |
| A small card | Opens About this drive |

Hover slides the card out a little and shows its label; click opens the dialog. The card is a real button, so keyboard and screen readers work.

## Phone music player

A phone in a vent mount plays a lo-fi playlist. Its screen is a now-playing view in the spirit of Apple Music, but an original design: no Apple logos, fonts or icons.

**Start engine**

- Browsers block sound until the visitor interacts; pressing START in the car park intro is that interaction.
- The intro offers "sound on" or "stay silent" at the mirror step; the volume knob and a mute control on the phone change it later.
- Visitors who skip the intro land in the drive with sound off and a small "tap for music" hint on the phone.

**Player**

| Element | Behaviour |
| --- | --- |
| Artwork + title + artist | Per track, from the playlist file |
| ⏮ ⏯ ⏭ | Previous / play-pause / next; steering wheel buttons do the same |
| Progress bar | Live, seekable |
| Volume | Mute toggle in the header too |
| Media keys | Media Session API, so keyboard and OS media keys work |

**Music**

- 8–12 royalty-free lo-fi tracks, about 30–40 minutes in total, streamed (not preloaded) as 128 kbps AAC/Opus.
- Every track's licence and credit is stored with the track and listed in the About this drive dialog. Check each licence allows use on this site before adding it.
- Playlist order persists between visits; position resets.

## About this drive

The one piece of HTML content, opened from the visor card as a dialog on the HUD (and as plain HTML in Simple view and without JavaScript):

- What it is, in a line or two, and that it's made by c45p4r.
- The controls (keyboard, pointer and touch).
- Credits: music, fonts and every asset in `CREDITS.md`, with licences (CC BY needs visible credit).

## Responsive, performance & accessibility

The first frame (the poster) must show within 2 seconds on any device; the 3D drive is a layer that loads after it.

**Devices**

| Device | What changes |
| --- | --- |
| Desktop (≥ 1024 px) | Full experience, WASD, wide windscreen |
| Tablet / small laptop | Same, lower render resolution |
| Phone (portrait) | Wider field of view so the gantry fits on screen; footer shows only cluster + phone; tap the visor for the About card; autopilot only; the dialog goes full-screen |
| No WebGL, slow device, or reduced motion | Lite mode: a still night frame of the cabin with the About this drive card |

**Performance budgets**

| Item | Budget |
| --- | --- |
| First paint (HTML + CSS + poster image) | < 150 KB, under 1.5 s on 4G |
| 3D code (Three.js + scene) | < 400 KB gzip, loaded after first paint |
| Car interior model | < 6 MB on Ultra/High, < 3 MB on Medium (Draco/meshopt geometry, KTX2 textures) |
| Each road section | < 2 MB, streamed while inside the tunnel before it |
| Frame rate | 60 fps desktop, 30+ fps phone; render resolution drops automatically if frames slow |

**Accessibility**

- Every control works by keyboard and screen reader: Skip intro, Simple view, Sound and the About this drive card. The 3D canvas is decorative (`aria-hidden`).
- `prefers-reduced-motion` starts in lite mode; the Simple view toggle switches modes any time.
- The dialog is a real dialog with focus management; Esc closes it.
- Text contrast meets WCAG AA on the glass panels (dark tint behind text).
- Sound is opt-in and always mutable.

## Realism and performance

The goal is near-photoreal at 60 fps on a good laptop, and still convincing at 30 fps on a mid-range phone. Realism comes mostly from lighting, materials and detail where the eye looks; performance comes from spending nothing where it doesn't.

**Renderer:** Three.js `WebGPURenderer` with TSL node materials. WebGPU now ships in Chrome, Edge, Firefox and Safari ([web.dev](https://web.dev/blog/webgpu-supported-major-browsers)), and the renderer falls back to WebGL 2 automatically where it isn't available ([three.js forum](https://discourse.threejs.org/t/some-threejs-webgpu-examples-run-fine-on-firefox-but-others-dont/77110/2)). Avoid compute-only features so the fallback keeps working.

**Where the realism comes from, and how each stays cheap**

| Technique | Realism it adds | How the cost is controlled |
| --- | --- | --- |
| PBR materials (wet asphalt, painted metal, leather, glass) | Believable surfaces under neon | Shared texture atlases, KTX2 compression, 1–2K max per material |
| Baked lighting + light probes for the cabin | Soft, accurate interior light | Baked once in Blender; only neon colour spill is live |
| Emissive signs + bloom | Neon glow | Signs are emissive textures, not real lights; a few dozen real lights at most, nearest first |
| Wet road reflections | The signature look | Screen-space reflections on high tier; reflection probes + stretched streak texture on medium/phone |
| Windscreen rain | Bokeh and refraction | One animated normal map on a single plane |
| Photo-based facades | Real HK texture: stains, grilles, AC units | Facade decals and parallax windows instead of modelled interiors |
| Dense city | Scale and variety | Instancing for repeats, 3 LOD levels per building, distant blocks as impostor cards, chunks streamed in tunnels |
| Traffic | Life | GPU-instanced, animated by simple paths; distant ones are sprites |
| Film look | Cinematic feel | Tone mapping, slight grain, vignette, chromatic halo; all one post-processing pass |

**Quality tiers (picked automatically from a 2-second GPU test, changeable by the visitor)**

| Tier | Typical device | What changes | Target |
| --- | --- | --- | --- |
| Ultra | Desktop GPU | Full resolution, SSR reflections, more lights, denser traffic | 60 fps |
| High | Recent laptop, Apple silicon | 0.85× resolution, SSR at half resolution | 60 fps |
| Medium | Mid-range phone, older laptop | Probe reflections, fewer neon lights, sparser props, 0.7× resolution | 30–60 fps |
| Lite | Weak device, no WebGL, reduced motion | Still image of the cabin + the About card | Instant |

If frame time stays over budget for 3 seconds, the scene drops one tier quietly; it never drops below Medium without asking.

**Natural randomness (nothing loops visibly)**

Everything that repeats gets controlled randomness from a seeded generator plus smooth noise (simplex), so it feels organic but stays reproducible: a fixed seed for the golden-frame tests, a new seed per visit and per loop in production.

| System | What varies | How |
| --- | --- | --- |
| Road feel | Joint spacing 32–48 m, thump strength, micro-vibration | Noise-driven, never periodic |
| Sound | Engine, wind and tyre layers; rain intensity; joint thuds | 3–5 recorded variations per sound, ±3% pitch and ±2 dB jitter, random gaps |
| Lights | Sign flicker, a few dying tubes, windows switching on and off, sodium lamp hum | Per-light random phase and failure rate |
| Reflections | Puddle shapes and wetness per road tile, droplets on glass | Random puddle masks; droplet spawning by noise |
| Buildings | Type, height, signs, colours, add-ons, lit windows | Seeded per recycled block (city kit) |
| Traffic | Model, colour, speed, lane, gaps | Rules under The drive, with random timing |
| Weather detail | Drizzle strength, wiper interval, mist density | Slow noise over minutes, within the fixed "just after rain" mood |

**Light physics: ray tracing where it pays**

Full real-time path tracing of a moving city isn't practical in a browser yet, so v1 uses a hybrid that gets most of the look:

| Layer | Technique | Tier |
| --- | --- | --- |
| Offline path tracing | Blender Cycles bakes physically accurate lighting and ambient occlusion into the cabin and static buildings (lightmaps) | All |
| Screen-space reflections | Wet road, bonnet, glass and trim reflect what's on screen (three.js SSR node) | Ultra / High |
| Screen-space global illumination | Neon and lamp light bouncing onto nearby surfaces ([three.js SSGINode](https://threejs.org/docs/pages/SSGINode.html)); expensive, so used sparingly | Ultra |
| Ambient occlusion | GTAO for contact shadows in the cabin and under cars | Ultra / High |
| Diffuse GI for moving things | Three.js light probe volume (spherical-harmonics grid) so traffic and the cabin pick up neon colour | All except Lite |
| Anti-aliasing | Temporal (TRAA) to keep thin wires, railings and sign text clean in motion | Ultra / High |
| Photo mode (easter egg) | When parked, press F: the scene freezes and progressively path-traces a still with [three-gpu-pathtracer](https://github.com/gkjohnson/three-gpu-pathtracer), downloadable as an image | Desktop only |

Voxel-based GI (VXGI) exists in three.js too; test it in phase 1.5, adopt only if it holds frame rate.

## Tech architecture

Astro on Cloudflare Workers. The drive is one React Three Fiber island that persists, so nothing ever reloads the 3D scene.

&#91;embedded content: architecture · HTML over one persistent 3D canvas\]

**Key decisions**

| Decision | Choice | Why |
| --- | --- | --- |
| 3D library | Three.js WebGPURenderer (automatic WebGL 2 fallback) via React Three Fiber + drei; TSL node materials and post-processing | Familiar React model; mature helpers for glTF, KTX2, bloom |
| Keeping the scene alive | One page: the canvas island never unmounts (M4 dropped the view transitions with the portfolio pages) | About this drive opens over the drive as a dialog, without reloading it |
| HTML ↔ scene link | A tiny shared store (nanostores) | The visor card, Sound and Simple view share state with the scene |
| Car model | Modelled in Blender from reference photos, exported to glTF with Draco/meshopt + KTX2 | Small files, fast load |
| Gauges and screens | Canvas textures drawn live (speed, TFT, nav map, clock) | Real data, crisp text |
| Road | Spline-based chunks per section, instanced buildings and lamps | Infinite and cheap to render |
| Assets hosting | Worker static assets; move large files to R2 if they outgrow limits | Same deploy pipeline |

**Sourcing 3D assets:** the CT200h interior must be custom-modelled (or commissioned) for accuracy; HK buildings, props and vehicles use realistic PBR kits and photo-based facade textures, adapted to HK details and optimised to the budgets above. Check every asset's licence.

## Tooling and workflow (set up before the first build session)

Goal: the best result in the fewest rounds. Claude gets the right tools, can see its own output, and checks it against fixed targets before asking you; you fine-tune with sliders instead of new prompts.

**Where to build:** Claude Code on your own computer (a real GPU for WebGL screenshots), using Opus 5.5 at high effort or Fable 5.2 for the heavy 3D phases. Work phase by phase from this brief; each phase ships to a preview URL first (Workers Builds preview builds are already on).

**MCP connectors**

| Tool | Why | Setup |
| --- | --- | --- |
| Blender ([MCP for Blender](https://github.com/ahujasid/blender-mcp)) | Claude models the CT200h cabin, the city kit and the gantries in a live Blender session, takes viewport screenshots, and pulls CC0 materials and HDRIs from Poly Haven | `claude mcp add blender uvx mcp-for-blender` + the Blender add-on. It runs Python inside Blender, so keep it to this project |
| Playwright ([Microsoft](https://playwright.dev/mcp/introduction)) | A real browser: Claude opens the preview, captures fixed camera frames, reads the console and checks frame rate before handing over | `claude mcp add playwright -- npx @playwright/mcp@latest` |
| GitHub + Cloudflare | Already connected: pushes to `main` deploy to production (c45p4r.dev today, c45p4r.dev/hk-night-drive later); branches give preview URLs | Done |

**Skills**

- **frontend-design** (built in): visual direction and typography for the HUD dialog, visor card and Simple view.
- **A project skill + CLAUDE.md written from this brief** (most important for fewer rounds): the non-negotiables in one place: no humans ever, RHD driver's-eye camera spec, HK sign and marking rules, five traffic models, quality tiers and budgets, accessibility controls, file and folder conventions. Every session reads it first.
- **A Three.js / R3F skill** only after reading it: community skills run with your permissions.

**Libraries**

| Purpose | Choice |
| --- | --- |
| 3D | `three` (WebGPURenderer + TSL), `@react-three/fiber`, `@react-three/drei` |
| Post-processing | three's TSL post-processing pipeline (the classic EffectComposer doesn't work with WebGPURenderer) |
| Camera shots, intro, transitions | GSAP timelines (now free, all plugins: [Webflow](https://webflow.com/blog/gsap-becomes-free)) |
| State between the HTML and the scene | nanostores |
| Audio | Web Audio API (speed-driven engine / wind / tyre mix, ducking) |
| Asset pipeline | `@gltf-transform/cli`: Draco or meshopt geometry, KTX2 textures, size reports per file |
| Live tuning (dev only) | Leva panel: fog, bloom, grade, rain, bump size, traffic density, all saved to a config file |
| Performance | stats-gl / r3f-perf overlay in dev; the 2-second tier test in prod |

**Open-source building blocks (don't start from zero)**

| Need | Use | Licence note |
| --- | --- | --- |
| Post effects (bloom, DOF, SSR, SSGI, GTAO, TRAA, grain, lens flare) | three.js TSL display nodes (addons) | MIT |
| Helpers: environment, instancing, LOD, text, loaders | drei | MIT |
| Randomness, noise, easing | `simplex-noise`, `maath` | MIT |
| Fast raycasting, path-traced photo mode | `three-mesh-bvh`, `three-gpu-pathtracer` | MIT |
| Cinematic camera sequencing | GSAP timelines; Theatre.js studio for keyframing in dev | GSAP free licence; check Theatre.js studio licence (dev only) |
| Audio engine | Web Audio API, Howler.js for loading/sprites | MIT |
| Rain on glass, wet road, neon flicker shaders | Adapt open-licensed shader examples | Many Shadertoy shaders are non-commercial: check each |
| HDRIs, PBR textures, some props | Poly Haven, ambientCG | CC0 |
| Buildings in Blender | Building Tools add-on, geometry-node building generators, then HK details by hand | Open source (GPL add-on; output is yours) |
| Vehicles | Sketchfab models filtered to CC0 / CC-BY, cleaned and de-badged in Blender | Credit CC-BY in the About this drive dialog |
| Sounds (engine, wind, tyres, rain, wipers) | Freesound CC0 / CC-BY, plus your own recordings if possible | Credit CC-BY |

Keep a `CREDITS.md` with every asset, its source and licence; the About this drive dialog lists them.

**Reference pack in the repo (`/docs/refs`)**

- CT200h F Sport interior photos (yours first), cluster at night in each mode.
- IEC westbound photos and dashcam stills at night: gantries, lane splits, barriers, the skyline ahead.
- HK Transport Department sign and marking drawings for the elements used.
- The approved mockups from the canvas and this brief exported as Markdown.
- Fonts: confirm the licence for the Transport typeface family and the Chinese face before use.

**The loop that saves rounds**

1. **Plan**: Claude restates the phase's goal and acceptance checks from this brief before coding.
2. **Build**: in small commits on a phase branch.
3. **Self-check with golden frames**: Playwright captures the same five frames every time (intro 35° approach, cabin at START, cruising with gantry ahead, lane change, pulled over at a lay-by) on Ultra and Medium tiers, plus a frame-time log. Claude compares them with the mockups and reference photos, fixes what's off, then repeats once.
4. **Hand over**: preview URL + the five frames + perf numbers + a list of tunables. You tweak in the Leva panel, Claude commits the values.
5. **Merge** to `main` when the phase gate passes.

**Kick-off prompt for the build session (copy as is)**

> Read CLAUDE.md, the project skill and docs/brief.md. We're building phase N only. Before coding: list the acceptance checks for this phase and any brief items you'd question. Then build on branch phase-N, verify with Playwright golden frames on Ultra and Medium, fix issues, and hand me the preview URL, frames, frame-time numbers and the tunables you exposed.

## Build phases & handoff

Build the experience in playable slices: every phase ends with something deployed that works end to end.

1. **Design (now).** This brief, mockups of the key moments, reference photos of the car. *Gate: brief and mockups approved.*
2. **Greybox drive.** Persistent R3F canvas, grey box road that never ends, driver camera, autopilot + WASD lanes, gantry, lite mode. *Gate: an endless drive with lanes and the gantry, 60 fps on a laptop.*
3. **The car.** CT200h interior model, live speedo/TFT/nav map/clock, drive mode dial, car park intro and start-up sequence, every centre panel control working, phone player with music. *Gate: the cabin feels like my car in a side-by-side with photos.*
4. **The city.** The Island Eastern Corridor loop: road tiles, lane split, repeating signs and gantries, harbour panorama, city kit on the left, traffic, rain, neon, bloom. *Gate: performance budgets met on a mid-range phone.*
5. **Polish.** Mobile layout, accessibility pass, SEO, and the move to c45p4r.dev/hk-night-drive. *Gate: launch.*

**Handoff checklist for the build session**

- [ ] This brief and the approved mockups
- [ ] CT200h reference photos (and the facelift year)
- [ ] Repo access: C45p4r/hk-night-drive, deploys from `main`
- [ ] Playlist files and licences
- [ ] Ask the build session to work phase by phase, deploying a preview branch at each gate

## Open questions

- [ ] Did my car have the Naguri aluminium trim, or the standard alloy-look trim?
- [ ] Which car park should the intro recreate (a real one I used, or a generic HK one)?
- [ ] Commission the car model, or model it myself in Blender?
- [ ] Reference photos: centre panel straight-on, cluster at night in each mode, the phone mount.

## Sources

- [Lexus pressroom: CT200h design and high-tech features](https://pressroom.lexus.com/lexus-ct-200h-design/)
- [Lexus UK: CT200h full release (PDF)](https://media.lexus.co.uk/wp-content/uploads/sites/3/2021/06/1612172792210129MCTFullRelease.pdf)
- [Toyota global newsroom: 2018 CT200h minor change](https://global.toyota/en/newsroom/lexus/34073822.html)
- [autoevolution: Lexus CT model history](https://autoevolution.com/lexus/ct)
- [Driving Electric: CT200h interior](https://drivingelectric.com/lexus/ct/209/lexus-ct-200h-2011-2020-interior-comfort)
