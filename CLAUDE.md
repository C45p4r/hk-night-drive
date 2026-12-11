# HK Night Drive

An endless cinematic night drive through a cyberpunk Hong Kong, seen from the driver's seat of Caspar's own Lexus CT200h. You walk up to the car in a car park, sit in, press START and drive out, down the ramp and onto the Island Eastern Corridor, which never ends. The car drives itself, and visitors can take over with WASD or the arrow keys.

It's a standalone project, not a portfolio. Since 2026-12-04 there are no portfolio pages, page lanes or page links; earlier docs, memories and commits that mention Work, Notes, CV, About or Contact describe the old portfolio framing. The title card still credits the maker ("c45p4r presents" / 「c45p4r 出品」).

Read these first, in order:
1. This file.
2. `.claude/skills/hk-night-drive/SKILL.md`: how to build the scene (camera, cabin, road, signs, look, verification).
3. `docs/brief.md`: the full design brief, exported from the design doc. Where it disagrees with this file, this file wins (see *Corrections since the brief*).
4. `docs/refs/`: the traced cockpit, the reference photo links and the approved mockup frames.

## Stack and commands

- **Repo:** `C45p4r/hk-night-drive` (renamed from `c45p4r.dev` on 2026-12-04). The local folder is still `c45p4r.dev`.
- **Framework:** Astro 7 with one persistent React Three Fiber island. Keystatic, Markdoc and the content collections only served the portfolio pages; M4 checkpoint 1 removes them, and the playlist becomes a plain data file.
- **Hosting:** Cloudflare Workers through `@astrojs/cloudflare`. Config is in `wrangler.jsonc`.
  - The drive's home is its own subdomain, **hk-night-drive.c45p4r.dev** (decided 2026-12-09, instead of the path c45p4r.dev/hk-night-drive: a subdomain on a Cloudflare custom domain is free, and the drive keeps its own origin, `robots.txt` and root URLs). It's the `site` in `astro.config.mjs`, so the canonical URL, social card and sitemap point there.
  - The Worker `c45p4r-dev` serves both the subdomain and c45p4r.dev (`routes` in `wrangler.jsonc`) until a separate portfolio takes the root; then the root route comes out of `wrangler.jsonc`.
  - Keep URLs going through `src/lib/paths.ts` anyway (`import.meta.env.BASE_URL`), so a base path would stay a config change.
  - Workers Builds requires `name` in `wrangler.jsonc` to match the Worker, so the Worker keeps the name `c45p4r-dev` until the move; renaming it needs Caspar in the Cloudflare dashboard.
- **Commands:**
  - `npm run dev` starts local dev.
  - `npm run build`, then `npx wrangler deploy`, is what CI runs.
  - `npm run check:budgets` after a build checks first paint (150 KB) and the start-driving code (400 KB gzip).
  - `BASE_PATH=/some-path npm run build` builds the site under a base path, to check nothing escapes it.
