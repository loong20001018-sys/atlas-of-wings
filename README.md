# ATLAS OF WINGS

A data-driven 3D browser flight atlas built entirely with zero external assets, zero external libraries, and zero network requests.

**Content Depth:** **6 MAPS • 24 MISSIONS • 8 AIRCRAFT • 5 WEATHERS**

---

## Features

- **6 Distinct Procedural 3D Maps** (each with its own heightfield profile, biome slope/altitude palette, water/magma shading, sky/lighting, flattened runway, summit landing pad, and 3D landmarks):
  1. **Alpine Lakes** — Snow-capped glacier peaks, turquoise lake basin, pine foothills, lakeshore runway
  2. **Desert Canyon** — Terraced red sandstone mesas, winding turquoise river gorge, badlands airstrip
  3. **Emerald Archipelago** — Tropical volcanic islands, turquoise coral lagoons, coastal airstrip
  4. **Neon Coast** — Midnight harbor bay, starlit sky, illuminated waterfront skyline towers, neon runway lights
  5. **Volcanic Caldera** — Jagged basalt rim, glowing molten magma lake, ash slopes, rimside gravel strip
  6. **Arctic Fjords** — Sheer glacier walls, shimmering aurora borealis sky, drifting icebergs, ice-pack runway
- **24 Playable Missions** (4 per region) across **Ring Courses**, **Canyon Runs**, **Island Hops**, **Night Approaches**, and **Summit Landings**, each with terrain-safe 3D checkpoint gates, par/gold timers, and landing objectives.
- **8 Distinct Aircraft** in a live 3D Hangar with readable stat bars (`SPEED`, `AGILITY`, `STALL SAFETY`, `CLIMB`) and tailored 3D airframe silhouettes, physics, and synthesized WebAudio engines:
  - **Skylark T-14** (Trainer), **Kodiak STOL** (Bush Plane), **Albatross W-8** (Seaplane, water-landing capable), **Zephyr S-22** (Glider with thermal lift), **Valkyrie Bi-2** (Stunt Biplane), **Peregrine F-9** (Jet with twin afterburners), **Atlas C-400** (Twin-Prop Cargo Hauler), **Corsair R-1** (Pylon Racer).
- **5 Atmospheric Weather Presets** affecting crosswind drift, turbulence gusts, visibility fog, sky tint, cloud density, and score multipliers: **Clear Skies**, **Crosswind**, **Storm Gusts**, **Coastal Fog**, **Golden Dusk**.
- **Full Illuminated Cockpit & Avionics**: 5 backlit round gauges (Airspeed, Artificial Horizon, Altimeter, Heading Compass with next-ring bug, RPM/VSI), warning annunciator lamps (`STALL`, `TERRAIN`, `X-WIND`, `OVER-G`, `ENG OK`), large high-contrast `ALT / SPD / HDG` HUD, next-ring directional arrow, and heading-up tactical radar minimap.
- **Career Progression & Pilot Logbook**: In-memory stars (up to 72), medals (`BRONZE`, `SILVER`, `GOLD`, `ACE`), pilot ranks, regional mastery bars, and flight sortie log.
- **Procedural WebAudio Soundscape**: Aircraft-specific prop/twin-prop/jet/glider engine synthesis, speed-reactive wind rush, ring-pass chimes, stall warning horn, and completion fanfare (starts on user gesture).

---

## Controls

| Control | Action |
| :--- | :--- |
| `← / →` or `A / D` | Roll Left / Right (Bank to Turn) |
| `↓ / ↑` or `S / W` | Pitch Nose Up (Pull Back) / Nose Down (Push Forward) |
| `Shift / Ctrl` or `Mouse Wheel` | Increase / Decrease Throttle (`+ / -` also supported) |
| `Q / E` | Rudder Yaw Left / Right |
| `Mouse Drag` or `M` | Mouse Yoke Steering (hold left mouse button or press `M` to toggle) |
| `C` | Toggle Chase View / Cockpit View |
| `P` or `Esc` | Pause Flight |
| `R` | Instant Mission Restart |
| `H` | Toggle Controls & Help Overlay |

---

## Deterministic Screenshot Scenes (`shots.json`)

Open `game/index.html` with query parameters to render frozen, deterministic scenes:

