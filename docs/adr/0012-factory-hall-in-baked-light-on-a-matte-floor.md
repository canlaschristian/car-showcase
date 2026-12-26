# 12. A factory hall in baked light, on a floor that mirrors nothing

Date: 2026-12-20. Status: accepted. Replaces [ADR 9](0009-mirrored-floor-with-distance-blur.md).

## Context

Milestone 3 built the hall after the reference video: ribs, light strips and a floor that mirrored them (ADR 9). Milestone 4 replaces it with a hall of the owner's own design ([the brief](../hall-brief.md)): an old brick workshop of about 1930, turned into a showroom, seen at blue hour. The owner asked for three things: a floor that mirrors no lights, light that is not the same everywhere, and light that does not break the laws of physics.

Three.js works out no light that bounces: a glowing shape lights nothing around it. Real-time lamps cost every pixel in every frame, and the iPhone 14 already drew milestone 3 at only 30 frames a second.

## Decision

- **Baked light.** Blender's renderer Cycles works out once how the light of the hall's 78 lamps falls and bounces, with their real watts and colours (`assets/blender/bake.py`). The result is one picture, `light.webp`, laid over the walls, floor, ceiling, front and street. In the browser these parts get a plain material that shows their photo times that picture, and no lamp is computed per pixel.
- **Checked like a measurement.** `bake.py` saves nothing until all of its checks pass:
  - its units, on test lamps (within 0.2%);
  - the light straight from the lamps at 30 points, against physics, with soft shadows and the panes of glass on the way;
  - all light at those points, against the targets of the design;
  - the energy that falls on the inside surfaces: 1.24 times what the lamps send out, where 1.05 to 1.6 is allowed;
  - that no surface but a lamp glows;
  - that every lamp and window facing the street can be seen from it.

  Then `e2e/compare-views.mjs` compares the website with Cycles' own renders from the same camera points. The walls, roof, floor, front and sky agree within 3.4%, the forecourt within 7.1%, and the steel within 7%.
- **A camera that opens up.** The exposure is 8 outside and 2 inside. On the way in from the street it changes in stops, as the dial of a camera turns, starting and ending gently, and has done so 10 m before the doors. Until 25 December 2026 it changed only over the last 6 m, and the lit front swept past at its brightest ([numbers](../performance.md#flashes)). Bloom acts only above 2, so only lamps glow.
- **Lamps that shine where they point.** A lens is dark outside its beam, with the same curve as a Cycles spotlight. A diffuser, such as opal glass, glows only to the side it faces. The pictures that the cars and the steel mirror follow the same rule.
- **The floor mirrors nothing.** It is matte concrete in its baked light, with the soft shadow of each car.
- **The cars still mirror the lamps.** Each car mirrors a picture of its bay, made 1.6 m above the floor of the bay. In it, the bay's two spotlights are discs 45 cm wide of the same strength: a lens 12 cm wide covers too few pixels of that picture to be counted right.
- **The steel mirrors the whole hall.** Steel, shades and glass mirror a picture of the whole hall. In the channels of the steel that picture is dimmed by the share of light that reaches them, which `hall.py` writes into the file as `_OCCLUSION`.
- **No real-time lamps on the cars.** Their spotlights come from the picture of their bay. One exception follows in milestone 5, as round 3 of the brief decided: near the detailed car, the browser works out the light of its two spotlights and its hanging lamp on the floor, so that the car casts their shadows there ([the engine](../engine.md#the-hall-and-its-light)).

## Alternatives

- **The mirrored floor of ADR 9.** It drew the scene twice, and it mirrored the lamps, which the owner no longer wanted.
- **A floor that mirrors only the cars** (`&floor=cars`). It was built for the design round, and the owner picked the matte floor.
- **Two real-time spotlights with shadows for each car,** which the design's lead proposed. They would be the first real-time lamps of the project, and the phone would pay for them in every pixel. What they add, the car's shadows on itself, can come with milestone 10.
- **Light painted by hand,** as in the galleries of round 1. It was even and bright, and it did not look real.
- **A photo of another place (HDRI) for the light of the cars.** The cars would mirror a place that is not this hall ([ADR 13](0013-cars-lit-by-the-hall-not-by-an-hdri.md)).

## Consequences

- **The hall costs almost nothing per frame.** At 1080p on the desktop the graphics card works 1.0 ms per frame on High, for 81 draw calls and 172,458 triangles with the stand-in car. Milestone 3's hall took 2.2 ms in Brave, for 86 draw calls and 190,359 triangles.
- **New light needs a new version.** The light changes only with a new build of the hall, which takes about 6 minutes, and with a new hall version (rule 5). The light of the light walls on the room needs a layer of its own in the next bake, so milestone 5 builds `hall/v3`.
- **The hall weighs more.** The hall file and its light picture weigh 0.70 MB together, so their limit becomes 0.8 MB.
- **The floor shows no shadow from the spotlights.** A car's spotlights reach the floor only as baked light, so the car casts no shadow of them there, only the soft patch under it. Milestone 5 works that light out near the detailed car.
- **When to think again:** if the phone cannot hold 30 frames a second on Low, or when daylight is wanted, which needs a second bake.
