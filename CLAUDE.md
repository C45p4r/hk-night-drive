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
  - Today the Worker `c45p4r-dev` serves the custom domain c45p4r.dev.
  - Later the drive moves to the path **c45p4r.dev/hk-night-drive**, with the domain's root going to a separate portfolio. Keep every URL, asset and fetch base-path safe (`import.meta.env.BASE_URL`), so the move is a config change.
  - Workers Builds requires `name` in `wrangler.jsonc` to match the Worker, so the Worker keeps the name `c45p4r-dev` until the move; renaming it needs Caspar in the Cloudflare dashboard.
- **Commands:**
  - `npm run dev` starts local dev.
  - `npm run build`, then `npx wrangler deploy`, is what CI runs.
- **Deploy:** every push to `main` deploys to production through Workers Builds, and other branches get preview URLs. Keep `main` deployable.
- **Branches:** all work goes on `develop`, in small focused commits pushed as you go. Never commit to or push `main`. Caspar reviews and refines on `develop` and merges to `main` himself.
- **Gotchas:**
  - `compatibility_date` must not be newer than the date Workers Builds supports.
  - Sessions and the Images binding are off on purpose (`session: false`, `imageService: 'passthrough'`).
  - Learning Hub and Trip Ahead are separate Workers on `learning-hub.c45p4r.dev` and `trip-ahead.c45p4r.dev`. Only the 301s in `public/_redirects` for their old paths belong here; never serve them from this Worker.
  - The Leva panel, stats overlay and the `G` key's T_12831 overlay show only in local dev and on previews with `?tune`, never on the production host (the hostname check in `src/drive/dev/gate.ts`, and the panel code in a lazily loaded chunk).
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

### Milestone 4: standalone, and the city loop

Status (2026-12-09): checkpoint 1 approved; checkpoints 2 and 3 built on `develop` and waiting for review. The loop is now 1.6 km so the full TPDM sign sequence fits.

Build on `develop` in small commits and push them; each push gives a preview URL. Don't merge to `main`. Start each checkpoint only when Caspar says so, and stop for his review at the end of each one, handing over the preview URL, the golden frames, frame times, tunables, decisions and open items.

1. **Standalone.**
   - Remove the portfolio:
     - the `/work`, `/notes`, `/cv`, `/about` and `/contact` pages;
     - Keystatic, Markdoc and the content collections (the playlist becomes a data file);
     - page state, page lanes and parking to open a page;
     - the nav screen's page destinations, CV eject and music ducking for pages;
     - the navigation tests;
     - portfolio titles and meta.
   - Real IEC layout: the mainline with the real lane count from references, and gantry and advance signs with real destinations. Exits peel off as scenery, and P or Space pulls over at a lay-by.
   - The visor gets its props and the About this drive card. Lite mode is the poster plus that card.
   - Base-path safe URLs throughout.
   - Redefine golden frames 4 (mid lane change on the mainline) and 5 (pulled over in the lay-by, About this drive open).
2. **The city loop.**
   - City kit along the whole loop, not just the frame 3b view: a pool of IEC building types re-dressed from the seed.
   - Harbour and Kowloon shore with real parallax.
   - Roadside variety: noise barriers, planters, CCTV, emergency phones, chainage markers.
   - The remaining TD signs: 1 km and 500 m advance signs, countdown markers, speed limit and a journey time indicator.
3. **Traffic, and the end of M4.**
   - Five generic unbadged models with tinted glass: a red taxi, an MPV, an EV saloon (with a police variant), a light van and a double-decker. They follow the brief's traffic rules.
   - Pass the M4 acceptance checks.

**Acceptance checks**
- No portfolio page, link, title or text remains, and the old page URLs return the 404 page.
- About this drive opens from the visor, by keyboard only and in Lite mode. Esc closes it and returns to the road.
- Every new sign and marking follows TD standards with real destinations.
- Golden frames at seed 1997, 1440×900, at the High and Medium tiers. Frame 3 still overlays T_12831 within roughly ±2% screen width.
- 60 fps on an Apple-silicon laptop at the High tier, with no console errors.
- The chunk needed to start driving stays under 400 KB gzip; the city kit and traffic load as their own chunks or as glTF assets.
- Nothing human appears anywhere, including inside vehicles.

**Out of scope for M4:** the portrait 3D layout for phones (phones stay on Lite), the actual move to `/hk-night-drive`, and v2 roads.

## Code layout

```
src/drive/               React island for the 3D drive
  Drive.tsx, DriveCanvas.tsx, Driving.tsx   canvas, renderer, tier, Lite fallback, sim hook-up
  camera/                driver camera and projection
  cabin/                 Blender cabin model, cluster texture, materials, trace
  cockpit/               working controls, centre screen, phone
  road/                  spline treadmill tiles, layout, lamps, dressing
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