- **Deploy:** every push to `main` deploys to production through Workers Builds, and other branches get preview URLs. Keep `main` deployable.
- **Branches:** all work goes on `develop`, in small focused commits pushed as you go. Never commit to or push `main`. Caspar reviews and refines on `develop` and merges to `main` himself.
- **Gotchas:**
  - `compatibility_date` must not be newer than the date Workers Builds supports.
  - The Workers Builds deploy doesn't create custom domains from `routes`: on 2026-12-09 it deployed the hk-night-drive.c45p4r.dev route without making the domain, and a local `npx wrangler deploy` (same commit as `main`) did. Pushing a commit that `develop` already built also starts no new check run, though production still deploys.
  - `workers_dev` and `preview_urls` must stay `true` in `wrangler.jsonc`: with routes set and these left out, a `wrangler deploy` turns off the branch previews (`develop-c45p4r-dev.casparleung0219.workers.dev` then answers with error 1042). `npx wrangler triggers deploy` after a build applies trigger settings without deploying code.
  - Sessions and the Images binding are off on purpose (`session: false`, `imageService: 'passthrough'`).
  - Learning Hub and Trip Ahead are separate Workers on `learning-hub.c45p4r.dev` and `trip-ahead.c45p4r.dev`. Only the 301s in `public/_redirects` for their old paths belong here; never serve them from this Worker.
  - The Leva panel, stats overlay and the `G` key's T_12831 overlay show in local dev and on previews with `?tune`. On the production host they stay out of the page unless that browser was unlocked by opening it once with `?tune` (remembered in localStorage; `?tune=off` locks it again), Caspar's call on 2026-12-11. The `` ` `` key shows and hides the panel and stats. Visitors never load the panel code (`src/drive/dev/gate.ts`, a lazily loaded chunk).
- **3D stack:** `three` (WebGPURenderer with automatic WebGL 2 fallback, TSL), `@react-three/fiber`, `nanostores`, `simplex-noise`, plus `leva` and `stats-gl` in dev. Check the current versions before installing anything new.

## Non-negotiables

1. **No human is ever created or shown.** That means no driver body, hands, arms or legs, and no reflection of one. It also means no pedestrians, no people in other vehicles (use tinted glass), and no silhouettes in windows or posters. The point of view has no body. This holds for every asset, texture and generated image.
2. **The car is exact.** It's a Lexus CT200h F Sport, late-2017 facelift, white exterior, Black/Red interior, right-hand drive. Every vent, stalk, physical button, the steering wheel and the whole instrument cluster are present and in their real places. The phone sits on a clip mount on the right vent, right of the wheel.
3. **The camera is the driver's eye, matched to Lexus press photo T_12831.** The specification is in the skill. The cabin has real 3D depth with no flat panel cut-outs, and lines converge as a real lens sees them.
4. **The road is the Island Eastern Corridor, westbound, at night, just after rain.** The Central skyline is ahead, with Victoria Harbour and the Kowloon shore on the right and North Point and Quarry Bay on the left. Traffic keeps left. The road climbs, dips and bends gently. Its layout is the real one: four lanes, lane 1 being the exit lane that peels off as scenery, and the real exits (5, 6, 6B) with their destinations. Autopilot keeps to lane 2 and never takes an exit.
5. **Hong Kong Transport Department standards only** for signs and markings, with real destinations on them. Nothing is invented (rules are in the skill).
6. **No site chrome:**
   - No header or footer.
   - The half-open sun visor holds an Octopus card and a parking ticket as props, plus one card that opens **About this drive** (controls and credits) as a real HTML dialog on the HUD.
   - Skip intro, Simple view and Sound stay available. Everything stays reachable by keyboard and screen reader.
7. **Traffic:** at most five vehicle models, light night traffic, and no model repeated back to back.
8. **Randomness is seeded.** Use a seeded RNG plus simplex noise for every repeating thing. Golden-frame tests use a fixed seed; production uses a new seed per visit.
9. **Accessibility and performance budgets** follow `docs/brief.md` (*Responsive, performance & accessibility*, *Quality tiers*). Lite mode always works without WebGL.
10. **Licences:**
    - Every third-party asset goes in `CREDITS.md` with its source and licence, and the About this drive dialog lists them (CC BY needs visible credit).
    - The Lexus press photos are for editorial use only. Never commit them; keep local copies in `docs/refs/local/` or `public/_ref/` (both gitignored).

## Corrections since the brief

- **Subdomain, not a path (2026-12-09):** the drive's home is hk-night-drive.c45p4r.dev, not c45p4r.dev/hk-night-drive as the brief and older notes say.
- **Standalone project (2026-12-04):** the portfolio framing is gone. That covers the pages, page lanes, parking to open a page, the visor links, CV eject, the nav screen's page destinations, music ducking under pages and the AI co-pilot over case studies. Everything else in the brief stands.
- **POWER button:** it's on the dash at the right end of the centre vents, just left of the cluster hood. Photo T_12831 shows it clearly, so the brief's "exact spot to confirm" is settled.
- **Remote Touch:** it's a mouse-like joystick controller at the front of the armrest, not a touchpad.
- **One page, no router (M4):** the drive is a single page plus the 404 page, so Astro's ClientRouter and `transition:persist` are gone (the router also hijacked the `#about` link). About this drive is a `<dialog>` on that page.
- **Cluster:** one large central speedometer between two small screens (hybrid system indicator or tachometer on the left, information display, gear and fuel on the right).
- **Camera:** it's lower than a typical seated eye, to match the press photo, so little road surface shows above the dash. The `eyeLift` tunable exists so Caspar can trade some of that likeness for more road.

