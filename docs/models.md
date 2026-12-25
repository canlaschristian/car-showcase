# The models

The hall, the five cars, their rims, and the pictures that are taken of them. [assets/SOURCES.md](../assets/SOURCES.md) lists every file that somebody else made, with its author, its licence and every change.

Two rules come first:

- **A file under `/models/` is never changed in place**, because browsers keep it for a year. A new version gets a new folder, and the old one stays for one more release.
- **No model enters the project** without an entry in `assets/SOURCES.md` and a row in the credits.

## Using real cars

Three different things are involved ([ADR 14](adr/0014-real-cars-licence-and-brand-rules.md)). This is practical guidance, not legal advice.

| Thing | Whose it is | What to do |
|---|---|---|
| Names and figures | Facts are free. Names are trademarks | Use a name only to say which car it is. Write your own text. Keep a source for every figure |
| The car's shape and badges | The car maker | No maker's logo in the page, covered badges on the models where possible, a "not affiliated" line, and a [quick take-down](runbook.md#take-a-car-down) |
| The model file | The artist who built it | The licence decides. [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) allows this use when the artist is credited, provided the uploader really made the model |

### Check a model before you download it

All answers must be yes:

1. The licence field says CC Attribution or CC0. Not "NonCommercial", "NoDerivatives", "Editorial" or "Standard".
2. The author describes making it, or shows work in progress or the working file.
3. The profile looks like one artist's work: not dozens of cars in different styles with empty descriptions.
4. No game is named in the title, text or tags.
5. The paint, glass, wheels and lamps look like separate parts in the preview.

Also look for a **"NoAI" mark**, among the tags and in the page's source text (search for `noai`). [Sketchfab's terms](https://sketchfab.com/terms) forbid giving a marked model to generative AI programs. Such a car may be shown, but has to be prepared without Claude.

Then add the entry to `assets/SOURCES.md`, and keep a dated screenshot of the page, taken while signed out, in `assets/source/<slug>/`. Pages and owners change. The Credits page shows the same facts, with the name of the car as its heading. A note that must be repeated goes at the end of the title.

## A new car

1. **Check the licence**, and download with your own account into `assets/source/<slug>/`. Keep the original untouched.
2. **Write its recipe**, `assets/blender/cars/<slug>.json`, and prepare the car in Blender ([below](#prepare-a-car-in-blender)). A first car takes about 5 hours, a later one 3 to 5.
3. **Make the files** the website loads: `node assets/pipeline/build-car.mjs <slug> v1` writes `hero.glb`, `lite.glb` and `far.glb`.
4. **Check them:** `node assets/pipeline/check-models.mjs`.
5. **Give it its rows:** a file in `cars/` of the [seed](catalogue.md#the-seed-files), a bay, a credit. A sixth car needs a sixth bay first: a new version of the hall, and one more place for its shadows in the shader of the floor.
6. **Take its pictures** ([below](#pictures-that-programs-take)), and change the number of cars in the words on the street (`features/entrance/entrance.ts`). `site.spec.ts` fails until it is right.

## The names

The engine finds every part by its name. Use letters, digits and underscores only: Three.js removes other characters while loading, so Blender's automatic `Rim_FL.001` arrives as `Rim_FL001`. L and R are as seen from the driver's seat.

### In the file of a car

| Object | Meaning |
|---|---|
| `Wheel_FL`, `Wheel_FR`, `Wheel_RL`, `Wheel_RR` | Empties at the centre of each hub, with tyre and rim as children. **Never a mesh**, because compression changes the position and scale of mesh objects |
| `Rim_FL` …, `Tyre_FL` … | Children of the wheel |
| `Caliper_FL` …, `Disc_FL` … | Beside the wheel, not inside it: a caliper must not turn with the wheel |
| `Headlight_L`, `Headlight_R`, `Taillight_L`, `Taillight_R` | Parts of the lamps that glow |
| `Interior_…` | Seats, dashboard, engine: left out of `far.glb` |
| `LampGlass_…` | Clear glass over the lamps: left out of `far.glb` too, where all glass is opaque |
| `Part_…` | Anything an option can show or hide, for example `Part_Rear_Wing` |

| Material | Used on |
|---|---|
| `Body_Paint` | Everything in body colour, and nothing else |
| `Glass` | Windows |
| `Rim_Metal` (more: `Rim_…`) | Rims. The engine hides materials that start with `Rim_` when rims are swapped |
| `Tyre_Rubber`, `Caliper_Paint`, `Headlight_Glow`, `Taillight_Glow` | As named |
| `Trim_Dark`, `Trim_Chrome`, `Interior`, `Plate` | The rest |

Colour and glow are set on the material, so one row covers all four calipers.

### In the file of the hall

| Object | Meaning |
|---|---|
| `Hall_Shell`, `Hall_Ceiling`, `Hall_Outside`, `Floor`, `Ground`, `Ground_Far`, `Neighbours` | The parts in baked light. Each carries `light_scale`, the number its light is divided by |
| `Hall_Frames` | The seven steel frames: one shape, drawn seven times (`EXT_mesh_gpu_instancing`) |
| `Hall_Steelwork` | The other steel. Its corners and those of the frames carry `_OCCLUSION`: the share of the light around that reaches them |
| `Hall_Lamps` | The shades and housings of the lamps |
| `Hall_Windows`, `Door_01` … `Door_04` | The glass of the windows, and the four leaves of the gate, which folds into the hall |
| `Light_01` … `Light_44` | The glowing parts of the lamps, numbered from the doors, with `watts`, `colour`, `brightness`, `kind`, `shape`, `size_m` and `axis`. A lens also has `cone_deg` and `blend`, and the lamps of a car have `bay` |
| `Trees`, `Sky` | Lime trees, whose leaves are cut out of a picture, and the sky at blue hour |
| `Bay_01` … `Bay_05` | Empties on the floor where the middle of a car stands, parallel to its wall, nose towards the doors |
| `Wall_Bay_01` … `Wall_Bay_05` | Empties where the light walls stand, with `width_m`, `height_m` and `walls_layer`: which layer of `walls.png` holds its light |
| `Cam_Outside`, `Cam_Doors`, `Cam_Hall_Start`, `Cam_Hall_End` | Camera points |
| `Probe_Hall`, `Probe_Outside` | The points from which steel, shades and glass see the hall and the street, with `box_min` and `box_max` |
| `Sign_Front` | The middle of the sign over the gate, with `width_m` and `height_m`, the space for its letters |
| The scene | `light_map`, `light_scale`, `walls_map`, `wall_light_scale` and `exposure` |

## The hall

It is a design of its own, an old brick workshop at blue hour. [The brief](hall-brief.md) says how it was chosen, and [ADR 12](adr/0012-factory-hall-in-baked-light-on-a-matte-floor.md) how its light works. Programs make it, never hands:

| Step | Program | What it does |
|---|---|---|
| Describe | `assets/blender/hall.json` | The hall in numbers |
| Build | `hall.py` | Makes a Blender file of them |
| Bake | `bake.py` | Works out the light of its 78 lamps into one picture, and that of its five light walls into another. It saves nothing until its checks pass: its units, the light at 30 points against physics and against the design, the light walls' at 7 more, the energy, that only lamps glow, and that the street sees the lamps that face it |
| Export | `export.py` | Saves `export.glb` |
| Compress | `build-car.mjs hall <version>` | Writes `hall.glb`, `light.webp` and `walls.webp` to `web/public/models/hall/<version>/` |

One command does all of it, in about 8 minutes, with Blender from its usual place or from `$env:BLENDER`:

```powershell
node assets/pipeline/build-hall.mjs v4
```

It never writes over a file: a changed hall gets a new version, and `HALL_FILE` in `web/src/showroom/three-showroom.ts` names the one that the page loads. `--replace` is only for a version that was never online.

The main numbers:

| Part | Size |
|---|---|
| Hall | 16 m wide and 68 m long inside, the trusses 7.3 m above the floor |
| Frames | Seven, 3, 13, 23 … 63 m from the doors. No column stands in front of a light wall |
| Bays | Right and left in turn, 10 m apart, the first 18 m from the doors. The middle of each car is 3.5 m from the middle of the hall |
| Light wall | 8.8 × 4.7 m, 35 cm in front of the side wall |
| Lamps | Two spotlights and a pendant for each car, enamel lamps over the walk, a lamp on every column and four on each truss. Outside: floodlights, lamps at the piers, lanterns, two lit windows |
| Camera | 38° lens, 1.9 m above the floor |
| Front | 17.5 m wide and 11.6 m high, with a glass gate of 8 × 4.8 m |
| Camera points | `Cam_Outside` sees the whole front. `Cam_Doors` stands in the doorway (position 0), `Cam_Hall_Start` 12 m before the first car (position 1), `Cam_Hall_End` 12 m before the last |

**Check the website against Blender.** This makes Blender's own pictures of the four camera points in about 20 seconds:

```powershell
& $blender --background assets/source/hall/work.blend --python-exit-code 1 --python assets/blender/render_views.py
```

Then, with the page on port 4200, `node e2e/compare-views.mjs` takes the website's pictures of the same points on Low, and fails when an area is more than 10% brighter or darker than in Blender's. The steel is shown, but does not count, because no light is baked for it.

## Prepare a car in Blender

Blender 5.2 is not on the PATH:

```powershell
$blender = 'C:\Program Files\Blender Foundation\Blender 5.2\blender.exe'
```

`prepare_car.py` works in eight stages, after the recipe of the car:

```powershell
& $blender assets/source/<slug>/work.blend --python assets/blender/prepare_car.py
```

The tab *Longhall* in the sidebar of the 3D view (N) has a button for each stage, and *Check* shows a tick while the last check passed. Blender keeps the script that it started with, so start it again after a change of the script. The last stage writes `export.glb`. What the stages see to:

- **Size and place.** The wheelbase is the real one, the nose points to −Y, the tyres touch Z = 0, the origin lies midway between the axles.
- **What nobody sees goes:** engine, underbody, doubled parts, a separate shell of clear coat (Three.js makes its own).
- **Parts and materials get [their names](#the-names).** If paint or wheels cannot be separated within 2 hours, take another car.
- **At most 12 pictures stay:** tyres, rims, lamps, interior. Paint, glass, trim and chrome get plain values, because a colour picture on `Body_Paint` would tint every paint.
- **Badges, lettering and the number plate are covered** where possible.

**Rims for other cars.** `export_rim.py` puts the front left rim of a prepared car into `assets/source/rims/<name>/`, without changing the car's file, and `build-car.mjs` makes `rim.glb` of it:

```powershell
& $blender --background assets/source/<slug>/work.blend --python-exit-code 1 --python assets/blender/export_rim.py -- <name>
node assets/pipeline/build-car.mjs rims/<name> v1
```

The BMW's rim is `mesh`, which the Porsche offers, and the Porsche's is `turbo`, which the BMW offers. The website measures the car's own rim, gives the other one the same diameter and width, and turns it round on the right-hand side. `assets/pipeline/rims.json` lists the car that each rim came from, because its author is credited only through that car.

**These scripts have tests that run only here**, because GitHub has no Blender. They need no downloaded car:

```powershell
& $blender --background --python-exit-code 1 --python assets/blender/test_hall.py
& $blender --background --factory-startup --python-exit-code 1 --python assets/blender/test_prepare_car.py
& $blender --background --factory-startup --python-exit-code 1 --python assets/blender/test_export_rim.py
```

## Make the files small

[`car-steps.mjs`](../assets/pipeline/car-steps.mjs) holds the steps ([ADR 11](adr/0011-own-model-script-meshopt-and-webp.md)): remove what the website never uses, join what may be joined without losing a named part, take triangles away, make the pictures WebP, compress the shapes with Meshopt. `npm run build` then packs each file once more with gzip.

- **When hero and lite lose triangles**, their normals count as well, so that the light stays in the folds of the paint and makes no streaks on the lids.
- **lite may move a surface by 8 mm.** So where a part lies closer than 1.5 mm to the paint, both stay as they are (`skins.mjs`).
- **The hall is only compressed**, because pruning would delete its named points.

The largest sizes allowed are in [the budget](performance.md#the-budget).

## Checks that run by themselves

`check-models.mjs` runs on every push, and fails when:

- a file is over its budget (`budgets.json`),
- a name is missing in `hero` or `lite` that every car needs, or that an option of this car changes,
- a file has more than 12 pictures, or a wheel carries a mesh or is scaled,
- in `hero` or `lite`, the box around all parts of one material has moved by more than 2 cm against `export.glb` (only here, because the sources are not in git),
- the newest `lite` of a car shows its paint on more than 20 cm² of one side where `hero` shows another part (`paint-spots.mjs` draws both from five sides),
- a published car has no credit, or its folder lacks a file,
- a rim came from a car that is not published,
- the bays of the seed have another order than in the newest hall, lack a light wall, or are more than the shader of the floor has places for.

## Pictures that programs take

Each program takes only the pictures that are missing. When the hall, a car, a paint or a standard option looks different, all of them get a new version, and the old folder stays for one more release. All of them need a graphics card and the page running, on port 4200 or at the address behind the version.

| Pictures | Program | Where |
|---|---|---|
| What stands there until the 3D picture is complete: the street, the hall, each car in each of its paints | `node e2e/take-stills.mjs <version>` | `web/public/stills/<version>/`, named by `FOLDER` in `data/stills.ts` |
| Each car in each of its paints, for *How it works*, the lists and the links in a chat | `node e2e/car-pictures.mjs <version> [site]` | `web/public/preview/cars-<version>/`, named by `data/car-pictures.ts` |
| The rims on their tiles | `node e2e/rim-pictures.mjs <version>` | `web/public/preview/rims-<version>/` |
| The whole site in a chat | `node e2e/link-preview.mjs <version> [site]` | `web/public/preview/hall-<version>.jpg` |
| The moving picture of the README. Take it again when the hall, the Porsche or its page look different | `node e2e/paint-picture.mjs`, with the API running too | `docs/pictures/paint.gif` |

## What lies outside git

`assets/source/` exists only on the computer of the author. Back it up. Each `<slug>/` holds the original and the glTF version of a model, two pictures of its page on the day of the download, `work.blend`, the covered pictures in `textures/` and `export.glb`. The hall's Blender file is in `hall/`, the rims are in `rims/`, and `stand-in/` holds the car by Khronos that stood in the hall before the first real one was ready. `rename-stand-in.mjs` prepared it, and no page loads it any more.

The film of the site, 74 s long, was taken picture by picture on 24 December 2026. It and the programs that made it are in `.superpowers/sdd/milestone-11/film/`, also only on that computer.
