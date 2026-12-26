# The 3D engine

What draws the hall and moves the camera: plain TypeScript with Three.js in `web/src/showroom/`. [Architecture](architecture.md) shows where it stands beside the rest, and [Words](#words) explains the terms of 3D.

## How the page and the engine talk

The page sends commands, the engine answers with events, and [contract.ts](../web/src/showroom/contract.ts) is all they share. `SceneBridge` is the only class of the page that knows the engine.

Two classes implement the contract. `ThreeShowroom` draws. `NullShowroom` draws nothing and reports "arrived" at once: for the tests of the page, for devices without WebGL 2, and where the first one cannot start or has lost the graphics card for good. `load` and `goTo` can be called again with the same values, and then fetch only what is missing: a car, one of its models, or the light of a hall that stands there without it. That is what *Try again* does.

Everything comes through data: which car stands in which bay, what its options change ([the catalogue](catalogue.md)), and the numbers of its views. The engine finds the parts of a model [by their names](models.md#the-names).

Only the engine knows what lies under the mouse. The event `pointed` says what a click there would open, a car or the hall, and comes again when that changes. While the mouse drags, it is nothing. It is nothing either while the hall only passes by under a mouse at rest, on a walk or in the dark of a cut: the page would name one car after another, each for a moment.

## The parts

| Part | Does |
|---|---|
| `three-showroom.ts` | Builds the others, and holds the order of things: loading, each frame, a lost graphics card |
| `camera/camera-director.ts` | Moves the visitor: walking, flying, the opening, turning a car. `rig.ts` holds its states, `framing.ts` the lens and what the page covers, `fade.ts` a cut, `picker.ts` what lies under the pointer |
| `stage/light-director.ts` | The light walls, the pictures of light on the cars, how far the camera opens up |
| `stage/garage.ts` | Parks the cars in their bays, brings the detailed models, and changes parts as the options say |
| `render/card-keeper.ts` | Draws on the level that suits the device, and waits for the graphics card when that is gone |
| `render/chores.ts` | Work in small pieces, one in a frame, so that no frame waits |
| `stage/hall.ts` | The hall with its baked light, from its file |
| `effects/` | One handler for each kind of change |
| `probe.ts` | `window.__showroom`, which tells the tests the state. It can only be read |

What the engine cannot find or load becomes a `problem` event with its cause. A `flaw` is one of which the visitor hears nothing, because the picture stands all the same. `window.__showroom` lists both. When a file comes later after all, the event `solved` names it, and the page takes its notice away.

## The hall and its light

| Part | How it is made |
|---|---|
| Hall | `hall.glb`, built by a script from numbers ([the models](models.md#the-hall)): an old brick workshop with seven steel frames, a ceiling of boards, a front of brick and stone with a glass gate, and a street at blue hour. [The brief](hall-brief.md) says how it was chosen |
| Light | Blender works out the light of the 78 lamps once, from their real watts and colours, into `light.webp` ([ADR 12](adr/0012-factory-hall-in-baked-light-on-a-matte-floor.md)). No lamp is computed per pixel. Each group of parts has its own scale, `light_scale` |
| Lamps | The glowing parts of all lamps are one mesh. A lens is dark outside its beam, and a diffuser glows only to the side it faces |
| Floor | Matte concrete in its baked light. It mirrors nothing |
| Light walls | A plane just in front of the brick behind each car. Its picture holds only shapes: seams, stripes, the name. The colours are values in a small shader, so they glide without a new picture. Its light on floor, brick and boards is baked as a layer of its own, `walls.webp`, which the wall colours and fades. The file has three layers, because two walls at least 30 m apart share one. In the hall every wall glows, at a car only its own, and on the street none |
| Light on a car | A picture of the hall in its baked light, seen from 1.6 m above the car's bay ([ADR 13](adr/0013-cars-lit-by-the-hall-not-by-an-hdri.md)). In it the bay's two spotlights are discs 45 cm wide, and the light wall has its colour. It is made again when the colour changes, one such picture in every second frame at most, and none while the camera flies |
| Steel, shades, glass | Mirror the hall from `Probe_Hall` and the street from `Probe_Outside`, each fitted to its box and dimmed in the channels of the steel. Glass mirrors more at a glancing angle, as real glass does |
| Accent light | A thin glowing outline on the floor around the car, 4 cm wide, as bright as a white wall |
| Shadows | One soft dark texture under each car. The browser also works out once for each car which part of the light of its bay's two spotlights and pendant it hides, from its light model and as soon as the camera stands. It casts the car from 16 points across each lamp, each cast a fraction of 2 cm beside the others, so that no edge runs in steps in the close view *Detail*. Each bay keeps that in a picture of its own, about 0.7 MB on the graphics card, and the floor's shader has places for five bays |
| Exposure | 8 on the street, 2 inside, 1 at a car, as a photographer would open up. On the way in from the street it closes down until 10 m before the doors |
| Bloom and tone mapping | `postprocessing`, in one last pass. Bloom acts only above 2, so only lamps glow |

A frame is drawn only when something changed: a running animation, a moving camera, a finished download. A hall that stands still costs nothing, which saves a phone's battery.

**The light at a car** ([ADR 21](adr/0021-the-light-at-a-car.md), `stage/car-light.ts`) hangs on one number, 0 in the hall and 1 at a car, which goes with the flight. The camera closes down by one stop, the cars get this stop back (`envMapIntensity` 0.5 in the hall, 1 at a car), the car's light wall steps back into a pool of light behind it, and its lamps glow eight times as strongly. So a car looks the same in both places. Whoever changes one of these numbers looks at every car in each of its paints, with `node e2e/compare-pictures.mjs <folder>`.

**The name on a light wall** is drawn in Mona Sans Wide, a family of its own declared with `font-stretch: 125%`, because Safari cannot draw wide type on a canvas. The page loads the font before the first wall is drawn. The letters are white up to a luminance of the wall of 0.35, and a deep shade of it from 0.45 on: between the two the name is hard to read. Where a view shows only part of the wall, as on an upright phone, the name shrinks into that part and moves along the wall, down to 20% of its size, and glides there with the camera (`stage/name-place.ts`). At a car it fits the view as the database stores it, not as the visitor turns it. In the hall it fits the stop where the visitor stands, or the nearest one while they walk. The pictures of light show it as it was drawn.

**The gate, the sign and the opening** ([the brief](hall-brief.md#the-first-picture-and-the-opening)): `camera/opening.ts` holds the times in numbers, `stage/gate.ts` folds the four leaves into the hall, `stage/front-sign.ts` draws LONGHALL over it, and `camera/street-view.ts` widens the lens on the street until the whole front fits above the words of the page. The light walls are dark on the street and light up last, one after the other. `goTo` plays the opening only from the street to the hall. Every other way there fades. The event `opening` tells the page when *Skip* shows.

## The camera

One object moves the camera, and it is always in exactly one state. There is no `OrbitControls`: a drag changes the same two angles that a view button sets, so two things never fight over the camera.

| State | Visitor can | Leads to |
|---|---|---|
| `entrance` | Look around a little, click the gate or the button | `opening`, `travelling` |
| `opening` | Skip | `hall`, `travelling` |
| `hall` | Scroll, drag, use the arrow keys or the dial, click a car or its light wall | `travelling` |
| `travelling` | Choose a new destination. It starts from where the camera is now, so nothing jumps | All others but `opening` |
| `at-car`, `configuring` | Turn the car, zoom, use the views, click another car, move on | `travelling` |

- **The first address is shown at once**, without a flight.
- **In the hall** the camera stays in the middle. At position 0 it stands in the doorway and looks along the hall. At position 1 it stands 12 m before the first car and turns 16° towards it, and so on. When the visitor stops between two positions, the camera glides on to a whole one, at least one further in the direction of the movement: one notch of the wheel or one short swipe is one car. The lens is 38°, and wider where a window would see less than 45° across.
- **A view** is six numbers: the angle around the car, the angle up, the distance, the height it looks at, the lens, and for the close view of the wheels how far the front axle lies from the middle. An angle of 0° looks straight at the light wall, and positive angles turn towards the nose, on both sides of the hall.
- **Between two views of one car** the camera moves around it by blending these numbers. A straight line would cut through the bodywork. **Between two cars** it backs off to the middle of the hall, travels, and turns in.
- **Turning** goes 100° to either side and from 3° to 80° up, and the camera never rises above 5 m. In a check of 197,000 positions without that limit, one in eight was outside the roof. With it, none touched the roof, a wall or a car.
- **Six buttons do what a drag, the wheel and two fingers do**, because not everybody can drag. A press is 15° around the car, 15° up or down, or a fifth of the zoom. A button that is held goes on, three steps a second. While one of them has the focus, the arrow keys turn the car too, and + and - zoom. In the last degree before a limit a button has nothing to do any more.
- **When the car does not fit**, the lens widens and the camera stays where it is. Moving back would put it outside the hall. Zooming changes the lens too.
- **A move arrives at its end as that is then** (`towardsShot` in `camera/flight.ts`). The page shows the panel of a car after the move began, and a visitor may turn the phone on the way. Whoever comes back from a page to read sets off before the canvas has a size again.
- **`camera.setViewOffset` shifts the picture**, so that the car sits in the middle of what the page leaves free. What the page covers counts up to 60% of the width and 75% of the height (`camera/lens.ts`): beyond that the car would be a dot.
- **Which wheels** the close view shows depends on what the panel leaves free of the window (`camera/wheels.ts`): both, or the front one where that is too narrow.

With less motion asked for, `moveStyle` is `'cut'`, and the camera jumps behind a short fade. When the car that it goes to does not stand in the hall yet, the picture stays dark until it does.

## Which cars are detailed

Each car has three files: `hero`, `lite` for touch devices and the level Low, and `far`, which looks clean only from 10 m away ([ADR 19](adr/0019-detailed-models-for-the-nearest-cars-prepared-in-pieces.md)). The car at the visitor's stop is detailed at once, its two neighbours once the hall is quiet (`stage/detail-plan.ts`). A download that nobody needs any more is given up, and a model two bays away leaves the memory.

Whatever a new model needs is done in small pieces, one in a frame. Where nobody sees a picture wait, behind the loading screen and in the dark of a cut, each frame does eight of them and draws nothing. Work that does not come in pieces holds a frame, and `node e2e/measure-moves.mjs --late` shows it.

The first 3D picture waits for the hall and for the cars that it shows: none on the street, one on the page of a car, all in the doorway. Until it is complete a [still picture](page.md#the-first-seconds) stands before it, and the event `complete` tells the page when that can go.

## The three levels

| | High | Medium | Low |
|---|---|---|---|
| Starts on | Computers with a mouse | Touch devices | Only after stepping down |
| Pixel ratio, at most | 2, and 4 million pixels in total | 1.5, and 1.5 million | 1, and 0.9 million |
| Bloom | On | On | Off; the lamps get a painted glow |
| Detailed car | `hero` | `hero`, or `lite` on touch devices | `lite` |

**Stepping down** ([ADR 20](adr/0020-three-quality-levels-chosen-by-the-frames.md), `render/step-down.ts`): when the middle frame of two seconds takes longer than 22 ms, the engine goes at once to the first lower level whose pixels promise a frame in at most 26 ms, or else to Low, at most once every five seconds. Only frames that follow one another and draw a picture count, and none while work waits. When no lower level is faster, the browser itself limits the rate, as a phone does in Low Power Mode. Then the engine goes back and leaves it at that for the visit. On the street it draws for two seconds more to find out. The browser remembers a lower level for 30 days, and starts one level higher after that.

A level from the address or from *Settings* stays, whatever the frames take. `render/drawing-size.ts` holds the number of pixels.

## When the graphics card drops the picture

Phones do that when they run out of memory. The page says so in the empty picture. When the browser has brought the card back, the engine goes one level lower and sends everything again in small pieces, and the visitor stands where they stood. When the card does not come back within 10 s, or drops everything a second time on Low, `NullShowroom` takes its place, and the page shows its [still pictures](page.md#when-something-fails). `/hall?perf` has a button that tries this, *Drop the picture*.

When the thread that unpacks the models is silent for 4 s, the page does its work (`stage/unpacker.ts`).

A single late frame moves the opening and every other move on by 0.1 s at most, and each of the first two frames of a move by 17 ms, because the browser builds the new page in them (`render/pace.ts`).

## Traps

- **Three.js stays at one exact version**, because an upgrade can change how light looks. Compare pictures before and after ([how](runbook.md#compare-two-versions-of-the-picture)). `postprocessing` works only with `WebGLRenderer` and names the highest version of Three.js that it takes.
- **Refracting glass** alone made a frame about 2.5 times as expensive. Glass is plain and transparent here.
- **At exactly 0** some values, such as the clear coat of a paint, make Three.js prepare another shader, and the picture stops while it does. The handler stays just above 0.
- **The processor draws the names on the walls and the sign** (`penFor` in `stage/wall-pattern.ts`). On the graphics card a browser first makes a program for each new kind of shape, and the picture stops while it does ([numbers](performance.md#tours)).
- **A light map is divided by π** in Three.js, as all light from around. The hall's parts multiply by π again.
- **Three.js removes** `.`, `:`, `/`, `[` and `]` from the names of objects while loading.

## Words

| Word | Meaning |
|---|---|
| GLB | One file holding a 3D model: shapes, materials, textures, names |
| Triangles, draw calls | How much there is to draw, and in how many separate orders. Phones suffer from many draw calls |
| Environment map | A picture of the surroundings wrapped around a car. Shiny paint mirrors it |
| Clearcoat | The glossy layer on top of car paint |
| Bloom | The glow around very bright things, added after the picture is drawn |
| Tone mapping | Turning real brightness into colours a screen can show |
| Pixel ratio | Pixels drawn for each unit of the screen. Ratio 2 means four times the work of ratio 1 |
| Anchor (Blender: *empty*) | A named point without a shape, for example `Bay_01` |
| Baked light | Light that was worked out before and saved as a picture |
| Shader | A small program that runs on the graphics card |
| Meshopt, WebP | Compression for shapes and for textures |