## Milestones

Done:
- M1 greybox drive (2026-12-03).
- M2 look test (2026-12-03).
- M3 the car: Blender cabin and exterior, live instruments and controls, start-up, car park intro, phone player (2026-12-04).
- M4 standalone and the city loop: the portfolio removed, the real IEC layout with a 1.6 km loop and the TPDM lane-drop sign sequence, roadside furniture, the Kowloon shore, five traffic models (live on 2026-12-09).

### Milestone 5: polish and launch

Status (2026-12-09): done and live on its subdomain; Caspar checked it on a real phone. Left for later, with Caspar: the root to the portfolio and the optional Worker rename.

The brief's phase 5. Same rules as before: build on `develop` in small commits pushed as you go, and stop for Caspar's review at the end of each checkpoint, handing over the preview URL, the golden frames, frame times, tunables, decisions and open items. Caspar asked for M4 and M5 checkpoints 1–2 to go live on 2026-12-09; otherwise merging to `main` stays his call.

1. **Accessibility and SEO.**
   - An accessibility pass against WCAG 2.1 AA (axe plus a manual keyboard and screen-reader walk) over the drive, Simple view, the intro, the visor, the About this drive dialog and the 404 page, with the findings fixed.
   - SEO: canonical URL, Open Graph and Twitter card with a rendered social image (a frame of the drive, no people, nothing from the press photos), JSON-LD, `robots.txt` and a sitemap. Everything base-path safe.
   - Fix any URLs that still aren't base-path safe.
   - Measure first paint against its budget (under 150 KB, poster within 2 s).
2. **Phones and tablets.**
   - The portrait 3D layout from the brief (*Devices*): a wider FOV so the gantry fits, the footer shows only the cluster and the phone, autopilot only, the dialog full-screen. Lite stays the fallback.
   - At least 30 fps on a mid-range phone, with automatic resolution drop; touch for the visor and controls.
   - Golden frames at a phone size.
3. **Launch.**
   - Done 2026-12-09: the drive is live on hk-night-drive.c45p4r.dev (custom domain created by a local `wrangler deploy`; its A records took about 40 minutes to appear after the AAAA ones). Page, robots, sitemap and social card serve there, and the dev tools stay hidden.
   - Later, with Caspar: the root goes to the portfolio (drop the root route here), and optionally rename the Worker to `hk-night-drive` in the dashboard (then `name` in `wrangler.jsonc` must follow).
   - Pass the M5 acceptance checks.

**Acceptance checks**
- axe reports no serious or critical issues in any view. Every control works by keyboard alone, focus is always visible, and the dialog traps and returns focus.
- The page has a canonical URL, social card, JSON-LD, robots and sitemap, all pointing at hk-night-drive.c45p4r.dev.
- First paint is under 150 KB. The chunk needed to start driving stays under 400 KB gzip.
- 60 fps on desktop at High, 30+ fps on a mid-range phone, no console errors.
- Golden frames at seed 1997 still pass, and frame 3 still overlays T_12831.
- Nothing human appears anywhere.

**Out of scope for M5:** v2 roads and v2 traffic.

### Milestone 6: the film moments

Status (2026-12-10): checkpoint 1 (Reduce motion, the shot system, the three road shots, golden frames 6–8) is live, merged by Caspar's call with the wide-screen lens cap (`wideMaxHfov`). Next: checkpoint 2, the smear.

