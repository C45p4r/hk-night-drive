---
name: hk-night-drive
description: How to build and check the HK Night Drive 3D experience (driver camera, Lexus CT200h cabin, endless Island Eastern Corridor, Hong Kong signage, look, performance and golden-frame verification). Use for any work under src/drive, on 3D assets, or on scene visuals.
---

# HK Night Drive: build guide

Follow CLAUDE.md's non-negotiables first. This guide gives the numbers.

## Units and axes

- Metres. Three.js default axes: +X right, +Y up, −Z forward (the car's nose points to −Z).
- **Eye space:** the origin is the driver's eye. The cabin is parented to the camera rig, so it never moves relative to the eye except for the bump motion described below.
- **World:** the road treadmill moves along +Z toward the camera, and the car stays at the world origin.

## Driver camera (matched to Lexus press photo T_12831)

| Setting | Start value | Note |
| --- | --- | --- |
| Horizontal FOV | ≈ 79° | Keep horizontal FOV constant. Derive vertical FOV per aspect ratio: `vfov = 2·atan(tan(hfov/2) / aspect)`, which gives ≈ 55° at 16:10 |
| Pitch | −12° | The photo looks slightly down. At −12° the horizon sits about 10 px above the dash top at 1440×900 (screen Y ≈ 320), so the road surface only shows from about 90 m ahead at `eyeLift` 0 |
| Lens shift | `lensShiftY` ≈ 0.062 of frame height | The trace maps the photo with `Y = 26 + 1.0714·y`, so the photo's optical centre (its middle) lands at screen Y ≈ 506, not 450. Shift the lens down by that much (via the camera's view offset) instead of changing the pitch, so verticals stay true |
| Yaw / roll | 0° / 0° | The camera is square behind the wheel centre |
| Eye height | ≈ 1.10 m above the road | An estimate; tune it so the dash top lands where the photo has it |
| `eyeLift` | 0 m (range 0 to +0.20) | Raises the eye for more road. Caspar decides the final value |
| Portrait screens | Fitted lens (`portraitLens` in `camera/projection.ts`) | Below `portraitBelowAspect` (1), the lens is the longest focal length that holds the `portrait` box of directions (azimuth −10° to +25°, elevation −31° to +17°: the gantry at 40 m, the whole wheel, the cluster, the phone mount), with a sideways and vertical lens shift to centre it; `slackAbove` splits the spare height |
| Wide screens | Keep the 16:10 vertical view, up to `wideMaxHfov` | Wider than `wideAbove` (1.6), the horizontal FOV grows instead of the top and bottom being cropped, up to `wideMaxHfov` (83°): the cabin model ends about ±42° to the sides. Past that (21:9, wide browser windows) the view's top edge holds and the frame crops from the bottom (`wideLens` in `camera/DriverCamera.tsx`). 1440×900 and the T_12831 match are unchanged |

These are starting values from a pinhole fit of the photo, not measurements. Align them with the dev `G` overlay (T_12831 at 40% opacity), then commit the result to `tunables.ts`.

**Motion:** the camera follows the road spline's pitch, yaw and bank with smoothing. Add these on top:
- seeded noise micro-vibration under 1 mm;
- expansion-joint thumps every 32–48 m (random spacing);
- slight lag on lane changes;
- the driver's head as a damped spring lagging the car's acceleration (`motion.head`), the suspension's heave (`motion.heaveMm`) and a little gaze drift (`Driving.tsx`).

**Driving feel** (`sim.ts`): lane changes signal first (`drive.signalLeadS`), then follow a minimum-jerk path that keeps its sideways speed when redirected (`laneChangeS` 3.4 s); off the pedals the car coasts down; autopilot's speed wanders ±`autopilotDriftKmh`.

Under reduced motion, use none of these.

## Cabin blockout: traced positions

These are eye-space positions in metres from the photo trace. The photo pixel is the point traced on T_12831 (1344×896). The depth is a guess along the view direction, so adjust depths to keep real sizes: the steering wheel is ≈ 0.37 m across and the centre screen ≈ 0.18 × 0.07 m.