- `?shot=cover` — Alpine Lakes cover flight scene with snow peaks, turquoise lake, lakeside runway, glowing golden ring ahead, banking Corsair R-1 centre-frame, lit dashboard, HUD, and title banner.
- `?shot=course` — Desert Canyon gorge run in the Peregrine F-9 jet at golden dusk.
- `?shot=menu` — World Atlas & Hangar select displaying `6 MAPS - 24 MISSIONS - 8 AIRCRAFT - 5 WEATHERS`, map cards, and aircraft stat bars.
- `?shot=results` — Mission Complete debrief card with stars, medal, and score breakdown overlaid over the live Alpine Lakes flight scene.

---

## File Map

```text
├── main.ts                                 # Node 22 packaging & dossier builder
├── shots.json                              # Screenshot scene manifest
├── README.md                               # Documentation & file map
├── LICENSE                                 # MIT License
└── game/
    ├── index.html                          # Static entry point
    ├── styles.css                          # Atlas UI, hangar, logbook & results styling
    └── src/
        ├── main.js                         # App bootstrap, loop & state machine
        ├── shots.js                        # Deterministic ?shot= frozen scenes
        ├── data/
        │   ├── aircraft.js                 # 8 aircraft flight models, stats & liveries
        │   ├── weather.js                  # 5 weather presets (wind, gusts, fog, tint)
        │   ├── maps/
        │   │   ├── index.js                # Map registry (6 maps)
        │   │   ├── alpineLakes.js          # Map 01: Alpine Lakes
        │   │   ├── desertCanyon.js         # Map 02: Desert Canyon
        │   │   ├── emeraldArchipelago.js   # Map 03: Emerald Archipelago
        │   │   ├── neonCoast.js            # Map 04: Neon Coast (night)
        │   │   ├── volcanicCaldera.js      # Map 05: Volcanic Caldera
        │   │   └── arcticFjords.js         # Map 06: Arctic Fjords
        │   └── missions/
        │       ├── index.js                # Mission registry (24 missions)
        │       ├── alpineMissions.js       # Missions 01-04
        │       ├── desertMissions.js       # Missions 05-08
        │       ├── emeraldMissions.js      # Missions 09-12
        │       ├── neonMissions.js         # Missions 13-16
        │       ├── volcanicMissions.js     # Missions 17-20
        │       └── arcticMissions.js       # Missions 21-24
        ├── engine/
        │   ├── math3d.js                   # 3D vectors, basis, projection, clipping, noise
        │   ├── terrainField.js             # Multi-biome heightfield, runway/summit flattener
        │   ├── flightPhysics.js            # Aerodynamic flight model, stall, wind, landings
        │   ├── input.js                    # Keyboard + mouse yoke input controller
        │   ├── audio.js                    # Procedural WebAudio engine/wind/chime synth
        │   ├── camera.js                   # Chase & cockpit camera rig
        │   ├── missionRunner.js            # Ring capture, landing check, timer & scoring
        │   └── career.js                   # In-memory stars, medals, rank & pilot logbook
        ├── render/
        │   ├── skyRenderer.js              # Sky gradient, sun, aurora, stars, clouds, rain
        │   ├── terrainRenderer.js          # Shaded 3D heightfield mesh, water, runway, landmarks
        │   ├── ringRenderer.js             # Glowing 3D checkpoint hoops & landing beacons
        │   ├── aircraftRenderer.js         # Detailed 3D multi-part aircraft & hangar preview
        │   ├── cockpitRenderer.js          # Bottom lit dashboard, 5 round gauges & warning lamps
        │   ├── hudRenderer.js              # Large ALT/SPD/HDG HUD, compass arrow & cover banner
        │   ├── minimapRenderer.js          # Heading-up tactical radar minimap
        │   └── sceneRenderer.js            # Full 3D frame render pipeline orchestrator
        └── ui/
            ├── menuScreen.js               # Atlas map select, mission list, weather & hangar UI
            ├── logbookScreen.js            # Pilot logbook & regional mastery screen
            ├── resultsScreen.js            # Post-flight score breakdown & medal overlay
            └── overlays.js                 # Pause menu & flight controls help modal
```

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/loong20001018-sys/atlas-of-wings/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/loong20001018-sys/atlas-of-wings/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