The brief's *Cinematic direction*: the few exterior shots that punctuate the big moments, the step-printed smear in transitions, and the Reduce motion setting that turns them off. Same rules as M5: small commits on `develop`, stop for Caspar's review at each checkpoint.

1. **Shots.**
   - **Reduce motion** in the control strip beside Simple view and Sound: no shots, smear, sway or bumps. Remembered; it starts on when the OS asks for reduced motion.
   - A shot system: letterbox bars only during a shot, any key, click or tap skips it at once, never while About this drive is open, never in Simple view or under Reduce motion, the HUD and visor hidden during it.
   - The car on the road from outside: the exterior model, lit by the road's own lamps and signs, reflected in the wet road.
   - The three road shots, 2–4 s each: a drone pull-up over the harbour as the intro joins the Corridor; a side tracking shot as the car eases into the lay-by (POV as it stops); a rear chase shot as it merges back into traffic.
2. **Smear.** The step-printed motion smear (low frame-rate blur with trails) in the post pass, only in transitions: lane changes, exits, shot cuts. Never while the car holds its lane. Scaled per tier, off under Reduce motion.
3. **Hand over.** Golden frames of each shot at seed 1997, the M5 acceptance checks still passing, and live when Caspar says so.

**Acceptance checks**
- Every shot is 2–4 s, skips on any key, click or tap, and never plays with the dialog open, in Simple view or under Reduce motion.
- Nothing human appears in any shot: tinted glass, an empty cabin seen from outside.
- No frame drop below the tier's budget at a shot cut; no console errors.
- The M5 checks still pass (axe, budgets, golden frames, frame 3 on T_12831).

### Milestone 7: off the Corridor

Status (2026-12-11): checkpoint 1 done (routes in `docs/refs/README.md`, *M7 checkpoint 1*). Caspar chose all three destinations: A Tin Hau Car Park, B City Garden (North Point), C Lai Tak Tsuen (Tai Hang, the route back through the real Tai Hang Road roundabout). Checkpoint 2 (the road graph: routes as data, the car following them, bare streets, the destination picker) is on `develop` for review. Next: checkpoint 3, city streets. Caspar asked for it: you can't park beside a highway, so the car should be able to leave by a real exit, drive into the city to a real car park, and come back to the Corridor by a roundabout.

**Rule changes this needs (proposed; Caspar confirms before checkpoint 2):**
- Non-negotiable 4 becomes: the Corridor is still where every drive starts and where autopilot lives. Autopilot keeps to lane 2 and never takes an exit **on its own**; the visitor can choose a destination, and then it takes that exit.
- Non-negotiable 5 stands: every street, junction, car park and roundabout is a real one, from map data (OpenStreetMap, ODbL, credited) and the TD's own lists. If no real roundabout sits on the way back from a destination, the drive uses the real junctions that lead back instead, and says so; nothing is invented to get one.
- The lay-by stays, as the quick pull-over on the Corridor.