| Part | Photo px (x, y) | Depth along view (m) | Eye-space x, y, z (m) |
| --- | --- | --- | --- |
| Steering wheel hub (Lexus badge) | 700, 508 | 0.65 | +0.02, -0.18, -0.63 |
| Wheel rim top | 704, 301 | 0.65 | +0.03, -0.02, -0.66 |
| Wheel rim left edge | 475, 508 | 0.65 | -0.16, -0.18, -0.63 |
| Cluster central dial | 700, 405 | 0.90 | +0.03, -0.14, -0.89 |
| Centre screen centre | 386, 297 | 1.00 | -0.35, -0.03, -1.02 |
| Centre vents (hazard between) | 300, 387 | 0.95 | -0.44, -0.13, -0.94 |
| POWER button | 489, 384 | 0.85 | -0.19, -0.11, -0.85 |
| Climate panel centre | 314, 471 | 0.90 | -0.40, -0.21, -0.88 |
| Shift lever knob | 400, 560 | 0.75 | -0.25, -0.26, -0.71 |
| Drive-mode dial | 300, 672 | 0.70 | -0.32, -0.34, -0.64 |
| Remote Touch controller | 296, 722 | 0.62 | -0.29, -0.33, -0.56 |
| Right vent (phone clips here) | 972, 400 | 0.80 | +0.30, -0.12, -0.79 |
| Inner door handle | 1115, 510 | 0.55 | +0.30, -0.16, -0.53 |
| Door mirror glass centre (outside) | 1255, 305 | 1.05 | +0.76, -0.04, -1.07 |
| A-pillar base | 955, 315 | 0.95 | +0.33, -0.04, -0.96 |
| A-pillar top (frame edge) | 1040, 0 | 0.75 | +0.34, +0.25, -0.82 |
| Rear-view mirror centre | 250, 30 | 0.60 | -0.31, +0.18, -0.65 |
| Windscreen base at centre | 672, 285 | 1.05 | +0.00, -0.01, -1.07 |

The full 2D trace (every vent slat, button and trim line in photo pixels) is in `docs/refs/cockpit-2d-trace.py`. Its `S`/`TY` mapping turns photo pixels into 1440×900 screen pixels, and `docs/refs/mockup-driving-pov.png` is its rendered result. Use it for the parts the table leaves out.

**Layout facts the photo settles (right-hand drive):**
- **Centre screen:** stands on top of the dash, left of the wheel, in a shallow hood.
- **Centre vents:** two vents with the red hazard button between them. The vent thumbwheels sit at their outer ends.
- **POWER button:** chrome ring with a blue ring light, at the right end of the vent strip, just left of the cluster hood.
- **Climate panel:** a long display, red ▲ and blue ▼ temperature buttons at both ends, and a button row underneath. A satin-silver trim strip runs from the far left under it.
- **Console:** slopes down toward the driver.
  - Audio unit: CD slot, RADIO / MEDIA buttons, two knobs.
  - Shift lever: a short silver lever at the upper right, with the R/N/D/B gate below it.
  - P switch below the gate.
  - Drive-mode row: POSITION seat buttons, ECO, the drive-mode dial (PUSH NORMAL), SPORT, EV.
  - Remote Touch controller at the front of the armrest.
- **Console knee pads:** red leather on both sides, with stitching. The photo's car has cream; Caspar's F Sport is Black/Red.
- **Steering wheel:** three spokes.
  - Left pad: audio round pad, MODE button, volume.
  - Right pad: round pad, DISP button, phone buttons.
  - Lower spoke: silver, with the F SPORT badge.
  - Perforated leather grips.
  - Stalks: wipers on the left, indicators on the right, cruise control on the lower right.
- **Right of the cluster:** the right vent with a switch bank below it (two buttons and a round knob).
- **A-pillar:** wide at the roof, narrowing to the dash corner, with a black seal on its door side.
- **Door:**
  - Door mirror on the beltline at the window's front-lower corner, with a white housing.
  - Mirror switch pod.
  - Chrome inner handle in a silver housing.
  - Red insert band.
  - Armrest with the window switch bank.

## Cabin model (Blender, from M3)

The cabin the drive loads is `public/models/cabin.glb`, built by scripts in `scripts/blender/` through the Blender MCP. The blockout (`?cabin=blockout`) stays as the fallback and the reference.
- **One script per part group:** `wheel.py`, `dash.py`, `right.py`, `console.py`, `door.py`, `overhead.py`, `column.py`. Each one clears its own collection under "cabin", rebuilds it and hides the blockout parts it replaces. Shared helpers are in `lib.py` (eye ↔ Blender axes, `at(px, py, depth)`, materials, `make`) and `shapes.py` (frames, slabs, draped surfaces, sweeps).
- **Traced on the photo:** most surfaces are photo-pixel outlines dropped along the eye's rays onto planes or blended plane depths (`draped`, `Frame.traced`). They match T_12831 by construction. Neighbouring outlines should overlap a few pixels, with the rear one tucked under, so no gap opens when `eyeLift` moves the eye.
- **Names:** a control the code will drive gets `part="name"`, and parts that move together share a `group` (the wheel, the visor, the door mirror). Everything else joins one static mesh. Material slots carry the drive's material keys (`materials.ts`), which `CabinModel` swaps in by name.
- **Code-built on purpose:** the live cluster screen and the visor props and card (the card is the HTML button that opens About this drive).
- **Loop:** run a part script in Blender (reload `lib` and `shapes` first). Then `render_check.py` (`RENDER_CAMERA` Photo or Golden) and `python3 scripts/blender/overlay.py <png> 0.5` to compare with the photo. Then `export_cabin.py`, then `node scripts/optimize-cabin.mjs`. Renders go to `test-results/blender/`; never commit them, since the overlays contain the editorial photo.

## Cockpit (working controls, from M3 checkpoint 2)

The controls, lamps and displays work on the Blender model only, from `src/drive/cockpit/`, a lazy chunk that `CabinModel` mounts once the model is in. The blockout has none.
- **State:** `src/drive/car.ts` holds the car's systems (power and start-up, drive mode, EV, TRC, hazard, pull-over, seat heat, climate, audio). It's plain objects, read every frame by the sim, the cluster, the wipers and the look. Only the cockpit chunk writes it from clicks.
- **Controls:** `cockpit/controls.ts` maps each `part` name to what it does. Clicks raycast against the control meshes only, never the static cabin. A new control in Blender needs a `part=` name and an entry in `CONTROLS`.
- **Lamps:** an LED or ring that lights on its own uses the `led`, `hazard`, `powerRing` or `readout` material slot on its part. The cockpit gives that mesh its own copy (`lamp()` in `cockpit/parts.ts`) and lights it in linear HDR, so it blooms.
- **Displays:** `screen-face`, `climate-display`, `audio-display` and `phone-screen` keep their UVs (`optimize-cabin.mjs` strips them everywhere else) and get canvas textures with `flipY = false`. Each canvas takes its aspect from the quad's real size.
- **Never draw a person:** the airflow icon is a seat with arrows, and the phone's wallpaper is abstract.
- **Steering wheel** (`cockpit/steering.ts`): turns to the angle that drives the path's curvature (`drive.curvature`, from points on the path ahead; 2.6 m wheelbase, 14.4:1), its pads with it; the stalk flicks while the indicator is on. Dragging it turns it, and 35° past the car's own steering asks for a lane change.
- **Shift lever:** the CT200h's momentary gate (`gateOf` in `cockpit/controls.ts`): left-up R, left N, left-down D, down B; a click is D. `car.gear` feeds the sim (B engine-brakes, N coasts) and the cluster.
- **Mirrors** (`cockpit/mirrors.ts`): planar reflections cropped to each glass's box on screen, aimed by the mirror law (`AIM`), not by the glass as modelled (that keeps T_12831's angles). The cabin and windscreen are hidden for the pass; the glass paints the rear window frame and empty headrests, and a sliver of the flank. Two road and city tiles stay behind the car for them.
- **Golden frames:** they wait for `$cockpitReady`. The clock is fixed at 1:30 (`clock.fixed` in `car.ts`) and the flasher is held lit. Frame 2 holds the start-up at 1.2 s.