**Questions to settle first (checkpoint 1's research):**
- Which westbound exits lead where today. Sources disagree on 6/6A/6B since the Central–Wan Chai Bypass opened (Wikipedia's IEC and Route 4 tables, OSM, the Fandom wiki). Read the current OSM ways and the TD's CWB pages, and check against recent street-level photos.
- Which real car parks to drive to. Candidates: Tin Hau Car Park (1 King's Road; TD-managed, 428 car spaces), North Point Government Offices (333 Java Road), the Hing Fat Street public car park. Each needs its entrance road and a route back to the Corridor eastbound-then-westbound or by an on-slip.
- Where a real roundabout is on any of those routes back, if at all.

**Checkpoints:**
1. **Routes, on paper.** Two or three destinations, each with its real route from the exit to the car park entrance and back to a westbound on-slip: street names, lane counts, turns, signals, the TD signs met on the way (blue and white, not green), and the roundabout if there is one. Written up in `docs/refs/README.md` with sources. Stop for Caspar to pick the destinations.
2. **A road graph.** The 1-D treadmill becomes the mainline of a small graph: the Corridor loop stays as is, and each exit's slip road leads into a hand-built street segment (a spline per street, joined at junctions), streamed in tiles like today. The sim keeps `s` along the current edge plus which edge it's on; autopilot follows a route over edges. Choosing a destination: the nav screen (the centre screen already has a map) and a key, keyboard and screen-reader reachable.
3. **City streets.** Street level, not elevated: kerbs, footpaths (empty: no pedestrians, ever), railings, traffic signals with real phases, bus stops without people, shopfronts and signs from the existing city kit at street scale. Signals stop the car; traffic follows the graph too, still five models.
4. **The car park.** Entering a real car park (barrier, ticket from the visor's ticket prop, ramp), parking in a bay (P, the gear to P, power off), and leaving: the same car park intro scene reused where it fits.
5. **Back to the Corridor.** The route back through the real junctions (and the roundabout if real) to an on-slip, merging into lane 1 and over to lane 2, where autopilot carries on.
6. **Hand over.** Golden frames at seed 1997 of an exit, a street, a signal stop, the car park and the merge back; the M5 and M6 checks still passing; budgets (the city streets will be their own lazy chunk).

**Acceptance checks**
- Every street, junction, sign and car park on a route is real and sourced; nothing is invented.
- Autopilot never leaves the Corridor unless a destination was chosen.
- Nothing human anywhere: empty footpaths, empty bus stops, tinted glass.
- 60 fps on desktop at High, 30+ on a mid-range phone; the start-driving chunk stays under 400 KB gzip.
- The M5 and M6 checks still pass.

**Out of scope for M7:** free driving on any street (only the chosen routes exist), reversing, parallel parking on the street.

## Code layout

```
src/drive/               React island for the 3D drive
  Drive.tsx, DriveCanvas.tsx, Driving.tsx   canvas, renderer, tier, Lite fallback, sim hook-up
  camera/                driver camera and projection
  cabin/                 Blender cabin model, cluster texture, materials, trace
  cockpit/               working controls, centre screen, phone
  road/                  spline treadmill tiles, layout, lamps, dressing
  routes/                M7 trips off the Corridor: OSM route data, street lines, street tiles, trip state
  signs/                 TD-standard gantry panels (canvas-text textures)
  city/                  procedural city, skyline, signs
  look/                  wet road, drizzle and wipers, spill, post, lighting
  intro/                 car park, exterior, intro flow
  audio/                 synthesised car sound, music player
  state.ts, sim.ts       nanostores and the driving simulation
  rng.ts                 seeded RNG + simplex helpers
  tunables.ts            every Leva value with its default (committed after tuning)
src/components/          Astro components: visor, HUD dialog, intro layer, Lite poster, view toggle
scripts/blender/         Blender scripts that build and export the glTF models
public/models/           exported glTF models
docs/refs/               reference pack (no editorial-only images)
tests/golden/            Playwright golden-frame specs + baseline PNGs
```

## Working loop

1. **Plan:** restate the milestone's acceptance checks and anything in the brief you'd question before writing code.
2. **Build:** small, focused commits on `develop`, pushed as you go (one part per commit).
3. **Verify:**
   - Playwright (the MCP server is configured in `.mcp.json`) captures the golden frames with a fixed seed at the High and Medium tiers.
   - Compare them with `docs/refs/mockup-driving-pov.png` and, locally, the T_12831 overlay.
   - Read the console and log frame times.
   - Fix what's off, then repeat once.
4. **Hand over:** the preview URL, the frames, frame-time numbers, and the list of tunables. Caspar tunes in Leva and you commit the values to `tunables.ts`.

## Tools

- **Playwright MCP** (`.mcp.json`) for screenshots, console and performance checks. Use a real GPU browser on this machine.
- **Blender MCP** (`.mcp.json`, server `mcp-for-blender`). It needs Blender open with the "MCP for Blender" add-on enabled (`uvx mcp-for-blender install-addon`). It runs Python inside Blender, so use it only for this project's assets.
- **frontend-design skill** for the HUD dialog, visor card and Lite mode.