## Road (Island Eastern Corridor, westbound)

- Elevated expressway. Traffic keeps left. Four lanes westbound, as between Causeway Bay and Taikoo Shing: lane 1 is the exit lane, which peels off as the slip road after the gantry (past a lay-by) and comes back as the next loop's lane 1; lanes 2–4 are the mainline. Autopilot keeps to lane 2 and never takes an exit; P or Space pulls over into the lay-by. Each loop stands for one real exit in turn (`road/exits.ts`; sources in `docs/refs/README.md`). Lane geometry: `LANES`, `SLIP_LANES` and `HOME_LANE` in `road/layout.ts`.
- **Treadmill:** about 6 tiles of 100 m on a seeded 3D spline (±3% grade, long shallow curves, slight bank). The tile that passes behind the camera jumps to the front. Joins are always continuous in position, tangent and bank.
- **Loop:** 1.6 km (`LOOP` in `road/layout.ts`), one exit per loop, signed in the TPDM lane-drop sequence: AIS 1 km (s 170), ADS 500 m (s 670), FADS (s 1170, `GANTRY_S`, frame 3 measures to it) and the DS at the nose (s 1420). `gantriesBetween(from, to)` finds them for tiles, the spill and the nav screen.
- **Roadside:** concrete parapets with drainage slots, steel barriers with irregular reflectors, noise barriers (seeded per loop: transparent or solid, some cantilevered, `road/furniture.ts`), planters, CCTV poles and lamp posts. Signs on posts (speed-limit repeaters, chainage plates, journey time indicators) are in `signs/roadside.ts`. No emergency phones and no countdown markers (TPDM 2.3.4.9). Every object gets a base spacing, plus random offset, plus a small chance of being skipped. Never place anything at a fixed interval.
- **Far layers:** the Central skyline ahead is a slow-parallax panorama. The Kowloon shore is real geometry standing still in the world across the harbour (`city/shore.ts`, 400 m chunks), so it has true parallax.
- **Traffic** (`traffic/`, its own lazy chunk): five unbadged models (taxi, MPV, EV saloon with a police variant, light van, double-decker), tinted glass, no model twice in a row, at most one bus per loop. Vehicles keep left, overtake on the right and never cross between lane 1 and the mainline. The sim's lane changes check `laneBusy`, and autopilot overtakes slow vehicles. Golden frames get one seeded still vehicle. Tunables: `traffic.density`, `traffic.lamps`.

## Routes off the Corridor (M7)

- **Data:** `routes/data.ts` is generated from OpenStreetMap by `scripts/routes/export_routes.py` (fetch with `fetch_osm.sh` and `fetch_heights.py`; never hand-edit it). Three routes (A Tin Hau Car Park, B City Garden, C Lai Tak Tsuen), each a `there` and a `back` leg: points in metres, street spans (names, lanes, class), signals and crossings, heights relative to the main deck (flat streets at ground, −10 m; hill streets from SRTM, held to 14%).
- **Street lines** (`routes/street.ts`): each leg is a road like the Corridor's centreline, sampled per metre, junction corners rounded to at most 12 m. The car keeps to the leftmost lane; near the Corridor a leg's deck is held to one lane.
- **Joining the endless road:** a leg is placed in the world by a matrix (`trip.place`). The there leg starts on the exit lane at `SPLIT.divergeTo` of a loop whose exit matches the route; the back leg ends at `SPLIT.mergeFrom` two loops on. While the car is on a leg, `drive.s` holds still at that Corridor point, so everything placed along the Corridor stays where it was; the Corridor's blocks are hidden. The first and last 30 m of a leg are drawn by the Corridor's slip road (`OVERLAP`).
- **Rules:** autopilot never leaves without a destination (N key, or the nav screen's Destination row). On a leg: no lane changes or pull-over, 50 km/h in town and 70 on the decks, slowing for corners (2 m/s² sideways). The there leg ends parked at the car park; setting off (Esc, D) takes the back leg.
- Dev: `window.__drive.trip`, and `trip.ls` can be set to jump along a leg.

## Hong Kong Transport Department signage

Sources: TD *Transport Planning & Design Manual*, Vol. 3; *Road Users' Code*, ch. 8.

- **Colour:** expressway direction signs are green with a white border and text; trunk roads use blue; local destinations use white.
- **Route and exit numbers:**
  - Route number: black on a yellow shield. The IEC is Route 4 (Wikipedia's exit table); the Eastern Harbour Crossing is Route 2.
  - Exit number: white on a black plate.
- **Text:** English above Traditional Chinese, in the Transport typeface family (a heavy weight on dark backgrounds) with a matching Chinese face. Check font licences first; until then, use a close open font and mark it in `CREDITS.md`.
- **Gantry:** the exit's panel over lane 1 (exit plate, route shield where it has one, up to two destinations) and one Route 4 *Central 中環* panel across the mainline, with a down arrow over each lane at the bottom. Destinations and exit numbers come from the exit tables (`road/exits.ts`); don't invent them. Every Chinese character drawn must be in the sign font subset: re-run `scripts/subset-fonts.py` after adding any.
- **Markings** (checked against TPDM Vol. 3 ch. 5, August 2026 edition; the values live in `road/layout.ts` `MARKING`, with the clauses cited):
  - lane lines RM 1102 for 70 km/h or more: 2 m mark, 7 m gap, 100 mm wide;
  - edge lines RM 1109: continuous, 100 mm, on the marginal strip against the carriageway edge;
  - where lanes leave as a slip road on an expressway, the line between them is the lane-drop line RM 1143 (300 mm, 1 m mark, 1 m gap), up to the gantry here;
  - a lay-by's mouth is the broken edge line RM 1107 (1 m mark, 1 m gap, 100 mm even on expressways), its outer side the edge line RM 1109;
  - from the gantry to the split it's double white lines RM 1001 (two continuous 150 mm lines, 100 mm apart; 5.3.2.1–2, 3.4.2.26), so the lane is chosen at the gantry and nobody crosses after it;
  - gores on trunk roads use the prohibitory chevrons RM 1035 / 1036: 90°, point toward oncoming traffic, 2–3 m pitch, inside a continuous outline with no gap;
  - after carriageways merge, at least seven warning-line marks RM 1105 (6 m mark, 3 m gap);
  - road studs: white on lane lines, red on the nearside edge, amber on the offside edge, green along the broken line where a slip road leaves or joins (5.5, Diagram 5.6.4.1);
  - overhead structures: at least 5.1 m clear for new ones, measured to the lowest part of the gantry (2.3.3.34, 3.2.6.10);
  - lane words in the TD letter and character style (for example 中環 / CENTRAL), foreshortened as painted, only where the real road has them.
- Match real IEC photos for sizes and spacing. Don't invent elements.

## Look (after M1; keep the hooks)

- **Night, always just after rain.** A Wong Kar-wai grade: saturated neon magenta, cyan and amber against teal-black, sodium-orange lamps, grain and a slight halo.
- **Lighting:** emissive signs plus bloom; wet asphalt with SSR at High tier and above, probes or streaks below that; baked cabin light plus live neon spill from light probes.
- **Interior at night:** mostly dark, with the cluster, screen, POWER ring and button backlights glowing. Neon reflections slide across the trim and glass.
- **As built in M2:**
  - **Cabin spill** (`look/cabinSpill.ts`, `look/Spill.tsx`): five live sources per frame (two lamps, two signs, the gantry), lit per pixel only where the path to the light crosses the windscreen or a side window.
    - Lamps use the road's own falloff (`lampFalloff` in `road/lamps.ts`), so the cabin and the road never disagree.
    - `light.cabinGlow` is the only fill on the faces you see. Keep the cabin blacks at real 2–5% albedo and tune light, not albedo.
  - **City** (`city/`): seeded per road tile, and the far skyline sits in a level far frame (`far.ts`).
    - City materials are custom TSL with their own haze (`sky.ts`), not scene fog.
    - Signs come from one canvas atlas, and each cell's average colour feeds the spill.
  - **Case-insensitive disk:** never name two modules apart only by case (`Spill.tsx` and `spill.ts` collide).

## Exterior shots (M6)

- **When:** `shots/Shots.tsx` (its own chunk, loaded once the drive is live and Reduce motion is off) plays `join` once a visit (1.2 s after the intro ends on its own, or 3 s into the drive; Skip intro skips it), `pullover` about 3 s before the car stops in the lay-by, and `rejoin` as it pulls out. Lengths are `SHOT_LENGTH` in `shots/state.ts`.
- **Rules:** `shotsAllowed()` — never in Simple view, under Reduce motion, with About this drive open or during the intro; any of those ends a shot. `Shot.astro` draws the letterbox and ends a shot on any key, click or tap, swallowing that press.
- **Camera:** each shot's path is in the road's frame (`along`, `across`, `up` from the car's distance along the road), turned into eye space, so a shot can hold its line while the car crosses lanes.
- **The car from outside:** the intro's exterior model (`loadExterior('road')`, reflecting a painted night road), placed at the eye less `EYE_IN_CAR`; the cabin and the windscreen plane are hidden meanwhile. It's lit through the intro's light model (`intro/light.ts`), fed with the nearest road lamps and signs.
- **Seen from above the deck:** below the horizon the sky dome is dark ground, and roofs skip the street glow (`ROOF_V` in `city/kit.ts`). Check anything new from the drone frame too.
- Dev: `window.__shot('join' | 'pullover' | 'rejoin')` in local dev and with `?tune`.

## Quality tiers and budgets

Follow the brief: Ultra, High (0.85× resolution), Medium (0.7×, probe reflections) and Lite (a still poster). Tiers are chosen by a 2-second GPU test, and the scene drops one tier after 3 s over budget, never below Medium without asking. As built (`tier.ts`): touch screens start at Medium with the pixel ratio capped at 1.5 and a 30 fps budget; below Medium the render resolution steps down (`scale` to 0.55); a phone that still can't keep up falls back to Simple view, which says why. The first 5 s don't count. The 3D code must be under 400 KB gzip and load after first paint.

## Verification (golden frames)

Run Playwright with seed `1997` at 1440×900 for the High and Medium tiers. Capture these frames:

| # | Frame |
| --- | --- |
| 1 | Car park approach, 35° off the front left (the intro's walk step) |
| 2 | Cabin at START (cluster sweep), pulled over at the lay-by |
| 3 | Cruising, gantry about 150 m ahead (3b: about 40 m) |
| 4 | Mid lane change on the mainline, lane 2 to 3 |
| 5 | Pulled over in the lay-by, About this drive open on the HUD (`/?golden=5#about`) |
| 6 | The joining shot (drone pull-up), held 2.6 s in |
| 7 | The lay-by tracking shot, held 2 s in |
| 8 | The chase shot pulling out of the lay-by, held 1 s in |

For each frame, check:
- the T_12831 overlay alignment (frame 3);
- an exact match to the brief's signage rules;
- no console errors;
- the p95 frame time;
- that nothing human appears.

Save the baselines in `tests/golden/`.

Also: `tests/golden/a11y.spec.ts` runs axe (WCAG 2.1 AA) over every view and checks the SEO tags; it excludes the dev-only Leva panel and Astro toolbar. Text drawn over the canvas is outside axe's reach, so check its contrast by hand against a white background. After a build, `npm run check:budgets`.
